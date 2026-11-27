# Progress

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

## Coverage
| Item | Count |
|---|---|
| Panels built | 0 |
| Controls with behaviour spec | 0 |
| Failures injectable via sim-core | 88 (Rust-side; the FBW `a320.ts` list also includes failures handled in C++/TS, wired in later phases) |
| ECAM alerts implemented | 0 |
