@echo off
rem LOCAL TEST ONLY: dummy robots + the real robot brain (real settings.json, real addresses, redirected to the
rem dummy robots by redirect\sitecustomize.py) + the test panel. No app: the panel's monitors show the brain's frames.
rem For the whole show (app, backend, panels, real display pages): Test-Nebula.bat.
rem Do not run this while the real robot brain is running: both use port 8787.
cd /d "%~dp0"
start "SIM - dummy robots (keep open)" cmd /k "set PYTHONPATH=&& python sim_robots.py"
timeout /t 2 /nobreak >nul
start "SIM - robot brain, redirected (keep open)" cmd /k "set PYTHONPATH=%~dp0redirect&& cd /d ..\show-controller&& python show_controller.py"
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:8790/
