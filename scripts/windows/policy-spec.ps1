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
