@echo off
rem TV 1: Phase 0 (Welcome + Phase 0, in step with the main PC; muted - add ?sound=1 in tunnel-pc.ps1 for sound).
rem Double-click to open it full screen. To open it by itself when this PC is switched on: run "Start-TV-1.bat -Install" once.
rem The main PC's name or IP address (change it here if needed):
set LAPTOP=NEBULA3
rem https if the main PC has its certificate set up (normal), otherwise http:
set SCHEME=https
set PHASES=0
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tunnel-pc.ps1" -Laptop %LAPTOP% -Phases "%PHASES%" -Scheme %SCHEME% -Launcher "%~f0" %*
timeout /t 10
