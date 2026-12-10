@echo off
rem PHASE ZERO on the small TV: the visitor app (localhost:5173), where the company name is entered, full screen.
rem Kept apart from Nebula.bat on purpose. Start Nebula.bat first (or after: this waits for the app).
rem   Start-Phase-Zero.bat           open it
rem   Start-Phase-Zero.bat -DryRun   only list the monitors and where it would open
rem The monitor it opens on: main = the Windows main display, or a number counted from the left (1 = leftmost).
rem Run once with -DryRun to see the numbers.
set MONITOR=main
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0nebula.ps1" -Action phase0 -Monitor %MONITOR% %*
timeout /t 10
