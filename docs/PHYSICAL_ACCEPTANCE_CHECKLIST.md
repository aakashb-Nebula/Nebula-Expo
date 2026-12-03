# NEBULA ECI — physical exhibition acceptance checklist

Everything here must be done on the real hardware before the exhibition. **None of it has been performed yet**: all
testing so far ran in headless Chrome on one development PC. Tick each line only after doing it, and write the result.

Setup: laptop runs the backend (:8000) and frontend (:5173); six display PCs open `http://<laptop-ip>:5173/display/phase-1`
… `/display/phase-6` in Chrome kiosk mode; employee phones open `/employee`; the admin opens `/controller` on the laptop.

| # | Test | How | Expected | Result / date / by |
|---|---|---|---|---|
| 1 | Network | All seven screens and two phones on the exhibition Wi-Fi (Private profile, firewall rule for 5173) | Admin shows six stations online, phones online | |
| 2 | Screen-to-phase mapping | Note which physical PC shows which URL | PC k shows "Phase k" on its idle screen | |
| 3 | First visitor end to end | Identify a company on the laptop | Laptop: Welcome + Phase 0 (20 s) → PC1 Phase 1 (15 s) → PC2…PC6 (27 s each) → contact form on PC6 | |
| 4 | Concurrency | Identify a second company while the first is on PC2; a third while both run | Laptop never waits for the display PCs; each PC shows one company; nobody is interrupted | |
| 5 | Footage playback | Watch Welcome/Phase 0 on the laptop and Phase 1 on PC1 | Real industry footage plays smoothly; text readable; no stutter | |
| 6 | PC disconnect | Unplug PC3's network for 30 s during a visit, then reconnect | Admin shows PC3 offline; the visitor waits on PC2 (nothing lost); PC3 resumes allocation on reconnect | |
| 7 | Backend restart | Stop and start the backend mid-presentation | Running visitors show INTERRUPTED; admin **Recover** returns them to their line; waiting visitors keep their place | |
| 8 | Browser refresh | Refresh a display PC and an employee phone mid-phase | The phase continues from the right second; nothing restarts | |
| 9 | Employee phones | Sign in NKL1/NKL2 on two phones; claim visitors; Pause / Explain / Next / Previous | Only own visitors controllable; every screen follows; "Done" shown after each action | |
| 10 | Camera identification | Hold 10 real company logos / badges in front of the laptop camera in hall lighting | Correct company proposed and confirmed by the visitor; unknown logos offer voice / search / add | |
| 11 | Voice identification | 10 visitors say their company in the noisy hall (different accents) | What was heard is shown; matches need a clear yes; unknown names offer "Continue as …"; greetings and chatter are ignored | |
| 12 | Readability | Stand at visitor distance from each display | Captions and overlays readable; nothing cut at the screen edges (check each display's scaling) | |
| 13 | Contact form | Submit a real contact on PC6 | Saved, thank-you shown, PC6 freed for the next visitor; the record appears in the admin history | |
| 14 | Network interruption | Drop the Wi-Fi for 20 s | Screens reconnect by themselves; no visitor skips or repeats a phase | |
| 15 | Admin add next company | Add a company from the admin while three visitors run | Queued; the laptop starts its Phase 0 as soon as it is free | |
