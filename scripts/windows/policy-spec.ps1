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

# --- state.json safety (security review, 19 Dec) ---------------------------------------------------------------
# By default a Standard user (the child) can create folders in C:\ProgramData. A state file the child planted must
# never steer what an admin script writes: the folder is created for Administrators and SYSTEM only, a file not
# owned by them is ignored in the real (HKLM) mode, and every entry must name a value from the spec above.
$Script:TrustedOwners = @('S-1-5-32-544', 'S-1-5-18') # BUILTIN\Administrators, NT AUTHORITY\SYSTEM

function Initialize-StateDir([string]$Dir) {
  New-Item $Dir -ItemType Directory -Force | Out-Null
  $acl = New-Object Security.AccessControl.DirectorySecurity
  $acl.SetAccessRuleProtection($true, $false) # no inherited "Users can write" entries
  foreach ($sid in $TrustedOwners) {
    $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule(
      (New-Object Security.Principal.SecurityIdentifier $sid), 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  }
  $acl.SetOwner((New-Object Security.Principal.SecurityIdentifier $TrustedOwners[0]))
  Set-Acl $Dir $acl
}

function Test-TrustedFile([string]$File) {
  $owner = (Get-Acl $File).GetOwner([Security.Principal.SecurityIdentifier]).Value
  return ($TrustedOwners -contains $owner) -or ($owner -eq [Security.Principal.WindowsIdentity]::GetCurrent().User.Value -and (Test-IsAdmin))
}

# Reads state.json and keeps only entries that match the spec. -CheckOwner in the real (HKLM) mode.
function Read-State([string]$File, [switch]$CheckOwner) {
  $st = @{ values = @(); lists = @(); dns = @() }
  if (-not (Test-Path $File)) { return $st }
  if ($CheckOwner -and -not (Test-TrustedFile $File)) {
    Write-Warning "$File is not owned by Administrators or SYSTEM: ignoring it."
    return $st
  }
  try { $raw = Get-Content $File -Raw | ConvertFrom-Json } catch { Write-Warning "Unreadable ${File}: ignoring it."; return $st }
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
