# A320 Procedure Trainer (unofficial)

Browser-based A320 flight deck procedure trainer built on FlyByWire's open-source A32NX systems.

> **Not for real-world operational use. Always follow your operator's FCOM, QRH and SOP.**
> Not affiliated with Airbus or FlyByWire Simulations. GPL-3.0-only.

Source of truth: [`docs/SPEC.md`](docs/SPEC.md). Status: [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Build and test

Requirements: Rust 1.96 (pinned by `packages/sim-core/rust-toolchain.toml`), `wasm32-unknown-unknown` target,
`wasm-bindgen-cli 0.2.108`, Node 22.

```bash
tools/setup-vendor.sh          # pinned FBW submodules, sparse checkout, XML extraction
cargo install wasm-bindgen-cli --version 0.2.108 --locked
npm install
npm run build:wasm
npm run dev                    # http://localhost:5173
```

Checks:

```bash
npm run test:all               # Rust, WASM build, data build, Vitest, docs diff
npm run audit:coverage         # SPEC 5A.5 coverage report
npm run e2e                    # Playwright flow against a running dev server
```

## Live site and deployment

- Live: https://mrityunjay3999.github.io/A320_Plane/ (GitHub Pages, branch `gh-pages`, folder `/`).
- Every push to `main` runs `.github/workflows/pages.yml`: FBW sources → WASM → all tests → build → publish to `gh-pages`.
- Manual deploy: `tools/deploy-pages.sh`.
- GitHub Pages setting: Settings → Pages → Build and deployment → Source: *Deploy from a branch* → `gh-pages` / `(root)`.

## Layout
- `packages/sim-core`: Rust crate wrapping FBW `systems` + `a320_systems` (unmodified) → WASM
- `packages/sim-worker`: Web Worker tick loop (20 Hz) + UI client
- `packages/panel-model`: control types, FBW RPN light evaluator, control mechanics
- `apps/web`: React UI
- `tools/panels/*.ts`: authored control definitions → `tools/build-panels.ts` → `data/`
- `data/`: panels.json, behaviour specs, FBW variable registry, failures
- `vendor/aircraft`: FlyByWire aircraft repo @ `a8682e49`; `vendor/fbw-docs`: FlyByWire docs @ `c479dbdf`

## Offline / install

The production build is a PWA: after the first visit it works offline and can be installed (browser menu → Install app). Press **H** in the app for the manual and keyboard shortcuts.

## 3D flight deck

Press **7** (or open the "3D flight deck" tab). Quick views: C captain, F first officer, O overhead, A overhead aft, G glareshield/FCU, M main panel/ECAM, D pedestal, X outside. Drag to look around, wheel to zoom.
