@echo off
rem TV 1 in the phase loop (Phase 0). Run it on TV 1's own PC; the loop itself runs on the main PC (Phase-Loop.bat).
rem Close the window: Alt+F4 on the TV, or "Phase-Loop-TV1.bat -Stop".
rem The main PC's name or IP address (change it here if needed):
set MAINPC=NEBULA3
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0phase-loop-tv.ps1" -MainPc %MAINPC% -Phase 0 %*
timeout /t 10
