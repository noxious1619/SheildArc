<#
.SYNOPSIS
  Runs lock.ps1 → verify.ps1 → unlock.ps1 against a throwaway HKCU key (no admin, never touches HKLM). Exits 1 on any failure.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\selftest.ps1
.NOTES
  Covers: existing entries and values kept and restored, a second lock run, -WhatIf, a planted lock record, and unlock with no record.
  The real HKLM run, the PIN prompt and DNS are checked by hand in the drills (README).
#>
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$root = 'HKCU:\Software\ShieldArcSelfTest\Policies'
$state = 'HKCU:\Software\ShieldArcSelfTest\State' # stands in for HKLM\SOFTWARE\ShieldArc
$script:fails = 0
function Check([string]$Name, [bool]$Ok) { Write-Host ('{0}  {1}' -f $(if ($Ok) { 'PASS' } else { 'FAIL' }), $Name); if (-not $Ok) { $script:fails++ } }
function Verify([string]$Expect) { & powershell -NoProfile -ExecutionPolicy Bypass -File "$here\verify.ps1" -Expect $Expect -Root $root *> $null; return $LASTEXITCODE }
function Run([string]$Script, [string[]]$More = @()) { & powershell -NoProfile -ExecutionPolicy Bypass -File "$here\$Script" -Root $root -StateKey $state @More *> $null; return $LASTEXITCODE }
function Val([string]$Key, [string]$Name) { $p = Join-Path $root $Key; if (Test-Path $p) { (Get-Item $p).GetValue($Name, $null) } }

. "$here\policy-spec.ps1"
Check 'PIN owner: same user (any process), or the signed-in user only as node; never anyone else' (
  (Test-BackendOwnerAllowed 'PC\Parent' 'node' 'PC\Parent' 'PC\Kid') -and
  (Test-BackendOwnerAllowed 'PC\Kid' 'node' 'PC\Parent' 'pc\kid') -and
  -not (Test-BackendOwnerAllowed 'PC\Kid' 'evil' 'PC\Parent' 'PC\Kid') -and
  -not (Test-BackendOwnerAllowed 'PC\Other' 'node' 'PC\Parent' 'PC\Kid') -and
  -not (Test-BackendOwnerAllowed 'PC\Kid' 'node' 'PC\Parent' '') -and
  -not (Test-BackendOwnerAllowed '' 'node' 'PC\Parent' ''))

Remove-Item 'HKCU:\Software\ShieldArcSelfTest' -Recurse -ErrorAction SilentlyContinue
try {
  # What a family's own admin might already have set
  New-Item "$root\Google\Chrome\URLBlocklist" -Force | Out-Null
  New-ItemProperty "$root\Google\Chrome\URLBlocklist" -Name '1' -Value 'example.com' | Out-Null
  New-ItemProperty "$root\Google\Chrome" -Name 'IncognitoModeAvailability' -Value 2 -PropertyType DWord | Out-Null
  New-Item "$root\Microsoft\Edge" -Force | Out-Null
  New-ItemProperty "$root\Microsoft\Edge" -Name 'HomepageLocation' -Value 'https://example.com' | Out-Null

  Check 'clean: verify -Expect Unlocked exits 0' ((Verify 'Unlocked') -eq 0)
  Run 'lock.ps1' @('-WhatIf') | Out-Null
  Check 'lock -WhatIf changes nothing' ((Verify 'Unlocked') -eq 0 -and -not (Test-Path $state) -and (Val 'Google\Chrome' 'IncognitoModeAvailability') -eq 2)

  Check 'lock exits 0' ((Run 'lock.ps1') -eq 0)
  Check 'locked: verify -Expect Locked exits 0' ((Verify 'Locked') -eq 0)
  Check 'locked: verify -Expect Unlocked exits 1' ((Verify 'Unlocked') -eq 1)
  Check "the admin's blocklist entry 1 is kept; ours go to 2 and 3" ((Val 'Google\Chrome\URLBlocklist' '1') -eq 'example.com' -and (Val 'Google\Chrome\URLBlocklist' '2') -eq 'chrome://extensions' -and (Val 'Google\Chrome\URLBlocklist' '3') -eq 'chrome://settings/reset')
  Check 'DeveloperToolsAvailability is never written' ($null -eq (Val 'Google\Chrome' 'DeveloperToolsAvailability'))

  Run 'lock.ps1' | Out-Null
  $names = (Get-Item "$root\Google\Chrome\URLBlocklist").GetValueNames()
  $rec = (Get-Item $state).GetValue('LockState') | ConvertFrom-Json
  Check 'a second lock adds nothing and still remembers the earlier Incognito value (2)' ($names.Count -eq 3 -and (@($rec.values) | Where-Object name -eq 'IncognitoModeAvailability').prior -eq 2)

  Check 'unlock exits 0' ((Run 'unlock.ps1' @('-NoPause')) -eq 0)
  Check 'unlocked: verify -Expect Unlocked exits 0' ((Verify 'Unlocked') -eq 0)
  Check 'earlier values come back: Incognito 2, entry 1 example.com, Edge homepage policy' ((Val 'Google\Chrome' 'IncognitoModeAvailability') -eq 2 -and (Val 'Google\Chrome\URLBlocklist' '1') -eq 'example.com' -and (Val 'Microsoft\Edge' 'HomepageLocation') -eq 'https://example.com')
  Check 'values lock.ps1 created are gone; the lock record removed' ($null -eq (Val 'Google\Chrome' 'BrowserGuestModeEnabled') -and -not (Test-Path "$root\Microsoft\Edge\URLBlocklist") -and -not (Test-Path $state))

  # A planted lock record (security review; in HKLM only admins can write it): entries outside the spec are ignored
  @{ values = @(@{ key = '..\..\Evil'; name = 'Run'; prior = 1 }, @{ key = 'Google\Chrome'; name = 'IncognitoModeAvailability'; prior = 'calc.exe' })
     lists = @(@{ key = 'Google\Chrome\URLBlocklist'; name = '1'; value = 'example.com' }, @{ key = '..\Evil'; name = '1'; value = '*' })
     dns = @(@{ ifIndex = 999999; name = 'x'; prior = @('6.6.6.6') }) } | ConvertTo-Json -Depth 4 | ForEach-Object { New-Item $state -Force | Out-Null; New-ItemProperty $state -Name 'LockState' -Value $_ | Out-Null }
  Run 'unlock.ps1' @('-NoPause') | Out-Null
  Check 'a planted lock record: only spec entries are used (no Evil key, admin entry 1 kept, no bad prior written)' (-not (Test-Path 'HKCU:\Software\ShieldArcSelfTest\Evil') -and -not (Test-Path "$root\..\Evil") -and (Val 'Google\Chrome\URLBlocklist' '1') -eq 'example.com' -and (Val 'Google\Chrome' 'IncognitoModeAvailability') -eq 2)

  Run 'lock.ps1' | Out-Null
  Remove-Item $state -Recurse
  Check 'no lock record: unlock still removes ShieldArc values and keeps the rest' ((Run 'unlock.ps1' @('-NoPause')) -eq 0 -and (Verify 'Unlocked') -eq 0 -and (Val 'Google\Chrome\URLBlocklist' '1') -eq 'example.com')
} finally {
  Remove-Item 'HKCU:\Software\ShieldArcSelfTest' -Recurse -ErrorAction SilentlyContinue
}
if ($script:fails) { Write-Host "selftest: $script:fails failed"; exit 1 }
Write-Host 'selftest: all passed'
