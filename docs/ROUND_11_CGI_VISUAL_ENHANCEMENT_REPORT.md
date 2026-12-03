# NEBULA ECI — Round 11: CGI industry visuals (2026-12-03)

**Status: proof of concept complete. The full rollout to the remaining industries and to Phases 1–6 is waiting for
your approval of the visual direction (spec §7).**

All tests ran on one development PC, in pytest and headless Chrome. Chrome rendered WebGL on this PC's Intel UHD
integrated GPU through ANGLE/Direct3D 11. **No physical display PC was used.** Nothing was committed or pushed. No
footage, credit, asset, cache or data was deleted.

## 1. What the proof of concept is

The low-poly Welcome diorama is replaced, for four industries, by a real-time CGI scene. It is rendered in WebGL with
physically based materials, procedural studio lighting (a code-generated environment, not a photo), soft shadows,
contact occlusion and tone mapping. It is then composited into the film's 2D canvas in exactly the place the diorama
stood.

The rest of the frame is the Round 10 restoration, untouched: text, card, typography, colours, background, phase
rail and timing. The work-area labels, the left-to-right build and the "information rises into ECI" points are the
same mechanism as before.

| Sector (plan) | Work areas | What is modelled and moving |
|---|---|---|
| Agriculture · Agro-processing | Fields · Harvest · Storage · To market | **Fields:** a growing crop in rows; a linear-move irrigation system (towers on wheels, truss, drop hoses, spray) travels the field; field sensor posts blink. **Harvest:** a combine (cab, grain tank, header with cutter bar and turning reel, unloading auger) cuts its swath, with standing crop ahead and stubble behind; a tractor pulls a grain cart alongside and the cart fills. **Storage:** corrugated grain bins (stiffeners, conical ribbed roofs, caged ladder, aeration fan); grain runs from the bucket-elevator head down the spouts. **To market:** a weighbridge whose display settles to a weight ("slip ready") under a loaded truck; the grading deck shakes, a sack fills at the bagger, and sacks ride the belt to the stacks. |
| Manufacturing · Precision machining | Machining · Assembly · Quality check · Dispatch | **Machining:** two vertical machining centres; through the door glass the spindle steps down and the table feeds the part; the operator screen draws the toolpath; stack light. **Assembly:** a six-axis robot, solved with real inverse kinematics, picks a machined part from the tray and places it on the line. **Quality check:** a vision arch lights as each part passes; a bridge CMM probes touch points on a part while its screen plots deviations. **Dispatch:** a forklift carries a wrapped pallet to the lane, sets it down and reverses. |
| Healthcare · Hospitals & clinics | Reception · Wards · Diagnostics · Pharmacy | **Reception:** a curved desk with screens, a check-in kiosk, waiting seating and a "now serving" display. **Wards:** three adjustable beds (rails, raised backrest), patient monitors drawing a live ECG and SpO2, IV stands, privacy screens, a nurses' station with ward screens. **Diagnostics:** the CT couch slides into the gantry and the scan fan turns; an ultrasound cart; a control desk with slice images behind glass. **Pharmacy:** stocked shelving, a dispensing cabinet whose picker moves, the counter, a medication trolley. **The patient's record travels the clinical path** (desk → ward → nurses' station → CT → pharmacy) within the Welcome. |
| Logistics · Warehousing | Stock & reorder · Pick & pack · Dispatch & e-way bill · Shipment tracking | **Stock:** selective racking (blue frames, orange beams, stocked pallets); a reach truck drives the aisle forks-first, turns, lifts and puts a pallet away. **Pick & pack:** packing benches (scale, label printer, screen), a carton-flow rack, cartons on a powered roller line. **Dispatch:** the dock edge with levellers and bumpers, two trailers backed on, wrapped pallets staged, a dispatch terminal turning green. **Tracking:** at the gatehouse the barrier lifts, the truck leaves, and its route to the next stop is traced live. |

Every object comes from the sector's own records in the plan; nothing is invented:

- **Agro-processing:** grower records, weighbridge slips, grading sheets, processing logs.
- **Hospitals:** appointments and front desk, clinical records, administration and billing.
- **Logistics / warehousing:** gate logs, dock schedules, inventory records, TMS, shipment planning.
- **Machining:** machines and sensors, production and shop-floor execution.

No equipment shows a manufacturer's livery.

**Evidence** (`docs/round11/`, four images per sector):
- `poc_<sector>_before_after.jpg`: the Round 10 diorama and the CGI scene at the same instant (4.0 s) in the same
  Welcome composition.
- `poc_<sector>_detail.jpg`: both scenes at full size (990 × 540 px of the 1920 × 1080 frame).
- `poc_<sector>_motion.jpg`: one Welcome, frame by frame (0.8 / 1.8 / 2.8 / 3.8 / 4.8 s).
- `poc_<sector>_motion.gif`: the scene moving, 0.4–5.0 s.

## 2. Self-evaluation against your brief

**What meets the direction**
- No photographs, stock images or video. Every surface is generated in code: geometry, materials, speckle and
  corrugation, normal maps, screen contents. The test pages made **0 photo or video requests**.
- The objects are recognisable, correctly proportioned equipment, not toys: VMC enclosures with doors and spindles,
  a six-axis robot, a CMM, selective racking, a reach truck, a CT gantry, hospital beds, a combine, grain bins and a
  weighbridge.
- The motion is controlled and purposeful: machines work, product flows, the record or shipment travels. There are
  no random particles or floating objects.
- The original composition, text and timing are unchanged. Only the diorama area differs.

**Where it falls short of "high-fidelity CGI", honestly**
- **On-screen size.** The Welcome gives the scene about 950 × 500 px beside the company card, and that is kept. At
  this size it reads as a clean digital-twin overview. Fine detail (cable dress, tread, panel seams) is only visible
  in close-ups.
- **Look.** Real-time rendering on an integrated GPU, so there is no ray tracing, global illumination or
  screen-space ambient occlusion. Contact shadows are approximated. Materials are physically based but mostly
  untextured, apart from procedural speckle and corrugation. It looks like a premium real-time digital twin, not an
  offline render.
- **People are not modelled.** Stylised figures risk looking cartoonish; realistic ones are out of scope without
  assets.

**Options if you want it to look richer, at extra cost**
- Screen-space ambient occlusion and bloom (three.js post-processing, no new library). About +3–5 ms per frame on
  this GPU.
- A slow camera push-in during the Welcome. Composition stays the same, and close-up detail would show.

## 3. Architecture (one reusable system)

| Layer | Where | Per industry? |
|---|---|---|
| Presentation UI (layout, type, colour, text, phase timing) | `levels.ts`, `core.ts` (Round 10, unchanged) | No |
| Industry family and labels | `dioramas.ts` `familyOf` + `LABELS` (unchanged) | Yes |
| CGI front door: on-demand load, fallback, `?cgi=0` switch | `cgi/index.ts` | No |
| Renderer: WebGL, lights, environment, shadows, floor, build-from-floor, projection for labels | `cgi/engine.ts` | No |
| Materials, procedural textures, geometry helpers | `cgi/kit.ts` | Shared |
| Reusable equipment models (conveyor, pallet / load, forklift, six-axis robot with IK, truck) | `cgi/parts.ts` | Shared |
| Family scenes: composition and animation sequences | `cgi/machining.ts`, `agri.ts`, `healthcare.ts`, `logistics.ts` | Yes |
| Family → scene registry | `cgi/scenes.ts` | Data |
| Label placement (shared by CGI and original; long names never overlap) | `dioramas.ts` `labelsAt` | No |

How it behaves:
- **Fallback:** a family without a CGI scene, a device without WebGL, or any render error falls back to the original
  diorama automatically. `?cgi=0` forces the original.
- **Loading:** three.js is in its own chunk (`vendor-three`, 570 kB, 143 kB gzipped) plus the scenes (`engine`,
  62 kB). It is fetched only when a film prepares and is never preloaded on the homepage. The scene is built and its
  shaders compiled while the film prepares; after 5 s without it, the original diorama is used.
- **Accent colour:** the sector colour is a shared material recoloured each frame, so each family is built once.

## 4. Tests so far (headless, this PC)

| Check | Result |
|---|---|
| Type check | pass |
| Production build | pass; no size warning (three.js in its own chunk) |
| 4 PoC sectors: renders | 4 × 48 frames, 0 page errors, 0 photo/video requests |
| Real exhibition path, laptop Phase 0 (healthcare), CGI vs `?cgi=0`, same load | playback rate **1.000** both. Frame p50 8.3 vs 4.3 ms, p95 12.6 vs 12.4 ms, frames over 33 ms 10 vs 13 |
| PC1 / PC2 | rate 1.000 / 1.001. Unaffected: no CGI scene there yet |
| Timings | not touched: no caption, narration, transition, film or scheduler timing was changed |

## 5. A testing mistake this round (reported in full)

- **What happened.** The first test Vite (:5174) was started without `NEBULA_BACKEND`, so its `/api` proxy pointed at
  **your running backend on :8000**. During two perf-probe runs and one debug run, browser pages loaded through it.
- **What reached your backend.**
  - The homepage created blank visitor sessions. These live in memory only (`visitor_orchestrator.start_session`): no
    file, no Supabase, and they are gone when :8000 restarts.
  - Two display pages briefly registered as connected Phase 1 and Phase 2 stations.
- **What did not.** No visitor, company, queue or presentation record was created by my scripts; their API calls
  went to the scratch :8001. A read-only check of your show state found no session from my runs. The one recent
  session ("Apex Coco", waiting on the laptop) does not match anything my scripts did, so it looks like your own use.
- **Fix.** All further testing used a new Vite on :5175 with `NEBULA_BACKEND=http://127.0.0.1:8001`.
- **Still running.** The misconfigured :5174 Vite is still running, because stopping it was blocked by a permission
  check. It is idle. You can close it (PowerShell:
  `Get-NetTCPConnection -LocalPort 5174 -State Listen | % { Stop-Process -Id $_.OwningProcess }`).

## 6. Not done yet (after your approval)

1. **The other 16 families**, built from their data:
   - machining variants: fluid / pumps, foundry, textile, electrical;
   - energy, construction, mining, recycling, trading, retail, hospitality, education;
   - office, finance, professional, agency.
2. **Subsector differences** where the data supports them, for example agri farming vs agro-processing, and
   hospitals vs medtech vs wellness.
3. **Phases 1–6**: carry the CGI objects into the phase visuals, including Phase 6 (digital twin / simulation), without
   changing layouts.
4. **The 19 % icon fallback and the finance mapping gap**, from verified data, reporting anything that cannot be
   resolved.
5. **All 66 combinations:**
   - renders: no media, no clipping or overlap, correct objects;
   - six-PC concurrency (`pipeline6`);
   - the backend suite;
   - performance on every screen.
6. The full before/after set and the final report.

## 7. Requires physical testing

- The frame rate of the WebGL scene on the actual laptop and display PCs and their graphics drivers.
- Legibility of the scene from visitor distance.
- `docs/PHYSICAL_ACCEPTANCE_CHECKLIST.md`.
