<#
  Starts everything the laptop runs for the exhibition, each in its own window:
    1. the robot brain (show controller, port 8787)
    2. the app backend, connected to the robot brain (port 8000)
    3. the app screen server (port 5173)
  A part that is already running is left alone. Use Start-Laptop.bat to run it (double-click).

  -Install    also start it by itself when this laptop is switched on (Windows sign-in)
  -Uninstall  stop starting it by itself
  -DryRun     only show what it would do
  -SectorDecks  every phase, Phase 0 included, plays the visitor's sector deck (the default; kept for Start-Sector-Decks.bat)
  -Film         Phase 0 is the personalised film's Welcome + Phase 0 again, not the sector deck
#>
param(
  [switch]$Install,
  [switch]$Uninstall,
  [switch]$DryRun,
  [switch]$SectorDecks,
  [switch]$Film,
  [string]$Launcher = '',
  [string]$Python = ''
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Nebula laptop.lnk'

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }

if ($Uninstall) {
  if (Test-Path $shortcut) { Remove-Item $shortcut -Force; Say 'It will no longer start by itself.' Green }
  else { Say 'It was not set to start by itself.' }
  return
}
if ($Install) {
  if (-not $Launcher) { $Launcher = Join-Path $PSScriptRoot 'Start-Laptop.bat' }
  $sh = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
  $sh.TargetPath = $Launcher
  $sh.WorkingDirectory = $PSScriptRoot
  $sh.Save()
  Say 'Done: the laptop part will start by itself every time this laptop is switched on.' Green
}

function Test-Listening([int]$port) {
  [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

# --- checks ---------------------------------------------------------------------------------------------------------
$problems = @()
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { $problems += 'Node.js is not installed (https://nodejs.org).' }
if (-not $Python) {
  $Python = @('backend\.venv\Scripts\python.exe', 'backend\venv\Scripts\python.exe') |
    ForEach-Object { Join-Path $repo $_ } | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $Python) { $problems += 'The backend''s Python (backend\.venv) is missing: set it up as in docs\CONNECTIVITY_AND_NETWORKING.md.' }
if ($problems) {
  Say 'Cannot start:' Red
  $problems | ForEach-Object { Say "  - $_" Red }
  exit 1
}

# --- the three parts ------------------------------------------------------------------------------------------------
$parts = @(
  @{ Name = 'Robot brain'; Port = 8787; Dir = 'show-controller'
     Cmd = "& '$Python' show_controller.py" },
  @{ Name = 'App backend'; Port = 8000; Dir = 'backend'
     Cmd = "`$env:SECTOR_DECKS = '$(if ($Film) { '0' } else { '1' })'; `$env:TUNNEL_CONTROLLER_URL = 'ws://127.0.0.1:8787/tunnel/ws'; & '$Python' -m uvicorn app.main:app --host 0.0.0.0 --port 8000" },
  @{ Name = 'App screens'; Port = 5173; Dir = 'frontend'
     Cmd = "if (-not (Test-Path node_modules)) { npm.cmd ci }; npm.cmd run dev" }
)

foreach ($p in $parts) {
  if (Test-Listening $p.Port) {
    Say "$($p.Name): already running." Yellow
    if ($p.Port -eq 8000) {
      # a backend started by another script keeps its own mode: say so when it is not the one asked for
      try {
        $on = [bool](Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/v1/show/state' -TimeoutSec 5).decks.sector
        if ($on -eq [bool]$Film) {
          $was = if ($on) { 'sector decks for every phase' } else { 'the film for Welcome + Phase 0' }
          Say "  It is running with $was. To change that: Stop-All.bat, then start again with the script you want." Red
        }
      } catch { Say '  (could not ask the backend which mode it runs in)' Yellow }
    }
    continue
  }
  $title = "Nebula - $($p.Name) (keep this window open)"
  $command = "`$Host.UI.RawUI.WindowTitle = '$title'; $($p.Cmd)"
  if ($DryRun) { Say "$($p.Name): would run in $($p.Dir): $($p.Cmd)" Cyan; continue }
  Start-Process powershell.exe -WorkingDirectory (Join-Path $repo $p.Dir) `
    -ArgumentList '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $command
  Say "$($p.Name): starting..." Green
}
if ($DryRun) { return }
if ($Film) { Say 'Mode: film - Phase 0 is the personalised film; Phases 1-6 the sector decks.' Cyan } else { Say 'Mode: sector decks - Phases 0-6 all play the visitor''s sector deck.' Cyan }

# --- wait until the screens can connect, then show the addresses ----------------------------------------------------
Say ''
Say 'Waiting for everything to be ready...'
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline -and -not ((Test-Listening 8787) -and (Test-Listening 8000) -and (Test-Listening 5173))) {
  Start-Sleep -Seconds 1
}
foreach ($p in $parts) {
  if (Test-Listening $p.Port) { Say "  OK   $($p.Name)" Green } else { Say "  NOT READY   $($p.Name): look at its window" Red }
}

$scheme = if (Test-Path (Join-Path $repo 'frontend\certs\nebula-lan.pfx')) { 'https' } else { 'http' }
$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | ForEach-Object IPAddress
Say ''
Say "This laptop's name: $env:COMPUTERNAME   addresses: $($ips -join ', ')" White
Say "Robot status and IP settings:  $($scheme)://$($env:COMPUTERNAME):5173/tunnel/" White
Say "Staff phones:                  $($scheme)://<address above>:5173/employee" White
Say ''
Say 'You can close this window. Keep the three Nebula windows open.'
