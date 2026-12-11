@echo off
rem TV 2 in the phase loop (Phase 6). Run it on TV 2's own PC; the loop itself runs on the main PC (Phase-Loop.bat).
rem Close the window: Alt+F4 on the TV, or "Phase-Loop-TV2.bat -Stop".
rem The main PC's name or IP address (change it here if needed):
set MAINPC=NEBULA3
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0phase-loop-tv.ps1" -MainPc %MAINPC% -Phase 6 %*
timeout /t 10
