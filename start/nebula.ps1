<#
  The whole exhibition on this PC, started and stopped from one place. Run it with Nebula.bat (double-click: a menu,
  or "Nebula.bat start" / "Nebula.bat stop").

  start   a clean start (anything still running is stopped first, robots released), then:
            1. the robot brain in the visitor flow (show-controller\settings.json "showMode": "visitor")
            2. the robot brain (port 8787), the app backend (8000) and the app screens (5173), each in its own window
            3. the phone controller (the staff phone page /employee: "Start phone server" in the robot panel)
            4. the six robot monitors, full screen, left to right: steady (M1), Phases 1-5 (M2-M6)
            5. every panel, in one Chrome window on the main display: robot brain, sequence, audio, robot panel,
               signal panel, admin app, staff phone page
  stop    the safe way: the robot brain switches off every signal it switched on in the robots, then everything stops
          and every window this file opened (and Phase Zero's) closes
  phase0  only used by Start-Phase-Zero.bat: the visitor app (http(s)://localhost:5173/, company name entry) full
          screen on one monitor. Phase Zero is not part of "start"
  install / uninstall   start the exhibition by itself at Windows sign-in, or no longer

  -Film     Phase 0 is the personalised film's Welcome + Phase 0 (default: every phase plays the visitor's sector deck)
  -DryRun   only show what it would do
  -Monitor  phase0 only: "main" (the Windows main display) or a monitor number, 1 = leftmost
#>
param(
  [ValidateSet('start', 'stop', 'phase0', 'install', 'uninstall')][string]$Action = 'start',
  [switch]$Film,
  [switch]$DryRun,
  [string]$Monitor = 'main',
  [string]$Launcher = ''
)
$ErrorActionPreference = 'Stop'

# ---- what this PC shows ---------------------------------------------------------------------------------------------
# The robot monitors, left monitor first (Settings > System > Display decides which is "left"). If two come up swapped,
# swap them here. "steady" = M1's screen (ball game / letters), 1-5 = Phases 1-5 on M2-M6.
$RobotScreens = @('steady', '1', '2', '3', '4', '5')
# The main display (this PC's own screen) is kept for the panels; $true also puts robot monitors on it.
$UseMainDisplay = $false
# The panels, opened together in one Chrome window ({app} = this PC's app address, {brain} = the robot brain's)
$Panels = @('{brain}/', '{app}/sequence', '{app}/audio', '{app}/robots', '{app}/tunnel/signals', '{app}/controller', '{app}/employee')
# TV 2 (Phase 6) runs on its own PC: Start-TV-2.bat there. Phase Zero (the company name, small TV): Start-Phase-Zero.bat.

$repo = Split-Path $PSScriptRoot -Parent
$settingsPath = Join-Path $repo 'show-controller\settings.json'
$appPort = 5173
$backendPort = 8000
$scheme = if (Test-Path (Join-Path $repo 'frontend\certs\nebula-lan.pfx')) { 'https' } else { 'http' }
$app = "$($scheme)://localhost:$appPort"
$windowsRoot = Join-Path $env:LOCALAPPDATA 'NebulaScreens'       # one Chrome profile per screen window
$shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Nebula exhibition.lnk'

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Test-Listening([int]$port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Read-Settings { Get-Content -Raw $settingsPath | ConvertFrom-Json }
function Brain-Port { $s = Read-Settings; if ($s.port) { [int]$s.port } else { 8787 } }

function Find-Chrome {
  @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}

function Get-Monitors {
  Add-Type -AssemblyName System.Windows.Forms
  @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y })
}

# one full-screen Chrome window on a monitor, in its own profile (so each window keeps its own sound device)
function Open-Kiosk($chrome, [string]$name, [string]$url, $bounds) {
  $chromeArgs = @(
    "--user-data-dir=`"$(Join-Path $windowsRoot $name)`"",
    '--kiosk',
    "--window-position=$($bounds.X + 40),$($bounds.Y + 40)",
    '--autoplay-policy=no-user-gesture-required',
    # speaker names (audio routing) and the visitor app's camera / microphone: granted without a dialog
    '--use-fake-ui-for-media-stream',
    '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble', '--noerrdialogs',
    '--disable-infobars', '--disable-features=Translate',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    $url
  )
  Start-Process -FilePath $chrome -ArgumentList $chromeArgs
}

function Close-Windows([string]$only = '') {
  # every Chrome window this file opened (and the ones the earlier start scripts opened), or only one of them
  $roots = @($windowsRoot, (Join-Path $env:LOCALAPPDATA 'NebulaTunnel'), (Join-Path $env:LOCALAPPDATA 'NebulaPhaseScreens'))
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $c = $_.CommandLine; $c -and @($roots | Where-Object { $c.Contains($(if ($only) { Join-Path $_ $only } else { $_ })) }).Count } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Wait-For([int[]]$ports, [int]$minutes = 3) {
  $deadline = (Get-Date).AddMinutes($minutes)
  while ((Get-Date) -lt $deadline -and @($ports | Where-Object { -not (Test-Listening $_) }).Count) { Start-Sleep -Seconds 1 }
  @($ports | Where-Object { -not (Test-Listening $_) }).Count -eq 0
}

# ================================================================================================== stop
function Stop-All {
  $port = Brain-Port
  if ($DryRun) { Say "would release the robots (robot brain :$port), stop ports $port / $backendPort / $appPort and close the screens" Cyan; return }
  if (Test-Listening $port) {
    Say 'Robot brain: releasing the robots (every signal it switched on goes off)...'
    try {
      Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$port/api/panel/shutdown" -Headers @{ 'x-tunnel-pin' = [string](Read-Settings).panelPin } `
        -ContentType 'application/json' -Body '{}' -TimeoutSec 5 | Out-Null
    } catch { Say "  stop command failed: $($_.Exception.Message)" Yellow }
    $t = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $t -and (Test-Listening $port)) { Start-Sleep -Milliseconds 300 }
    if (Test-Listening $port) { Say '  the robot brain did not stop by itself: closing it (check the robots'' signals!)' Red }
    else { Say '  robots released, robot brain stopped' Green }
  }
  foreach ($p in @($port, $backendPort, $appPort)) {
    (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue).OwningProcess | Select-Object -Unique |
      ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
  }
  Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'show_controller.py|uvicorn app.main' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-Process powershell -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like 'Nebula - *' } |
    ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  Close-Windows
  Say 'All stopped.' Green
}

# ================================================================================================== start
function Start-All {
  $problems = @()
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { $problems += 'Node.js is not installed (https://nodejs.org).' }
  $python = @('backend\.venv\Scripts\python.exe', 'backend\venv\Scripts\python.exe') |
    ForEach-Object { Join-Path $repo $_ } | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $python) { $problems += 'The backend''s Python (backend\.venv) is missing: set it up as in docs\CONNECTIVITY_AND_NETWORKING.md.' }
  $chrome = Find-Chrome
  if (-not $chrome) { $problems += 'Google Chrome is not installed.' }
  if ($problems) {
    Say $(if ($DryRun) { 'Would not start (dry run goes on):' } else { 'Cannot start:' }) Red
    $problems | ForEach-Object { Say "  - $_" Red }
    if (-not $DryRun) { exit 1 }
  }

  Say '=== 1. Stopping anything still running ===' White
  Stop-All

  Say '=== 2. Robot brain: visitor flow ===' White
  $raw = [IO.File]::ReadAllText($settingsPath)
  $new = [regex]::Replace($raw, '"showMode"\s*:\s*"[a-z]*"', '"showMode": "visitor"')
  if ($new -notmatch '"showMode"') { Say 'settings.json has no showMode line: set it in the robot panel' Red }
  elseif ($new -ne $raw) {
    if ($DryRun) { Say 'would set showMode to visitor' Cyan } else { [IO.File]::WriteAllText($settingsPath, $new, (New-Object Text.UTF8Encoding $false)); Say 'showMode set to visitor' Green }
  } else { Say 'showMode is visitor' Green }

  Say '=== 3. Robot brain, app backend, app screens ===' White
  $brainPort = Brain-Port
  $decks = if ($Film) { '0' } else { '1' }
  $parts = @(
    @{ Name = 'Robot brain'; Port = $brainPort; Dir = 'show-controller'; Cmd = "& '$python' show_controller.py" },
    @{ Name = 'App backend'; Port = $backendPort; Dir = 'backend'
       Cmd = "`$env:SECTOR_DECKS = '$decks'; `$env:TUNNEL_CONTROLLER_URL = 'ws://127.0.0.1:$brainPort/tunnel/ws'; & '$python' -m uvicorn app.main:app --host 0.0.0.0 --port $backendPort" },
    @{ Name = 'App screens'; Port = $appPort; Dir = 'frontend'; Cmd = 'if (-not (Test-Path node_modules)) { npm.cmd ci }; npm.cmd run dev' }
  )
  foreach ($p in $parts) {
    if ($DryRun) { Say "$($p.Name): would run in $($p.Dir): $($p.Cmd)" Cyan; continue }
    $command = "`$Host.UI.RawUI.WindowTitle = 'Nebula - $($p.Name) (keep this window open)'; $($p.Cmd)"
    Start-Process powershell.exe -WorkingDirectory (Join-Path $repo $p.Dir) -WindowStyle Minimized `
      -ArgumentList '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $command
    Say "$($p.Name): starting..." Green
  }
  if (-not $DryRun) {
    Say 'Waiting for everything to be ready...'
    Wait-For @($brainPort, $backendPort, $appPort) | Out-Null
    foreach ($p in $parts) {
      if (Test-Listening $p.Port) { Say "  OK   $($p.Name)" Green } else { Say "  NOT READY   $($p.Name): look at its window" Red }
    }
  }

  Say '=== 4. Phone controller ===' White
  if ($DryRun) { Say 'would switch on the staff phone page (robot panel: Start phone server)' Cyan }
  elseif (Test-Listening $brainPort) {
    try {
      $pin = [string](Read-Settings).panelPin          # made by the robot brain the first time it runs
      Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$brainPort/api/panel/phones" -Headers @{ 'x-tunnel-pin' = $pin } `
        -ContentType 'application/json' -Body '{"on":true}' -TimeoutSec 5 | Out-Null
      Say "Phone controller on: phones open $($scheme)://<this PC's address>:$appPort/employee" Green
    } catch { Say "Phone controller could not be switched on ($($_.Exception.Message)): robot panel > Phones > Start phone server" Red }
  } else { Say 'Phone controller: the robot brain is not running' Red }

  Say '=== 5. Robot monitors ===' White
  $all = Get-Monitors
  $screens = @($all | Where-Object { $UseMainDisplay -or -not $_.Primary })
  Say "Monitors found: $($all.Count) ($($screens.Count) for the robot monitors)"
  if ($screens.Count -lt $RobotScreens.Count) {
    Say "Only $($screens.Count) monitor(s) for $($RobotScreens.Count) robot screens: check the cables and 'Extend these displays'." Red
  }
  for ($i = 0; $i -lt $RobotScreens.Count; $i++) {
    $page = if ($RobotScreens[$i] -eq 'steady') { 'steady' } else { "phase-$([int]$RobotScreens[$i])" }
    if ($i -ge $screens.Count) { Say "  $($page): no monitor left for it - not opened." Red; continue }
    $b = $screens[$i].Bounds
    if ($DryRun) { Say "  $($screens[$i].DeviceName) (x=$($b.X)): $app/display/$page" Cyan; continue }
    Open-Kiosk $chrome $page "$app/display/$page" $b
    Say "  $($screens[$i].DeviceName): $page" Green
    Start-Sleep -Seconds 2
  }

  Say '=== 6. Panels ===' White
  $urls = @($Panels | ForEach-Object { $_.Replace('{app}', $app).Replace('{brain}', "http://localhost:$brainPort") })
  if ($DryRun) { $urls | ForEach-Object { Say "  $_" Cyan } }
  else { Start-Process $chrome -ArgumentList (@('--new-window') + $urls); Say "  $($urls.Count) panels opened" Green }

  if (-not $DryRun) {
    Say ''
    Say "Started. Phase Zero (company name, small TV): Start-Phase-Zero.bat.  Stop everything: Nebula.bat stop" White
    Say "Robot panel PIN: $([string](Read-Settings).panelPin)" White
  }
}

# ================================================================================================== Phase Zero
function Start-PhaseZero {
  $chrome = Find-Chrome
  if (-not $chrome) { Say 'Google Chrome is not installed.' Red; exit 1 }
  $all = Get-Monitors
  $target = if ($Monitor -eq 'main') { $all | Where-Object { $_.Primary } | Select-Object -First 1 }
            elseif ($Monitor -match '^\d+$' -and [int]$Monitor -ge 1 -and [int]$Monitor -le $all.Count) { $all[[int]$Monitor - 1] }
  Say 'Monitors, left to right:'
  for ($i = 0; $i -lt $all.Count; $i++) {
    $s = $all[$i]
    Say ("  {0}. {1}  {2}x{3}{4}" -f ($i + 1), $s.DeviceName, $s.Bounds.Width, $s.Bounds.Height, $(if ($s.Primary) { '  (main display)' } else { '' }))
  }
  if (-not $target) { Say "No monitor '$Monitor': set MONITOR in Start-Phase-Zero.bat to main or 1-$($all.Count)." Red; exit 1 }
  $url = "$app/"
  if ($DryRun) { Say "Phase Zero: $url on $($target.DeviceName)" Cyan; return }
  $since = Get-Date
  while (-not (Test-Listening $appPort)) {
    Say "Waiting for the app on port $appPort ... $([int]((Get-Date) - $since).TotalSeconds) s (start it with Nebula.bat)" Yellow
    Start-Sleep -Seconds 3
  }
  Close-Windows 'phase-zero'
  Start-Sleep -Seconds 1
  Open-Kiosk $chrome 'phase-zero' $url $target.Bounds
  Say "Phase Zero open on $($target.DeviceName): $url  (Alt+F4 closes it)" Green
}

switch ($Action) {
  'stop' { Stop-All }
  'phase0' { Start-PhaseZero }
  'install' {
    if (-not $Launcher) { $Launcher = Join-Path $PSScriptRoot 'Nebula.bat' }
    $sh = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
    $sh.TargetPath = $Launcher
    $sh.Arguments = 'start'
    $sh.WorkingDirectory = $PSScriptRoot
    $sh.Save()
    Say 'Done: the exhibition will start by itself every time Windows signs in.' Green
  }
  'uninstall' {
    if (Test-Path $shortcut) { Remove-Item $shortcut -Force; Say 'It will no longer start by itself.' Green }
    else { Say 'It was not set to start by itself.' }
  }
  default { Start-All }
}
