@echo off
rem All robots do the Nebula Dance together with the Nebula logo, until Ctrl+C in this window (robots released).
rem Optional: resync every N seconds, e.g. Start-Nebula-Dance-Loop.bat -ResyncSeconds 120
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0nebula-dance-loop.ps1" %*
