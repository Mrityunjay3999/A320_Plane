# Unverified behaviours

Behaviour that could not be traced to a source in SPEC section 2 is listed here and carries an "unverified" badge in the UI.

| Item | Why unverified | Status |
|---|---|---|
| Cold & dark initial state: BAT 1/2 pb OFF | FBW's Rust pb is created `new_auto`; the MSFS cold & dark preset (outside Rust) sets them OFF. The trainer seeds OFF so FBW's battery charge limiter starts in its `Off` state. The contactor closing logic itself is FBW (`fbw-common/src/wasm/systems/systems/src/electrical/battery_charge_limiter.rs`) | Seed choice only; check against the FBW flyPad/preset code in Phase 2 |
| Environment inputs (OAT, pressure, IAS, gear compression, latitude) | Provided by the trainer's static ground ISA model instead of MSFS | By design (SPEC section 3.2) |
