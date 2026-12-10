<#
  Opens the steady screen and the phase screens, one full-screen Chrome window per extended monitor, left to right.
  Use Start-Phase-Screens.bat to run it (double-click). Does not use or change Start-All-Screens.bat / tunnel-pc.ps1.

  -Pages           the pages, left monitor first: "steady" or a phase number (default "steady,2,3,4,5")
  -IncludePrimary  also use the main display (normally this laptop's own screen, kept free for the panels)
  -DryRun          only list the monitors and what would open on each
#>
param(
  [string]$Pages = 'steady,2,3,4,5',
  [string]$Laptop = 'localhost',
  [int]$Port = 5173,
  [switch]$IncludePrimary,
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }

$repo = Split-Path $PSScriptRoot -Parent
$scheme = if (Test-Path (Join-Path $repo 'frontend\certs\nebula-lan.pfx')) { 'https' } else { 'http' }
$list = @($Pages -split '[,\s]+' | Where-Object { $_ })

# --- Chrome ---------------------------------------------------------------------------------------------------------
$chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $chrome) { Say 'Google Chrome is not installed on this PC.' Red; exit 1 }

# --- monitors, left to right (as arranged in Settings > System > Display) -------------------------------------------
Add-Type -AssemblyName System.Windows.Forms
$all = @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y })
Say "Monitors found: $($all.Count)"
foreach ($s in $all) {
  Say ("  {0}  {1}x{2} at x={3}, y={4}{5}" -f $s.DeviceName, $s.Bounds.Width, $s.Bounds.Height, $s.Bounds.X, $s.Bounds.Y,
       $(if ($s.Primary) { '   (main display)' } else { '' }))
}
$screens = @($all | Where-Object { $IncludePrimary -or -not $_.Primary })
if ($screens.Count -lt $list.Count) {
  Say "Only $($screens.Count) monitor(s) to use for $($list.Count) pages ($($list -join ', '))." Red
  Say "Check the cables, and that Windows is set to 'Extend these displays' (Settings > System > Display)." Red
}

# --- wait for the app -----------------------------------------------------------------------------------------------
function Test-App {
  $c = New-Object System.Net.Sockets.TcpClient
  try { return ($c.ConnectAsync($Laptop, $Port).Wait(2000) -and $c.Connected) } catch { return $false } finally { $c.Close() }
}
if (-not $DryRun) {
  $since = Get-Date
  while (-not (Test-App)) {
    Say "Waiting for the app on $($Laptop):$Port ... $([int]((Get-Date) - $since).TotalSeconds) s (start it with Start-Laptop.bat)" Yellow
    Start-Sleep -Seconds 3
  }
}

# --- close this script's windows from an earlier start (only its own) -----------------------------------------------
$root = Join-Path $env:LOCALAPPDATA 'NebulaPhaseScreens'
if (-not $DryRun) {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($root) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
}

# --- one full-screen window per monitor -----------------------------------------------------------------------------
for ($i = 0; $i -lt $list.Count; $i++) {
  $page = if ($list[$i] -eq 'steady') { 'steady' } else { "phase-$([int]$list[$i])" }
  if ($i -ge $screens.Count) { Say "$($page): no monitor left for it - not opened." Red; continue }
  $b = $screens[$i].Bounds
  $url = "$($scheme)://$($Laptop):$Port/display/$page"
  if ($DryRun) { Say "Monitor $($screens[$i].DeviceName) (x=$($b.X)): $url" Cyan; continue }
  $chromeArgs = @(
    "--user-data-dir=`"$(Join-Path $root $page)`"",
    '--kiosk',
    "--window-position=$($b.X + 40),$($b.Y + 40)",
    '--autoplay-policy=no-user-gesture-required',
    # the speaker names (audio routing, /audio): Chrome shows them only to a page that may use a microphone; this
    # grants that without a dialog (nothing is recorded: the page closes the stream at once)
    '--use-fake-ui-for-media-stream',
    '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble', '--noerrdialogs',
    '--disable-infobars', '--disable-features=Translate',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    $url
  )
  Start-Process -FilePath $chrome -ArgumentList $chromeArgs
  Say "$($screens[$i].DeviceName): $page" Green
  Start-Sleep -Seconds 2
}
if (-not $DryRun) { Say 'Screens are open. To close one: click it and press Alt+F4.' }
