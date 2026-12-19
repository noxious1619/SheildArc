<#
.SYNOPSIS
  Read-only check of the ShieldArc browser lock (Task 3.1). Exits 0 when the machine matches -Expect, 1 when not.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\verify.ps1 -Expect Locked
.NOTES
  Needs no admin and writes nothing. "Locked" uses the backend's rule (apps/backend/src/tamper.ts isPolicyLocked)
  plus the chrome://settings/reset entry. -Root is for testing against a throwaway key only.
#>
param(
  [Parameter(Mandatory)][ValidateSet('Locked', 'Unlocked')][string]$Expect,
  [string]$Root = 'HKLM:\SOFTWARE\Policies'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'policy-spec.ps1')

$chrome = Join-Path $Root 'Google\Chrome'
$chromeList = (Get-ListEntries (Join-Path $Root 'Google\Chrome\URLBlocklist')).Values
$edgeList = (Get-ListEntries (Join-Path $Root 'Microsoft\Edge\URLBlocklist')).Values

$state = [ordered]@{
  'Incognito unavailable (IncognitoModeAvailability = 1)' = (Get-PolicyValue $chrome 'IncognitoModeAvailability') -eq 1
  'Guest mode off (BrowserGuestModeEnabled = 0)'           = (Get-PolicyValue $chrome 'BrowserGuestModeEnabled') -eq 0
  'SafeSearch forced (ForceGoogleSafeSearch = 1)'          = (Get-PolicyValue $chrome 'ForceGoogleSafeSearch') -eq 1
  'chrome://extensions blocked'                            = $chromeList -contains 'chrome://extensions'
  'chrome://settings/reset blocked'                        = $chromeList -contains 'chrome://settings/reset'
  'Edge blocked (URLBlocklist *)'                          = $edgeList -contains '*'
}

$bad = 0
foreach ($k in $state.Keys) {
  $ok = if ($Expect -eq 'Locked') { $state[$k] } else { -not $state[$k] }
  if (-not $ok) { $bad++ }
  Write-Host ('{0}  {1}: {2}' -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $k, $(if ($state[$k]) { 'yes' } else { 'no' }))
}
if ($null -ne (Get-PolicyValue $chrome 'DeveloperToolsAvailability')) {
  Write-Warning 'DeveloperToolsAvailability is set. ShieldArc never sets it; something else did.'
}
if ($bad) { Write-Host "verify: expected $Expect, $bad check(s) failed"; exit 1 }
Write-Host "verify: $Expect"
exit 0
