@echo off
rem LOCAL TEST ONLY: what the monitors show, with NO robots (dummy robots answer by themselves).
rem For a PC with one or two monitors: this monitor = Phase 1, the next one = Phase 2, the other phases run hidden.
rem Nothing in start\ is used or changed. Details and options: the top of test-monitors.ps1.
rem   Test-Monitors.bat                 start
rem   Test-Monitors.bat stop            stop everything and close the windows
rem   Test-Monitors.bat start -DryRun   only show which monitor gets which phase
rem   Test-Monitors.bat start -Slide 30 -Travel 8    the show's slide timing, slower "robots"
rem   Test-Monitors.bat start -OthersFirst           the other monitor is Phase 1, this one Phase 2
set ACTION=%~1
if "%ACTION%"=="" (set ACTION=start) else (shift)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0test-monitors.ps1" -Action %ACTION% %1 %2 %3 %4 %5 %6
timeout /t 15
