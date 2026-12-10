@echo off
rem The laptop: starts the robot brain, app backend and app screens (if not running yet), then opens every panel
rem in one Chrome window: control panel (robot brain), five-robot sequence dashboard, audio routing, robot panel, signal panel, admin app, staff phone page.
rem The display screens (steady, Phases 0-6) are not opened here: Start-All-Screens.bat / Start-TV-1/2.bat.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0laptop.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$t = (Get-Date).AddMinutes(3);" ^
  "while ((Get-Date) -lt $t -and -not ((Get-NetTCPConnection -LocalPort 5173 -State Listen -EA SilentlyContinue) -and (Get-NetTCPConnection -LocalPort 8787 -State Listen -EA SilentlyContinue))) { Start-Sleep 1 };" ^
  "$b = 'http://localhost:5173';" ^
  "$u = @('http://localhost:8787/', \"$b/sequence\", \"$b/audio\", \"$b/robots\", \"$b/tunnel/signals\", \"$b/controller\", \"$b/employee\");" ^
  "$chrome = @(\"$env:ProgramFiles\Google\Chrome\Application\chrome.exe\", \"${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe\", \"$env:LocalAppData\Google\Chrome\Application\chrome.exe\") | Where-Object { Test-Path $_ } | Select-Object -First 1;" ^
  "if ($chrome) { Start-Process $chrome -ArgumentList (@('--new-window') + $u) } else { $u | ForEach-Object { Start-Process $_ } }"
timeout /t 10
