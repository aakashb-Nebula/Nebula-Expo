@echo off
rem The laptop, with every phase on the sector decks: robot brain, app backend and app screens. Start-Laptop.bat does the
rem same now (sector decks are the default; Start-Laptop.bat -Film for the film's Welcome + Phase 0).
rem Phase 0 (laptop and TV 1) plays the visitor's sector deck instead of the film's Welcome + Phase 0.
rem Phases 1-6 play the same sector decks as always (9 sectors x 7 decks, Phases 0-6: frontend\public\phase-decks).
rem All other videos (the films, the robot letters, the ball game) are used as they are.
rem
rem If the app backend is already running in film mode it keeps the film for Phase 0: run Stop-All.bat first.
rem Then open the screens as usual (Start-All-Screens.bat, Start-TV-1.bat, Start-TV-2.bat, Start-Panels.bat).
rem To start like this by itself when the laptop is switched on: run "Start-Sector-Decks.bat -Install" once.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0laptop.ps1" -SectorDecks -Launcher "%~f0" %*
timeout /t 15
