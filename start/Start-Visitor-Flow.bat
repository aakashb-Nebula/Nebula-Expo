@echo off
rem ONE FILE TO START THE VISITOR FLOW on this PC (Nebula3: the robot brain, the app and the six robot monitors).
rem
rem   Phase 0 on TV 1 -> Phase 1-5 on M2-M6 (each robot is called into its cabin for its visitor, 27 s, then goes back
rem   up) -> Phase 6 on TV 2. The robots outside the cabin (and M1) dance: Nebula dance (signal 43) with the Nebula
rem   logo for one visitor cycle, then EFFICA dance (signal 41) with the EFFICA logo for the next, alternately.
rem   Lock: visitors stay 3 phases apart (the next Phase 0 starts when the visitor ahead reaches Phase 3).
rem
rem What it does:
rem   1. stops anything still running, the safe way (the robots' signals are switched off first)
rem   2. puts the robot brain in the visitor flow (show-controller\settings.json "showMode": "visitor")
rem   3. starts the robot brain, the app backend and the app screens (three windows: keep them open)
rem   4. opens the six robot monitors, left first: M1 (steady), Phase 1-5 (M2-M6)
rem TV 1 (Phase 0) and TV 2 (Phase 6) are on their own PCs: double-click Start-TV-1.bat / Start-TV-2.bat there.
rem To stop: Stop-All.bat (never just close the windows: a robot could keep a signal on).

echo.
echo === 1. Stopping anything still running ===
call "%~dp0Stop-All.bat"

echo.
echo === 2. Robot brain: visitor flow ===
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$p = '%~dp0..\show-controller\settings.json'; $t = [IO.File]::ReadAllText($p);" ^
  "$n = [regex]::Replace($t, '\"showMode\"\s*:\s*\"[a-z]*\"', '\"showMode\": \"visitor\"');" ^
  "if ($n -notmatch '\"showMode\"') { Write-Host 'settings.json has no showMode line: set it in the robot panel' -ForegroundColor Red }" ^
  "elseif ($n -ne $t) { [IO.File]::WriteAllText($p, $n); Write-Host 'showMode set to visitor' -ForegroundColor Green }" ^
  "else { Write-Host 'showMode is visitor' -ForegroundColor Green }"

echo.
echo === 3. Robot brain, app backend, app screens ===
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0laptop.ps1"

echo.
echo === 4. The six robot monitors ===
set SCHEME=http
if exist "%~dp0..\frontend\certs\nebula-lan.pfx" set SCHEME=https
rem left monitor first. If two screens come up swapped, swap their names here:
set PHASES=steady,1,2,3,4,5
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tunnel-pc.ps1" -Laptop localhost -Phases "%PHASES%" -Scheme %SCHEME%

echo.
echo Started. Robot panel: http://localhost:5173/robots   Stop everything: Stop-All.bat
timeout /t 15
