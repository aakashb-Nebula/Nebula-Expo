@echo off
rem The phase loop, SIMULATED on this PC: every screen of the cabin (TV 1, M1, Monitors 1-5, TV 2) side by side in one
rem window with the operator controls (Slide back / forward, Next phase, Restart, Sound on / off), each screen running
rem the real screen page on the real loop. Silent by default; sound on this PC's speaker.
rem Stop: Ctrl+C in this window (the simulation window closes).
title Nebula - phase loop SIMULATION (Ctrl+C to stop)
cd /d "%~dp0.."
set "PY=backend\.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=py"
"%PY%" phase-loop\phase_loop.py --sim %*
if errorlevel 1 pause
