@echo off
rem The laptop: robot brain, app backend and app screens.
rem Double-click to start. To start by itself when the laptop is switched on: run "Start-Laptop.bat -Install" once.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0laptop.ps1" -Launcher "%~f0" %*
timeout /t 15
