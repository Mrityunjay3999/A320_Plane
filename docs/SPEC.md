# Claude Code Build Prompt: A320 Flight Deck Procedure Trainer (Web)

This is the single, complete master prompt. It contains every requirement: scope, rules, open source resources, the exact source map (section 2A), the full control inventory (section 4), the functional fidelity contract that every control must meet (section 5A), the full FMS (section 7A), completeness items (section 7B) and the immersive 3D flight deck (section 10A).

Copy everything below the line into Claude Code, run from an empty project folder. Claude Code should also save this file as `docs/SPEC.md` in the repo and treat it as the source of truth.

**Section index**: 0 Role and goal · 1 Hard rules · 2 Resources · 2A Exact source map · 3 Architecture · 4 Control inventory · 5 Control primitives · 5A Functional fidelity contract · 6 ECAM · 7 Systems · 7A FMGS / MCDU · 7B Completeness items · 8 Failures · 9 Training engine · 10 UI · 10A 3D flight deck · 11 Phases and tests · 12 Output

---

## 0. Role and goal

You are a senior simulation engineer and Airbus-type-rated instructor building a **browser-based A320 flight deck procedure trainer** for a pilot preparing for an A320 assessment.

The trainee must be able to:
- See and touch **every control on every A320 flight deck panel** (overhead fwd + aft, glareshield, main instrument panel, pedestal, lateral consoles).
- Find that **every control is fully functional and behaves exactly as on the real A320**: same positions, same mechanical action, same power dependency, same effect on the systems, same lights, same ECAM/SD indications, same sounds, same timing and same interlocks. No decorative or dummy controls (section 5A).
- Operate the aircraft from **cold and dark to engines running, taxi, takeoff, cruise, approach, landing and shutdown** with realistic system behaviour.
- Inject **failures** and handle them through a realistic **ECAM** (E/WD + SD + ECP, MASTER WARN/CAUT, aural alerts, procedures, STATUS).
- Practise **SOP flows and checklists** with live validation, hints, scoring and debriefs.

Target devices: desktop (1920x1080), iPad landscape (touch), large touchscreen monitor. Must run fully offline after first load. Free and open source only.

Work in phases (section 11). After each phase: run all tests, commit, and print a short progress report. Do not skip phases. Do not invent aircraft behaviour: every system rule, ECAM message and procedure must trace to a source in section 2.

---

## 1. Hard rules

1. **Licensing**
   - The project license is **GPL-3.0**, because it reuses FlyByWire code (GPL-3.0). Add `LICENSE`, keep FlyByWire copyright headers, and credit sources in `CREDITS.md`.
   - Never use leaked or proprietary Airbus FCOM, FCTM, QRH or AMM files (often found on Scribd, Slideshare or PDF sites). Use only the open and public sources in section 2.
   - No Airbus logos or trademarks in the UI. Name the app "A320 Procedure Trainer (unofficial)" and show "Not for real-world operational use. Always follow your operator's FCOM, QRH and SOP."
2. **Traceability**: every ECAM alert, procedure line, system rule and flow step carries a `source` field (file path in FBW repo, or doc URL). Build a `/sources` page that lists them.
3. **No guessing**: if a behaviour cannot be sourced, mark it `status: "unverified"`, show a small "unverified" badge in the UI, and list it in `docs/UNVERIFIED.md`.
4. **Accessibility and touch**: 44 px minimum touch targets, keyboard operable, visible focus, works at 0.75x to 1.5x zoom.
5. **Performance**: 60 fps panel rendering, systems tick at 20 Hz minimum in a Web Worker, initial load under 10 MB.
6. **Full functionality**: a control is only "done" when it passes its behaviour spec and tests in section 5A. A control that only changes its own picture is a bug.

---

## 2. Trusted open source resources (use these, in this priority order)

| # | Resource | URL | License / status | Use it for |
|---|---|---|---|---|
| 1 | FlyByWire aircraft repo (A32NX) | https://github.com/flybywiresim/aircraft | GPL-3.0 | Systems logic (Rust: electrical, hydraulic, pneumatic, fuel, APU, pressurisation, engines), FWC / ECAM alert logic, failure definitions, display layouts |
| 2 | FlyByWire documentation (Pilot's Corner) | https://docs.flybywiresim.com | Open docs | Panel-by-panel description of every control, clickable flight deck map, beginner flows, ECAM E/WD and SD descriptions |
| 3 | FlyByWire clickable flight deck index | https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/flight-deck/ | Open docs | Master list of panels (section 4 must match it 1:1) |
| 4 | FlyByWire docs source | https://github.com/flybywiresim/docs | Open | Markdown source of all panel pages, easier to parse |
| 5 | FlyByWire developer resources | https://docs.flybywiresim.com/dev-corner/dev-guide/resources/ | Open docs | Repo structure, where systems and failures code lives |
| 6 | FlyByWire A32NX systems API | https://docs.flybywiresim.com/aircraft/a32nx/a32nx-api/a32nx-systems-api/ | Open docs | Variable names and meaning for every switch and system state |
| 7 | A320 Systems Twin (headless FBW systems) | https://github.com/Santisoutoo/a320-cli | GPL-3.0 | Proven way to compile FBW Rust systems outside MSFS, tick them, read variables and inject failures. Study its harness before writing your own |
| 8 | FlightGear A320-family | https://github.com/legoboyvdlp/A320-family | GPL-2.0 only | Second reference for system logic, ECAM logic, MCDU, failure list (`AircraftConfig/fail.xml`). Cross-check only, do not copy its code into this GPL-3.0 project |
| 9 | JSBSim flight dynamics | https://github.com/JSBSim-Team/jsbsim | LGPL-2.1 | Optional phase 8: real flight dynamics compiled to WASM |
| 10 | Airbus Flight Operations Briefing Notes (public, hosted by Airbus Safety First, FAA, SKYbrary) | https://safetyfirst.airbus.com , https://skybrary.aero | Free public PDFs | SOP philosophy, task sharing, callouts, golden rules, briefings. Paraphrase, do not copy text |
| 11 | Airbus Safety First magazine | https://safetyfirst.airbus.com | Free public | Real-world context for scenarios (unreliable speed, fuel, ECAM handling) |
| 12 | EASA / FAA A320 OSD and FSB reports | https://www.easa.europa.eu , https://www.faa.gov | Public | Training requirements, list of type-rating abnormal items to cover |

How to use them:
- Clone 1, 4, 7 and 8 into `vendor/` (git submodules, pinned commit SHAs recorded in `CREDITS.md`).
- Write a script `tools/extract-panels.ts` that reads the FBW docs markdown and builds `data/panels.json` (panel → controls → positions → description → source URL). Diff it against section 4 and report any control you are missing.
- Write a script `tools/extract-ecam.ts` that reads the FBW FWC alert definitions and builds `data/ecam-alerts.json` (id, title, level, system, conditions, procedure lines, inhibited flight phases, SD page to call, STATUS items, source path).

---

## 2A. Exact source map: what to take from where

Paths below were checked against these commits (pin these SHAs; if a path moved in a newer commit, find it with `git log --follow` and update this table):
- `flybywiresim/aircraft` @ `a8682e497b95c254b9df9fb3dfcaed547bc4fd23` (GPL-3.0, `LICENSE` at root)
- `flybywiresim/docs` @ HEAD at clone time (no LICENSE file found: **link and paraphrase only, do not copy text**)
- `legoboyvdlp/A320-family` @ `26555dec7e55f09c1f9cff0a8f4cde503baa105a` (GPL-2.0 only, `LICENSE` + `README.copyright.md`)
- `Santisoutoo/a320-cli` @ `1be1adb914e139f418c5842f2f2e290081cf289b` (README states GPL-3.0 but no LICENSE file at root: **study the approach, do not copy code until the license is confirmed**)

### A. FlyByWire aircraft repo: REUSE (vendor as submodule, GPL-3.0 compatible)

| What you need | Take from (path in `flybywiresim/aircraft`) | How to use it |
|---|---|---|
| Generic system physics: electrical, hydraulic, pneumatic, fuel, APU, engine, landing gear, air conditioning, ADIRS/navigation, overhead pushbutton types, failures, simulation tick framework | `fbw-common/src/wasm/systems/systems/src/` (folders: `electrical`, `hydraulic`, `pneumatic`, `fuel`, `apu`, `engine`, `landing_gear`, `air_conditioning`, `navigation`, `overhead`, `failures`, `simulation`, `shared`, `wind_turbine`, `air_starter_unit`, `icing_state`, `indicating_recording`, `enhanced_gpwc`, `surveillance`) | Compile as-is into `packages/sim-core`. Do not edit; wrap it |
| A320-specific wiring of those systems | `fbw-a32nx/src/wasm/systems/a320_systems/src/` (`electrical/`, `hydraulic/`, `fuel/`, `pneumatic/`, `pneumatic.rs`, `air_conditioning.rs`, `navigation.rs`, `airframe/`, `payload/`, `power_consumption.rs`, `surveillance.rs`, `lib.rs`) | Instantiate the A320 from `lib.rs`, tick it from the worker |
| Hydraulic sim graphs (validation data) | `fbw-a32nx/src/wasm/systems/a320_hydraulic_simulation_graphs/` | Use to build golden tests for hydraulics |
| MSFS glue to replace (reference only) | `fbw-a32nx/src/wasm/systems/a320_systems_wasm/` and `fbw-common/src/wasm/systems/systems_wasm/` | Read to learn which variables and events each system reads/writes; replace with your own browser glue |
| Engine control (FADEC, start sequence, N1/N2/EGT/FF) | `fbw-a32nx/src/wasm/fadec_a32nx/src/Fadec/` (`EngineControlA32NX.cpp/.h`, `Fadec_A32NX.cpp/.h`, `FuelConfiguration_A32NX.*`, `Polynomials_A32NX.hpp`) plus `fbw-common/src/wasm/fadec_common/` | Compile C++ to WASM with Emscripten, or port the start-sequence logic and polynomials to Rust/TS with a parity test |
| Fly-by-wire computers (ELAC, SEC, FAC, FCDC, FCU, flight laws) | `fbw-a32nx/src/wasm/fbw_a320/src/` (`elac/`, `sec/`, `fac/`, `fcdc/`, `fcu/`, `model/`, `SpoilersHandler.*`, `busStructures/`) | Phase 7/8: compile with Emscripten for flight phases and laws |
| Failure list (every injectable failure, ids, ATA) | `fbw-a32nx/src/systems/failures/src/a320.ts` + `fbw-a32nx/src/wasm/fbw_a320/src/failures/FailureList.h` + `fbw-common/src/systems/shared/src/failures/` (`failures-orchestrator.ts`, `failures-consumer.ts`) | Generate `data/failures.json` from `a320.ts`; reuse orchestrator/consumer pattern for the instructor station |
| **FWC / ECAM alert logic** (conditions, levels, flight phases, inhibitions, memos, aural) | `fbw-a32nx/src/systems/systems-host/systems/FWC/` (`PseudoFWC.ts` = main alert logic, `FwsManager.ts`, `FwsSoundManager.ts`, `FwsLegacyFlightPhases.ts`, `FwsAutoCallouts.ts`, `Logic/CircuitBreakerLogic.ts`, `Acquisition/CircuitBreakerMonitors.ts`) | Port to `packages/ecam`. Replace MSFS SimVar reads with sim-worker variable reads. This is the source for `tools/extract-ecam.ts` |
| **ECAM message text and procedure lines** | `fbw-a32nx/src/systems/shared/src/EwdMessages.ts` | Source of every E/WD title, action line and memo string. Map each message id to its condition in `PseudoFWC.ts` |
| SD page logic (auto page calling) | `fbw-a32nx/src/systems/systems-host/systems/DmcSdPageLogic/DmcSdPageLogic.ts` + `fbw-a32nx/src/systems/shared/src/SdPages.ts` | Port as-is |
| ECAM control panel logic | `fbw-a32nx/src/systems/systems-host/systems/ECP/Ecp.ts` (+ `FakeDmc.ts`) | Port as-is; wire to your ECP buttons |
| Flight phases | `fbw-a32nx/src/systems/shared/src/flightphase.ts` + `FwsLegacyFlightPhases.ts` | Drive FWC inhibitions |
| E/WD display (engine indications, memo/warning areas) | `fbw-a32nx/src/systems/instruments/src/EWD/` (`EWD.tsx`, `UpperDisplay.tsx`, `LowerLeftDisplay.tsx`, `LowerRightDisplay.tsx`, `N1.tsx`, `N1Limit.tsx`, `N2.tsx`, `EGT.tsx`, `FF.tsx`, `FOB.tsx`, `Slats.tsx`, `PacksNaiWai.tsx`, `Idle.tsx`, `AFloor.tsx`) | Reuse the SVG layouts; replace MSFS hooks with your store hooks |
| SD pages | `fbw-a32nx/src/systems/instruments/src/SD/Pages/` (`Apu`, `Bleed`, `Cond`, `Crz`, `Door`/`Doors`, `Elec`, `ElecAc`, `ElecDc`, `Eng`/`Engine`, `Fuel`, `Hyd`, `Press`, `Status`, `Wheel`, `CbPage.tsx`) and `SD/Common/EcamPage.tsx`; newer versions in `SDv2/` | Reuse SVG layouts; check which of `SD` or `SDv2` is current at the pinned commit |
| PFD, ND, ISIS, FCU display, MCDU, RMP, ATC panel, Clock, DCDU, battery voltage display | `fbw-a32nx/src/systems/instruments/src/` (`PFD/`, `ND/`, `ISIS/`, `FCU/`, `MCDU/`, `RMP/`, `ATC/`, `Clock/`, `DCDU/`, `BAT/`) + shared parts in `fbw-common/src/systems/instruments/` | Phase 5. Reuse rendering; replace MSFS avionics framework calls |
| FMGS / flight management | `fbw-a32nx/src/systems/fmgc/` + `fbw-common/src/systems/fmgc/` + nav data access in `fbw-common/src/systems/navdata/` | Phase 5. Feed with an open nav dataset |
| TCAS | `fbw-a32nx/src/systems/tcas/` | Phase 7 |
| Bus publishers (shows which signals each display needs) | `fbw-a32nx/src/systems/shared/src/publishers/` (`A32NXFwcBusPublisher.ts`, `A32NXElectricalSystemPublisher.ts`, `A32NXEcpBusPublisher.ts`, `A32NXOverheadDiscretePublisher.ts`, etc.) | Use as the contract between sim-worker and UI |
| Electrical circuit monitoring helpers | `fbw-a32nx/src/systems/shared/src/electrical/CircuitMonitor.ts` | Power-dependence of lights and displays |
| Takeoff and landing performance | `fbw-a32nx/src/systems/shared/src/performance/` (`a32nx_takeoff.ts`, `a32nx_landing.ts`) | Optional EFB performance page |
| Auto callouts (RA callouts, RETARD) | `fbw-a32nx/src/systems/shared/src/AutoCallOuts.ts` + `FwsAutoCallouts.ts` | Sound engine triggers |
| Display fonts (FBW-made, GPL) | `fbw-a32nx/src/fonts/` (`ECAMFontRegular_Source.sfd`, `AirbusFCU.sfd`, `AirbusRMP.sfd`, `AirbusChronometer.sfd`, `HoneywellMCDU.sfd`, `OpenBus.ttf`, etc.) | Build to WOFF2 with FontForge. If any font's licence is unclear, use B612 instead |
| Developer guidance | `docs/` in the repo + https://docs.flybywiresim.com/dev-corner/dev-guide/resources/ | Read before Phase 0 |

**Do not take**: 3D models and textures under `fbw-a32nx/src/model/`, `src/textures/`, `src/base/` (built on Microsoft Flight Simulator assets under Microsoft's content rules, not reusable outside MSFS), anything from `fbw-a380x/` (different aircraft; the A380 ECAM files are a useful *pattern* for structuring procedures but not A320 content), `sentry-client/`, `simbridge-client/`, `extras-host/` (MSFS-only).

### B. FlyByWire docs repo: REFERENCE (link + paraphrase)

| What you need | Take from (path in `flybywiresim/docs`) | How to use it |
|---|---|---|
| Every panel and control description (the master inventory for section 4) | `docs/pilots-corner/a32nx/a32nx-briefing/flight-deck/` with subfolders `ovhd/` (26 pages), `ovhd-aft/` (7), `glareshield/` (4), `front/` (10), `pedestal/` (18), plus `index.md` | Parse with `tools/extract-panels.ts`: panel names, control names, positions, light legends. Rewrite descriptions in your own words and store the page URL as `source` |
| ECAM explanation | `docs/pilots-corner/a32nx/a32nx-briefing/ecam/ecam-e-wd.md` and `ecam/sd/*.md` (`apu.md`, `bleed.md`, `cond.md`, `cruise.md`, `door.md`, `elec.md`, etc.) | Explore-mode help cards for the E/WD and every SD page |
| Normal flows (basis for section 9.2) | `docs/pilots-corner/a32nx/a32nx-beginner-guide/` (`preflight.md`, `starting-the-aircraft.md`, `preparing-mcdu.md`, `engine-start-taxi.md`, `takeoff-climb-cruise.md`, `descent.md`, `landing.md`, `after-landing.md`, `powering-down.md`) | Turn into `data/flows.json` steps with `expect` validators. Note that a simulator beginner guide is simplified; mark steps that may differ from an airline SOP |
| Systems variable reference | https://docs.flybywiresim.com/aircraft/a32nx/a32nx-api/a32nx-systems-api/ and the flight deck API pages | Naming of sim variables in `panels.json` |

### C. FlightGear A320-family: CROSS-CHECK ONLY (GPL-2.0 only, not compatible with copying into a GPL-3.0 project)

| What to compare | Path in `legoboyvdlp/A320-family` |
|---|---|
| ECAM alert conditions and messages | `Nasal/ECAM/` (`ECAM-messages.nas`, `ECAM-logic.nas`, `ECAM-phases.nas`, `ECAM-controller.nas`, `SystemDisplay.nas`) and `Systems/a320-fwc.xml`, `Systems/a320-fwc-phases.xml`, `Systems/ecam-proprules.xml`, `Systems/upper-ecam.xml`, `Systems/lower-ecam.xml` |
| Failure list | `AircraftConfig/fail.xml` |
| System rules | `Systems/a320-electrical.xml`, `a320-hydraulic.xml`, `a320-fuel.xml`, `a320-pneumatic.xml`, `a320-aircond.xml`, `a320-apu.xml`, `a320-engine-fire.xml`, `a320-ignition.xml`, `a320-adr.xml`, `a320-oxygen.xml`, `a320-lights.xml`, engine FADEC files; `Nasal/Systems/` (`APU.nas`, `electrical.nas`, `engines.nas`, `fadec-*.nas`, `brakesystem.nas`, `ADIRS/`) |
| Panel logic (RMP, ACP, EFIS, ATC, clock, switching panel) | `Nasal/Panels/` |
| QRH logic | `Nasal/QRH/QRH.nas` |
| Normal checklists | `A32X-Checklists.xml` |
| Remote MCDU in a browser (pattern) | `WebPanel/` |

Use these only to spot gaps or disagreements with FBW. When the two disagree, log it in `docs/UNVERIFIED.md` and keep the FBW behaviour.

### D. a320-cli (A320 Systems Twin): STUDY THE APPROACH

| What to study | Path in `Santisoutoo/a320-cli` |
|---|---|
| How FBW is vendored as a pinned submodule | `.gitmodules` (submodule `core-rs/vendor/aircraft`) |
| How FBW Rust systems are compiled and ticked outside MSFS (the Phase 0 blueprint) | `core-rs/` and `docs/fase1-runtime.md`, `docs/fase4-motor.md` |
| How ECAM/FWC was reached from the twin | `docs/fase2-ecam.md` |
| Architecture decisions and lessons | `docs/decisiones.md`, `docs/lecciones.md` |
| Failure scenario file format with expected outcomes and scoring | `scenarios/schema/scenario.schema.json`, `scenarios/elec/*.yaml`, `scenarios/hyd/*.yaml`, `bench/a320_bench/scoring.py` |
| Python/Rust bindings pattern | `bindings/src/lib.rs` |

(Docs in this repo are in Spanish; translate as needed.)

### E. Public Airbus and authority documents: PARAPHRASE ONLY

| What you need | Where | How to use it |
|---|---|---|
| SOP philosophy, task sharing, golden rules, briefings, stabilized approach | Airbus Flight Operations Briefing Notes (free PDFs on safetyfirst.airbus.com, skybrary.aero, faa.gov) | Flow structure, PF/PM roles, debrief tips. Short paraphrased notes with link |
| Real-event context for scenarios | Airbus Safety First articles (safetyfirst.airbus.com) | Scenario briefings and "why this matters" notes |
| Which abnormal items a type rating covers | EASA A320 OSD / FAA A320 FSB report | Checklist for the curated scenario pack (section 8.3) |
| Display font | B612 by Airbus/Intactile, SIL OFL: https://github.com/polarsys/b612 | Fallback display font |

---

## 3. Architecture

```
/apps/web            React + TypeScript + Vite, SVG panels, Zustand store
/packages/sim-core   Rust crate wrapping FBW `systems` + `a320_systems`, compiled with wasm-bindgen
/packages/sim-worker Web Worker that ticks sim-core at 20 Hz, exposes set/get/step/failure API
/packages/ecam       FWC logic port (if FBW FWC is TypeScript, reuse it; if Rust, compile with sim-core)
/packages/training   Flows, checklists, scenarios, scoring engine
/data                panels.json, ecam-alerts.json, flows.json, scenarios.json (all with source fields)
/tests               Vitest unit, Rust tests, Playwright E2E
```

Key decisions:
1. **Phase 0 feasibility spike**: compile FBW's Rust systems crates to `wasm32-unknown-unknown` (follow how repo 7 compiles them natively). Instantiate the A320, tick it, flip BAT 1, read DC BAT bus voltage, inject a failure. If WASM compile fails after a serious attempt, fall back to running the Rust twin natively behind a local WebSocket server (Tauri desktop wrapper), and report the blocker.
2. **World boundary**: FBW systems need inputs normally given by MSFS (engine N2, airspeed, altitude, OAT, on-ground, gear, ambient pressure). Provide them from a simple **environment model** (static ground ISA by default, scripted flight profiles for airborne scenarios, optional JSBSim later).
3. **UI state = sim state**: the UI never holds its own copy of switch logic. Every control writes a sim variable; every light, needle and display reads sim variables. Use the FBW variable names from resource 6.
4. **Rendering**: each panel is an SVG component built from `panels.json`. Control primitives (section 5) are reusable components.
5. **Save/restore**: snapshot entire sim state to IndexedDB; presets: Cold & Dark, Turnaround (EXT PWR + APU), Ready for pushback, Engines running taxi, Lined up, Cruise FL350, Approach 2000 ft.
6. **Sound**: Web Audio. Implement CRC (continuous repetitive chime), single chime, cavalry charge (AP disconnect), triple click, C-chord (altitude alert), and synthetic callouts (radio altimeter "100, 50, 40, 30, 20, 10", "RETARD", "PRIORITY LEFT/RIGHT") using SpeechSynthesis or self-recorded open-licence audio. No ripped audio.

---

## 4. Complete control inventory (nothing may be missed)

Build every panel below. For each control: correct position, label, all positions/states, lights (colour + legend), guards, spring-loading, power source dependency (lights dark when their bus is unpowered), and an Explore-mode description sourced from FBW docs. Verify the list against resource 3 and add anything missing.

### 4.1 Overhead panel, forward
- **ADIRS**: IR 1/2/3 pb (FAULT, OFF), ADR 1/2/3 pb (FAULT, OFF), IR mode selectors 1/2/3 (OFF/NAV/ATT), ON BAT light, CDU display + keypad (DATA selector, SYS selector).
- **FLT CTL (left)**: ELAC 1, SEC 1, FAC 1 pb (FAULT/OFF).
- **EVAC**: COMMAND pb (EVAC/ON), HORN SHUT OFF pb, CAPT / CAPT & PURS switch.
- **EMER ELEC PWR**: RAT & EMER GEN FAULT light, EMER GEN TEST pb (guarded), GEN 1 LINE pb (SMOKE/OFF), MAN ON pb (guarded, RAT deploy).
- **GPWS**: SYS, G/S MODE, FLAP MODE, LDG FLAP 3, TERR pb (FAULT/OFF).
- **RCDR**: GND CTL pb, CVR ERASE, CVR TEST.
- **OXYGEN**: MASK MAN ON (guarded), PASSENGER SYS ON, CREW SUPPLY pb, TMR RESET.
- **CALLS**: MECH, FWD, AFT, ALL, EMER CALL.
- **WIPER (capt and F/O)**: WIPER selector (OFF/SLOW/FAST), RAIN RPLNT pb.
- **FIRE**: ENG 1 FIRE pb (guarded, red FIRE light, pull/release), AGENT 1 and AGENT 2 pb (SQUIB/DISCH), TEST pb; APU FIRE pb (guarded), APU AGENT (SQUIB/DISCH), TEST; ENG 2 FIRE same as ENG 1.
- **HYD**: ENG 1 PUMP (G) pb (FAULT/OFF), RAT MAN ON pb (guarded), BLUE ELEC PUMP pb (FAULT/OFF), PTU pb (FAULT/OFF), ENG 2 PUMP (Y) pb, YELLOW ELEC PUMP pb (FAULT/ON), G/B/Y RSVR / overheat FAULT logic.
- **FUEL**: L TK PUMP 1/2, CTR TK PUMP 1/2 (or L/R XFR on neo), R TK PUMP 1/2 (FAULT/OFF), MODE SEL pb (AUTO/MAN, FAULT), X FEED pb (OPEN/ON).
- **ELEC**: BAT 1 / BAT 2 pb (FAULT/OFF) with voltage indicators, GALY & CAB pb, COMMERCIAL pb, IDG 1 / IDG 2 pb (guarded, FAULT/DISC, one-way), GEN 1 / GEN 2 pb (FAULT/OFF), APU GEN pb, BUS TIE pb (AUTO/OFF), AC ESS FEED pb (FAULT/ALTN), EXT PWR pb (AVAIL/ON).
- **AIR COND**: PACK FLOW selector (LO/NORM/HI), HOT AIR pb (FAULT/OFF), COCKPIT / FWD CABIN / AFT CABIN temp selectors, ENG 1 BLEED / ENG 2 BLEED pb (FAULT/OFF), APU BLEED pb (FAULT/ON), X BLEED selector (SHUT/AUTO/OPEN), PACK 1 / PACK 2 pb (FAULT/OFF), RAM AIR pb (guarded).
- **ANTI ICE**: WING pb (FAULT/ON), ENG 1 / ENG 2 pb (FAULT/ON), PROBE/WINDOW HEAT pb (AUTO/ON).
- **CABIN PRESS**: MODE SEL pb (FAULT/MAN), LDG ELEV selector (AUTO, -2 to 14), MAN V/S CTL toggle (UP/DN, spring-loaded), DITCHING pb (guarded).
- **EXT LT**: STROBE (ON/AUTO/OFF), BEACON, WING, NAV & LOGO (1/OFF/2), RWY TURN OFF, LAND L/R (RETRACT/OFF/ON), NOSE (TO/TAXI/OFF).
- **APU**: MASTER SW pb (FAULT/ON), START pb (ON/AVAIL).
- **SIGNS**: SEAT BELTS, NO SMOKING / NO PORTABLE DEVICES (ON/AUTO/OFF), EMER EXIT LT (ON/ARM/OFF).
- **INT LT**: OVHD INTEG LT knob, ICE IND & STBY COMPASS, DOME (BRT/DIM/OFF), ANN LT (TEST/BRT/DIM). ANN LT TEST must light every annunciator in the cockpit.
- **FLT CTL (right)**: ELAC 2, SEC 2, SEC 3, FAC 2 pb.
- **VENTILATION**: BLOWER, EXTRACT pb (FAULT/OVRD), CAB FANS pb.
- **CARGO SMOKE / CARGO HEAT / CARGO VENT** (as per variant): DISCH pb, TEST pb, AFT ISOL VALVE, HOT AIR, temp selector.
- **ENG MAN START / N1 MODE**: ENG 1 / ENG 2 MAN START pb, N1 MODE pb (neo/IAE as applicable).
- **PA / COCKPIT VIDEO, 3rd AUDIO CONTROL PANEL** as per FBW docs.

### 4.2 Overhead aft panel
- Circuit breaker panel (emergency C/Bs): each C/B pullable/resettable, wired to the bus element it protects (source: FBW electrical model; mark unverified where unknown).
- Cockpit door panel, ELT panel, FMS load panel, maintenance panel (BLUE PUMP OVRD, APU AUTO EXTING TEST, HYD LEAK MEASUREMENT valves, OXY HP, AVIONICS COMPT LT, FADEC GND PWR 1/2, ENG 1/2 FADEC), reading lights.

### 4.3 Glareshield
- **FCU**: SPD/MACH pb, SPD knob (push/pull/turn), HDG/TRK-V/S/FPA pb, HDG knob, LOC pb, AP1, AP2, A/THR pb, ALT knob (100/1000 step selector), METRIC ALT pb, EXPED pb, APPR pb, V/S knob, all displays with dashes and dots (managed vs selected).
- **EFIS control panel (capt and F/O)**: QNH/STD knob (inHg/hPa), FD pb, LS pb, CSTR, WPT, VOR.D, NDB, ARPT pb, ND mode selector (LS/VOR/NAV/ARC/PLAN), range selector (10 to 320), ADF/VOR 1 and 2 switches.
- **Warning panel (both sides)**: MASTER WARN pb (red, flashing), MASTER CAUT pb (amber), AUTOLAND light, SIDE STICK PRIORITY arrows, CHRONO pb.
- Instrument panel lighting knobs.

### 4.4 Main instrument panel
- **PFD and ND (capt and F/O)**: full symbology (speed tape with VLS, VMAX, alpha prot, green dot, S/F speeds; attitude with FD bars; altitude tape; V/S; FMA 5 columns; ILS scales; heading). ND in all modes.
- **E/WD (upper ECAM)** and **SD (lower ECAM)**: see section 6.
- **ISIS / standby instruments** (BARO knob, LS pb, BUGS).
- **Clock**: CHR, ET (RUN/STP/RST), UTC/DATE set.
- **Autobrake and gear panel**: LO, MED, MAX pb (DECEL/ON), BRK FAN pb (HOT/ON), A/SKID & N/W STRG switch, landing gear lever (UP/DOWN with red arrow), gear indicators (green triangles, UNLK red), triple brake indicator (ACCU PRESS, L/R BRAKES).
- **Display unit controls**: PFD/ND brightness, PFD-ND XFR pb, LOUD SPEAKER knobs, CONSOLE/FLOOR lights.
- Terrain on ND pb, GPWS/G/S pb.

### 4.5 Pedestal
- **MCDU x2**: all keys, LSKs 1L to 6R, scratchpad, full FMGS pages (section 7).
- **RMP x2** (+3 if fitted): VHF 1/2/3, HF, AM, NAV, VOR, ILS, MLS, ADF, BFO, transfer, ON/OFF, SEL light.
- **ACP x2**: transmission keys, reception knobs, INT/RAD switch, VOICE, RESET.
- **Weather radar panel**: SYS 1/OFF/2, GAIN, MODE (WX/WX+T/TURB/MAP), TILT, MULTISCAN, PWS (AUTO/OFF).
- **ECAM control panel**: section 6.4.
- **Switching panel**: ATT HDG, AIR DATA, EIS DMC (CAPT 3 / NORM / F/O 3), ECAM/ND XFR.
- **Thrust levers**: per engine, detents TOGA, FLX/MCT, CL, IDLE, reverse idle, max reverse; A/THR instinctive disconnect pb on each lever.
- **Engine panel**: ENG MASTER 1 and 2 (ON/OFF with lift-to-move), ENG MODE SEL (CRANK/NORM/IGN START), FIRE and FAULT lights for each engine.
- **Speed brake lever** (RET, ARM, 1/4, 1/2, 3/4, FULL), **flaps lever** (0, 1, 2, 3, FULL with 1+F logic), **pitch trim wheels** (with TO trim setting), **rudder trim** (knob + RESET + indicator), **parking brake** handle, **gravity gear extension handle**, **ATC/TCAS panel** (XPDR code entry, STBY/AUTO/ON, ALT RPTG, TCAS mode TA/TA-RA, THRT/ALL/ABV/BLW, IDENT), **DCDU** buttons, **cockpit door switch** (UNLOCK/NORM/LOCK), **printer**, **floodlight knobs**, **AIDS / DFDR EVENT** pb.

### 4.6 Lateral consoles and others
- Sidestick capt and F/O (pitch/roll input via mouse drag, gamepad or touch joystick; takeover pb with priority logic), tiller, rudder pedals (keyboard/gamepad), oxygen mask stowage box with test, loudspeaker, nosewheel steering disconnect (ground crew), and optional EFB.

---

## 5. Control primitives (build once, reuse everywhere)

| Primitive | Behaviour |
|---|---|
| `Pushbutton` | 1 or 2 legend segments (upper: FAULT amber / FIRE red / AVAIL green / ALIGN white; lower: OFF white / ON blue / AUTO). Momentary or alternate action. Lights depend on panel bus power and ANN LT setting |
| `GuardedPushbutton` | Tap 1 lifts guard (animated), tap 2 presses. Guard closes on tap outside after 5 s. One-way buttons (IDG DISC) cannot be reset in flight |
| `FirePushbutton` | Guarded, red light, "pushed/released out" state, arms SQUIB lights |
| `RotarySelector` | Discrete positions; tap left/right half or drag to rotate; keyboard arrows |
| `ContinuousKnob` | Drag or scroll; supports push and pull (FCU knobs: short tap = push, long press or up-swipe = pull) |
| `ToggleSwitch` | 2 or 3 positions, optional spring-return, optional lift-to-move lock (ENG MASTER) |
| `Lever` | Detented travel (thrust, flaps, speed brake, gear); drag with snap and haptic tick sound |
| `Display` | SVG canvas bound to sim variables (7-segment, LCD, CRT) |
| `CircuitBreaker` | Pull/push with visual collar |

Every primitive exposes: `id`, `simVar`, `positions`, `powerBus`, `description`, `source`. Long-press any control in any mode shows its Explore card.

---

## 5A. Functional fidelity contract (every control must work exactly like the real A320)

### 5A.1 The rule
Every control in section 4 must be **fully functional**. When the trainee moves it, the simulated aircraft must respond the way the real A320 responds: the same system change, the same lights, the same ECAM and SD indications, the same sounds, with the same timing and the same conditions. If the real control does nothing in a given condition (for example, no power), the simulated one must also do nothing.

### 5A.2 Behaviour spec required for each control
Create `data/behaviour/<panel>/<control>.json` for every control, using this schema. Fill every field from FBW code first (section 2A), then FBW docs, then FlightGear as a cross-check. Any field that cannot be sourced is set to `"unverified"` and listed in `docs/UNVERIFIED.md`.

| Field | What it must define |
|---|---|
| `id`, `panel`, `label` | Stable id, panel, exact panel legend |
| `positions` | Every position or state, including pushed/released, guarded/unguarded, spring-loaded returns |
| `mechanics` | Momentary or alternate, guard, lift-to-move lock, push/pull, detents, spring return, one-way (cannot be reset) |
| `controlPower` | Which bus powers the control's logic (if that bus is dead, moving the control has no system effect) |
| `lightPower` | Which bus powers its lights (dark when unpowered; ANN LT BRT/DIM/TEST applies) |
| `simWrites` | Exact sim variables written (FBW variable names) for each position |
| `systemEffects` | What changes in the systems: valves, contactors, pumps, computers, with any delay or sequence |
| `lights` | Each legend (FAULT, OFF, ON, AVAIL, FIRE, SQUIB, DISCH, ALIGN, etc.): colour and the exact condition that lights it |
| `ecam` | Memos, cautions, warnings, SD page changes, STATUS items that this control can cause or clear |
| `sounds` | Mechanical click, aural alerts started or silenced |
| `interlocks` | Conditions that block or change the effect (on ground vs in flight, engine running, other switch positions, flight phase) |
| `timing` | Delays, ramp-up times, countdowns (taken from FBW, not invented) |
| `failureModes` | Which injectable failures change this control's behaviour or lights |
| `normalPosition` | Normal position by flight phase, used by flows and the "scan" check |
| `tests` | Ids of the automated tests that prove each behaviour above |
| `source` | FBW file path(s) and/or doc URL for every field |

### 5A.3 Worked examples (the level of detail required for every control)
These summarise widely documented A320 behaviour in plain words. Claude Code must still confirm each detail against the FBW code at the pinned commit and use FBW's numbers for all timings and thresholds.

| Control | Required behaviour (summary) |
|---|---|
| **BAT 1 / BAT 2 pb** | AUTO (no light): battery connects to its DC battery bus under battery charge limiter logic. OFF (white): disconnected. FAULT (amber): abnormal battery charge condition. Voltage indicator shows battery voltage. Turning both on in cold and dark powers only the battery-fed buses, so most displays stay dark until AC power is available |
| **EXT PWR pb** | AVAIL (green) only when a ground power unit is connected with good parameters (instructor station toggles the GPU). Push: ON (blue), external power feeds the AC network, but an engine generator on its own side has priority. AVAIL goes out when ON is selected. Removing the GPU drops it |
| **GEN 1 / GEN 2 pb** | ON (no light): generator connects when its engine runs and the IDG is healthy. OFF (white): generator de-excited, line contactor open. FAULT (amber): generator protection trip or line contactor open with pb ON (not shown when the engine is simply shut down on the ground, per FBW logic). Source priority between engine generators, EXT PWR and APU GEN follows FBW |
| **IDG 1 / IDG 2 pb** | Guarded, one-way. FAULT (amber) on oil overheat or low oil pressure while the engine runs. Pushing disconnects the IDG permanently: it cannot be reconnected in flight, and only maintenance can reset it on the ground (provide a "maintenance reset" in the instructor station). Disconnection then causes the matching GEN fault behaviour |
| **APU MASTER SW** | ON (blue): APU computer powered, air intake flap opens, APU page shown on SD. START pb only works after the flap is open. MASTER OFF after bleed use: APU keeps running for a cooling period before shutting down. FAULT (amber): automatic shutdown |
| **APU START pb** | ON (blue) during start. APU speed and EGT rise per FBW model. AVAIL (green) when the APU reaches its ready speed (FBW threshold and delay), START ON light goes out, "APU AVAIL" memo appears, APU GEN can feed the network |
| **ENG MASTER 1 / 2** | Lift-to-move lever. With ENG MODE SEL at IGN/START and bleed air available: automatic start sequence (start valve, ignition, fuel, light-off, start valve close, stabilise at idle) using FBW FADEC values. Without bleed pressure the engine does not turn. ON with MODE SEL at NORM on the ground does not start the engine. OFF: fuel cut, engine spools down. Start faults (hot, hung, no light-off) handled by FADEC auto-abort per FBW |
| **ENG MODE SEL** | CRANK / NORM / IGN START. IGN START arms the start and shows the ENG page on SD. CRANK allows dry crank with the MAN START pb. NORM after start. Continuous ignition logic in flight per FBW |
| **ENG 1 / ENG 2 FIRE pb** | Guarded. FIRE light (red) when the fire detection logic confirms a fire, together with the red light on the engine panel, MASTER WARN and the continuous chime. Pushing it (released out): silences the aural, arms the agent squibs (SQUIB lights), and isolates the engine (fuel, hydraulic fire shut-off, bleed, pack flow, generator, FADEC supply) exactly as FBW models it |
| **AGENT 1 / AGENT 2 pb** | SQUIB (white) only after the matching FIRE pb is pushed. Push: discharges the bottle, DISCH (amber) when the bottle is empty. Pushing an agent before its FIRE pb is pushed has no effect |
| **APU FIRE pb / APU AGENT** | Same pattern as engine fire for the APU, including the APU automatic shutdown and, on the ground, automatic extinguishing per FBW |
| **BLEED, PACK, APU BLEED, X BLEED** | ENG BLEED needs engine running; APU BLEED needs APU available; X BLEED AUTO opens with APU bleed and closes for a leak, OPEN/SHUT are manual. Packs need a bleed source. FAULT logic and leak isolation from FBW pneumatic model. BLEED SD page reflects every valve |
| **HYD ENG PUMP / ELEC PUMP / PTU** | Pressure only when the pump is driven (engine running or AC power for electric pumps). PTU transfers power between green and yellow when the pressure difference passes FBW's threshold, with FBW's inhibit conditions, and plays its sound. FAULT lights per low pressure, overheat and reservoir conditions |
| **FUEL pumps, MODE SEL, X FEED** | Pumps pressurise only with power; LO PR caution when selected ON with no pressure. Centre tank logic per FBW. X FEED OPEN (green) when the valve is fully open, ON (blue) when selected. FUEL SD page shows each pump and valve |
| **ADIRS IR selectors** | OFF / NAV / ATT. NAV starts alignment with ALIGN light and "IRS IN ALIGN" memo with countdown, duration depends on latitude per FBW. ON BAT light when an IR runs on battery. ATT gives attitude only (heading must be entered) |
| **SIGNS, EXT LT** | Each position drives the correct cabin signs or external lights, memos (SEAT BELTS, NO SMOKING, LDG LT), and AUTO logic (for example strobe AUTO with gear compressed) per FBW |
| **ANN LT** | TEST lights every annunciator powered by its bus, DIM reduces brightness, BRT normal |
| **ECAM control panel keys** | Page keys call pages, CLR clears or acknowledges in FWC order, RCL recalls cleared alerts, STS shows STATUS, EMER CANC cancels the current aural or caution as FBW defines, T.O CONFIG runs the takeoff config test |
| **FCU knobs** | Push = managed, pull = selected, turn = change value, with correct step sizes, FMA changes and dash/dot display per FBW autoflight |
| **Thrust levers, flaps, speedbrake, gear, parking brake** | Detents and gates exactly as section 4.5; each writes the FBW variable and drives FADEC/ECAM (for example flaps lever moves slats/flaps over time and updates the E/WD indication; parking brake memo and brake pressure on the triple indicator) |
| **Circuit breakers** | Pulling a C/B removes power from exactly the equipment it protects (lights go dark, ECAM shows the resulting failures), pushing restores it |

### 5A.4 Global behaviours every control must respect
1. **Power first**: no electrical power means no lights, no displays and no system effect, except items wired to the batteries or hot buses.
2. **Real sequences and delays**: nothing happens instantly if the real system takes time (APU start, engine start, IRS alignment, slat/flap travel, valve travel, battery voltage drop).
3. **Ground vs flight**: interlocks and automatic functions that depend on air/ground state behave correctly in both.
4. **Failures change behaviour**: an injected failure must change the related controls (stuck valve, pump with no pressure, FAULT light on, no response) exactly as FBW models it.
5. **Guarded and one-way controls**: guards must be lifted first; one-way actions (IDG disconnect, agent discharge, RAT deployment, ditching) cannot be undone except by the instructor reset.
6. **ECAM coherence**: every control change that the real FWC monitors produces the right memo, caution or SD indication, and only that.
7. **No dummy controls**: if FBW marks a control as INOP, still implement it from public descriptions (FBW docs pages, FlightGear behaviour), tag it `unverified`, and list it.

### 5A.5 Proof: automated tests for every control
- For every control, a generated test file `tests/controls/<panel>/<control>.spec.ts` that, for each position, checks: system variables written, system effects after the right delay, lights, ECAM/SD output, behaviour with power off, behaviour with each related failure, and each interlock.
- **Parity tests**: for the main sequences (cold and dark to APU running, both engine starts, electrical source changes, bleed source changes, each curated failure), record the same input script into the FBW twin (or a320-cli style harness) and into your app, and require matching results within tolerance.
- `npm run audit:coverage` (section 11) must also report: controls with a complete behaviour spec, controls with all tests passing, and controls tagged `unverified`. The target for release is 100% specs, 100% tests passing, and an explicit reviewed list of anything still `unverified`.

---

## 6. ECAM (highest priority for the trainee)

### 6.1 E/WD (upper)
Engine indications (N1 with limits and FLX/TOGA marks, EGT, N2, FF, oil per variant), FOB, slat/flap indication, thrust limit mode, then the bottom area: left side warnings/cautions with procedures, right side memos, secondary failures, STS / ADV reminders, overflow arrow.

### 6.2 SD (lower) pages
ENG, BLEED, PRESS, ELEC (AC and DC as per variant), HYD, FUEL, APU, COND, DOOR/OXY, WHEEL, F/CTL, STATUS, CRUISE. Bottom permanent data: TAT, SAT, GW, UTC, cabin alt where applicable. Implement auto page calling by flight phase and by alert, advisory flashing page key, and manual page selection.

### 6.3 Flight Warning Computer logic (port from FBW, do not invent)
- Alert levels: Level 3 red (CRC, MASTER WARN), Level 2 amber (single chime, MASTER CAUT), Level 1 amber (no aural), memos, advisories.
- 10 flight phases with inhibitions exactly as FBW implements them (e.g., most cautions inhibited during takeoff roll and below 1500 ft after liftoff).
- Procedure display: title (underlined system + failure), actions in cyan, completed actions disappear automatically when the sim detects the action, conditional lines ("IF ... :"), timers ("AGENT 1 AFTER 10 S ... DISCH" with countdown), "LAND ASAP" red/amber.
- Priority ordering, secondary failures (*ELEC, *HYD...), primary failure boxes, STATUS page (limitations, APPR PROC, INOP SYS, procedures), STS reminder, RECALL behaviour.
- Memos: T.O MEMO and LDG MEMO with blue/green items, IRS IN ALIGN countdown, APU AVAIL/BLEED, SEAT BELTS, NO SMOKING, PARK BRK, HYD PTU, ENG A.ICE, WING A.ICE, GND SPLRS ARMED, AUTO BRK, LDG LT, OUTR TK FUEL XFRD, etc., all from FBW source.
- T.O CONFIG test: CONFIG warnings (FLAPS, SPD BRK, PITCH TRIM, PARK BRK, RUD TRIM, DOORS) and "T.O CONFIG NORMAL".

### 6.4 ECAM control panel
ENG, BLEED, PRESS, ELEC, HYD, FUEL, APU, COND, DOOR, WHEEL, F/CTL, ALL, CLR (lit when clearable, both sides), STS, RCL, EMER CANC, T.O CONFIG, upper/lower brightness knobs. All with correct FWC semantics.

---

## 7. Other systems to simulate

Use FBW Rust/TS logic for all of these; list any gaps in `UNVERIFIED.md`.

| System | Must include |
|---|---|
| Electrical | All AC/DC buses, TRs, static inverter, batteries with charge/voltage, IDGs, GEN priority, EXT PWR, APU GEN, RAT/EMER GEN, shedding |
| Hydraulics | G/B/Y, engine pumps, electric pumps, PTU (with bark sound), RAT, accumulators, reservoirs, priority valves, leak measurement |
| Pneumatics / air cond / pressurisation | Engine bleeds, APU bleed, crossbleed, packs, trim air, hot air, ram air, CPC 1/2, outflow valve, cabin alt/VS |
| Fuel | Tank quantities, pumps, crossfeed, center/xfr logic per variant, fuel used, imbalance |
| APU | Start sequence, N%, EGT, flap, AVAIL timing, cooldown, auto-shutdown, fire |
| Engines | Start sequence (auto and manual), ignition A/B, N1/N2/EGT/FF dynamics, start faults (hot start, hung start, no light-off), relight envelope, reverse |
| Fire protection | Detection loops, tests, squibs, agents, discharge |
| Flight controls | ELAC/SEC/FAC, laws (normal/alternate/direct/mechanical backup), ground spoilers, slats/flaps with jam failures, trim |
| Landing gear and brakes | Gear sequence, normal/alternate brakes, anti-skid, autobrake, brake temperatures, nosewheel steering |
| ADIRS | Alignment time by latitude, ATT mode, ON BAT, ADR/IR faults |
| Navigation / FMGS | MCDU pages: INIT A/B (or FUEL PRED), F-PLN, RAD NAV, PERF (all phases), PROG, DATA, SEC F-PLN, DIR, FIX INFO. Use FBW's FMGC; bundle a small free nav dataset (OpenAIP or FBW test data) for a few airports |
| Auto flight | FD, AP 1/2, A/THR, FMA modes and transitions (from FBW) |
| Lighting | Every light powered by correct bus; ANN LT TEST/DIM |
| Doors / oxygen / comms | Door states for DOOR page, crew oxy pressure, RMP/ACP routing (simplified audio) |

---

## 7A. FMGS / MCDU (full flight management system)

The FMS must be complete enough to do a real **FMGS preparation** and fly every phase with managed guidance. Reuse FBW code: `fbw-a32nx/src/systems/fmgc/`, `fbw-common/src/systems/fmgc/`, `fbw-common/src/systems/navdata/`, `fbw-a32nx/src/systems/instruments/src/MCDU/` (section 2A). Every page, field, colour and format must follow FBW; anything FBW lacks is built from FBW docs (`docs/pilots-corner/a32nx/a32nx-beginner-guide/preparing-mcdu.md` and the MCDU briefing pages) and tagged `unverified`.

### 7A.1 MCDU hardware behaviour
- All keys: DIR, PROG, PERF, INIT, DATA, F-PLN, RAD NAV, FUEL PRED, SEC F-PLN, ATC COMM, MCDU MENU, AIRPORT, slew up/down, NEXT PAGE, alphanumeric keys, CLR (single and long press), OVFY, "/", "+/-", SP, BRT/DIM, line select keys 1L to 6L and 1R to 6R.
- Annunciators: FAIL, FM, FM1, FM2, IND, RDY, MCDU MENU.
- Scratchpad rules: entry, format checking, "FORMAT ERROR", "NOT ALLOWED", "ENTRY OUT OF RANGE" and other scratchpad messages exactly as FBW.
- Colour and font rules: amber boxes (mandatory), blue dashes (optional), cyan (modifiable), green (FMS computed), magenta (constraints), yellow (temporary), white (labels), small vs large font for computed vs entered.
- Two independent MCDUs (CM1 and CM2) sharing FMGC data, with dual/independent/single FMGC modes.

### 7A.2 Pages that must work
| Group | Pages |
|---|---|
| Startup | MCDU MENU, A/C STATUS (database, IDLE/PERF factor, CHG CODE), INIT A, INIT B (or FUEL PRED on ground per variant), IRS INIT (position alignment) |
| Flight plan | F-PLN A and B, LAT REV (DEPARTURE, ARRIVAL, VIA/GO TO airways, HOLD, NEXT WPT, NEW DEST, ENABLE ALTN), VERT REV (speed/altitude constraints, wind, step climb, descent speed limit), DEPARTURE (runway, SID, transition), ARRIVAL (approach, via, STAR, transition), AIRWAYS, HOLD, DIR TO (including ABEAM, radial in/out), F-PLN discontinuities, TMPY insert/erase, OVFY |
| Secondary | SEC F-PLN (copy active, swap, delete, activate) |
| Navigation | RAD NAV (VOR, ILS, ADF manual and auto tuning), PROG (CRZ level, OPT/REC MAX, BRG/DIST TO, required/estimated accuracy, GPS PRIMARY), FIX INFO, POSITION MONITOR, SELECTED NAVAIDS, GPS MONITOR, IRS MONITOR |
| Performance | PERF TAKE OFF (V1/VR/V2, TRANS ALT, THR RED/ACC, FLAPS/THS, FLEX TO TEMP, ENG OUT ACC), PERF CLB, PERF CRZ, PERF DES, PERF APPR (QNH, TEMP, MAG WIND, TRANS ALT, VAPP, MDA/DH, LDG CONF), PERF GO AROUND, ACTIVATE APPR phase |
| Fuel | FUEL PRED (in flight), FOB, extra fuel, ALTN, final reserve |
| Wind | CLIMB WIND, CRUISE WIND, DESCENT WIND, HISTORY WIND |
| Data | DATA INDEX (POSITION MONITOR, IRS MONITOR, GPS MONITOR, A/C STATUS, CLOSEST AIRPORTS, EQUITIME POINT, WAYPOINTS, NAVAIDS, RUNWAYS, ROUTES, pilot stored elements) |
| Datalink (simplified) | ATSU / AOC menu (W/B request, flight plan init request), ATC COMM pages as text only |

### 7A.3 Guidance and links to the rest of the aircraft
- FMGC drives FD, AP, A/THR and FMA modes (managed vs selected) via the FCU, using FBW autoflight logic.
- Flight phases: PREFLIGHT, TAKEOFF, CLIMB, CRUISE, DESCENT, APPROACH, GO AROUND, DONE, with automatic and manual transitions.
- ND shows the active and temporary flight plan, constraints, pseudo-waypoints (T/C, T/D, SPD LIM, DECEL), holds and missed approach.
- PFD shows V-speeds from PERF, speed targets, MDA/DH, ILS frequency and course.
- FMS predictions (time, fuel, altitude at each waypoint) computed by FBW's prediction code.
- FM failures (FM1/FM2 FAULT, single FMGC operation) available in the failure list and reflected on the MCDU annunciators and ECAM.

### 7A.4 Navigation database (free and legal only)
- Do not use Navigraph or Microsoft Flight Simulator data (both licensed).
- Use free sources: **FAA CIFP** (public domain ARINC 424 data for US airports, procedures and navaids, https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/cifp/), **OurAirports** (public domain airports and runways, https://ourairports.com/data/), and FBW's own test navdata if its licence allows.
- Write `tools/build-navdb.ts` that converts these into the format FBW's `navdata` code expects. Show the database name and validity on A/C STATUS.
- Ship at least 10 airports with full SIDs, STARs and approaches (for example KPHX, KLAX, KSFO, KJFK, KBOS, KDFW, KDEN, KSEA, KORD, KLAS) and allow importing more.

### 7A.5 FMGS training and validation
- **Guided FMGS preparation** flow in the standard order (A/C STATUS, INIT A, F-PLN with departure, airways and arrival, RAD NAV, INIT B / FUEL PRED, PERF TAKE OFF, SEC F-PLN), with each field validated against a generated flight plan briefing (route, weights, fuel, runway, V-speeds).
- Cross-check exercise: trainee compares F-PLN against the briefing; discrepancies are scored.
- Scenarios: runway change before takeoff, DIR TO, new destination, hold entry, approach change, go-around and second approach, diversion with ALTN, FM1 failure.
- Each MCDU page has an Explore help card (what each line means, which entries are allowed), paraphrased from FBW docs.
- Tests: every page renders, every line select key performs its action, every scratchpad error case, plus golden tests for a full KPHX to KLAX preparation and flight plan.

---

## 7B. Completeness items (fill the remaining gaps)

1. **Aircraft variants**: default A320neo (CFM LEAP-1A26, matching FBW). Add a variant switch for A320ceo (CFM56 and IAE V2500) only where FBW or FlightGear provides the logic; show differences (for example engine indications, fuel tank pumps, ECAM pages) and tag gaps `unverified`.
2. **Ground services panel** (instructor station): GPU connect/disconnect, ground air (HP/LP), chocks, wheel chocks warning, doors (passenger, cargo, catering) open/close for the DOOR page, refuelling to a target fuel load, boarding/payload, pushback with tug and steering disconnect, ground crew interphone calls.
3. **Weight and balance and loadsheet**: generated loadsheet (ZFW, ZFWCG, TOW, fuel) feeding INIT B / FUEL PRED and PERF TAKE OFF; simple trim sheet for THS setting.
4. **Takeoff and landing performance**: use FBW `shared/src/performance/` code for V-speeds and FLEX; show them in an EFB page.
5. **Normal checklist content**: build `data/checklists.json` from FBW docs (beginner guide) and cross-check with FlightGear `A32X-Checklists.xml`; wording paraphrased; operator-variable items marked.
6. **Weather and environment**: OAT, QNH, wind, visibility, cloud, precipitation, icing conditions (drive anti-ice and icing ECAM), windshear events; METAR-style input in the instructor station.
7. **Time controls**: pause, 1x, 2x, 4x, 8x, plus "skip" buttons for IRS alignment and APU start; scoring ignores time compression.
8. **Multi-crew**: virtual PM/PF that reads ECAM actions, makes standard callouts and confirms guarded actions; optional two-person online crew mode is out of scope for now (document as future work).
9. **In-app manual**: getting started, controls guide for 2D and 3D, system explanations (paraphrased with source links), glossary, keyboard shortcuts, and a "what is simulated" page listing coverage and `unverified` items.
10. **Data persistence**: save/load sessions, progress and settings in IndexedDB; export/import JSON; no account or server required.
11. **Hosting**: build as a static PWA deployable to GitHub Pages or Vercel (free tiers), works offline after first load; include deployment instructions in `README.md`.
12. **Quality gates**: lint, type check, unit, control, parity, E2E and visual tests run in GitHub Actions on every push; the coverage audit (section 11) must not regress.
13. **Legal and safety notices**: unofficial trainer disclaimer on the start screen and in the manual; credits page listing every open source project and licence.

---

## 8. Failures and scenarios

1. Load the **full FBW failure list** (`fbw-a32nx/src/systems/failures/src/a320.ts`, see section 2A) into `data/failures.json`, and cross-check against FlightGear `AircraftConfig/fail.xml`. Every failure available in FBW must be injectable.
2. Failure injection UI (instructor station): search, by ATA chapter, immediate / at time / at flight phase / at altitude / random within window, latent failures, multiple failures, clear all.
3. **Minimum curated scenario pack** (each with briefing, trigger, expected ECAM, expected actions, pass criteria, debrief notes, source):
   - ENG 1(2) FIRE on ground and in flight (fire persists after agent 1 variant)
   - ENG 1(2) FAIL with and without damage, relight
   - ENG 1(2) OIL LO PR, ENG stall, EGT overlimit, hot start, hung start, no light-off
   - APU FIRE, APU auto-shutdown
   - ELEC GEN 1(2) FAULT, IDG OIL LO PR / OVHT, AC BUS 1 FAULT, AC ESS BUS FAULT, DC BUS faults, BAT faults, **ELEC EMER CONFIG**
   - HYD G/B/Y SYS LO PR, G+Y, G+B, B+Y dual failures, RSVR LO LVL, PTU fault
   - FUEL pump LO PR, L(R) WING TK LO LVL, imbalance, leak indication
   - AIR PACK FAULT/OVHT, BLEED FAULT/LEAK, ENG BLEED NOT CLSD, dual bleed loss
   - CAB PR EXCESS CAB ALT (emergency descent), SYS 1+2 FAULT, LDG ELEV FAULT
   - F/CTL ELAC/SEC faults, FLAPS/SLATS LOCKED, alternate/direct law
   - L/G GEAR NOT DOWNLOCKED, gravity extension, BRAKES HOT, AUTO BRK FAULT
   - NAV IR/ADR faults, **UNRELIABLE SPEED** (memory items), ADR disagree
   - Smoke: AVIONICS SMOKE, CARGO SMOKE, LAVATORY SMOKE
   - Windshear, TCAS RA, EGPWS warnings, stall warning (memory items)
   - Rejected takeoff, emergency evacuation, ditching / forced landing
4. **Memory items mode**: drill the items a real crew must know by heart (unreliable speed, stall recovery, windshear, EGPWS, TCAS RA, loss of braking, emergency descent initiation). Source them from FOBN and FBW docs; keep wording paraphrased.

---

## 9. Training engine, validations and instructions

### 9.1 Modes
| Mode | What it does |
|---|---|
| Explore | Long-press or tap any control: name, function, positions, normal setting, related ECAM, source link. Search bar to find any control by name and fly the camera to it |
| Free play | Full sim, no guidance, instructor panel available |
| Guided flow | Step-by-step SOP: target control pulses, instruction text, expected position, auto-advance when the sim state matches |
| Practice flow | Same steps, no highlight. Wrong control or wrong order gets a gentle hint after 1 deviation, highlight after 2 |
| Checklist | Electronic normal checklist (BEFORE START, AFTER START, BEFORE TAKEOFF, AFTER TAKEOFF, APPROACH, LANDING, AFTER LANDING, PARKING, SECURING), challenge/response, each item validated against sim state |
| Failure drill | Scenario from section 8. Trainee handles ECAM. Engine checks every action and order |
| Exam | Random scenario, no hints, timed, graded, full debrief |
| Crew roles | Train as CM1/CM2 and PF/PM; virtual other pilot reads ECAM / does PF tasks with callouts |

### 9.2 Normal flows to implement (sequence per Airbus SOP philosophy, paraphrased from public sources; mark operator-variable steps)
1. Safety exterior inspection reminder (no interaction)
2. Preliminary cockpit preparation (batteries, EXT PWR / APU, ECAM checks, oxygen, ADIRS, RCDR, fire tests)
3. Cockpit preparation scan (overhead left to right, top to bottom, then center instrument panel, pedestal, glareshield) and FMGS preparation (INIT, F-PLN, RAD NAV, PERF, FUEL PRED)
4. Before pushback / start (beacon, doors, APU bleed, T.O data, briefing)
5. Engine start (automatic), manual start variant, start faults
6. After start (ENG MODE SEL NORM, APU BLEED OFF, anti-ice, APU off, ground spoilers, flaps, trims, F/CTL check, T.O CONFIG)
7. Taxi, before takeoff, takeoff (callouts), after takeoff, climb, cruise, descent preparation, approach, landing, go-around
8. After landing, parking, securing the aircraft

### 9.3 Validation rules
- Every flow step and ECAM action defines `expect: { simVar, value | range | predicate }`, optional `order: strict | any-within-group`, optional `timeLimit`, optional `dangerous: true`.
- **Critical error detection** (immediate flag, scenario fails in Exam): wrong ENG MASTER / FIRE pb / thrust lever (wrong engine), discharging agent on wrong engine, IDG DISC when not required, shutting down the good engine, RAT/RAM AIR/DITCHING inadvertently, gear up on ground.
- **Order errors**: action done before a prerequisite (e.g., ENG FIRE pb before ENG MASTER OFF).
- **Omissions**: step skipped after the flow moved on.
- **Timing**: agent discharged before 10 s, ECAM not actioned within a threshold.
- Confirmation guard: before moving any guarded or irreversible control in drills, require a "confirm" gesture (real crew cross-checks), and score whether the trainee asked the virtual PM to confirm.

### 9.4 Scoring and debrief
- Score per scenario: accuracy, order, timing, critical errors, hints used.
- Debrief timeline: each event (alert appeared, action taken, correct/incorrect, time), with replay scrubber that restores sim state at any point.
- Progress dashboard: scenarios passed, weak areas by ATA chapter, streaks; stored in IndexedDB; export/import as JSON.

### 9.5 Instructions inside the app
- First-run tutorial (2 minutes): how to press, lift guards, rotate knobs, move levers, use ECAM keys.
- Per-panel help card and per-system "how it works" sheet with an animated schematic (paraphrased from FBW docs, with source link).
- Glossary of all abbreviations used on panels and ECAM.

---

## 10. UI and layout

- Views: Overhead (fwd + aft tab), Glareshield + Main panel, Pedestal, Full flight deck (zoomable, pan with 2-finger drag), plus a split mode (Overhead left, ECAM + pedestal right) for 1920 px screens.
- Instructor station as a slide-over drawer: presets, failures, environment (OAT, QNH, wind, airport, time of day for lighting), sim speed (pause, 1x, 2x, 4x for long waits like IRS align).
- Realistic look: Airbus grey panels, correct font style (use an open font such as "B612" by Airbus for displays, SIL OFL licence, https://github.com/polarsys/b612), correct annunciator colours, dim/bright, night lighting.
- Optional: gamepad support for sidestick/thrust, MIDI or USB HID button boxes, multi-screen (pop-out each display into its own window via BroadcastChannel), PWA install for offline use.

---

## 10A. Immersive 3D flight deck (feels like sitting in the real cockpit)

### 10A.1 Goal
The trainee must be able to sit in a **full 3D A320 flight deck**, look in every direction (forward panels, overhead, pedestal, side consoles, behind to the aft overhead and circuit breakers, out of the windows), and **touch and operate every control in 3D** with exactly the same behaviour as the 2D panels (section 5A). The 3D cockpit and the 2D panels share one sim state: a switch moved in 3D is moved in 2D and vice versa.

### 10A.2 Technology (free and open source only)
| Need | Use | Licence |
|---|---|---|
| 3D engine | Three.js (https://github.com/mrdoob/three.js) with React Three Fiber (https://github.com/pmndrs/react-three-fiber) and drei helpers | MIT |
| Post effects (annunciator glow, display bloom) | pmndrs postprocessing | MIT |
| Physics-free interaction | Three.js Raycaster | MIT |
| VR / headset mode | WebXR (built into browsers), @react-three/xr | MIT |
| Model creation | Blender (https://www.blender.org) driven by Python (bpy) scripts kept in `tools/blender/` | Blender is GPL; the models you create are yours |
| Model format | glTF 2.0 / GLB with Draco or Meshopt compression | Open standard |
| Textures | KTX2 / Basis Universal compressed textures | Apache-2.0 |
| Fonts on panels and displays | B612 (SIL OFL) or the FBW fonts listed in section 2A | OFL / GPL |

### 10A.3 3D model rules
1. **Build an original model.** Do not use FlyByWire's 3D models or textures (Microsoft Flight Simulator assets), any model ripped from a commercial simulator, or any model with an unclear licence. FlightGear's A320 cockpit model is GPL-2.0 only and cannot be merged into this GPL-3.0 project; use it only as a visual layout reference.
2. Generate the cockpit procedurally with Blender Python scripts so the model is reproducible and editable: shell, windows and frames, glareshield, main instrument panel, overhead fwd and aft, pedestal, side consoles, two pilot seats, sidesticks, tillers, rudder pedals, observer seat area, cockpit door, sun visors, window handles, oxygen mask boxes, cup holders and document holders.
3. Panel layout and spacing must follow section 4 and the FBW docs panel pages (section 2A). Use real-world proportions; mark any measurement that is estimated as `unverified` in `docs/UNVERIFIED.md`.
4. Every control from section 4 is a **separate named 3D object** (`ctl_<panel>_<control>`) with its own pivot, so it can animate (pushbuttons depress, guards flip, knobs rotate with detents, toggles snap, levers travel through gates, C/B collars pull out).
5. **Live panels and displays**: render each panel face and each display (PFD, ND, E/WD, SD, MCDU, FCU, RMP, ISIS, clock, DCDU, battery voltage, ATC panel) from the same React/SVG components used in 2D into canvas textures (render-to-texture), updated at display refresh rate. Lights use emissive materials driven by sim state so annunciators glow realistically.
6. Asset budget: total compressed 3D assets under 40 MB, under 300k triangles for the full cockpit, LOD for distant parts, lazy load the aft overhead and side consoles.

### 10A.4 Views and camera
- Default eye position: Captain seat (CM1); switch to First Officer seat (CM2) and observer seat.
- Free look: mouse drag or right-drag on desktop, one-finger drag on iPad, gyroscope look on tablets (optional toggle), WASD/arrow keys for small head movement, scroll or pinch to zoom.
- Head limits like a real seated pilot (lean forward toward the pedestal and FCU, look up at the overhead, turn to see the aft overhead and C/B panel).
- **Quick views** (buttons and number keys): Forward/PFD, FCU and glareshield, ECAM, MCDU CM1, MCDU CM2, Pedestal, Overhead fwd, Overhead aft, Captain side console, F/O side console, Outside left, Outside right, Wide.
- **Tap-to-focus**: double tap any panel to glide the camera close to it; double tap again to return.
- 2D/3D toggle at any time, with the same panel focused in both.

### 10A.5 Interaction in 3D (must match section 5A behaviour)
| Control type | 3D gesture |
|---|---|
| Pushbutton | Tap; button visibly depresses and lights change |
| Guarded pushbutton | Tap guard to lift (animated), tap button to press; guard closes on second tap of the guard |
| Rotary selector | Drag in a circle or tap left/right side; snaps to detents with click sound |
| Continuous knob | Drag or scroll to turn; FCU knobs: tap = push, swipe up or long press = pull |
| Toggle switch | Drag up/down or tap upper/lower half; spring-loaded switches return |
| Lift-to-move switch (ENG MASTER) | Long press to lift, then drag |
| Levers (thrust, flaps, speedbrake, gear, parking brake) | Drag along the travel path; gates and detents must be respected (for example flaps lever must be lifted through each gate, reverse requires idle first) |
| Circuit breakers | Tap to pull, tap to push |
| Sidestick, tiller, pedals | Drag the 3D stick, or gamepad/joystick; takeover pb works |

- Hover (desktop) or press-and-hold (touch) shows the control name and current position; long press opens the Explore card (section 9.1).
- In Guided flows, the target control pulses with a soft outline in 3D, and an arrow appears at the screen edge if it is out of view.
- Wrong-control detection and scoring work identically in 3D (section 9.3).

### 10A.6 Lighting, sound and environment
- Day, dusk and night presets; real light controls drive the scene: DOME, OVHD INTEG LT, main panel flood, pedestal flood, console/floor lights, reading lights, display brightness knobs, ANN LT BRT/DIM/TEST.
- Sun position and window glare by time of day; displays readable with correct brightness behaviour.
- Positional (3D) audio: switch clicks from the control position, chimes from the speakers, engine and APU sound from outside, PTU sound, airflow, rain.
- **Outside view**: simple but believable airport environment around the parked aircraft (apron, stand markings, terminal blocks, runway and taxiway with lights, sky and clouds); scripted motion for taxi, takeoff, cruise and approach phases (section 7 world model). Ground crew/GPU visible when connected (instructor station).

### 10A.7 VR mode (optional but planned)
- WebXR session for standalone headsets (for example Meta Quest browser): seated scale, hand tracking or controllers to press, turn and pull controls; same behaviour and scoring.
- Comfort: no artificial camera motion while seated, snap-turn only in walk-around mode.

### 10A.8 Exterior walk-around (optional)
- Third-person mode to walk around the aircraft for the exterior inspection flow, with checkpoints (probes, static ports, tyres, brakes, engines, doors, lights) and a checklist; uses its own original low-poly exterior model.

### 10A.9 Performance and fallback
- 60 fps on a 2020+ laptop, 30 fps minimum on iPad (A12 or newer), measured with an in-app FPS meter.
- Quality presets: Low / Medium / High (resolution scale, shadows, bloom, texture size).
- If WebGL2 is unavailable or fps is too low, offer the 2D panel mode automatically.

### 10A.10 Tests
- Raycast test for every control: clicking its 3D object triggers the same sim action as the 2D control.
- Animation test: each control's 3D pose matches its sim position.
- Visual regression screenshots (Playwright) for each quick view in day and night.
- Performance test on a recorded camera path with a frame-time budget.

---

## 11. Build phases and acceptance criteria

| Phase | Deliverable | Done when |
|---|---|---|
| 0 | Feasibility spike: FBW systems compiled to WASM (or native twin fallback) | BAT 1 on raises DC BAT bus voltage in a test; a failure can be injected and read |
| 1 | Project skeleton, primitives, Overhead fwd panel rendered from `panels.json`, behaviour spec files (5A.2) for all section 4.1 controls | 100% of section 4.1 controls present and clickable; extract script reports 0 missing; every 4.1 control has a behaviour spec |
| 2 | Electrical + APU + lighting wired to sim, ECAM E/WD memos, SD ELEC/APU pages, ECP | Cold & dark to APU running with correct memos and SD pages; ANN LT TEST works |
| 3 | Bleed, packs, fuel, hydraulics, engines start, SD pages for each | Full automatic engine start on both engines matches FBW behaviour in a recorded test |
| 4 | FWC full port, failure injection UI, STATUS page, aural alerts | All curated scenarios in section 8.3 trigger the right ECAM; actions auto-clear |
| 5 | Glareshield, main panel, pedestal, PFD/ND, full FMGS/MCDU per section 7A, free nav database | Complete cockpit preparation including full FMGS preparation (7A.5) possible using only in-app controls; all 7A.2 pages pass their tests |
| 6 | Training engine: flows, checklists, validations, scoring, debrief, exam | Every flow in 9.2 runs in Guided, Practice and Exam modes with correct scoring |
| 7 | Flight phases via scripted profiles: taxi, takeoff, cruise, approach | Flight-phase inhibitions and T.O/LDG memos verified in tests |
| 8 (optional) | JSBSim WASM flight model, sidestick flying, autopilot | Hand-flown circuit possible |
| 9 | Polish: overhead aft, C/Bs, sounds, PWA offline, accessibility, docs | Lighthouse PWA pass; all E2E tests green |
| 10 | 3D flight deck (10A.1 to 10A.6, 10A.9): procedural Blender model, live panel textures, all controls interactive in 3D, views, lighting, positional sound, outside view | Every section 4 control passes its 3D raycast and animation tests; quick views pass visual tests; fps targets met |
| 11 | Completeness items (7B), VR mode (10A.7), exterior walk-around (10A.8) | All 7B items implemented and tested; VR session works in a WebXR browser; walk-around checklist runs end to end |

**Rule for every phase**: a control wired in that phase counts as done only when its section 5A behaviour spec is complete and its control tests (5A.5) pass. Report the per-panel count in `docs/PROGRESS.md`.

### Testing requirements
- Rust: keep FBW's own tests passing; add tests for the world-boundary inputs.
- Vitest: each control primitive, FWC rules, each flow step validator, scoring.
- Golden tests: for each curated scenario, a recorded action script must produce the expected ECAM sequence and score 100.
- Playwright E2E on Chromium and WebKit (iPad emulation): cold & dark to engines running using only taps.
- A `npm run audit:coverage` script that prints: panels built vs FBW docs list, controls built vs `panels.json`, failures injectable vs FBW list, ECAM alerts implemented vs FBW FWC list, items marked unverified.

---

## 12. Output I expect from you (Claude Code)

1. Start by printing a plan for Phase 0, then execute it.
2. Keep `docs/PROGRESS.md` updated (phase, what works, what is blocked, coverage numbers).
3. Keep `docs/UNVERIFIED.md` and `CREDITS.md` updated.
4. Never stop at a mock: if something cannot be done with real sourced logic, say so in PROGRESS.md and continue with the next item.
5. After Phase 10, give me the command to launch the 3D view and the list of quick-view keys.
6. At the end of each phase, give me the exact command to run the app locally (`npm install && npm run dev`) and the URL.
