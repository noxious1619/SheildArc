<#
.SYNOPSIS
  Removes the ShieldArc browser lock (Task 3.1, D19, D31). Run from an admin PowerShell.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\unlock.ps1
.NOTES
  First asks for the Parent PIN and starts a 5-minute graceful pause on the backend, so removing the lock doesn't
  raise a tamper alert. Backend down or wrong PIN: it warns and continues (the tamper alert that may follow is
  expected). Then it removes exactly what lock.ps1 recorded (HKLM\SOFTWARE\ShieldArc) and puts back any earlier
  values. With no record it removes only entries that hold ShieldArc's own values.
  -Root, -StateKey and -NoPause are for testing against a throwaway key only.
#>
[CmdletBinding(SupportsShouldProcess)]
param(
  [string]$Root = 'HKLM:\SOFTWARE\Policies',
  [string]$StateKey = 'HKLM:\SOFTWARE\ShieldArc',
  [switch]$NoPause,
  [string]$Backend = 'http://127.0.0.1:4000'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'policy-spec.ps1')

if ($Root -like 'HKLM:*' -and -not (Test-IsAdmin) -and -not $WhatIfPreference) {
  Write-Error 'unlock.ps1 needs an admin PowerShell (it removes HKLM browser policies).'
  exit 1
}

# The PIN goes only to a backend running as this same Windows user. In the D18 setup (the parent's admin account runs
# this while the backend runs as the child) the child's account controls that process, so the PIN is not sent and
# the pause is skipped with a clear message. Anything else on the port never sees the PIN either.
function Test-BackendOwner([string]$Url) {
  $u = [Uri]$Url
  if ($u.Host -ne '127.0.0.1') { throw "the backend address must be 127.0.0.1, not $($u.Host)" }
  # Every listener on the port (IPv4 and IPv6) must run as this user; checked right before the PIN is sent.
  $conns = @(Get-NetTCPConnection -LocalPort $u.Port -State Listen -ErrorAction SilentlyContinue)
  if (-not $conns.Count) { throw "nothing is listening on port $($u.Port)" }
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $console = (Get-CimInstance Win32_ComputerSystem).UserName
  foreach ($c in $conns) {
    $p = Get-Process -Id $c.OwningProcess -IncludeUserName
    switch (Get-BackendOwnerKind $p.UserName $me $console) {
      'me' { }
      'session' { throw "the backend runs as the signed-in user $($p.UserName), not $me (D18 setup). The PIN is never sent to a process that account controls, so the graceful pause is skipped" }
      default { throw "port $($u.Port) belongs to $($p.ProcessName) running as $($p.UserName), not $me" }
    }
  }
}

if (-not $NoPause -and -not $WhatIfPreference) {
  try {
    $secure = Read-Host 'Parent PIN' -AsSecureString
    Test-BackendOwner $Backend
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $pin = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    $auth = Invoke-RestMethod "$Backend/api/auth/pin" -Method Post -ContentType 'application/json' -Body (@{ pin = $pin } | ConvertTo-Json) -TimeoutSec 5
    $pin = $null
    Invoke-RestMethod "$Backend/api/system/graceful-pause" -Method Post -ContentType 'application/json' `
      -Headers @{ Authorization = "Bearer $($auth.token)" } -Body (@{ minutes = 5; reason = 'unlock' } | ConvertTo-Json) -TimeoutSec 5 | Out-Null
    Write-Host 'Graceful pause started (5 min): no tamper alert for this unlock.'
  } catch {
    Write-Warning "Couldn't start the graceful pause ($($_.Exception.Message)). Continuing; a tamper alert may follow, which is expected."
  }
}

function Restore-Value([string]$Path, [string]$Name, $Prior) {
  if (-not $PSCmdlet.ShouldProcess("$Path\$Name", $(if ($null -eq $Prior) { 'remove' } else { "restore $Prior" }))) { return }
  if ($null -ne $Prior) { New-ItemProperty $Path -Name $Name -Value $Prior -PropertyType DWord -Force | Out-Null }
  elseif ($null -ne (Get-PolicyValue $Path $Name)) { Remove-ItemProperty $Path -Name $Name }
}
function Remove-EmptyKey([string]$Path) {
  # Only a key ShieldArc's entries left empty is removed (other policies under it are kept).
  if ((Test-Path $Path) -and -not (Get-Item $Path).ValueCount -and -not (Get-ChildItem $Path) -and $PSCmdlet.ShouldProcess($Path, 'remove empty key')) {
    Remove-Item $Path
  }
}

if (Test-State $StateKey) {
  $st = Read-State $StateKey
  foreach ($v in @($st.values)) { Restore-Value (Join-Path $Root $v.key) $v.name $v.prior }
  foreach ($e in @($st.lists)) {
    $path = Join-Path $Root $e.key
    # Remove the entry only if it still holds what lock.ps1 wrote.
    if ((Get-PolicyValue $path $e.name) -eq $e.value -and $PSCmdlet.ShouldProcess("$path\$($e.name)", "remove '$($e.value)'")) { Remove-ItemProperty $path -Name $e.name }
  }
  foreach ($d in @($st.dns)) {
    if ($PSCmdlet.ShouldProcess($d.name, 'restore DNS')) {
      if (@($d.prior).Count) { Set-DnsClientServerAddress -InterfaceIndex $d.ifIndex -ServerAddresses @($d.prior) }
      else { Set-DnsClientServerAddress -InterfaceIndex $d.ifIndex -ResetServerAddresses }
    }
  }
} else {
  Write-Warning "No lock record in ${StateKey}: removing only entries that hold ShieldArc's own values."
  foreach ($v in $PolicyValues) {
    $path = Join-Path $Root $v.Key
    if ((Get-PolicyValue $path $v.Name) -eq $v.Value) { Restore-Value $path $v.Name $null }
  }
  foreach ($l in $PolicyLists) {
    $path = Join-Path $Root $l.Key
    $entries = Get-ListEntries $path
    foreach ($n in @($entries.Keys)) {
      if ($l.Items -contains $entries[$n] -and $PSCmdlet.ShouldProcess("$path\$n", "remove '$($entries[$n])'")) { Remove-ItemProperty $path -Name $n }
    }
  }
}
foreach ($l in $PolicyLists) { Remove-EmptyKey (Join-Path $Root $l.Key) }
Remove-EmptyKey (Join-Path $Root 'Google\Chrome')
Remove-EmptyKey (Join-Path $Root 'Microsoft\Edge')
if ((Test-State $StateKey) -and $PSCmdlet.ShouldProcess($StateKey, 'remove the lock record')) { Remove-State $StateKey }
if ($WhatIfPreference) { Write-Host 'Dry run (-WhatIf): nothing was changed.' }
else { Write-Host 'ShieldArc lock removed. Reload chrome://policy or restart Chrome.' }
