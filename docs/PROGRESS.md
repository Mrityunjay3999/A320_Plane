# Progress

Spec updated 2026-11-28 to the new master prompt: adds section 7A (full FMGS/MCDU with a free nav database), 7B (completeness items), 10A (3D flight deck), a stronger Phase 5 acceptance (full FMGS preparation), and Phases 10 (3D) and 11 (7B, VR, walk-around). No existing requirement removed.

## ECAM completion, part 1 (2026-11-28)

- **Alerts: 32 → 65.** Ported from FBW PseudoFWC.ts (codes, levels, flight-phase inhibits, SD page; activation from trainer state, line cited): IDG 1/2 DISCONNECTED, EMER GEN 1 LINE OFF, OVER SPEED VMO/MMO and per flap setting (1, 1+F, 2, 3, FULL), ATC/XPDR STBY, ENG DUAL FAILURE (with conditional lines), ENG REV SET, THR LEVERS NOT SET (FLX/TOGA lines), FWD CARGO SMOKE (test), A/SKID N/WS OFF, PARK BRK ON (in flight), PARK BRK LO PR, BRK Y ACCU LO PR, BRAKES HOT, GEAR NOT DOWNLOCKED, GEAR NOT DOWN, GEAR NOT UPLOCKED, RAT FAULT, L / R / L+R WING TK LO LVL, EXCESS CAB ALT, PACK 1/2 OFF, T.O SPEEDS NOT INSERTED, T.O V1/VR/V2 DISAGREE. Trainer-authored (not in FBW at the pinned commit): AC BUS 1/2, AC ESS BUS, DC BUS 1/2, DC ESS BUS FAULT.
- **LAND ASAP** memo (red for engine fire / ELEC EMER CONFIG, in flight).
- **Secondary failures** (*F/CTL, *FUEL, *AIR BLEED, *HYD, *NAV, *BRAKES) on the E/WD and STATUS page while a primary failure (bus fault, ELEC EMER CONFIG) is active; each is shown only when the simulation actually shows the degradation.
- **STATUS page**: limitations, APPR PROC, INFO, INOP SYS, secondary failures, cleared and cancelled alerts.
- **CRUISE SD page** (flight phase 6): engine fuel used, landing elevation, ΔP, cabin V/S and altitude, zone temperatures.
- Fix: the ECAM message extractor skipped FBW entries written with double quotes, so the ELEC EMER CONFIG title was missing. A new test checks every alert code and group exists.
- Tests: Vitest 336 files / 812 tests (`tests/alerts-more.spec.ts`: code coverage, scenarios on ground and in flight).
- Still missing (next): bleed faults/leaks, engine fail/oil/stall (need FADEC fault models), ADR/IR faults, smoke (avionics, lavatory), windshear/stall/GPWS (need a flight model), APPR PROC content per alert, OIL/VIB on the CRUISE page.

## 3D flight deck, visual and interaction upgrade (2026-11-28)

- **Look**: post-processing (ambient occlusion N8AO, bloom so lit legends/LCDs glow, outline on hover, ACES tone mapping, SMAA, vignette), soft sun shadows, image-based reflections, rounded/bevelled geometry everywhere (pushbutton caps, bezels, knurled knobs with metal skirts, moulded glareshield hood, consoles, seats), paint grain on light plates with screw heads, backlit captions that glow with the INTEG LT knobs (overhead/pedestal) or in night mode, carpet and fabric textures, gradient sky with sun, airport (runway with markings, taxiway, buildings, hills), night sky with stars and runway edge lights. Graphics quality High / Medium / Low (button in the 3D bar).
- **Interaction**: hover outline + tooltip (name, current position, how to operate), drag to turn selectors and FCU knobs, drag levers (thrust, flaps, speed brake, park brake, slot levers), mouse wheel on knobs, guarded ENG MASTER levers lift then move, double-click any panel/screen to fly to it, Space/Esc back to the seat, arrow keys to look around, breadcrumb of the current view.
- **Parity (proved by `tests/e2e/parity3d.mjs`)**: every interactive element of the 2D cockpit views exists in 3D (324 panel controls; MCDU 1 and 2: 69 keys each; ECP 17; clock 4; MASTER WARN/CAUT 2), and a full procedure (cold & dark → BAT → EXT PWR → APU start → APU BLEED → IGN/START → ENG MASTER 2 → engine stabilised → NORM) is done with 3D clicks only.
- Fixes found by these tests: the parking-brake click zone covered the ENG panel; the pedestal rear panels sat level with the pilot's eye (now forward of the seat, behind the thrust levers, as in the aircraft).

## Phase 10 rework: true 3D flight deck from the captain's seat (2026-11-28)

The first 3D view placed the flat 2D panels in a 3D room. It is replaced by a modelled cockpit:
- Every one of the 324 controls is a 3D object generated from `panels.json` (`apps/web/src/three/Controls3D.tsx`): pushbuttons with lit two-part legends (FBW light logic) that travel in when pushed, red fire pushbuttons, hinged guards, rotary selectors with pointer knobs and engraved position marks, bat-handle toggle switches, LCD readouts, FCU/EFIS knobs with their windows (sides turn, centre push, hold centre to pull), slider levers. Panel faces (titles, captions, screws) are drawn on the board textures. All actions go through the same `operate()` as the 2D panels.
- Screens: PFD, ND, E/WD, SD, ISIS and both MCDU screens are live textures of the real display components (`Devices3D.tsx`, hidden "display farm" + SVG→texture at ~6 Hz). The MCDU keyboards, ECP keys, clock buttons and MASTER WARN/CAUT are 3D keys laid out like the real units; pressing one presses the same handler as in 2D.
- Cockpit shell: windshield with centre post and side windows, glareshield hood, FCU/EFIS face, main panel with six DUs, ISIS, clock, gear panel, pedestal (ECP, MCDUs, thrust/speed brake/flaps levers, park brake, then ENG, RMP, ACP, ATC, weather radar, trims), overhead forward and aft, side consoles with sidesticks and tillers, rudder pedals, seats, floor, ceiling, reflections (RoomEnvironment).
- Default view: the captain's eye point, seated; drag to turn the head, wheel to zoom; quick views C F O A G M D X.
- E2E `tests/e2e/cockpit3d.mjs`: all 324 controls modelled, no flat DOM panels in the scene, 3D pushbutton/selector/FCU knob clicks from the seat, levers, quick views.

All phases 0–11 have been worked through (Phase 8, the optional flight model, is deferred). Open items are listed per phase under "Gaps" and in UNVERIFIED.md.

## Phase 11: Completeness items, VR, walk-around — DONE WITH GAPS (2026-11-28)

7B items:
1. **Variants**: A320neo (CFM LEAP-1A26) only, as in FBW. No ceo variant: FBW provides no CFM56/V2500 logic and FlightGear is cross-check only. Documented, not built.
2. **Ground services** (Instructor): GPU, ground air, chocks, passenger door 1L, catering door, forward/aft cargo doors (FBW cargo door actuators), refuelling to a target, boarding, pushback with tug (flight profile), ground crew call. The **DOOR/OXY page** now shows the door states.
3. **Weight and balance / loadsheet**: passengers and cargo are boarded through **FBW's payload model** (stations A–D, four cargo holds), which computes ZFW, ZFW CG and GW; refuel fills outer → inner → centre tanks; "Send to INIT B" fills ZFW/ZFWCG/BLOCK in the MCDU.
4. **Take-off performance**: **FBW's A320-251N take-off performance calculator** (`a32nx_takeoff.ts`, 3700 lines of FBW tables) runs unmodified through two small shims for the MSFS SDK lookup tables and the FBW SDK types. "Compute T.O perf → MCDU" sends V1/VR/V2, FLEX, CONF and THS (from FBW's CG) to PERF TAKE OFF.
5. **Checklists**: `data/checklists.json` generated from the training checklists (9 checklists, 55 items, verified/operator-variable flags). FlightGear cross-check not done (not vendored).
6. **Weather**: METAR input (wind, visibility, temperature/dew point, QNH in hPa or inHg, rain/snow/drizzle, cloud and ceiling, CAVOK); drives FBW's ambient temperature (ISA deviation also in flight), pressure, wind, precipitation and in-cloud; icing conditions flag for anti-ice training.
7. **Time controls**: pause, 1×–8× (Phase 2), plus instant IRS alignment (FBW's own instant-align setting), skip 1 min, skip APU start, skip 5 min. Scores use sim time.
8. **Virtual PM**: announces new ECAM warnings/cautions and the first action, asks to confirm guarded critical controls (fire pbs, ENG MASTER, IDG, RAT, DITCHING), take-off callouts (one hundred knots, V1, rotate, positive climb) and landing (spoilers, reverse green); speech synthesis when sound is on. Online two-person crew: out of scope (future work).
9. **In-app manual**: Phase 9.
10. **Persistence**: snapshots (sessions), training progress and settings in **IndexedDB** (mirrored to localStorage), restored at start-up; export/import of everything as one JSON file.
11. **Hosting**: static PWA on GitHub Pages, offline after first load (Phase 9); README has the deploy steps.
12. **Quality gates**: CI runs Rust + FADEC parity, all Vitest suites (incl. per-control and per-flow tests), type check, build, deploy, then all 9 E2E scripts (screenshots uploaded as an artifact). No separate linter (type check only).
13. **Legal notices**: start screen and manual (Phase 9).

**VR (10A.7)**: "Enter VR" on the 3D flight deck starts a WebXR immersive-vr session at the captain's eye point; controller rays operate the 3D levers. Not tested on a headset (none available); the live 2D panels are CSS3D and are not visible inside VR (they would need to be rendered to textures). Without WebXR the button reports "no headset" (E2E).
**Walk-around (10A.8)**: Walk-around view (key 8): procedural A320-like exterior with 11 inspection points (clockwise from the left forward fuselage), "go to" camera moves, tooltips with what to check. The training flow "Exterior walk-around" is validated point by point; the E2E completes it from the 3D exterior with a score of 100.

Tests: Vitest +11 (FBW performance, METAR, loadsheet, fuel, FBW boarding/CG), E2E `tests/e2e/phase11.mjs` (10 checks), all E2E via `npm run e2e` (`tools/run-e2e.sh`).

## Phase 10: 3D flight deck — DONE WITH GAPS (2026-11-28)

Launch: `npm install && npm run dev`, open http://localhost:5173, then press **7** (or the "3D flight deck" tab). Live site: same tab.

- **Technology**: Three.js 0.170 + React Three Fiber 8 + drei 9 (all MIT), loaded on demand (separate 840 kB chunk) so the 2D trainer stays light.
- **Model**: procedural, built in code (`apps/web/src/three/Cockpit3D.tsx`): floor, roof, side walls and consoles, windshield with frames and side windows, glareshield hood, main panel and knee panel, pedestal, overhead housing, two seats, two sidesticks. Original geometry with approximate A320 proportions; no Blender (not available in the build environment), no MSFS or Airbus assets.
- **Live panels**: the real 2D panels are placed in 3D with CSS3D transforms at real-world scale (overhead fwd 0.95 m wide, pedestal 0.5 m, DU row 1.4 m...): overhead forward and aft, glareshield (EFIS, FCU, MASTER WARN/CAUT), PFD/ND/E-WD row, ISIS/clock/SD/gear row, ECP and both MCDUs, pedestal rear panels. Every control works exactly as in 2D (same `operate()`), including guards, knobs, MCDU keys and explain cards.
- **3D levers** (raycast meshes, click ahead/behind to move one detent, animated from the sim variables): both thrust levers, speed brake, flaps, parking brake, gear lever. Sidesticks are visual only (no flight model).
- **Views and camera**: quick views (keys) **C** captain seat, **F** first officer seat, **O** overhead forward, **A** overhead aft, **G** glareshield/FCU, **M** main panel/ECAM, **D** pedestal, **X** outside through the windshield. Drag the background to look around, mouse wheel to zoom. View bar at the bottom.
- **Environment**: sky and ground with a runway that scrolls with ground speed and drops away with height (follows the Phase 7 flight profile); day/night toggle; dome light follows the DOME switch (OFF/DIM/BRT).
- **Tests** (`tests/e2e/cockpit3d.mjs`, 19 checks): all 324 controls present in 3D (panel or mesh), 8 quick views reach their pose and render non-blank images, a raycast click moves thrust lever 1 IDLE→CL and back and the mesh animates, flaps lever moves one detent from a 3D click, the BAT 1 pb works inside the 3D overhead, night toggle, no page errors.
- Gaps: fps target not measurable in the container (headless software renderer gives about 3 fps; the scene is small: ~60 meshes plus the CSS3D panels). Panels are always drawn above the 3D geometry (CSS3D layer), so a mesh cannot hide a panel. Sidestick, tiller, rudder pedals, pitch trim wheels and ENG MASTER levers are not 3D meshes (the trim and ENG MASTER controls work on the 3D pedestal panel). No positional audio yet (clicks are not panned). VR (10A.7) and walk-around (10A.8) belong to Phase 11.

## Phase 9: Polish — DONE WITH GAPS (2026-11-28)

- **Overhead aft panel** (new view, key 3): emergency C/B panel (ESS TR, STAT INV, AC/DC ESS SHED, TR 1/2, RA 1/2, EGPWS). FBW has no C/B model, so a pulled C/B fails the FBW element it feeds (trainer mapping, unverified; tests prove AC/DC ESS SHED lose power and recover). Maintenance panel: BLUE PUMP OVRD and HYD LEAK MEASUREMENT G/B/Y valves are FBW Rust; APU AUTO EXTING TEST/RESET, FADEC GND PWR, SVCE INT OVRD, AVIONICS COMPT LT, OXY TMR RESET are stored only (INOP in FBW too). Cockpit door control, ELT, FMS load and jump-seat reading light are stored only. 316 controls in total.
- **PWA**: web manifest, original icons, a build-generated service worker that precaches the app, the WASM and fonts. Verified by E2E: the app reloads and runs offline.
- **In-app manual** (Help, key H): first-run start screen with the unofficial-trainer disclaimer and quick start, tutorial (how to operate each control type), controls by area, keyboard shortcuts, glossary (60+ abbreviations), "What is simulated" (live coverage numbers plus the whole UNVERIFIED list) and Sources & credits (CREDITS.md).
- **Keyboard**: 1–7 views, T training, I instructor, E explore, H/? manual, P pause, +/− sim speed, Esc closes drawers; controls stay reachable with Tab.
- Tests: Vitest 333 files / 795 tests; E2E `tests/e2e/manual-pwa.mjs` (17 checks incl. offline reload). All E2E scripts green.
- Gaps: Lighthouse was not run in the container (no Lighthouse install; the PWA criteria it checks are covered by the E2E: manifest, icons, service worker, offline start). Per-system animated schematics (SPEC 9.5) are not done; the per-control cards and the manual cover the text part. C/B TRIPPED ECAM caution not modelled.

## Phase 8: JSBSim flight model — DEFERRED (optional phase)

Not started. The scripted flight profile of Phase 7 provides the world inputs the systems and the FWC need. A JSBSim WASM build, sidestick flying and FBW's ELAC/SEC/FAC/FMGC (C++, needs Emscripten) remain open items.

## Phase 7: Flight phases via scripted profiles — DONE (2026-11-28)

- **FWC flight phases 1–10** ported line by line from FBW `FwsLegacyFlightPhases.ts`, with FBW's NXLogic confirm, memory and monostable nodes (`packages/ecam/src/phases.ts`). The old ground-only stand-in is gone from the UI.
- **T.O MEMO and LDG MEMO** (PseudoFWC 2995-3022, 7052, 7084), **T.O INHIBIT / LDG INHIBIT** (2377-2382), memo inhibition of the left memos while T.O/LDG memo shows, PARK BRK memo in phases 1, 2, 9, 10.
- **ECP T.O CONFIG** key works: T.O memo forced in phase 2/9, "T.O CONFIG NORMAL" when the configuration is good, CONFIG warnings (red, CRC): FLAPS, SLATS, SPD BRK, PITCH TRIM, RUD TRIM, PARK BRK ON (phase 3), with FBW's memory-node behaviour on the take-off roll.
- **Flight-phase inhibition** now real: e.g. GEN 1 FAULT during the take-off roll stays hidden in phases 3–5 and appears in phase 6.
- **Scripted flight profile** (`packages/flight`): a kinematic world (not a flight model) that responds to thrust levers, parking brake, flaps and gear: taxi, take-off roll (rejected take-off when levers go to idle), rotation at VR, climb, cruise, descent, 3° approach with flare, rollout, taxi in. It writes FBW's world inputs through a new WASM call `setWorld` (one input-log event per update, so snapshots replay it). Instructor station: start/stop, taxi, descend, skip to runway/cruise/final, live FWC phase readout.
- **Cold & dark audit**: a new test checks every FBW-owned control starts at its documented position. It found five values MSFS normally seeds: parking brake was released, gear lever UP, A/SKID OFF (so autobrake could never arm), ND not in ARC. All fixed in the Rust cold & dark state.
- **Fixes**: SD WHEEL brake temperatures are ARINC words (showed garbage numbers), MCDU flex temperature now feeds the FWC.
- Tests: Vitest 309 files / 739 tests incl. `tests/flight.spec.ts` (a full flight through phases 2→3→4→5→6→7→8→9→10→1 with memos, inhibits and CONFIG warnings; rejected take-off 4→8→9; CONFIG PARK BRK; CONFIG trims/speed brake on the T.O CONFIG test). New E2E `tests/e2e/flight.mjs` (taps only: T.O CONFIG memo, take-off to phase 5).
- Gaps: no radio altimeter model (the profile provides the height); trims and speed brake come from stand-ins because FBW's FCDC/FAC are C++; the FWC "RCL overrides inhibit" path is not modelled; a restored snapshot keeps the world state but stops the profile.

## Phase 6: Training engine — DONE (2026-11-28)

- `packages/training`: Session engine validating steps against live sim state (variables, controls operated, FMGS state, trainee confirmation for reminders). Steps can share a group (any order inside it).
- **Modes**: Guided (step text and glowing controls), Practice (no prompts; text hint after one deviation, highlight after two), Exam (no help, sim-time timer, critical error fails the run).
- **Error detection**: order errors (a later step's control used early), wrong controls, critical errors per flow (wrong engine, fire pb without fire, RAT on the ground, IDG disconnect, gear up on the ground…), omissions (skip).
- **Scoring**: steps completed % − 5 per order error − 3 per wrong control − 2 per hint (not in exam); a critical error caps at 40 (0 in exam); pass at 80 with no critical error. Time is sim time.
- **Content** (trainer's own wording after general Airbus SOP structure; operator-variable steps marked ◇): 8 normal flows (exterior reminder, preliminary cockpit prep, cockpit prep + FMGS, before start, engine start, after start, taxi/before take-off, after landing/parking/securing), 9 checklists (BEFORE START … SECURING, each response verified against the aircraft), 4 failure drills (ENG 1 FIRE ground, GEN 1 FAULT, HYD G SYS LO PR, APU FIRE) with automatic setup (preset + failures).
- **UI**: Training drawer (mode, list with best score, progress export/import/clear), sticky step banner (step, timer, Confirm/Skip/End, deviation warning), highlight pulse on the controls, debrief with score breakdown and timeline. Progress is stored in the browser (localStorage) and can be exported as JSON.
- **Tests**: every one of the 21 flows/checklists/drills is completed by a generic solver that uses only the real controls against the real FBW sim and must score 100 with no deviations; drill setups must raise their ECAM alert; scoring/mode unit tests. Vitest 307 files / 734 tests; new E2E `tests/e2e/training.mjs` (10 checks).
- Gaps: the drill steps are checked in a fixed order; ECAM "clear" actions (CLR) are not yet part of drill validation. Debrief has no replay of the session (the instructor snapshot replay exists separately).

## Phase 5: Glareshield, main panel, pedestal, PFD/ND, FMGS — DONE WITH GAPS

Done so far (2026-11-28):
- **Pedestal levers**: thrust levers 1/2 with detents (TOGA 45°, FLX/MCT 35°, CL 25°, IDLE, REV IDLE, MAX REV; one detent per move so reverse is reached through IDLE), flaps lever 0/1/2/3/FULL driving FBW's flap/slat computers and hydraulics, speed brake lever (RET/ARM/1/4…FULL, stored until the SEC is compiled), parking brake driving FBW's brake circuit.
- **Main panel**: landing gear lever (FBW Rust, ground interlock), gear indicators (FBW LGCIU discretes), AUTO BRK LO/MED/MAX with FBW light logic, BRK FAN, A/SKID & N/W STRG, triple brake indicator (accumulator and brake pressures).
- **Engines follow the thrust levers**: N1 from lever angle (unverified mapping), EGT and FF from FBW's corrected polynomials (TOGA: N1 92.9 %, FF 4141 kg/h, EGT 896 °C at sea level ISA).
- **ECAM**: PARK BRK and GND SPLRS ARMED memos, ENG FIRE "THR LEVER(S) IDLE" lines now active, E/WD slat/flap configuration, SD WHEEL and F/CTL pages.
- Tests: Rust 13, Vitest 186 files / 450 tests, E2E 45 checks.

Added (2026-11-28, part 2):
- **Glareshield**: FCU (SPD, HDG/TRK, ALT with 100/1000 selector, V/S/FPA knobs with push = managed / pull = selected / turn with real step sizes, managed dashes and dots; SPD/MACH, LOC, HDG-V/S/TRK-FPA, AP1, AP2, A/THR, METRIC ALT, EXPED, APPR pbs) and both EFIS panels (QNH knob with STD push/pull, FD, LS, CSTR/WPT/VOR.D/NDB/ARPT, ND mode and range, ADF/VOR switches).
- **EFIS QNH drives FBW ADIRS**: the knob value is encoded as the FCU ARINC 429 word FBW's ADIRS reads (`adirs.rs` read_arinc429); +10 hPa gives about +275 ft baro-corrected altitude (Rust test).
- **ND mode/range use FBW's encoding** (range knob = index into the 10–320 NM table). The panel validator caught that a plain 10/20/… value would have crashed FBW's EGPWC range lookup.
- **PFD (CAPT/F/O)**: attitude, speed and altitude tapes, V/S, heading, FMA column layout with AP/FD/A/THR states, QNH/STD, selected altitude; red ATT/SPD/ALT/HDG/V/S flags when the ADIRS word is invalid (NCD airspeed below 30 kt shown as the tape bottom).
- **ND**: ARC and ROSE compass, range, GS/TAS, MAP NOT AVAIL / HDG flag during alignment, PLAN placeholder; **ISIS** (attitude, speed, altitude) and **clock** (UTC, CHR, ET RUN/STP/RST).
- **Glareshield + Main view**: EFIS CAPT, FCU, EFIS F/O, MASTER WARN/CAUT, PFD/ND both sides around the E/WD and SD, ISIS, clock, gear/autobrake panel.
- Tests: Rust 14, Vitest 224 files / 534 tests (every FCU/EFIS knob: steps, limits, push/pull), E2E 45 checks.

Added (part 3):
- **Nav database** `data/navdb.json` built by `tools/build-navdb.ts` from OurAirports (public domain, fetched from its GitHub mirror): 16 airports (the 10 US airports of 7A.4 plus EGLL, LFPG, EDDF, VIDP, VABB, OMDB), 130 runway ends, 2096 navaids. FAA CIFP was not reachable from the build environment (network policy), so there are no SIDs, STARs or approaches yet.
- **MCDU x2 with a trainer FMGS engine** (`packages/fmgs`): MCDU MENU, A/C STATUS (database), INIT A (FROM/TO, ALTN, FLT NBR, COST INDEX, CRZ FL/TEMP, TROPO, IRS INIT>), INIT B (TAXI, ZFW/ZFWCG, BLOCK, TRIP/TIME, RTE RSV, ALTN, FINAL, TOW/LW, EXTRA), F-PLN (scroll, distances and courses, discontinuity, CLR to delete), LAT REV (DEPARTURE/ARRIVAL, NEXT WPT), DEPARTURE/ARRIVAL runway selection, PERF TAKE OFF (V1/VR/V2 with disagree check, FLAPS/THS, FLEX, TRANS ALT, THR RED/ACC, ENG OUT ACC), RAD NAV (VOR/ILS/ADF), PROG, FUEL PRED, DATA INDEX, DIR TO, IRS INIT, SEC F-PLN. Scratchpad rules (FORMAT ERROR, NOT ALLOWED, ENTRY OUT OF RANGE, NOT IN DATABASE, CLR short/long), colour rules (amber boxes, cyan entries, green computed, yellow temporary). Both MCDUs share one FMGC data set.
- **ND draws the FMGS flight plan** (active leg magenta).
- **Pedestal**: RMP 1/2 (standby knob, XFER swap, selector keys), ACP 1/2, ATC/TCAS (octal code), weather radar, pitch trim and rudder trim commanding FBW Rust THS/rudder trim actuators, cockpit door, switching panel, pedestal lighting, printer, DFDR event, gravity gear extension.
- Tests: Vitest 306 files / 705 tests (incl. MCDU golden KPHX→KLAX preparation and scratchpad errors), E2E 51 checks (new `tests/e2e/mcdu.mjs`).

**Phase 5 status: done with documented gaps.** The trainee can do the full cockpit preparation with in-app controls. Not met against the stricter 7A wording: the MCDU is a trainer engine, not FBW's FMGC; no SIDs/STARs/approaches (CIFP blocked); no FMS predictions, wind pages, holds, airways or SEC F-PLN activation; FMA modes and guidance wait for FBW autoflight (Phase 7/8); no ILS/VOR receiver indications.

## Phase 4: FWC warnings/cautions, failure injection UI, STATUS page, aurals — PARTLY DONE (2026-11-28)

Acceptance (SPEC section 11): all curated scenarios in section 8.3 trigger the right ECAM and actions auto-clear. **Met for the ground-testable scenarios below; the rest need flight (Phase 7), thrust levers/landing gear (Phase 5) or failures FBW does not model yet.**

What works:
- **Alert engine** `packages/ecam/src/alerts.ts`: 26 alerts. FBW-defined alerts keep FBW's level, phase inhibits, SD page, message codes and line logic order (each cites its PseudoFWC.ts line); activation is derived from system state (documented). Priority ordering (level, then time), level 3 MASTER WARN + continuous repetitive chime, level 2 MASTER CAUT + single chime, level 1 no aural, procedure lines that disappear when the action is done, agent 10 s timers, cycle memories (OFF THEN ON / IF UNSUCCESSFUL), STATUS page (limitations, INOP SYS, cleared, cancelled), STS reminder, CLR (lit when clearable), RCL, EMER CANC, failure SD page overriding the flight-phase page.
- **Glareshield warning panel**: MASTER WARN (flashing red) and MASTER CAUT (amber), press to reset and silence.
- **Failure injection UI**: FBW named failures grouped by ATA, search, inject now or after 10 s – 5 min of sim time, active list, clear all; trainer fire scenarios (ENG 1/2 fire, APU fire, ENG fire persisting after agent 1).
- **Tests**: Rust 12 (incl. fire scenarios), Vitest 169 files / 420 tests incl. 9 golden scenarios (`tests/scenarios.spec.ts`), E2E 45 checks incl. `tests/e2e/fire-drill.mjs` (ENG 1 FIRE drill with taps).

Curated scenarios (SPEC 8.3):
| Scenario | Status |
|---|---|
| ENG 1(2) FIRE on ground | Done (golden test + E2E) |
| ENG FIRE in flight, persists after agent 1 | Done (golden test, environment set to flight) |
| APU FIRE | Done (golden test). APU auto-extinguish on ground not modelled |
| ELEC GEN 1(2) FAULT, APU GEN FAULT, GEN OFF, BAT OFF | Done (golden test for GEN 1 FAULT incl. OFF THEN ON / IF UNSUCCESSFUL) |
| ELEC EMER CONFIG | Done (AC BUS 1+2 failures) |
| AC BUS / DC BUS / IDG / BAT FAULT cautions | Pending: not in FBW PseudoFWC; trainer wording to be added |
| HYD G/B/Y SYS LO PR, RSVR OVHT | Done (G SYS LO PR golden test; RSVR OVHT from FBW) |
| HYD dual failures, PTU fault | Pending (single-system alerts combine; dual-failure procedures not yet written) |
| AIR PACK 1/2 FAULT, PACK 1+2 FAULT | Done (ACSC failures, golden test) |
| CAB PR SYS 1+2 FAULT | Done (golden test). EXCESS CAB ALT needs flight (Phase 7) |
| F/CTL ELAC/SEC FAULT | Alerts present; depend on the computer stand-in until FBW computers are compiled (Phase 7) |
| FUEL, BLEED FAULT/LEAK, ENG FAIL/OIL/STALL/EGT, start faults | Pending: no FBW failure or FWC alert yet; FADEC start faults to be added |
| L/G, NAV IR/ADR, UNRELIABLE SPEED, SMOKE, windshear, TCAS, EGPWS, stall, RTO, evacuation, ditching | Pending: need Phase 5 (gear, flight instruments) or Phase 7 (flight) |

## Phase 3: Bleed, packs, fuel, hydraulics, engine start, SD pages — DONE (2026-11-28)

Acceptance (SPEC section 11): full automatic engine start on both engines matches FBW behaviour in a recorded test. **Met for the FBW parts**, with the engine-core spool-up as a documented stand-in:
- `packages/sim-core/src/fadec.rs`: FBW FADEC ported to Rust (engine state machine OFF/ON/STARTING/RESTARTING/SHUTTING, starter logic, start and shutdown procedures, idle parameters). Coefficients are read from FBW's own headers at build time (`build.rs`), not copied.
- **Parity test** (`tests/fadec_parity.rs`): FBW's `Polynomials_A32NX.hpp` and `Tables1502_A32NX.hpp` are compiled natively with clang and 693 sampled values must match the Rust port to 1e-9.
- **Recorded start test** (`automatic_engine_start_both_engines`): APU → APU BLEED → IGN/START → ENG 2 then ENG 1 MASTER ON. FBW Rust pneumatics opens the start valve, the starter duct pressurises, light-off around 25 % N2, peak EGT 459 °C, FBW closes the start valve at 65 % N2, idle N2 68.2 % / N1 19.6 % at about 49 s. Then GEN 1/2 line contactors close and green/yellow EDPs pressurise (FBW Rust). Master OFF shuts the engine down.
- **Pedestal engine panel**: ENG MASTER 1/2 (lift-to-move), ENG MODE SEL, FIRE/FAULT lights. IGNITION memo (FBW PseudoFWC 0000070), SD ENG page called by IGN/START (FBW DmcSdPageLogic).
- **E/WD**: live N1 and EGT dials, N2 (grey background while starting), FF; amber XX when the FADEC is unpowered.
- **SD pages**: ENG (fuel used, oil, start valve and duct pressure, igniter), BLEED (pack valves, pack outlet and flow, X BLEED, APU valve, engine HP/PR valves, pressure, temperature, RAM AIR), HYD (G/B/Y pressure, pumps, fire valves, reservoirs, PTU, RAT), FUEL (tanks, pumps, LP valves, crossfeed, FOB, fuel used), COND (zone and duct temperatures, trim valves, hot air), CAB PRESS (ΔP, V/S, cabin altitude, outflow valve, safety valve, LDG ELEV, system in use).
- **Tests**: Rust 11, Vitest 168 files / 411 tests, E2E 21 + 11 checks (`tests/e2e/engine-start.mjs`: both engines started with taps only; IGNITION memo, ENG page, GEN FAULT out, ENG PUMP FAULT out).

Not exact yet: see the engine rows in UNVERIFIED.md (core spool-up stand-in, instant fuel valve, idle-only running engine, oil pressure, no tank depletion, no CRANK/manual start or start faults).

## Phase 2: Electrical + APU + lighting, ECAM memos, SD ELEC/APU, ECP — DONE (2026-11-27)

Acceptance (SPEC section 11): cold & dark to APU running with correct memos and SD pages; ANN LT TEST works. **Met** (unit tests `tests/ecam.spec.ts`, E2E 21/21).

What works:
- **E/WD** (powered by AC ESS, as FBW `EWD.tsx`): memo area left/right with FBW message text and colours (`data/ecam-messages.json`, 531 messages extracted from FBW `EwdMessages.ts` by `tools/extract-ecam.ts`), FOB. Engine indications show amber XX until FADEC (Phase 3).
- **Memos ported from FBW `PseudoFWC.ts`** (`packages/ecam/src/fwc.ts`, each with its FBW line): IR IN ALIGN x MN (green, amber with an engine running), SEAT BELTS, NO SMOKING, HYD PTU, RAT OUT, EMER GEN, ENG A.ICE, WING A.ICE, APU AVAIL, APU BLEED, LDG LT, BRAKE FAN.
- **SD** (powered by AC 2, as FBW `SD/index.tsx`): automatic page calling ported from FBW `DmcSdPageLogic.ts` (ENG with ENG MODE SEL, APU with MASTER ON until N > 95 % confirmed, DOOR in phase 1, WHEEL in phase 2…), manual selection from the ECP, STATUS page (NORMAL). Pages: **ELEC** (all buses, BAT/TR/ESS TR/GEN/APU GEN/EXT PWR values, contactor flow lines, IDG temps, GALLEY SHED), **APU** (AVAIL, APU GEN, bleed pressure, N and EGT gauges, FLAP OPEN, LOW FUEL PRESS), **DOOR/OXY** (simplified), bottom permanent data (TAT, SAT, UTC, GW).
- **ECAM control panel**: page keys with lit indicator, ALL (cycles pages), STS, RCL, CLR, EMER CANC, T.O CONFIG.
- **Views**: Overhead + ECAM split (default), Overhead, ECAM.
- Fixes found while doing this: zone temperature selectors are in °C in FBW (18–30, seeded 24); LDG ELEV AUTO = −4000 as FBW; cold & dark APU BLEED OFF (FBW seeds it ON).
- Hosted build: published as a private claude.ai page; GitHub Pages workflow (`.github/workflows/pages.yml`) ready for when a repository is connected.

Not exact yet (documented in UNVERIFIED.md): FWC flight phase simplified to 1/2 on the ground; IR IN ALIGN 1–3 MN code choice; NO SMOKING memo only for switch ON; LDG LT memo without light extension delay; ECP T.O CONFIG / CLR / RCL / EMER CANC have no alerts to act on until the FWC warning port (Phase 4); DOOR page door states fixed closed; engine part of the E/WD waits for FADEC (Phase 3).

## Phase 1: Skeleton, primitives, overhead forward panel, behaviour specs — DONE (2026-11-27)

Acceptance (SPEC section 11): 100 % of section 4.1 controls present and clickable, extract script reports 0 missing, every 4.1 control has a behaviour spec. **Met.**

What works:
- **Web app** (`apps/web`, React + Vite): forward overhead with 27 panels and 157 controls, sim in a Web Worker at 20 Hz, Explore card (long press, right click or Explore mode) with sources and unverified badges, instructor drawer (GPU, sim speed 0/1/2/4/8×, reset, snapshots, FBW named failures, bus/APU/HYD readout), keyboard operation, visible focus, 44 px targets, zoom 0.75–1.5×, B612 font, synthesised clicks.
- **Control primitives**: pushbutton (alternate / momentary / latch), guarded pushbutton (first tap lifts guard, auto-close after 5 s), fire pushbutton (guarded + one-way), rotary selector, toggle (incl. spring return), knob, 7-segment display, annunciator.
- **Light logic is FBW's own**: `packages/panel-model/src/rpn.ts` evaluates the RPN expressions from FBW model-behaviour XML verbatim (condition + light power), with FBW's annunciator rule (ANN LT TEST needs DC 2, DIM).
- **Data pipeline**: `tools/build-panels.ts` resolves light expressions from FBW XML, rejects any "FBW-backed" variable that is not in FBW's registry, and generates `data/panels.json`, `data/behaviour/<panel>/<control>.json` (all 5A.2 fields) and `tests/controls/generated/**` (one test file per control).
- **Docs diff**: `npm run extract:panels` → all 26 FBW docs overhead pages covered, 0 missing control headings.
- **Behaviour now driven by FBW Rust** from the overhead: batteries (BCL), EXT PWR, GEN/APU GEN/BUS TIE/AC ESS FEED, IDG, GALY & CAB, COMMERCIAL, EMER ELEC, ADIRS (alignment), HYD pumps/PTU/RAT, bleeds, packs, X BLEED, PACK FLOW, zone temperatures, cabin pressure (MODE SEL, MAN V/S, LDG ELEV, DITCHING), wing anti-ice, GPWS, CAB FANS, APU (full start to AVAIL ≈ 45 s, peak EGT ≈ 717 °C, FBW APS3200 model), engine fire pb isolation (hydraulic fire valve).
- **Trainer aux logic** (`packages/sim-core/src/aux_systems.rs`): FBW fire agent rules (SQUIB/DISCH, agent only after FIRE pb) ported from XML; stand-ins (unverified) for fuel pump pressure and ELAC/SEC/FAC health.
- **Tests**: Rust 9, Vitest 160 files / 393+ tests (every control: position writes accepted by the system model, guard, one-way, momentary, lights dark without supply, ANN LT TEST/DIM, plus scripted effects), Playwright E2E 13 checks (cold & dark → batteries → EXT PWR → ANN LT TEST → APU AVAIL → guard → Explore) with no page errors.

Findings and decisions (also in UNVERIFIED.md):
- FBW model XML gives many legends no power dependency (MSFS circuit config does that). Trainer fallback: annunciators need any of DC BAT/ESS/1/2. Marked `lightPower` unverified per control.
- SPEC 5A.3 says GEN FAULT is not shown with the engine shut down; FBW lights GEN 1/2 FAULT on battery power with engines stopped (matches the aircraft). FBW kept.
- FBW encodes many outputs as ARINC 429 words (APU N/EGT…); decoder added in Rust (`decode_arinc429`), WASM (`getArinc`) and UI.
- Snapshots are input-log replays (FBW internal state cannot be copied).
- Layout is schematic (correct panel grouping and order, not to scale). Real panel geometry is a Phase 9 polish item.

Not yet functional (stored only, documented per control): EVAC, RCDR, OXYGEN, CALLS, WIPERS, EXT LT (except BEACON), SIGNS, INT LT (except ANN LT), VENT BLOWER/EXTRACT, CARGO SMOKE/VENT, ENG MAN START, N1 MODE, PA/video, 3rd ACP, ENG anti-ice, probe heat, RAM AIR, fuel MODE SEL. Their effects come with the ECAM/FWC port (memos), FADEC (Phase 3), or have no FBW model.

### Coverage (npm run audit:coverage)
| Item | Value |
|---|---|
| FBW docs pages built | ovhd 26/26, ovhd-aft 0/7, glareshield 0/4, front 0/10, pedestal 0/18 |
| Controls | 157 (fbw-rust 61, aux-sourced 9, aux-unverified 14, stored-only 73) |
| Behaviour specs complete | 157/157 |
| Controls with all tests passing | 157/157 |
| Controls with unverified fields | 157 (114 excluding "ECAM pending") |
| Failures injectable | 88/104 FBW failures |
| ECAM E/WD messages | 0/585 (Phase 2/4) |



## Phase 0: Feasibility spike — DONE (2026-11-27)

**Result: FBW's Rust A320 systems compile unmodified to `wasm32-unknown-unknown` and run in the browser runtime. No native fallback is needed.**

What works:
- `packages/sim-core`: a Rust crate that depends on FBW `systems` + `a320_systems` (pinned submodule, no edits). It instantiates `A320::new` through FBW's public `SimulationTestBed` and adds:
  - a recording variable registry that enumerates all **1026 FBW variables** (used for snapshots and for validating `panels.json` later)
  - `set` / `get` / `step(ms)` (sub-stepped at 50 ms = 20 Hz) / `fail(id)` / `unfail(id)` / `snapshot()` / `setEnvironment(...)`
  - FBW's numeric failure ids (from `a320_systems_wasm/src/lib.rs`), so ids match `fbw-a32nx/src/systems/failures/src/a320.ts`
  - a glue layer that copies variables the way FBW's MSFS aspects do (for example `EXT_PWR_AVAIL:1` → `OVHD_ELEC_EXT_PWR_PB_IS_AVAILABLE`)
- WASM size: 566 KB (bindgen output). Tick cost: about **0.18 ms per 50 ms step** in Node/V8.
- Tests (all green):
  - Rust `packages/sim-core/tests/phase0.rs`: 5 tests (BAT 1 → DC BAT bus, BCL 1 s startup delay, DC BAT bus failure inject/clear, EXT PWR → AC 1/2 + DC ESS, registry)
  - Vitest `tests/wasm/phase0.spec.ts`: 4 tests on the compiled WASM (same behaviours plus 20 Hz perf budget)

Finding: in cold and dark, FBW's battery charge limiter only closes the battery contactor after the BAT pb goes OFF→AUTO (1 s startup delay). This matches the real preliminary cockpit preparation (BAT check: OFF, read voltage, then AUTO).

Blocked: nothing.
