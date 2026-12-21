# Started from a PowerShell 7 window, Windows PowerShell inherits 7's module folders first and then can fail to load its
# own built-in modules. Use only Windows PowerShell's own module folders in this process.
if ($PSVersionTable.PSEdition -eq 'Desktop') {
  $env:PSModulePath = (($env:PSModulePath -split ';') | Where-Object { $_ -and ($_ -notmatch '\\PowerShell\\' -or $_ -match 'WindowsPowerShell') }) -join ';'
}

# What lock.ps1 writes, in one place for lock.ps1, unlock.ps1 and verify.ps1 (Task 3.1, D14/D18/D19).
# The backend reads the same values read-only (apps/backend/src/tamper.ts isPolicyLocked). Never add
# DeveloperToolsAvailability here (CLAUDE.md hard rule).
$Script:PolicyValues = @(
  @{ Key = 'Google\Chrome'; Name = 'IncognitoModeAvailability'; Value = 1 }  # 1 = Incognito unavailable
  @{ Key = 'Google\Chrome'; Name = 'BrowserGuestModeEnabled'; Value = 0 }
  @{ Key = 'Google\Chrome'; Name = 'ForceGoogleSafeSearch'; Value = 1 }
)
$Script:PolicyLists = @(
  @{ Key = 'Google\Chrome\URLBlocklist'; Items = @('chrome://extensions', 'chrome://settings/reset') }
  @{ Key = 'Microsoft\Edge\URLBlocklist'; Items = @('*') }  # Edge opens nothing: Chrome is the only browser
)
$Script:FamilyDns = @('1.1.1.3', '1.0.0.3')  # Cloudflare for Families, only with -EnableFamilyDns (off by default, D14)

function Test-IsAdmin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  return ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# Values of a URL-list key as an ordered name → value table (names are "1", "2", ...).
function Get-ListEntries([string]$Path) {
  $out = [ordered]@{}
  if (-not (Test-Path $Path)) { return $out }
  $item = Get-Item $Path
  foreach ($n in ($item.GetValueNames() | Where-Object { $_ -match '^\d+$' } | Sort-Object { [int]$_ })) { $out[$n] = [string]$item.GetValue($n) }
  return $out
}

function Get-PolicyValue([string]$Path, [string]$Name) {
  if (-not (Test-Path $Path)) { return $null }
  return (Get-Item $Path).GetValue($Name, $null)
}

# --- the lock record (security review, 19 Dec) -------------------------------------------------------------------
# What lock.ps1 changed, and the values that were there before, live in an HKLM key that only Administrators can
# write: a Standard user (the child) can't plant or swap it, and there are no file links to follow (an earlier
# version kept a file in C:\ProgramData, where Standard users can create folders). Each entry is still checked
# against the spec above, so the record can only ever name ShieldArc's own values.
$Script:StateValue = 'LockState'

function Write-State([string]$Key, $St) {
  if (-not (Test-Path $Key)) { New-Item $Key -Force | Out-Null }
  New-ItemProperty $Key -Name $StateValue -Value ($St | ConvertTo-Json -Depth 4 -Compress) -PropertyType String -Force | Out-Null
}
function Test-State([string]$Key) { return $null -ne (Get-PolicyValue $Key $StateValue) }
function Remove-State([string]$Key) {
  if (Test-State $Key) { Remove-ItemProperty $Key -Name $StateValue }
  if ((Test-Path $Key) -and -not (Get-Item $Key).ValueCount -and -not (Get-ChildItem $Key)) { Remove-Item $Key }
}

# Reads the lock record and keeps only entries that match the spec.
function Read-State([string]$Key) {
  $st = @{ values = @(); lists = @(); dns = @() }
  $json = Get-PolicyValue $Key $StateValue
  if ($null -eq $json) { return $st }
  try { $raw = $json | ConvertFrom-Json } catch { Write-Warning "Unreadable lock record in ${Key}: ignoring it."; return $st }
  foreach ($v in @($raw.values)) {
    if (-not ($PolicyValues | Where-Object { $_.Key -eq $v.key -and $_.Name -eq $v.name })) { continue }
    if ($null -ne $v.prior -and -not ($v.prior -is [int] -or $v.prior -is [long])) { continue }
    if ($st.values | Where-Object { $_.key -eq $v.key -and $_.name -eq $v.name }) { continue }
    $st.values += [pscustomobject]@{ key = $v.key; name = $v.name; prior = $v.prior }
  }
  foreach ($e in @($raw.lists)) {
    $l = $PolicyLists | Where-Object { $_.Key -eq $e.key }
    if ($l -and "$($e.name)" -match '^\d{1,4}$' -and $l.Items -contains $e.value) {
      $st.lists += [pscustomobject]@{ key = $e.key; name = "$($e.name)"; value = $e.value }
    }
  }
  $adapters = @(Get-NetAdapter -ErrorAction SilentlyContinue | ForEach-Object { $_.ifIndex })
  foreach ($d in @($raw.dns)) {
    $ips = @($d.prior | Where-Object { $_ })
    $okIps = @($ips | Where-Object { $a = $null; [Net.IPAddress]::TryParse([string]$_, [ref]$a) })
    if ($adapters -contains $d.ifIndex -and $okIps.Count -eq $ips.Count) {
      $st.dns += [pscustomobject]@{ ifIndex = [int]$d.ifIndex; name = [string]$d.name; prior = $okIps }
    }
  }
  return $st
}

# Who may own the backend port before unlock.ps1 sends the PIN: the user running unlock.ps1, or (D18) the signed-in
# child account the backend runs as, and then only a node process. Any other owner never sees the PIN.
function Test-BackendOwnerAllowed([string]$Owner, [string]$Process, [string]$Me, [string]$Console) {
  if ($Owner -and $Owner -eq $Me) { return $true }
  return [bool]($Owner -and $Console -and $Owner -eq $Console -and $Process -eq 'node')
}
