@echo off
rem THE MASTER START: five robots + five monitors on this PC, Phase Zero on a separate TV. One file for everything.
rem (Nebula.bat and Start-Phase-Zero.bat are separate and unchanged; use one or the other, not both.)
rem
rem   Double-click            a menu: 1 Start, 2 Stop, 3 Status
rem   Master.bat start        clean start: robot brain (master flow), app backend, app screens, phone controller,
rem                           the five robot monitors (Phase 1-5, left to right), the panels, and the address the
rem                           Phase Zero TV has to open
rem   Master.bat stop         the safe stop: the robots' signals are switched off first, then everything closes
rem   Master.bat status       what is running and what each robot is doing
rem   Master.bat firewall     once: let the TV reach this PC (ports 5173 and 8000)
rem
rem   Master.bat start -DryRun         only shows what it would do
rem   Master.bat start -Phase0Here     also opens Phase Zero on this PC (testing without the TV)
rem   Master.bat start -Dance          robots that are up dance instead of waiting at Steady with the logos
rem   Master.bat start -LogoSeconds 10 each logo stays 10 s before the other one (default 8)
rem   Master.bat start -Film           Phase 0 is the personalised film instead of the sector deck
rem   Master.bat start -Tv 192.168.10.55   only that device may run the Phase Zero page
rem
rem The flow of one visitor and which monitor shows what: the lines at the top of master.ps1.
setlocal
set "HERE=%~dp0"
set ACTION=%~1
if "%ACTION%"=="" (
  echo.
  echo   Nebula exhibition - MASTER ^(5 robots, 5 monitors, Phase Zero on the TV^)
  echo     1  Start everything
  echo     2  Stop everything
  echo     3  Status
  echo.
  choice /c 123 /n /m "  Choose 1, 2 or 3: "
  if errorlevel 3 (set ACTION=status) else if errorlevel 2 (set ACTION=stop) else (set ACTION=start)
) else (
  shift
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%HERE%master.ps1" -Action %ACTION% %1 %2 %3 %4 %5 %6 %7
timeout /t 20
