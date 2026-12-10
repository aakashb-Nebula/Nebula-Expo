@echo off
rem Plays the phase decks one after another, in a loop, with their narration - to test the sound.
rem Does not touch the show, the visitors or the robots. Start the app first (Start-Laptop.bat).
rem   Test-Deck-Audio.bat                          all 54 decks, full screen on the main display
rem   Test-Deck-Audio.bat -Sector agri             one sector (agri, education, it-saas, healthcare, hospitality,
rem                                                logistics, manufacturing, marketing, agencies)
rem   Test-Deck-Audio.bat -Phase 4                 Phase 4 of every sector
rem   Test-Deck-Audio.bat -Sector agri -Phase 2    one deck, again and again
rem   Test-Deck-Audio.bat -Monitor 3               on the third monitor from the left
rem   Test-Deck-Audio.bat -Window                  in a normal window
rem Keys: Space pause / play, N next, P previous. Alt+F4 closes it.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0test-deck-audio.ps1" %*
timeout /t 5
