# Started from a PowerShell 7 window, Windows PowerShell inherits 7's module folders first and then can't load its own
# Get-Acl/Set-Acl. Use only Windows PowerShell's own module folders in this process.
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

# --- state.json safety (security review, 19 Dec) ---------------------------------------------------------------
# By default a Standard user (the child) can create folders in C:\ProgramData. A state file the child planted must
# never steer what an admin script writes: the folder is created for Administrators and SYSTEM only, a file not
# owned by them is ignored in the real (HKLM) mode, and every entry must name a value from the spec above.
$Script:TrustedOwners = @('S-1-5-32-544', 'S-1-5-18') # BUILTIN\Administrators, NT AUTHORITY\SYSTEM

function Test-TrustedOwner([string]$Path) {
  $owner = (Get-Acl $Path).GetOwner([Security.Principal.SecurityIdentifier]).Value
  return ($TrustedOwners -contains $owner) -or ($owner -eq [Security.Principal.WindowsIdentity]::GetCurrent().User.Value -and (Test-IsAdmin))
}
function Test-IsLink([string]$Path) {
  $i = Get-Item $Path -Force
  return [bool]($i.Attributes -band [IO.FileAttributes]::ReparsePoint) -or [bool]$i.LinkType
}

# Makes sure the state folder is a real folder that only Administrators and SYSTEM can change, before anything in it
# is read or written. A folder the child made (or a junction to somewhere else) is renamed aside, never followed.
function Initialize-StateDir([string]$Dir) {
  if (Test-Path $Dir) {
    if ((Test-IsLink $Dir) -or -not (Test-TrustedOwner $Dir)) {
      $aside = "$Dir.untrusted-$(Get-Date -Format yyyyMMddHHmmss)"
      Write-Warning "$Dir is a link or not owned by Administrators: moving it aside to $aside"
      Rename-Item $Dir $aside # renames the link itself; its target is not touched
    }
  }
  if (-not (Test-Path $Dir)) {
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false) # no inherited "Users can write" entries
    foreach ($sid in $TrustedOwners) {
      $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule(
        (New-Object Security.Principal.SecurityIdentifier $sid), 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    }
    $di = New-Object IO.DirectoryInfo $Dir # created with the ACL in one step (5.1: DirectoryInfo.Create; 7: an extension method)
    if ('System.IO.FileSystemAclExtensions' -as [type]) { [IO.FileSystemAclExtensions]::Create($di, $acl) } else { $di.Create($acl) }
  } else {
    # Ours from an earlier run: re-apply the protected ACL (an admin-owned, non-link folder).
    $acl = Get-Acl $Dir
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($r in @($acl.Access)) { if ($TrustedOwners -notcontains $r.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value) { [void]$acl.RemoveAccessRuleSpecific($r) } }
    Set-Acl $Dir $acl
  }
}

function Test-TrustedFile([string]$File) {
  return -not (Test-IsLink $File) -and (Test-TrustedOwner $File)
}

# Reads state.json and keeps only entries that match the spec. -CheckOwner in the real (HKLM) mode.
function Read-State([string]$File, [switch]$CheckOwner) {
  $st = @{ values = @(); lists = @(); dns = @() }
  if (-not (Test-Path $File)) { return $st }
  if ($CheckOwner -and -not (Test-TrustedFile $File)) {
    Write-Warning "$File is a link or not owned by Administrators or SYSTEM: ignoring it."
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
