# Starting the exhibition

One file to double-click on each machine.

| Machine | File | What it does |
|---|---|---|
| This PC (Nebula3) | `Start-Visitor-Flow.bat` | **The visitor flow in one file:** stops anything running, sets the robot brain to the visitor flow, starts the brain, backend and screens, and opens the six robot monitors (M1, Phases 1-5). TV 1 / TV 2: `Start-TV-1.bat` / `Start-TV-2.bat` on their PCs |
| Laptop | `Start-Laptop.bat` | Starts the robot brain, the app backend and the app screens (three windows: keep them open) |
| Laptop | `Start-Sector-Decks.bat` | The same as `Start-Laptop.bat` (both run every phase, 0-6, on the visitor's sector deck). For the personalised film's Welcome + Phase 0 instead: `Start-Laptop.bat -Film`. Run `Stop-All.bat` first to change the mode of a running app |
| Tunnel PC A | `Start-PC-A.bat` | Opens Phase 1 on the left monitor and Phase 2 on the right, full screen |
| Tunnel PC B | `Start-PC-B.bat` | Opens Phase 3 (left) and Phase 4 (right) |
| Tunnel PC C | `Start-PC-C.bat` | Opens Phase 5 |
| Tunnel PC D | `Start-PC-D.bat` | Opens Phase 6 (M6, then the contact form) |

Start the laptop first. If a tunnel PC is started first, it waits for the laptop by itself.

## Setting up (once)

**Laptop**
- The app must already work as described in `docs/CONNECTIVITY_AND_NETWORKING.md` (backend `.venv`, certificate, firewall).
- Double-click `Start-Laptop.bat`. When it says OK, open `https://<laptop>:5173/tunnel/` and enter the robots' IP
  addresses (untick **Pretend**, press **Save and connect**).

**Each tunnel PC**
- Install Google Chrome.
- Copy two files from this folder to the PC (for example to the Desktop): `tunnel-pc.ps1` and its own
  `Start-PC-A.bat` / `B` / `C` / `D`.
- Open the `.bat` file in Notepad and check the laptop's name on the line `set LAPTOP=EDITH`
  (its name or IP address). If the laptop uses plain http, change `set SCHEME=https` to `http`.
- Trust the laptop's certificate once (`docs/CONNECTIVITY_AND_NETWORKING.md`, step 3b).
- Windows display settings: **Extend these displays**, and Power > **Turn off my screen: Never**.
- Double-click the `.bat` file. If the two screens come up the wrong way round, swap the numbers on the line
  `set PHASES=1,2` (so `2,1`).

## Start by itself when switched on

Open a command window in the folder with the file and run it once with `-Install`:
```
Start-PC-A.bat -Install
Start-Laptop.bat -Install
```
From then on it starts every time Windows signs in. (Set Windows to sign in by itself, or someone has to sign in.)
`-Uninstall` stops it. `-DryRun` only shows what it would do.

## Good to know
- Double-clicking a file again is safe: the laptop skips what is already running, and a tunnel PC closes its old
  screens and opens them again.
- To close a screen: Alt+F4.
- Phase 0 (laptop) is started as before.
- Staff phones: on the laptop open `http://localhost:5173/robots`, type the PIN (shown in the Robot brain window),
  go to **Phones** and press **Start phone server**. The addresses for the phones are shown there.

## Audio routing (which speaker each monitor uses)

Open `http://localhost:5173/audio` on the laptop (`Start-Panels.bat` opens it too). Choose the device for Speaker A,
Speaker B and the TV, and which of them each display uses (default: Monitors 1-3 Speaker A, 4-5 Speaker B, 6 the TV).
Save: every display window moves its sound at once, no restart. "Test" plays a display's own test sound on its own
speaker (Monitor k beeps k times); "Test all displays at once" plays them all together. The display windows must be
opened by the start scripts (they allow Chrome to see the speakers' names without a dialog). The setting is saved in
`backend/storage/processed/exhibition/audio_routing.json`.
