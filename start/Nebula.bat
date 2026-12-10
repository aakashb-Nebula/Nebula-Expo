@echo off
rem THE EXHIBITION ON THIS PC: one file to start and stop everything.
rem   Double-click         a menu: 1 Start, 2 Stop
rem   Nebula.bat start     clean start: robot brain (visitor flow), app backend, app screens, phone controller,
rem                        the six robot monitors (steady + Phases 1-5) and every panel
rem   Nebula.bat stop      the safe stop: the robots' signals are switched off first, then everything closes
rem   Nebula.bat start -Film     Phase 0 is the personalised film instead of the sector deck
rem   Nebula.bat start -DryRun   only shows what it would do
rem   Nebula.bat install / uninstall   start by itself at Windows sign-in, or no longer
rem Not in here: Phase Zero (company name on the small TV) = Start-Phase-Zero.bat; TV 2 (own PC) = Start-TV-2.bat.
rem Which monitor shows what: the lines at the top of nebula.ps1.
setlocal
rem this file's folder and path, taken before "shift" (shift moves %0 too)
set "HERE=%~dp0"
set "SELF=%~f0"
set ACTION=%~1
if "%ACTION%"=="" (
  echo.
  echo   Nebula exhibition
  echo     1  Start everything
  echo     2  Stop everything
  echo.
  choice /c 12 /n /m "  Choose 1 or 2: "
  if errorlevel 2 (set ACTION=stop) else (set ACTION=start)
) else (
  shift
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%HERE%nebula.ps1" -Action %ACTION% -Launcher "%SELF%" %1 %2 %3 %4
timeout /t 15
