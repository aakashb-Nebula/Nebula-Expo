@echo off
rem TV 2: Phase 6, the takeoff and the contact form (no robot).
rem Double-click to open it full screen. To open it by itself when this PC is switched on: run "Start-TV-2.bat -Install" once.
rem The main PC's name or IP address (change it here if needed):
set LAPTOP=NEBULA3
rem https if the main PC has its certificate set up (normal), otherwise http:
set SCHEME=https
set PHASES=6
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tunnel-pc.ps1" -Laptop %LAPTOP% -Phases "%PHASES%" -Scheme %SCHEME% -Launcher "%~f0" %*
timeout /t 10
