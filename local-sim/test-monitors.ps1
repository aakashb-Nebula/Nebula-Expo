<#
  LOCAL TEST ONLY: what the monitors show, with NO robots. Run it with Test-Monitors.bat.

  For a PC with fewer than five monitors (for example this monitor + one more). Nothing in start\ is used or changed.

    monitor 1 (this PC's main display)   Phase 1     full screen
    monitor 2 (the next one, left to right)   Phase 2     full screen
    ... one phase per monitor that is plugged in; the phases that have no monitor run in hidden windows, so the visit
        still goes through all five phases
    Phase Zero                           a normal window on the main display (sector, company name, Phase 0)

  The robots are the dummy robots of sim_robots.py with "auto robot" on: Cabin call on -> the "robot" takes -Travel
  seconds to come down, then Start video on; Cabin call off -> back at Steady. The robot brain's addresses are turned
  to them (redirect\sitecustomize.py), so nothing here can reach a real robot. Test visitors stay out of the real
  records (their own folder in %TEMP%, no copy to Supabase).

  start   start everything and open the windows
  stop    stop everything, close the windows, put settings.json back to "visitor"

  -Slide n     seconds per slide on Phases 1-5 during the test (default 10; the show uses 30; 0 = the deck's own pace)
  -Travel n    how long a dummy robot takes to come down (default 5)
  -OthersFirst the other monitors come before the main display (default: main display = Phase 1)
  -Dance       the idle "robots" dance (logo of the dance) instead of the two logos in turn
  -DryRun      only show which monitor would get which phase
#>
param(
  [ValidateSet('start', 'stop')][string]$Action = 'start',
  [double]$Slide = 10,
  [double]$Travel = 5,
  [switch]$OthersFirst,
  [switch]$Dance,
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'

$repo = Split-Path $PSScriptRoot -Parent
$settingsPath = Join-Path $repo 'show-controller\settings.json'
$brainPort = 8787; $backendPort = 8000; $appPort = 5173; $simPort = 8790
$app = "http://localhost:$appPort"
$windowsRoot = Join-Path $env:LOCALAPPDATA 'NebulaScreens\monitor-test'   # this test's own Chrome profiles
$phases = 1..5

function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Test-Listening([int]$port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Read-Settings { Get-Content -Raw $settingsPath | ConvertFrom-Json }
function Find-Chrome {
  @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}
function Get-Monitors {
  Add-Type -AssemblyName System.Windows.Forms
  $all = @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y })
  $main = @($all | Where-Object { $_.Primary })
  $rest = @($all | Where-Object { -not $_.Primary })
  if ($OthersFirst) { @($rest + $main) } else { @($main + $rest) }
}
function Set-ShowMode([string]$mode) {
  $raw = [IO.File]::ReadAllText($settingsPath)
  $new = [regex]::Replace($raw, '"showMode"\s*:\s*"[a-z]*"', "`"showMode`": `"$mode`"")
  if ($new -ne $raw) { [IO.File]::WriteAllText($settingsPath, $new, (New-Object Text.UTF8Encoding $false)) }
}
function Close-Windows {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($windowsRoot) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
function Post($url, $body, $headers = @{}) {
  Invoke-RestMethod -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body ($body | ConvertTo-Json -Compress) -TimeoutSec 5
}

function Stop-All {
  if (Test-Listening $brainPort) {
    try { Post "http://127.0.0.1:$brainPort/api/panel/shutdown" @{} @{ 'x-tunnel-pin' = [string](Read-Settings).panelPin } | Out-Null } catch { }
    $t = (Get-Date).AddSeconds(8)
    while ((Get-Date) -lt $t -and (Test-Listening $brainPort)) { Start-Sleep -Milliseconds 300 }
  }
  foreach ($p in @($brainPort, $backendPort, $appPort, $simPort)) {
    (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue).OwningProcess | Select-Object -Unique |
      ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
  }
  Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'show_controller.py|uvicorn app.main|sim_robots.py' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-Process powershell -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like 'MonitorTest - *' } |
    ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  Close-Windows
  Set-ShowMode 'visitor'
  Say 'Monitor test stopped. settings.json is back to "visitor".' Green
}

function Start-All {
  $chrome = Find-Chrome
  $python = Join-Path $repo 'backend\.venv\Scripts\python.exe'
  if (-not $chrome) { Say 'Google Chrome is not installed.' Red; exit 1 }
  if (-not (Test-Path $python)) { Say 'backend\.venv is missing.' Red; exit 1 }

  $monitors = @(Get-Monitors)
  Say "Monitors found: $($monitors.Count)" White
  foreach ($k in $phases) {
    if ($k -le $monitors.Count) {
      $m = $monitors[$k - 1]
      Say ("  monitor {0}  {1}  {2}x{3}{4}  ->  Phase {0}" -f $k, $m.DeviceName, $m.Bounds.Width, $m.Bounds.Height, $(if ($m.Primary) { ' (main display)' } else { '' })) Green
    } else { Say "  Phase $k  ->  no monitor: runs in a hidden window" }
  }
  if ($DryRun) { return }

  Say 'Stopping anything still running...'
  Stop-All

  # the processes started from here: robot addresses go to the dummy robots, test visitors stay out of the real records
  $env:EXHIBITION_SUPABASE_SYNC = '0'
  $env:NEBULA_EXHIBITION_DIR = Join-Path $env:TEMP 'nebula-monitor-test'
  $idle = if ($Dance) { 'dance' } else { 'logo' }
  Set-ShowMode 'master'
  $redirect = Join-Path $PSScriptRoot 'redirect'
  $parts = @(
    @{ Name = 'dummy robots'; Port = $simPort; Dir = 'local-sim'; Cmd = "`$env:PYTHONPATH = ''; & '$python' sim_robots.py" },
    @{ Name = 'robot brain'; Port = $brainPort; Dir = 'show-controller'
       Cmd = "`$env:PYTHONPATH = '$redirect'; `$env:NEBULA_MASTER_IDLE = '$idle'; & '$python' show_controller.py" },
    @{ Name = 'app backend'; Port = $backendPort; Dir = 'backend'
       Cmd = "`$env:PYTHONPATH = '$redirect'; `$env:SECTOR_DECKS = '1'; `$env:TUNNEL_CONTROLLER_URL = 'ws://127.0.0.1:$brainPort/tunnel/ws'; & '$python' -m uvicorn app.main:app --host 0.0.0.0 --port $backendPort" },
    @{ Name = 'app screens'; Port = $appPort; Dir = 'frontend'; Cmd = 'npm.cmd run dev' }
  )
  foreach ($p in $parts) {
    $command = "`$Host.UI.RawUI.WindowTitle = 'MonitorTest - $($p.Name) (keep open)'; $($p.Cmd)"
    Start-Process powershell.exe -WorkingDirectory (Join-Path $repo $p.Dir) -WindowStyle Minimized `
      -ArgumentList '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $command
    if ($p.Port -eq $simPort) { Start-Sleep -Seconds 3 }      # the dummy robots listen before the brain connects
  }
  Say 'Waiting for everything to be ready...'
  $deadline = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $deadline -and @($parts | Where-Object { -not (Test-Listening $_.Port) }).Count) { Start-Sleep -Seconds 1 }
  foreach ($p in $parts) {
    if (Test-Listening $p.Port) { Say "  OK   $($p.Name)" Green } else { Say "  NOT READY   $($p.Name): look at its window" Red }
  }

  # the dummy robots answer by themselves, with a way down of $Travel seconds
  try {
    Post "http://127.0.0.1:$simPort/api/video-delay" @{ seconds = $Travel } | Out-Null
    foreach ($id in @((Read-Settings).sequence.robots)) { Post "http://127.0.0.1:$simPort/api/auto" @{ robot = $id; on = $true } | Out-Null }
    Say "  dummy robots: auto, $Travel s to come down" Green
  } catch { Say "  dummy robots could not be set to auto: $($_.Exception.Message)" Red }
  Start-Sleep -Seconds 2
  try { Post "http://127.0.0.1:$backendPort/api/v1/show/settings/slide-seconds" @{ slide_seconds = $Slide } | Out-Null; Say "  $Slide s per slide on Phases 1-5" Green }
  catch { Say "  slide timing could not be set: $($_.Exception.Message)" Yellow }

  $common = @('--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble',
    '--noerrdialogs', '--disable-infobars', '--disable-features=Translate', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows')
  foreach ($k in $phases) {
    $profile = "--user-data-dir=`"$(Join-Path $windowsRoot "phase-$k")`""
    $url = "$app/display/phase-$k"
    if ($k -le $monitors.Count) {
      $b = $monitors[$k - 1].Bounds
      Start-Process $chrome -ArgumentList (@($profile, '--kiosk', "--window-position=$($b.X + 40),$($b.Y + 40)") + $common + @($url))
      Start-Sleep -Seconds 2
    } else {
      Start-Process $chrome -ArgumentList (@($profile, '--headless=new', '--remote-debugging-port=0', '--mute-audio') + $common + @($url))
    }
  }
  # Phase Zero: a normal window on the main display, on top of Phase 1's full-screen window
  Start-Sleep -Seconds 2
  $main = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  Start-Process $chrome -ArgumentList (@("--user-data-dir=`"$(Join-Path $windowsRoot 'phase-zero')`"", "--app=$app/",
    "--window-position=$($main.X + 120),$($main.Y + 80)", '--window-size=1100,760', '--use-fake-ui-for-media-stream') + $common)

  Say ''
  Say 'Ready.' White
  Say '  1. In the "Phase Zero" window: Explore by industry > a sector > type a company name > Show the presentation.'
  Say '  2. When Phase 0 has started, minimise that window (it covers part of monitor 1). Phase 6 plays in it at the end.'
  Say '  3. Watch: the logos in turn, then Phase 1 on monitor 1 once its "robot" is down, then Phase 2 on monitor 2, ...'
  Say "  Signals live: $app/tunnel/signals     dummy robots: http://127.0.0.1:$simPort/     PIN $([string](Read-Settings).panelPin)"
  Say '  Alt+F4 closes a full-screen window. Stop everything: Test-Monitors.bat stop' White
}

if ($Action -eq 'stop') { Stop-All } else { Start-All }
