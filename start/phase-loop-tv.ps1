<#
  The phase loop on a TV's own PC (TV 1: Phase 0, TV 2: Phase 6): one full-screen Chrome window showing this TV's
  screen of the loop, from the main PC (start\Phase-Loop.bat runs there). Used by Phase-Loop-TV1.bat / -TV2.bat.
  The window waits by itself while the main PC's loop is not running (it shows the phase title).

  -MainPc   the main PC's name or IP address
  -Phase    0 (TV 1) or 6 (TV 2)
  -Monitor  "main" (the Windows main display, default) or a monitor number, 1 = leftmost
  -Stop     close this PC's phase loop window
#>
param(
  [string]$MainPc = '',
  [int]$Phase = -1,
  [int]$Port = 8790,
  [string]$Monitor = 'main',
  [switch]$Stop
)
$ErrorActionPreference = 'Stop'
function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }

$root = Join-Path $env:LOCALAPPDATA 'NebulaPhaseLoop'
function Close-Window {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($root) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
if ($Stop) { Close-Window; Say 'Phase loop window closed.' Green; return }
if (-not $MainPc -or $Phase -lt 0 -or $Phase -gt 6) { Say 'Use Phase-Loop-TV1.bat or Phase-Loop-TV2.bat.' Red; exit 1 }

$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $chrome) { Say 'Google Chrome is not installed on this PC.' Red; exit 1 }

Add-Type -AssemblyName System.Windows.Forms
$screens = @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y })
$screen = if ($Monitor -eq 'main') { $screens | Where-Object { $_.Primary } | Select-Object -First 1 }
          else { $screens[[Math]::Max(0, [Math]::Min($screens.Count - 1, [int]$Monitor - 1))] }
$b = $screen.Bounds

$url = "http://$($MainPc):$Port/?p=$Phase"
try {
  Invoke-WebRequest -UseBasicParsing -Uri "http://$($MainPc):$Port/state" -TimeoutSec 4 | Out-Null
  Say "The main PC's phase loop answers ($MainPc)." Green
} catch {
  Say "The main PC's phase loop does not answer yet ($url): the screen shows its title and starts by itself once" Yellow
  Say "Phase-Loop.bat runs there. If it never does: the main PC's name / IP, and its firewall (port $Port)." Yellow
}

Close-Window
$chromeArgs = @(
  "--user-data-dir=`"$(Join-Path $root "tv-$Phase")`"", '--kiosk', "--window-position=$($b.X + 40),$($b.Y + 40)",
  '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream',
  '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble', '--noerrdialogs',
  '--disable-infobars', '--disable-features=Translate',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  $url
)
Start-Process -FilePath $chrome -ArgumentList $chromeArgs
Say "TV (Phase $Phase) open: $url" Green
Say "Close it: Alt+F4 on the TV, or run this file with -Stop." Gray
