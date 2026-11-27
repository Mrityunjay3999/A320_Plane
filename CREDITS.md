# Credits and sources

A320 Procedure Trainer (unofficial) is licensed GPL-3.0-only because it reuses FlyByWire code.
Not affiliated with or endorsed by Airbus or FlyByWire Simulations.

| Source | Pinned commit | License | How it is used |
|---|---|---|---|
| [flybywiresim/aircraft](https://github.com/flybywiresim/aircraft) | `a8682e497b95c254b9df9fb3dfcaed547bc4fd23` | GPL-3.0 | Git submodule at `vendor/aircraft`. Rust crates `systems` (fbw-common) and `a320_systems` (fbw-a32nx) compiled unmodified into `packages/sim-core`. Failure id map copied into `packages/sim-core/src/failures.rs` with attribution |
| [flybywiresim/docs](https://github.com/flybywiresim/docs) | not yet vendored | no LICENSE file | Link and paraphrase only |
| [legoboyvdlp/A320-family](https://github.com/legoboyvdlp/A320-family) | `26555dec7e55f09c1f9cff0a8f4cde503baa105a` (not yet vendored) | GPL-2.0-only | Cross-check only, no code copied |
| [Santisoutoo/a320-cli](https://github.com/Santisoutoo/a320-cli) | `1be1adb914e139f418c5842f2f2e290081cf289b` (not yet vendored) | unconfirmed | Approach studied only, no code copied |
| [B612 font](https://github.com/polarsys/b612) | - | SIL OFL 1.1 | Display font (from Phase 1) |

FlyByWire copyright headers in vendored and copied files are preserved.
