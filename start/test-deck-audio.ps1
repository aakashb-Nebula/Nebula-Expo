<#
  Plays the phase decks in a loop with their narration, to test the sound (frontend/public/phase-decks/audio-test.html).
  Does not touch the show, the visitors or the robots. Use Test-Deck-Audio.bat to run it (double-click).

  -Sector   one sector only (agri, education, it-saas, healthcare, hospitality, logistics, manufacturing, marketing, agencies)
  -Phase    one phase only (1-6)
  -Monitor  which monitor, counted left to right from 1 (default: the main display)
  -Window   a normal window instead of full screen
  Close it with Alt+F4.
#>
param(
  [string]$Sector = '',
  [int]$Phase = 0,
  [int]$Monitor = 0,
  [switch]$Window,
  [string]$Laptop = 'localhost',
  [int]$Port = 5173
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$scheme = if (Test-Path (Join-Path $repo 'frontend\certs\nebula-lan.pfx')) { 'https' } else { 'http' }

$chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $chrome) { Write-Host 'Google Chrome is not installed on this PC.' -ForegroundColor Red; exit 1 }

$c = New-Object System.Net.Sockets.TcpClient
try { $up = $c.ConnectAsync($Laptop, $Port).Wait(2000) -and $c.Connected } catch { $up = $false } finally { $c.Close() }
if (-not $up) { Write-Host "The app is not running on $($Laptop):$Port - start it with Start-Laptop.bat first." -ForegroundColor Red; exit 1 }

Add-Type -AssemblyName System.Windows.Forms
$all = @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y })
$screen = if ($Monitor -ge 1 -and $Monitor -le $all.Count) { $all[$Monitor - 1] } else { [System.Windows.Forms.Screen]::PrimaryScreen }
if ($Monitor -gt $all.Count) { Write-Host "There are only $($all.Count) monitors; using the main display." -ForegroundColor Yellow }

$q = @()
if ($Sector) { $q += "sector=$Sector" }
if ($Phase) { $q += "phase=$Phase" }
$url = "$($scheme)://$($Laptop):$Port/phase-decks/audio-test.html" + $(if ($q) { '?' + ($q -join '&') } else { '' })
$b = $screen.Bounds
$profileDir = Join-Path $env:LOCALAPPDATA 'NebulaDeckAudioTest'
$chromeArgs = @(
  "--user-data-dir=`"$profileDir`"",
  "--window-position=$($b.X + 40),$($b.Y + 40)",
  '--autoplay-policy=no-user-gesture-required',
  '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble',
  '--disable-background-media-suspend', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'
)
if (-not $Window) { $chromeArgs += '--kiosk' } else { $chromeArgs += '--window-size=1280,760' }
$chromeArgs += "--app=$url"
Write-Host "Playing the decks in a loop on $($screen.DeviceName): $url" -ForegroundColor Green
Write-Host 'Space pause / play, N next deck, P previous deck. Alt+F4 closes it.'
Start-Process $chrome -ArgumentList $chromeArgs
