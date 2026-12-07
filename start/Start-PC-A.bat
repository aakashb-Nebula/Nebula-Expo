@echo off
rem Tunnel PC A: monitors M1 (steady: ball game / letters only) and M2 (Phase 1).
rem Double-click to open the screens. To open them by itself when this PC is switched on: run "Start-PC-A.bat -Install" once.
rem The laptop's name or IP address (change it here if needed):
set LAPTOP=EDITH
rem https if the laptop has its certificate set up (normal), otherwise http:
set SCHEME=https
rem The phases on this PC, left monitor first (if the two screens come up swapped, write them the other way round):
set PHASES=steady,1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tunnel-pc.ps1" -Laptop %LAPTOP% -Phases "%PHASES%" -Scheme %SCHEME% -Launcher "%~f0" %*
timeout /t 10
