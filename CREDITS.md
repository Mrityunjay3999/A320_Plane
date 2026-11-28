# Credits and sources

A320 Procedure Trainer (unofficial) is licensed GPL-3.0-only because it reuses FlyByWire code.
Not affiliated with or endorsed by Airbus or FlyByWire Simulations.

| Source | Pinned commit | License | How it is used |
|---|---|---|---|
| [flybywiresim/aircraft](https://github.com/flybywiresim/aircraft) | `a8682e497b95c254b9df9fb3dfcaed547bc4fd23` | GPL-3.0 | Git submodule at `vendor/aircraft`. Rust crates `systems` (fbw-common) and `a320_systems` (fbw-a32nx) compiled unmodified into `packages/sim-core`. Failure id map copied into `packages/sim-core/src/failures.rs` with attribution |
| [flybywiresim/docs](https://github.com/flybywiresim/docs) | `c479dbdf0e93f7d4ff635f5190b8a990e6e4af59` | no LICENSE file | Submodule at `vendor/fbw-docs`. Used for the control inventory (panel/control names, which are facts), variable names from the flight deck API page, and as the linked reference for every control. All descriptions in the trainer are written in our own words; no text is copied |
| [legoboyvdlp/A320-family](https://github.com/legoboyvdlp/A320-family) | `26555dec7e55f09c1f9cff0a8f4cde503baa105a` (not yet vendored) | GPL-2.0-only | Cross-check only, no code copied |
| [Santisoutoo/a320-cli](https://github.com/Santisoutoo/a320-cli) | `1be1adb914e139f418c5842f2f2e290081cf289b` (not yet vendored) | unconfirmed | Approach studied only, no code copied |
| [OurAirports](https://ourairports.com/data/) via [davidmegginson/ourairports-data](https://github.com/davidmegginson/ourairports-data) | fetched 2026-11-27 | Public domain | Airports, runways and navaids in `data/navdb.json` (`tools/build-navdb.ts`) |
| [three.js](https://github.com/mrdoob/three.js) 0.170, [React Three Fiber](https://github.com/pmndrs/react-three-fiber) 8, [drei](https://github.com/pmndrs/drei) 9 | npm | MIT | 3D flight deck (Phase 10). The cockpit model is original, built procedurally in code |
| [B612 font](https://github.com/polarsys/b612) | - | SIL OFL 1.1 | Display font (from Phase 1) |

FBW model-behaviour XML (`fbw-a32nx/src/behavior/src/*.xml` and `A320_NEO_INTERIOR.xml`, GPL-3.0) is parsed by `tools/xml-lights.py` into `data/fbw-xml-*.json`; light condition and light power expressions are evaluated verbatim. No MSFS 3D models, textures or other assets are used.

FADEC: `packages/sim-core/src/fadec.rs` ports the engine state machine and start/shutdown logic of `fbw-a32nx/src/wasm/fadec_a32nx` (GPL-3.0); its coefficient tables are read from the vendored FBW headers at build time (`packages/sim-core/build.rs`), and `tests/fadec_parity.rs` compiles FBW's headers to check the port.

ECAM: E/WD message text is extracted from `fbw-a32nx/src/systems/shared/src/EwdMessages.ts` into `data/ecam-messages.json`; memo conditions and SD page selection are ported from `PseudoFWC.ts` and `DmcSdPageLogic.ts` into `packages/ecam` (GPL-3.0, with line references). Display drawings are original.

FWC flight phases and T.O CONFIG logic: `packages/ecam/src/phases.ts` ports `FwsLegacyFlightPhases.ts`, parts of `PseudoFWC.ts` and the NXLogic nodes (`fbw-common/src/systems/instruments/src/NXLogic.ts`), GPL-3.0, with line references.

Icons (`apps/web/public/icon-*.png`) are original, drawn by `tools` script in Phase 9; no Airbus logo is used.

Take-off performance: `vendor/aircraft/fbw-a32nx/src/systems/shared/src/performance/a32nx_takeoff.ts` (FBW, GPL-3.0) is used unmodified; `packages/perf/src/fbw-takeoff-types.ts` is a verbatim copy of FBW's `fbw-common/src/systems/shared/src/performance/takeoff.ts` (GPL-3.0). `packages/perf/src/msfs-sdk-shim.ts` re-implements the few `@microsoft/msfs-sdk` (MIT) helpers it needs. Payload/boarding and CG come from FBW Rust (`a320_systems/src/payload`).

FlyByWire copyright headers in vendored and copied files are preserved.
