<#
  Nebula dance loop: every robot (M1-M6) does the Nebula Dance at the same time, with the Nebula logo on its
  monitor, until you press Ctrl+C in this window. No visitors, no app backend: only the robot brain, the screen
  server and this PC's six monitors.

  - Everything running is stopped first (Nebula.bat stop), then the robot brain and the screen server start.
  - When the robots are dancing, a resync makes them all stop at Steady and start the dance together; it is
    repeated every -ResyncSeconds (default 60) so they stay in step.
  - Ctrl+C (or closing this window): the robots are released (every signal off) and everything stops.

  Run it with Start-Nebula-Dance-Loop.bat (double-click).
#>
param([int]$ResyncSeconds = 60)
$ErrorActionPreference = 'Stop'
function Say($text, $color = 'Gray') { Write-Host $text -ForegroundColor $color }
function Test-Listening([int]$port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }

$here = $PSScriptRoot
$repo = Split-Path $here -Parent
$settingsPath = Join-Path $repo 'show-controller\settings.json'
$Host.UI.RawUI.WindowTitle = 'Nebula dance loop (Ctrl+C to stop)'

$python = @('backend\.venv\Scripts\python.exe', 'backend\venv\Scripts\python.exe') |
  ForEach-Object { Join-Path $repo $_ } | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $python) { Say 'The backend''s Python (backend\.venv) is missing.' Red; exit 1 }

function Stop-Everything {
  Say ''
  Say 'Stopping: releasing the robots...' Yellow
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $here 'nebula.ps1') -Action stop | Out-Host
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'NebulaTunnel' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Say 'Stopped. The robots are released.' Green
}

try {
  # 1. a clean start
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $here 'nebula.ps1') -Action stop | Out-Host

  # 2. the robot brain in the visitor flow (the robots dance; without the app nobody is called into a cabin), Nebula
  $raw = Get-Content -Raw $settingsPath
  $raw = [regex]::Replace($raw, '"showMode"\s*:\s*"[^"]*"', '"showMode": "visitor"')
  $raw = [regex]::Replace($raw, '"startDance"\s*:\s*"[^"]*"', '"startDance": "nebula"')
  [IO.File]::WriteAllText($settingsPath, $raw, (New-Object Text.UTF8Encoding $false))
  $s = $raw | ConvertFrom-Json
  $port = if ($s.port) { [int]$s.port } else { 8787 }
  $pin = [string]$s.panelPin

  $parts = @(
    @{ Name = 'Robot brain'; Dir = 'show-controller'; Cmd = "& '$python' show_controller.py" },
    @{ Name = 'App screens'; Dir = 'frontend'; Cmd = 'if (-not (Test-Path node_modules)) { npm.cmd ci }; npm.cmd run dev' }
  )
  foreach ($p in $parts) {
    $command = "`$Host.UI.RawUI.WindowTitle = 'Nebula - $($p.Name) (keep this window open)'; $($p.Cmd)"
    Start-Process powershell.exe -WorkingDirectory (Join-Path $repo $p.Dir) -WindowStyle Minimized `
      -ArgumentList '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $command
    Say "$($p.Name): starting..." Green
  }
  $deadline = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $deadline -and -not ((Test-Listening $port) -and (Test-Listening 5173))) { Start-Sleep -Seconds 1 }
  if (-not (Test-Listening $port)) { throw 'The robot brain did not start: look at its window.' }

  # 3. the monitors (the robots dance only while their monitor is connected)
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $here 'tunnel-pc.ps1') -Laptop localhost `
    -Phases 'steady,1,2,3,4,5' -Scheme http | Out-Host

  # 4. the loop: resync now and every $ResyncSeconds, show who is dancing
  $headers = @{ 'x-tunnel-pin' = $pin }
  $api = "http://127.0.0.1:$port/api/panel"
  Say ''
  Say "Nebula dance loop running. Resync every $ResyncSeconds s. Press Ctrl+C here to stop." Cyan
  Start-Sleep -Seconds 15            # the robots connect and go to Steady
  $next = Get-Date
  while ($true) {
    try {
      $st = Invoke-RestMethod -Uri "$api/state" -Headers $headers -TimeoutSec 5
      $line = ($st.status.robots | ForEach-Object { "$($_.id): $($_.mode)" }) -join '  '
      Say ("{0}  {1}" -f (Get-Date -Format 'HH:mm:ss'), $line)
      if ((Get-Date) -ge $next) {
        Invoke-RestMethod -Method Post -Uri "$api/sequence" -Headers $headers -ContentType 'application/json' `
          -Body '{"action":"resync"}' -TimeoutSec 5 | Out-Null
        Say '  resync: all robots to Steady, then the Nebula Dance starts together' Green
        $next = (Get-Date).AddSeconds($ResyncSeconds)
      }
    } catch {
      Say "  robot brain not answering: $($_.Exception.Message)" Yellow
    }
    Start-Sleep -Seconds 5
  }
}
finally {
  Stop-Everything
}
