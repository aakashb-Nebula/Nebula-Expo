@echo off
rem Stops the laptop's three parts the safe way: first the robot brain is told to stop, so it turns off every signal
rem it switched on in the robots (Cabin call, Tilts, Light tilts, Quick speed, Go home) and disconnects; then the app
rem backend and the app screens stop. Never leave a robot with a signal on: use this instead of closing windows.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s = Get-Content -Raw '%~dp0..\show-controller\settings.json' | ConvertFrom-Json;" ^
  "$port = if ($s.port) { $s.port } else { 8787 };" ^
  "$up = { param($p) [bool](Get-NetTCPConnection -LocalPort $p -State Listen -EA SilentlyContinue) };" ^
  "if (& $up $port) {" ^
  "  Write-Host 'Robot brain: releasing the robots...';" ^
  "  try { Invoke-RestMethod -Method Post -Uri \"http://127.0.0.1:$port/api/panel/shutdown\" -Headers @{ 'x-tunnel-pin' = [string]$s.panelPin } -ContentType 'application/json' -Body '{}' -TimeoutSec 5 | Out-Null } catch { Write-Host \"  stop command failed: $_\" -ForegroundColor Yellow };" ^
  "  $t = (Get-Date).AddSeconds(10); while ((Get-Date) -lt $t -and (& $up $port)) { Start-Sleep -Milliseconds 300 };" ^
  "  if (& $up $port) { Write-Host '  robot brain did not stop by itself: closing it (check the robots signals!)' -ForegroundColor Red } else { Write-Host '  robots released, robot brain stopped' -ForegroundColor Green }" ^
  "};" ^
  "foreach ($p in @($port, 8000, 5173)) { (Get-NetTCPConnection -LocalPort $p -State Listen -EA SilentlyContinue).OwningProcess | Select-Object -Unique | ForEach-Object { Stop-Process -Id $_ -Force -EA SilentlyContinue } };" ^
  "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -match 'show_controller.py|uvicorn app.main' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -EA SilentlyContinue };" ^
  "Get-Process powershell -EA SilentlyContinue | Where-Object { $_.MainWindowTitle -like 'Nebula - *' } | ForEach-Object { Stop-Process -Id $_.Id -Force -EA SilentlyContinue };" ^
  "Write-Host 'All stopped.' -ForegroundColor Green"
timeout /t 5
