@echo off
rem LOCAL TEST ONLY (test tooling, not used by the exhibition): the real, unchanged start\Nebula.bat, with
rem   - the robots: the robot brain uses the real show-controller\settings.json and the real addresses
rem     (192.168.0.x:23); the translation layer (redirect\sitecustomize.py) turns them to the dummy robots
rem   - the monitors: the sim panel shows every robot monitor and TV 2 as its real display page
rem   Test-Nebula.bat         start
rem   Test-Nebula.bat stop    stop everything (Nebula.bat stop, then the dummy robots)
cd /d "%~dp0"
if /i "%~1"=="stop" (
  call ..\start\Nebula.bat stop
  powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8790 -State Listen -EA SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"
  echo Dummy robots stopped.
  goto :eof
)
rem 1. the dummy robots and the sim panel (without the translation layer: they are the robots)
start "SIM - dummy robots (keep open)" cmd /k "set PYTHONPATH=&& python sim_robots.py"
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:8790/
rem 2. the translation layer for everything Nebula.bat starts from here (robot brain, backend): Python loads
rem    redirect\sitecustomize.py by itself. Only processes started from this window get it.
set "PYTHONPATH=%~dp0redirect"
call ..\start\Nebula.bat start
