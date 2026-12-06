@echo off
rem One PC with all six monitors (M1 to M6): the same PC that runs Start-Laptop.bat.
rem Double-click to open the six screens, one full-screen window per monitor. Start-Laptop.bat can be started before
rem or after: this file waits until the app is running.
rem To open them by itself when this PC is switched on: run "Start-All-Screens.bat -Install" once.
rem
rem Do not use Start-PC-A/B/C/D.bat on this PC: they are for four separate tunnel PCs, and each one closes the
rem screens another one opened.

rem The app runs on this same PC:
set LAPTOP=localhost
rem https when this PC has its certificate (frontend\certs\nebula-lan.pfx), otherwise http. Found by itself:
set SCHEME=http
if exist "%~dp0..\frontend\certs\nebula-lan.pfx" set SCHEME=https
rem The phases, left monitor first. Windows display settings decide which monitor is "left" (Settings > System >
rem Display: drag the six into the order they hang in). If two screens come up swapped, swap their numbers here:
set PHASES=1,2,3,4,5,6
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tunnel-pc.ps1" -Laptop %LAPTOP% -Phases "%PHASES%" -Scheme %SCHEME% -Launcher "%~f0" %*
timeout /t 10
