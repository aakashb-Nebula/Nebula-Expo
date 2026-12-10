<#
  Opens the tunnel screens on this PC: one full-screen Chrome window per monitor, left monitor first.
  Waits for the laptop if it is not on yet. Windows left over from an earlier start are closed first.
  Used by Start-TV-2.bat (TV 2's own PC) and nebula-dance-loop.ps1. This PC's robot monitors: Nebula.bat.

  -Laptop     the laptop's name (for example EDITH) or IP address
  -Phases     the phases this PC shows, left monitor first, for example "1,2" (0 = TV 1, 6 = TV 2). "steady" = the steady robot M1's screen
              (ball game / effica-nebula letters only); Phases 1-5 are on robots M2-M6, Phase 6 has no robot
  -Install    also start it by itself when this PC is switched on (Windows sign-in)
  -Uninstall  stop starting it by itself
  -DryRun     only show what it would open
#>
param(
  [Parameter(Mandatory = $true)][string]$Laptop,
  [Parameter(Mandatory = $true)][string]$Phases,
  [string]$Scheme = 'https',
  [int]$Port = 5173,
  [switch]$Install,
  [switch]$Uninstall,
  [switch]$DryRun,
  [string]$Launcher = ''
)
$ErrorActionPreference = 'Stop'
function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }

$list = @($Phases -split '[,\s]+' | Where-Object { $_ } | ForEach-Object { if ($_ -eq 'steady') { 'steady' } else { [string][int]$_ } })
$shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Nebula tunnel screens.lnk'

if ($Uninstall) {
  if (Test-Path $shortcut) { Remove-Item $shortcut -Force; Say 'The screens will no longer open by themselves.' Green }
  else { Say 'They were not set to open by themselves.' }
  return
}
if ($Install) {
  if (-not $Launcher) { Say 'Run -Install from the Start-PC .bat file.' Red; exit 1 }
  $sh = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
  $sh.TargetPath = $Launcher
  $sh.WorkingDirectory = Split-Path $Launcher -Parent
  $sh.Save()
  Say 'Done: the screens will open by themselves every time this PC is switched on.' Green
}

# --- Chrome ---------------------------------------------------------------------------------------------------------
$chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $chrome) { Say 'Google Chrome is not installed on this PC.' Red; exit 1 }

# --- monitors, left to right ----------------------------------------------------------------------------------------
Add-Type -AssemblyName System.Windows.Forms
$screens = @([System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y })
Say "This PC has $($screens.Count) monitor(s); it shows Phase $($list -join ' and ')."
if ($screens.Count -lt $list.Count) {
  Say "Only $($screens.Count) monitor(s) found for $($list.Count) phases. Check the cables, and that Windows is set to" Red
  Say "'Extend these displays' (Settings > System > Display). The missing screen's robot stays out of the game." Red
}

# --- wait for the laptop --------------------------------------------------------------------------------------------
function Test-Laptop {
  $c = New-Object System.Net.Sockets.TcpClient
  try { return ($c.ConnectAsync($Laptop, $Port).Wait(2000) -and $c.Connected) } catch { return $false } finally { $c.Close() }
}
if (-not $DryRun) {
  $since = Get-Date
  while (-not (Test-Laptop)) {
    Say "Waiting for the laptop ($Laptop) ... $([int]((Get-Date) - $since).TotalSeconds) s" Yellow
    Start-Sleep -Seconds 3
  }
  Say "Laptop found." Green
}

# --- close windows left from an earlier start -----------------------------------------------------------------------
$root = Join-Path $env:LOCALAPPDATA 'NebulaTunnel'
if (-not $DryRun) {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($root) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
}

# --- one full-screen window per monitor -----------------------------------------------------------------------------
for ($i = 0; $i -lt $list.Count; $i++) {
  if ($i -ge $screens.Count) { Say "Phase $($list[$i]): no monitor for it - not opened." Red; continue }
  $n = $list[$i]
  $b = $screens[$i].Bounds
  $page = if ($n -eq 'steady') { 'steady' } else { "phase-$n" }
  $url = "$($Scheme)://$($Laptop):$Port/display/$page"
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
  if ($DryRun) { Say "Monitor $($i + 1) at x=$($b.X) ($($b.Width)x$($b.Height)): $url" Cyan; continue }
  Start-Process -FilePath $chrome -ArgumentList $chromeArgs
  Say "Monitor $($i + 1): Phase $n" Green
  Start-Sleep -Seconds 2
}
if (-not $DryRun) { Say 'Screens are open. To close one: Alt+F4.' }
