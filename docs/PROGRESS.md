# Progress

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

Next: Phase 2 — electrical + APU + lighting fully wired, ECAM E/WD memos, SD ELEC/APU pages, ECP.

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
