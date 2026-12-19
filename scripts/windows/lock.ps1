<#
.SYNOPSIS
  Applies the ShieldArc browser lock (Task 3.1, D14/D18/D19). Run from an admin PowerShell.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\lock.ps1
  powershell -ExecutionPolicy Bypass -File scripts\windows\lock.ps1 -EnableFamilyDns
.NOTES
  Writes only the values in policy-spec.ps1, never DeveloperToolsAvailability. List entries go to the next free
  index, so existing entries are kept. Everything it changes, and the value that was there before, is recorded in
  %ProgramData%\ShieldArc\state.json so unlock.ps1 undoes exactly that. Running it twice is safe.
  On a dev laptop: only for drills and rehearsal, then unlock.ps1 straight after (D19).
  -Root and -StateFile are for testing against a throwaway key only.
#>
[CmdletBinding(SupportsShouldProcess)]
param(
  [switch]$EnableFamilyDns,
  [string]$Root = 'HKLM:\SOFTWARE\Policies',
  [string]$StateFile = (Join-Path $env:ProgramData 'ShieldArc\state.json')
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'policy-spec.ps1')

if ($Root -like 'HKLM:*' -and -not (Test-IsAdmin) -and -not $WhatIfPreference) {
  Write-Error 'lock.ps1 needs an admin PowerShell (it writes HKLM browser policies).'
  exit 1
}

# Earlier record (a second run must not record our own values as "what was there before").
$st = @{ values = @(); lists = @(); dns = @() }
if (Test-Path $StateFile) {
  $old = Get-Content $StateFile -Raw | ConvertFrom-Json
  $st.values = @($old.values); $st.lists = @($old.lists); $st.dns = @($old.dns)
}

foreach ($v in $PolicyValues) {
  $path = Join-Path $Root $v.Key
  if (-not ($st.values | Where-Object { $_.key -eq $v.Key -and $_.name -eq $v.Name })) {
    $st.values += [pscustomobject]@{ key = $v.Key; name = $v.Name; prior = (Get-PolicyValue $path $v.Name) }
  }
  if ($PSCmdlet.ShouldProcess("$path\$($v.Name)", "set DWORD $($v.Value)")) {
    if (-not (Test-Path $path)) { New-Item $path -Force | Out-Null }
    New-ItemProperty $path -Name $v.Name -Value $v.Value -PropertyType DWord -Force | Out-Null
  }
}

foreach ($l in $PolicyLists) {
  $path = Join-Path $Root $l.Key
  $entries = Get-ListEntries $path
  $next = 1 + (@($entries.Keys | ForEach-Object { [int]$_ }) + 0 | Measure-Object -Maximum).Maximum
  foreach ($item in $l.Items) {
    if ($entries.Values -contains $item) { continue } # already there (ours from an earlier run, or the admin's)
    if ($PSCmdlet.ShouldProcess("$path\$next", "add '$item'")) {
      if (-not (Test-Path $path)) { New-Item $path -Force | Out-Null }
      New-ItemProperty $path -Name "$next" -Value $item -PropertyType String -Force | Out-Null
      $st.lists += [pscustomobject]@{ key = $l.Key; name = "$next"; value = $item }
    }
    $next++
  }
}

if ($EnableFamilyDns) {
  foreach ($a in Get-NetAdapter | Where-Object Status -eq 'Up') {
    if (-not ($st.dns | Where-Object { $_.ifIndex -eq $a.ifIndex })) {
      $prior = @((Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4).ServerAddresses)
      # A DHCP adapter reports its DHCP servers here too; record whether they were set by hand (registry NameServer).
      $static = (Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces\$($a.InterfaceGuid)" -ErrorAction SilentlyContinue).NameServer
      $st.dns += [pscustomobject]@{ ifIndex = $a.ifIndex; name = $a.Name; prior = $(if ($static) { $prior } else { @() }) }
    }
    if ($PSCmdlet.ShouldProcess($a.Name, "set DNS $($FamilyDns -join ', ')")) {
      Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ServerAddresses $FamilyDns
    }
  }
}

if (-not $WhatIfPreference) {
  New-Item (Split-Path $StateFile) -ItemType Directory -Force | Out-Null
  $st | ConvertTo-Json -Depth 4 | Set-Content $StateFile -Encoding UTF8
}
if ($WhatIfPreference) { Write-Host 'Dry run (-WhatIf): nothing was changed.' }
else { Write-Host 'ShieldArc lock applied. Reload chrome://policy or restart Chrome.' }
