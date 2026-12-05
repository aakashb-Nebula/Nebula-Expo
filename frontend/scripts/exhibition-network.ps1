<#
.SYNOPSIS
  Read-only check of the exhibition network on the central laptop: which addresses the laptop has now, the URLs to open
  on each display PC and phone, and anything that would stop them connecting. Run it after every network change.

.DESCRIPTION
  Reports:
    - every IPv4 address (Ethernet, Wi-Fi) and the URLs for PC1-PC6, the employee phones and the admin page
    - whether the frontend (:5173) and backend (:8000) are listening, and on which interface
    - the network profile of each adapter (Private is required for the firewall rules below)
    - inbound firewall rules for 5173 (always) and 8000 (needed when pages call the backend directly over http)
    - whether HTTPS is set up and whether the server certificate covers the laptop's current addresses
  Nothing is changed. -OpenFirewall adds the two inbound rules (Private profile only; run as Administrator).
#>
param([switch]$OpenFirewall)
$ErrorActionPreference = 'Continue'
$ok = { param($m) Write-Host "  OK    $m" -ForegroundColor Green }
$warn = { param($m) Write-Host "  CHECK $m" -ForegroundColor Yellow }
$bad = { param($m) Write-Host "  FIX   $m" -ForegroundColor Red }
$certs = Join-Path (Split-Path -Parent $PSScriptRoot) 'certs'
$pfx = Join-Path $certs 'nebula-lan.pfx'
$https = (Test-Path $pfx) -and $env:NEBULA_HTTPS -ne '0'
$scheme = if ($https) { 'https' } else { 'http' }

Write-Host "`nNEBULA exhibition network - $env:COMPUTERNAME - $(Get-Date -Format 'yyyy-MM-dd HH:mm')`n"
Write-Host 'Addresses'
$addrs = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' })
if (-not $addrs) { & $bad 'no network address: connect Ethernet or Wi-Fi' }
foreach ($a in $addrs) {
  $prof = Get-NetConnectionProfile -InterfaceIndex $a.InterfaceIndex -ErrorAction SilentlyContinue
  $cat = if ($prof) { $prof.NetworkCategory } else { 'unknown' }
  Write-Host ("  {0,-16} {1,-28} profile: {2}" -f $a.IPAddress, $a.InterfaceAlias, $cat)
  if ($cat -eq 'Public') { & $warn "$($a.InterfaceAlias) is a Public network: set it to Private (Settings > Network) so the firewall rules apply" }
}
Write-Host "`nURLs (all devices must use the SAME address of this laptop, on the network they are connected to)"
Write-Host "  by name (survives IP changes, Windows PCs): ${scheme}://$($env:COMPUTERNAME):5173"
foreach ($a in $addrs) { Write-Host "  via $($a.InterfaceAlias): ${scheme}://$($a.IPAddress):5173" }
Write-Host "  display PC k: <url>/display/phase-k   phones: <url>/employee   admin (this laptop): http://localhost:5173/controller"

Write-Host "`nServers"
foreach ($p in 5173, 8000) {
  $l = @(Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue)
  if (-not $l) { & $bad "nothing listening on :$p (start it: see docs/CONNECTIVITY_AND_NETWORKING.md)"; continue }
  $bind = ($l | Select-Object -ExpandProperty LocalAddress -Unique) -join ', '
  $lan = $l | Where-Object { $_.LocalAddress -in '0.0.0.0', '::' }
  if ($lan) { & $ok ":$p listening on $bind (reachable from the LAN)" }
  elseif ($p -eq 8000) { & $warn ":8000 listens on $bind only: fine when every page goes through Vite (https, or localhost); http LAN pages call :8000 directly and need --host 0.0.0.0" }
  else { & $bad ":5173 listens on $bind only: start Vite with --host (npm run dev already does)" }
}

Write-Host "`nFirewall (inbound)"
# Windows' own prompt on first start creates PROGRAM rules (node.exe, python.exe) for the profile that was active then
# only (often Public). On a network of another profile (an Ethernet link identified as Private) they do not apply.
$progRules = @(Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue | Where-Object { $_.Program -match 'node\.exe|python\d*\.exe' } |
  ForEach-Object { $r = $_ | Get-NetFirewallRule; if ($r.Enabled -eq 'True' -and $r.Direction -eq 'Inbound' -and $r.Action -eq 'Allow') { [pscustomobject]@{ Program = (Split-Path $_.Program -Leaf); Profile = "$($r.Profile)" } } })
foreach ($a in $addrs) {
  $prof = Get-NetConnectionProfile -InterfaceIndex $a.InterfaceIndex -ErrorAction SilentlyContinue
  if (-not $prof) { & $warn "$($a.InterfaceAlias): network not identified yet (cable or Wi-Fi not connected to a network?)"; continue }
  foreach ($prog in 'node.exe', 'python') {
    $hit = $progRules | Where-Object { $_.Program -like "$prog*" -and ($_.Profile -match "$($prof.NetworkCategory)|Any") }
    if ($hit) { & $ok "$($a.InterfaceAlias) ($($prof.NetworkCategory)): $prog allowed by a program rule" }
    else { & $warn "$($a.InterfaceAlias) ($($prof.NetworkCategory)): no program rule lets $prog in on this profile; the port rules below must cover it" }
  }
}
foreach ($p in 5173, 8000) {
  $rules = @(Get-NetFirewallPortFilter -Protocol TCP -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq "$p" } |
    Get-NetFirewallRule -ErrorAction SilentlyContinue | Where-Object { $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' -and $_.Action -eq 'Allow' })
  if ($rules) { & $ok "TCP $p allowed ($(($rules | Select-Object -ExpandProperty DisplayName) -join '; '))" }
  elseif ($OpenFirewall) {
    New-NetFirewallRule -DisplayName "NEBULA exhibition TCP $p" -Direction Inbound -Protocol TCP -LocalPort $p -Action Allow -Profile Private | Out-Null
    & $ok "TCP $p rule added (Private profile)"
  } elseif ($p -eq 8000 -and $https) { & $ok 'TCP 8000 not opened: not needed while every device uses https (all calls go through :5173)' }
  else { & $warn "no inbound rule for TCP $p (run this script as Administrator with -OpenFirewall)" }
}

Write-Host "`nHTTPS (camera and microphone on other devices)"
if (-not $https) {
  & $warn 'not set up: other devices can show and play presentations, but cannot use the camera or microphone. Run frontend\scripts\make-lan-cert.ps1'
} else {
  try {
    $pass = if ($env:NEBULA_HTTPS_PASSPHRASE) { $env:NEBULA_HTTPS_PASSPHRASE } else { 'nebula-lan' }
    $c = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($pfx, $pass)
    $sanExt = $c.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.17' }
    $sanText = if ($sanExt) { $sanExt.Format($false) } else { '' }
    if ($c.NotAfter -lt (Get-Date).AddDays(14)) { & $bad "server certificate expires $($c.NotAfter.ToString('yyyy-MM-dd')): run make-lan-cert.ps1" }
    else { & $ok "server certificate valid until $($c.NotAfter.ToString('yyyy-MM-dd')), issued by $($c.Issuer)" }
    foreach ($a in $addrs) {
      if ($sanText -match [regex]::Escape($a.IPAddress)) { & $ok "covers $($a.IPAddress)" }
      else { & $bad "does not cover $($a.IPAddress) (new network): run make-lan-cert.ps1 again (devices keep trusting the same CA)" }
    }
    if ($sanText -match [regex]::Escape($env:COMPUTERNAME)) { & $ok "covers the name $($env:COMPUTERNAME)" }
  } catch { & $bad "cannot read $pfx ($($_.Exception.Message)): wrong NEBULA_HTTPS_PASSPHRASE?" }
  if (Test-Path (Join-Path $certs 'nebula-local-ca.cer')) { & $ok "CA certificate to trust on each device: $(Join-Path $certs 'nebula-local-ca.cer')" }
}
Write-Host ''
