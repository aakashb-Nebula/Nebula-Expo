@echo off
rem The steady screen and Phases 2-5, one full-screen window per extended monitor, left to right.
rem The main display (this laptop's own screen) is left free for the panels.
rem Order = the monitors' left-to-right order in Settings > System > Display. If two come up swapped, swap them here:
set PAGES=steady,2,3,4,5
rem To see which monitor gets which page without opening anything: Start-Phase-Screens.bat -DryRun
rem To use the laptop's own screen too:                             Start-Phase-Screens.bat -IncludePrimary
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0phase-screens.ps1" -Pages "%PAGES%" %*
timeout /t 10
