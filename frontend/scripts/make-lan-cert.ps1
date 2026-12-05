<#
.SYNOPSIS
  HTTPS for the NEBULA exhibition network: a local certificate authority (trusted once per device) and the laptop's
  server certificate (re-issued whenever the laptop's network changes, without re-trusting anything).

.DESCRIPTION
  Browsers give pages the camera and microphone only in a secure context: https, or http://localhost on the laptop
  itself. A display PC or phone that opens http://<laptop-ip>:5173 cannot use them ("Camera access is not supported by
  your browser", NotAllowedError). This script makes https://<laptop>:5173 trusted on every device.

  First run (on the central laptop, Windows PowerShell):
    1. creates the local CA "NEBULA Exhibition Local CA" (5 years; kept in your user certificate store) and exports its
       PUBLIC certificate to frontend/certs/nebula-local-ca.cer (+ .pem). This is the one file each device trusts.
    2. issues the server certificate for: localhost, this laptop's name (e.g. NEBULA-LAPTOP), its mDNS name
       (nebula-laptop.local), -ExtraNames, 127.0.0.1 and every IPv4 address the laptop has now (Ethernet and Wi-Fi),
       signed by that CA, and writes frontend/certs/nebula-lan.pfx (certificate + private key; Vite reads it).
  Vite then serves https on :5173 automatically (frontend/vite.config.ts); restart `npm run dev`.

  When the laptop moves to another network (new IP): run the script again. Only step 2 is repeated; the devices keep
  trusting the same CA, so nothing has to be installed again. Prefer opening the app by the laptop's NAME
  (https://<laptop-name>:5173): it does not change with the network.

  Trust the CA once on each device:
    - this laptop:  run with -TrustHere (adds it to your user's trusted roots; Windows asks to confirm)
    - display PC:   copy nebula-local-ca.cer, then in an Administrator PowerShell:
                    Import-Certificate -FilePath .\nebula-local-ca.cer -CertStoreLocation Cert:\LocalMachine\Root
    - Android:      Settings > Security > Encryption & credentials > Install a certificate > CA certificate
                    > choose nebula-local-ca.cer
    - iPhone/iPad:  open nebula-local-ca.cer (AirDrop or mail) > Settings > Profile Downloaded > Install, then
                    Settings > General > About > Certificate Trust Settings > enable "NEBULA Exhibition Local CA"
  Never copy nebula-lan.pfx or the CA's private key to another device. frontend/certs/ is git-ignored.

.PARAMETER ExtraNames
  More names the laptop is reached by (for example a DNS name your router hands out).
.PARAMETER Passphrase
  Protects nebula-lan.pfx. Vite reads it from NEBULA_HTTPS_PASSPHRASE (default "nebula-lan").
.PARAMETER OutDir
  Where the files are written (default: frontend/certs).
.PARAMETER NewCA
  Create a new CA even if one exists (every device must then trust the new one).
#>
param(
  [string[]]$ExtraNames = @(),
  [string]$Passphrase = $(if ($env:NEBULA_HTTPS_PASSPHRASE) { $env:NEBULA_HTTPS_PASSPHRASE } else { 'nebula-lan' }),
  [string]$OutDir = (Join-Path (Split-Path -Parent $PSScriptRoot) 'certs'),
  [switch]$TrustHere,
  [switch]$NewCA
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $OutDir | Out-Null
$caSubject = 'CN=NEBULA Exhibition Local CA'
$leafSubject = 'CN=NEBULA Exhibition Laptop'

# ---- 1. the local CA (reused when it exists)
$ca = $null
if (-not $NewCA) {
  $ca = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq $caSubject -and $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date).AddDays(30) } |
    Sort-Object NotAfter -Descending | Select-Object -First 1
}
if ($ca) {
  Write-Host "Using the existing local CA ($($ca.Thumbprint), valid until $($ca.NotAfter.ToString('yyyy-MM-dd')))."
} else {
  $ca = New-SelfSignedCertificate -Subject $caSubject -FriendlyName 'NEBULA Exhibition Local CA' `
    -KeyUsage CertSign, CRLSign, DigitalSignature -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 `
    -KeyExportPolicy NonExportable -NotAfter (Get-Date).AddYears(5) -CertStoreLocation 'Cert:\CurrentUser\My' `
    -TextExtension @('2.5.29.19={critical}{text}ca=1&pathlength=0')
  Write-Host "Created the local CA ($($ca.Thumbprint)). Every device must trust nebula-local-ca.cer once."
}
$caCer = Join-Path $OutDir 'nebula-local-ca.cer'
Export-Certificate -Cert $ca -FilePath $caCer -Type CERT | Out-Null
$pem = "-----BEGIN CERTIFICATE-----`n" + [Convert]::ToBase64String($ca.RawData, 'InsertLineBreaks') + "`n-----END CERTIFICATE-----`n"
[IO.File]::WriteAllText((Join-Path $OutDir 'nebula-local-ca.pem'), $pem)

# ---- 2. the laptop's server certificate (always re-issued: names and current addresses)
$ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' } | Select-Object -ExpandProperty IPAddress)
$host1 = $env:COMPUTERNAME
$names = @('localhost', $host1, "$($host1.ToLower()).local") + $ExtraNames | Where-Object { $_ } | Select-Object -Unique
$san = (@($names | ForEach-Object { "DNS=$_" }) + @('IPAddress=127.0.0.1') + @($ips | ForEach-Object { "IPAddress=$_" })) -join '&'
$leaf = New-SelfSignedCertificate -Subject $leafSubject -FriendlyName 'NEBULA Exhibition Laptop (https)' -Signer $ca `
  -TextExtension @("2.5.29.17={text}$san", '2.5.29.37={text}1.3.6.1.5.5.7.3.1', '2.5.29.19={text}ca=0') `
  -KeyUsage DigitalSignature, KeyEncipherment -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 `
  -KeyExportPolicy Exportable -NotAfter (Get-Date).AddDays(397) -CertStoreLocation 'Cert:\CurrentUser\My'
$pfx = Join-Path $OutDir 'nebula-lan.pfx'
Export-PfxCertificate -Cert $leaf -FilePath $pfx -Password (ConvertTo-SecureString $Passphrase -AsPlainText -Force) | Out-Null
Export-Certificate -Cert $leaf -FilePath (Join-Path $OutDir 'nebula-lan.cer') -Type CERT | Out-Null
# older server certificates of this script are no longer needed (the CA stays)
Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq $leafSubject -and $_.Thumbprint -ne $leaf.Thumbprint } |
  ForEach-Object { Remove-Item -Path "Cert:\CurrentUser\My\$($_.Thumbprint)" -Confirm:$false }

if ($TrustHere) {
  Import-Certificate -FilePath $caCer -CertStoreLocation 'Cert:\CurrentUser\Root' | Out-Null
  Write-Host 'The local CA is trusted on this laptop (current user).'
}

Write-Host ''
Write-Host "Server certificate for: $($names -join ', '), 127.0.0.1, $($ips -join ', ')"
Write-Host "  $pfx  (Vite; keep on this laptop)"
Write-Host "  $caCer  (trust this once on every display PC and phone)"
Write-Host ''
Write-Host 'Restart the frontend (cd frontend; npm run dev). Then open, on each device:'
Write-Host "  https://$($host1):5173/display/phase-1 ... phase-6   (by name: survives network changes)"
foreach ($ip in $ips) { Write-Host "  https://$($ip):5173/display/phase-1 ... phase-6" }
Write-Host 'Check the setup any time with: powershell -ExecutionPolicy Bypass -File frontend\scripts\exhibition-network.ps1'
