@echo off
rem LOCAL TEST ONLY (test tooling, not used by the exhibition): the real start\Master.bat with virtual robots.
rem   - the robots: the robot brain uses the real show-controller\settings.json and the real addresses
rem     (192.168.0.x:23); the translation layer (redirect\sitecustomize.py) turns them to the dummy robots, so
rem     nothing started from here can ever reach a real robot
rem   - the monitors: the sim panel (http://127.0.0.1:8790/) shows every robot monitor as its real display page
rem   Test-Master.bat            start (Phase Zero opens on this PC too)
rem   Test-Master.bat stop       stop everything (Master.bat stop, then the dummy robots)
rem   Test-Master.bat auto       the automatic test: five virtual robots with real travel times, five virtual
rem                              monitors and a visitor who picks a sector and types a company (master_e2e.cjs)
cd /d "%~dp0"
if /i "%~1"=="stop" (
  call ..\start\Master.bat stop
  powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8790 -State Listen -EA SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"
  echo Dummy robots stopped.
  goto :eof
)
rem 1. the dummy robots and the sim panel (without the translation layer: they are the robots)
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort 8790 -State Listen -EA SilentlyContinue)) { exit 1 }" >nul 2>&1
if errorlevel 1 (
  start "SIM - dummy robots (keep open)" cmd /k "set PYTHONPATH=&& python sim_robots.py"
  timeout /t 2 /nobreak >nul
)
rem 2. the translation layer for everything Master.bat starts from here (robot brain, backend): Python loads
rem    redirect\sitecustomize.py by itself. Only processes started from this window get it.
set "PYTHONPATH=%~dp0redirect"
rem 3. test visitors stay out of the exhibition's real records: their own folder, and no copy to Supabase
set "NEBULA_EXHIBITION_DIR=%TEMP%\nebula-master-test"
set "EXHIBITION_SUPABASE_SYNC=0"
if /i "%~1"=="auto" (
  call ..\start\Master.bat start -NoPanels
  node master_e2e.cjs %2 %3 %4
  goto :eof
)
start "" http://127.0.0.1:8790/
call ..\start\Master.bat start -Phase0Here
