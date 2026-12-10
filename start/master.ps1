<#
  THE MASTER START: five robots, five monitors, Phase Zero on a separate TV. Run it with Master.bat (double-click: a
  menu, or "Master.bat start" / "Master.bat stop"). Nebula.bat and Start-Phase-Zero.bat are not used and not changed.

  What it sets up

      Robot 1 (192.168.0.2)   monitor 1   Phase 1
      Robot 2 (192.168.0.3)   monitor 2   Phase 2
      Robot 3 (192.168.0.4)   monitor 3   Phase 3
      Robot 4 (192.168.0.5)   monitor 4   Phase 4
      Robot 5 (192.168.0.6)   monitor 5   Phase 5
      Phase Zero              a TV / PC that is NOT plugged into this PC: it opens http://<this PC's address>:5173/
                              (the address is printed at the end of Start). Phase 6 and the contact form follow on it.

  There is no "steady" robot M1 any more: it is not connected, not sent anything and has no screen. (Inside the
  program the five robots keep their names M2-M6 and their addresses; only the numbering you see is 1-5.)

  How one visitor runs (the robot brain's "master" flow, show-controller\show_controller.py MasterShow)

      Phase Zero ends on the TV
        -> Robot 1: Cabin call (IO 1) ON              the only signal switched on
        -> Robot 1 switches Start video (IO 6) ON     its monitor is down in the cabin
        -> ONLY NOW the Phase 1 slide deck appears on monitor 1 and plays
        -> deck over: Cabin call OFF, Robot 1 goes back up (Steady, IO 33)
        -> at the same moment Robot 2 gets Cabin call for Phase 2 ... and so on to Phase 5
      A monitor that is up (or moving) shows the Nebula KnowLab logo and the EFFICA logo in turn. No dance signal is
      switched on (Master.bat start -Dance keeps the dances of Nebula.bat instead).

  start   a clean start (anything still running is stopped first, robots released), then:
            1. the robot brain in the master flow (show-controller\settings.json "showMode": "master")
            2. the robot brain (8787), the app backend (8000) and the app screens (5173), each in its own window
            3. the phone controller (staff phone page /employee)
            4. the five robot monitors, full screen, left to right: Phase 1-5
            5. the panels, in one Chrome window on the main display
            6. Phase Zero: the address for the TV (and, with -Phase0Here, also a window on this PC)
  stop    the safe way: the robot brain switches off every signal it switched on, then everything stops and every
          window closes
  status  what is running, what each robot is doing
  firewall   allow the TV to reach this PC (ports 5173 and 8000); asks for Administrator once

  -DryRun          only show what it would do
  -Film            Phase 0 is the personalised film instead of the sector deck
  -Dance           robots that are up dance (Nebula / EFFICA) instead of waiting at Steady
  -LogoSeconds n   how long each logo stays before the other one (default 8)
  -Phase0Here      also open Phase Zero on this PC's main display (for testing without the TV)
  -Tv <address>    only this device may run the Phase Zero page (default: any device on the private network)
  -NoPanels        do not open the panels window
#>
param(
  [ValidateSet('start', 'stop', 'status', 'firewall')][string]$Action = 'start',
  [switch]$DryRun,
  [switch]$Film,
  [switch]$Dance,
  [double]$LogoSeconds = 8,
  [switch]$Phase0Here,
  [string]$Tv = 'lan',
  [switch]$NoPanels
)
$ErrorActionPreference = 'Stop'

# ---- what this PC shows ---------------------------------------------------------------------------------------------
# The five robot monitors, left monitor first (Settings > System > Display decides which is "left"): the phase each
# one shows. If two come up swapped, swap them here.
$RobotScreens = @('1', '2', '3', '4', '5')
# The main display is kept for the panels when there are enough other monitors. With exactly five monitors in all
# (no separate operator screen) the main display is used as a robot monitor too. $true: always use it.
$UseMainDisplay = $false
# The panels, opened together in one Chrome window ({app} = this PC's app address, {brain} = the robot brain's)
$Panels = @('{app}/tunnel/signals', '{app}/robots', '{app}/controller', '{app}/audio', '{app}/employee', '{brain}/')

$repo = Split-Path $PSScriptRoot -Parent
$settingsPath = Join-Path $repo 'show-controller\settings.json'
$appPort = 5173
$backendPort = 8000
$scheme = if (Test-Path (Join-Path $repo 'frontend\certs\nebula-lan.pfx')) { 'https' } else { 'http' }
$app = "$($scheme)://localhost:$appPort"
$windowsRoot = Join-Path $env:LOCALAPPDATA 'NebulaScreens'       # one Chrome profile per screen window (as Nebula.bat)

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Test-Listening([int]$port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Read-Settings { Get-Content -Raw $settingsPath | ConvertFrom-Json }
function Brain-Port { $s = Read-Settings; if ($s.port) { [int]$s.port } else { 8787 } }

# the five robots of the master flow, in phase order: settings.json "sequence.robots" (M2..M6)
function Get-Robots {
  $s = Read-Settings
  $ids = @($s.sequence.robots)
  if (-not $ids.Count) { $ids = @('M2', 'M3', 'M4', 'M5', 'M6') }
  $n = 0
  foreach ($id in $ids) {
    $n++
    $r = $s.robots.$id
    [pscustomobject]@{ Number = $n; Id = $id; Ip = $r.ip; Port = $r.port; Phase = $n }
  }
}

function Find-Chrome {
  @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}

function Get-Monitors {
  Add-Type -AssemblyName System.Windows.Forms
  @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y })
}

# this PC's addresses on the network (what the TV types)
function Get-LanAddresses {
  @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.AddressState -eq 'Preferred' } |
    ForEach-Object { [pscustomobject]@{ Address = $_.IPAddress; Adapter = $_.InterfaceAlias } })
}

# can another device reach this port? (an inbound allow rule for the port, or for node / python as a program)
function Test-Firewall([int]$port) {
  try {
    $byPort = @(Get-NetFirewallPortFilter -Protocol TCP -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq "$port" } |
      Get-NetFirewallRule -ErrorAction SilentlyContinue |
      Where-Object { $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' -and $_.Action -eq 'Allow' })
    if ($byPort.Count) { return $true }
    $exe = if ($port -eq $appPort) { 'node\.exe' } else { 'python\d*\.exe' }
    $byProgram = @(Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue | Where-Object { $_.Program -match $exe } |
      ForEach-Object { $_ | Get-NetFirewallRule -ErrorAction SilentlyContinue } |
      Where-Object { $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' -and $_.Action -eq 'Allow' })
    return [bool]$byProgram.Count
  } catch { return $false }
}

# one full-screen Chrome window on a monitor, in its own profile (so each window keeps its own sound device)
function Open-Kiosk($chrome, [string]$name, [string]$url, $bounds) {
  $chromeArgs = @(
    "--user-data-dir=`"$(Join-Path $windowsRoot $name)`"",
    '--kiosk',
    "--window-position=$($bounds.X + 40),$($bounds.Y + 40)",
    '--autoplay-policy=no-user-gesture-required',
    '--use-fake-ui-for-media-stream',
    '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble', '--noerrdialogs',
    '--disable-infobars', '--disable-features=Translate',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    $url
  )
  Start-Process -FilePath $chrome -ArgumentList $chromeArgs
}

function Close-Windows {
  # every Chrome window this file (or Nebula.bat / Start-Phase-Zero.bat) opened
  $roots = @($windowsRoot, (Join-Path $env:LOCALAPPDATA 'NebulaTunnel'), (Join-Path $env:LOCALAPPDATA 'NebulaPhaseScreens'))
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $c = $_.CommandLine; $c -and @($roots | Where-Object { $c.Contains($_) }).Count } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Wait-For([int[]]$ports, [int]$minutes = 3) {
  $deadline = (Get-Date).AddMinutes($minutes)
  while ((Get-Date) -lt $deadline -and @($ports | Where-Object { -not (Test-Listening $_) }).Count) { Start-Sleep -Seconds 1 }
  @($ports | Where-Object { -not (Test-Listening $_) }).Count -eq 0
}

function Get-BrainState([int]$port) {
  $pin = [string](Read-Settings).panelPin
  Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/panel/state" -Headers @{ 'x-tunnel-pin' = $pin } -TimeoutSec 5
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
  if (-not $python) { $problems += 'The backend''s Python (backend\.venv) is missing: set it up as in docs\SINGLE_PC_DEPLOYMENT.md.' }
  $chrome = Find-Chrome
  if (-not $chrome) { $problems += 'Google Chrome is not installed.' }
  if ($LogoSeconds -lt 2 -or $LogoSeconds -gt 600) { $problems += '-LogoSeconds must be 2 to 600.' }
  if ($problems) {
    Say $(if ($DryRun) { 'Would not start (dry run goes on):' } else { 'Cannot start:' }) Red
    $problems | ForEach-Object { Say "  - $_" Red }
    if (-not $DryRun) { exit 1 }
  }

  Say '=== 1. Stopping anything still running ===' White
  Stop-All

  Say '=== 2. Robot brain: master flow (five robots, Cabin call only) ===' White
  $raw = [IO.File]::ReadAllText($settingsPath)
  $new = [regex]::Replace($raw, '"showMode"\s*:\s*"[a-z]*"', '"showMode": "master"')
  if ($new -notmatch '"showMode"') { Say 'settings.json has no showMode line: it cannot be set to master' Red; if (-not $DryRun) { exit 1 } }
  elseif ($new -ne $raw) {
    if ($DryRun) { Say 'would set showMode to master' Cyan } else { [IO.File]::WriteAllText($settingsPath, $new, (New-Object Text.UTF8Encoding $false)); Say 'showMode set to master' Green }
  } else { Say 'showMode is master' Green }
  $robots = @(Get-Robots)
  foreach ($r in $robots) { Say ("  Robot {0}  {1,-15} monitor {0}  Phase {2}   (inside the program: {3})" -f $r.Number, $r.Ip, $r.Phase, $r.Id) }
  if ($robots.Count -ne $RobotScreens.Count) { Say "settings.json sequence.robots has $($robots.Count) robots, this file expects $($RobotScreens.Count)." Red }
  $idle = if ($Dance) { 'dance' } else { 'logo' }
  Say $(if ($Dance) { '  A robot that is up: dances (Nebula / EFFICA), the dance''s logo on its monitor' }
        else { "  A robot that is up: waits at Steady, its monitor shows the Nebula and EFFICA logos in turn ($LogoSeconds s each)" })

  Say '=== 3. Robot brain, app backend, app screens ===' White
  $brainPort = Brain-Port
  $decks = if ($Film) { '0' } else { '1' }
  $parts = @(
    @{ Name = 'Robot brain'; Port = $brainPort; Dir = 'show-controller'
       Cmd = "`$env:NEBULA_MASTER_IDLE = '$idle'; `$env:NEBULA_MASTER_LOGO_SECONDS = '$LogoSeconds'; & '$python' show_controller.py" },
    @{ Name = 'App backend'; Port = $backendPort; Dir = 'backend'
       Cmd = "`$env:SECTOR_DECKS = '$decks'; `$env:PHASE0_REMOTE = '$Tv'; `$env:TUNNEL_CONTROLLER_URL = 'ws://127.0.0.1:$brainPort/tunnel/ws'; & '$python' -m uvicorn app.main:app --host 0.0.0.0 --port $backendPort" },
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

  Say '=== 5. Robot monitors (Phase 1-5) ===' White
  $all = Get-Monitors
  $others = @($all | Where-Object { -not $_.Primary })
  # enough monitors besides the main display: it stays free for the panels. Exactly five in all: every monitor is used
  $useMain = $UseMainDisplay -or ($others.Count -lt $RobotScreens.Count -and $all.Count -ge $RobotScreens.Count)
  $screens = if ($useMain) { $all } else { $others }
  Say "Monitors found: $($all.Count) ($($screens.Count) for the robot monitors$(if ($useMain) { ', the main display included' }))"
  if ($screens.Count -lt $RobotScreens.Count) {
    Say "Only $($screens.Count) monitor(s) for $($RobotScreens.Count) robot screens: check the cables and 'Extend these displays'." Red
    Say "  A robot only takes part while its screen is open: the phases without a monitor will not play." Red
  }
  for ($i = 0; $i -lt $RobotScreens.Count; $i++) {
    $page = "phase-$([int]$RobotScreens[$i])"
    if ($i -ge $screens.Count) { Say "  $($page): no monitor left for it - not opened." Red; continue }
    $b = $screens[$i].Bounds
    if ($DryRun) { Say "  monitor $($i + 1)  $($screens[$i].DeviceName) (x=$($b.X)): $app/display/$page" Cyan; continue }
    Open-Kiosk $chrome $page "$app/display/$page" $b
    Say "  monitor $($i + 1)  $($screens[$i].DeviceName): Phase $([int]$RobotScreens[$i])" Green
    Start-Sleep -Seconds 2
  }

  Say '=== 6. Panels ===' White
  $urls = @($Panels | ForEach-Object { $_.Replace('{app}', $app).Replace('{brain}', "http://localhost:$brainPort") })
  if ($NoPanels) { Say '  not opened (-NoPanels)' }
  elseif ($useMain -and -not $DryRun) {
    # every monitor shows a phase: the panels would cover one. They open minimised; bring them up with Alt+Tab
    Start-Process $chrome -ArgumentList (@('--new-window', '--start-minimized') + $urls) -WindowStyle Minimized
    Say "  $($urls.Count) panels opened minimised (every monitor shows a phase; Alt+Tab brings them up)" Green
  }
  elseif ($DryRun) { $urls | ForEach-Object { Say "  $_" Cyan } }
  else { Start-Process $chrome -ArgumentList (@('--new-window') + $urls); Say "  $($urls.Count) panels opened" Green }

  Say '=== 7. Phase Zero (the separate TV) ===' White
  $lan = @(Get-LanAddresses)
  if (-not $lan.Count) { Say '  This PC has no network address: plug in the network the TV is on.' Red }
  foreach ($a in $lan) { Say ("  On the TV, open:   {0}://{1}:{2}/      ({3})" -f $scheme, $a.Address, $appPort, $a.Adapter) White }
  Say "  Who may run it: $(if ($Tv -eq 'lan') { 'any device on this private network' } else { "only $Tv" })"
  $closed = @(@($appPort, $backendPort) | Where-Object { -not (Test-Firewall $_) })
  if ($closed.Count) {
    Say "  Windows Firewall has no rule for port $($closed -join ' and '): the TV cannot reach this PC yet." Red
    Say '  Run once:  Master.bat firewall   (it asks for Administrator and adds the two rules)' Red
  } else { Say "  Windows Firewall: ports $appPort and $backendPort are open for other devices" Green }
  if ($Phase0Here) {
    $main = $all | Where-Object { $_.Primary } | Select-Object -First 1
    if ($DryRun) { Say "  would also open Phase Zero on this PC: $app/" Cyan }
    else { Open-Kiosk $chrome 'phase-zero' "$app/" $main.Bounds; Say "  Phase Zero also open on this PC ($($main.DeviceName)); Alt+F4 closes it" Green }
  }

  if (-not $DryRun) {
    Say ''
    Say 'Started. Stop everything: Master.bat stop     What is running: Master.bat status' White
    Say "Robot panel PIN: $([string](Read-Settings).panelPin)" White
  }
}

# ================================================================================================== status
function Show-Status {
  $brainPort = Brain-Port
  foreach ($p in @(@{ N = 'Robot brain'; P = $brainPort }, @{ N = 'App backend'; P = $backendPort }, @{ N = 'App screens'; P = $appPort })) {
    if (Test-Listening $p.P) { Say ("  running   {0} (port {1})" -f $p.N, $p.P) Green } else { Say ("  STOPPED   {0} (port {1})" -f $p.N, $p.P) Red }
  }
  if (-not (Test-Listening $brainPort)) { return }
  try { $st = Get-BrainState $brainPort } catch { Say "  the robot brain does not answer: $($_.Exception.Message)" Red; return }
  Say "  Show mode: $($st.showMode)$(if ($st.showMode -ne 'master') { '   (not the master flow: start it with Master.bat start)' })"
  $cards = @($st.status.sequence.robots)
  foreach ($r in @(Get-Robots)) {
    $c = $cards | Where-Object { $_.id -eq $r.Id } | Select-Object -First 1
    if (-not $c) { Say ("  Robot {0} ({1}): not in the show" -f $r.Number, $r.Ip) Yellow; continue }
    $color = if ($c.mode -eq 'out') { 'Red' } elseif ($c.mode -eq 'video') { 'Cyan' } else { 'Green' }
    $why = if ($c.why) { "  [" + $c.why + "]" } else { '' }
    Say ("  Robot {0} ({1})  Phase {2}  screen windows: {3}  {4}{5}" -f $r.Number, $r.Ip, $r.Phase, $c.screens, $c.operationText, $why) $color
  }
  foreach ($a in @(Get-LanAddresses)) { Say ("  Phase Zero on the TV:  {0}://{1}:{2}/" -f $scheme, $a.Address, $appPort) }
}

# ================================================================================================== firewall
function Open-Firewall {
  $me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
  if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    if ($DryRun) { Say 'would ask for Administrator and add inbound rules for TCP 5173 and 8000 (Private networks)' Cyan; return }
    Say 'Asking for Administrator...'
    Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Action', 'firewall'
    return
  }
  foreach ($p in @($appPort, $backendPort)) {
    if (Test-Firewall $p) { Say "  TCP $p is already allowed" Green; continue }
    New-NetFirewallRule -DisplayName "NEBULA exhibition TCP $p" -Direction Inbound -Protocol TCP -LocalPort $p -Action Allow -Profile Private | Out-Null
    Say "  TCP $p allowed (Private networks)" Green
  }
  Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.NetworkCategory -eq 'Public' } |
    ForEach-Object { Say "  $($_.InterfaceAlias) is a Public network: set it to Private (Settings > Network) or the rules do not apply" Yellow }
  Start-Sleep -Seconds 4
}

switch ($Action) {
  'stop' { Stop-All }
  'status' { Show-Status }
  'firewall' { Open-Firewall }
  default { Start-All }
}
