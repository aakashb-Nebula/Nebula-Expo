@echo off
rem The phase loop, on the main PC (the one with the robot monitors).
rem Every monitor is down in the cabin; the seven phase videos play one after the other, each on its own screen,
rem 3 seconds apart, round and round: TV 1 Phase 0, Monitors 1-5 Phases 1-5, TV 2 Phase 6.
rem Silent by default: every slide stays up for its reading time. The operator panel (opened on this PC's own display)
rem has Slide back / forward, Next phase, Restart and Sound on / off.
rem Double-click to start. Stop: Ctrl+C in this window (this PC's screens and the panel close).
rem TV 1 and TV 2: Phase-Loop-TV1.bat / Phase-Loop-TV2.bat on their own PCs. Settings: phase-loop\settings.json.
title Nebula - phase loop (Ctrl+C to stop)
cd /d "%~dp0.."
set "PY=backend\.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=py"
"%PY%" phase-loop\phase_loop.py %*
if errorlevel 1 pause
