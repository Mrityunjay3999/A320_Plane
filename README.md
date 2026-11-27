# A320 Procedure Trainer (unofficial)

Browser-based A320 flight deck procedure trainer built on FlyByWire's open-source A32NX systems.

> **Not for real-world operational use. Always follow your operator's FCOM, QRH and SOP.**
> Not affiliated with Airbus or FlyByWire Simulations. GPL-3.0-only.

Source of truth: [`docs/SPEC.md`](docs/SPEC.md). Status: [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Build and test

Requirements: Rust 1.96 (pinned by `packages/sim-core/rust-toolchain.toml`), `wasm32-unknown-unknown` target,
`wasm-bindgen-cli 0.2.108`, Node 22.

```bash
tools/setup-vendor.sh          # pinned FBW submodule, sparse checkout
cargo install wasm-bindgen-cli --version 0.2.108 --locked
npm install
npm run test:all               # Rust tests, WASM build, Vitest
```

## Layout
- `packages/sim-core`: Rust crate wrapping FBW `systems` + `a320_systems` (unmodified) → WASM
- `packages/sim-worker`: Web Worker tick loop (20 Hz) + UI client
- `vendor/aircraft`: FlyByWire aircraft repo @ `a8682e49`
