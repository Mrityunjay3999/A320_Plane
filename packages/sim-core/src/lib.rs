// SPDX-License-Identifier: GPL-3.0-only
// A320 Procedure Trainer (unofficial) - sim-core
// Wraps FlyByWire's A32NX Rust systems (GPL-3.0, (c) FlyByWire Simulations)
// without modification and exposes a small set/get/step/failure API.

mod aux_systems;
pub mod fadec;
mod failures;

use aux_systems::AuxSystems;
use fadec::{Engine, Inputs};

use std::time::Duration;

use a320_systems::A320;
use rustc_hash::{FxHashMap, FxHashSet};
use systems::{
    failures::FailureType,
    simulation::{
        test::{SimulationTestBed, TestBed},
        Aircraft, InitContext, Reader, Simulation, StartState, VariableIdentifier,
        VariableRegistry, Writer,
    },
};

/// Records names in exactly the same order as FBW's `TestVariableRegistry`
/// so that identifiers line up with the ones used inside the test bed.
#[derive(Default)]
struct RecordingRegistry {
    names: Vec<String>,
    lookup: FxHashMap<String, VariableIdentifier>,
    next: VariableIdentifier,
}
impl VariableRegistry for RecordingRegistry {
    fn get(&mut self, name: String) -> VariableIdentifier {
        if let Some(id) = self.lookup.get(&name) {
            return *id;
        }
        let id = self.next;
        self.next = id.next();
        self.names.push(name.clone());
        self.lookup.insert(name, id);
        id
    }
    fn get_unprefixed(&mut self, name: String) -> VariableIdentifier {
        self.get(name)
    }
}

fn collect_variable_names<T: Aircraft, U: FnOnce(&mut InitContext) -> T>(
    start: StartState,
    ctor: U,
) -> Vec<String> {
    let mut reg = RecordingRegistry::default();
    let _sim = Simulation::new(start, ctor, &mut reg);
    reg.names
}

/// Environment ("world boundary") inputs that MSFS would normally provide.
pub struct Environment {
    pub on_ground: bool,
    pub ambient_temperature_c: f64,
    pub ambient_pressure_inhg: f64,
    pub indicated_airspeed_kt: f64,
    pub latitude_deg: f64,
}
impl Default for Environment {
    fn default() -> Self {
        // Static ground, ISA sea level (spec section 3.2).
        Self {
            on_ground: true,
            ambient_temperature_c: 15.,
            ambient_pressure_inhg: 29.92,
            indicated_airspeed_kt: 0.,
            latitude_deg: 45.,
        }
    }
}

/// (from, to) variable copies; source: a320_systems_wasm/src/lib.rs @ a8682e49.
const GLUE_COPIES: &[(&str, &str)] = &[("EXT_PWR_AVAIL:1", "OVHD_ELEC_EXT_PWR_PB_IS_AVAILABLE")];

/// One externally applied input, stamped with sim time. The log is the save
/// format: FBW keeps internal state inside Rust objects, so state is restored
/// by replaying inputs from cold & dark (deterministic except FBW's own rand use).
#[derive(Clone, Debug, PartialEq)]
pub enum InputEvent {
    Set(String, f64),
    Fail(u64),
    Unfail(u64),
    Env(bool, f64, f64, f64, f64),
    /// Scripted flight profile world state (see `apply_world`).
    World([f64; 9]),
}

pub const DEFAULT_FUEL_GAL: &[(&str, f64)] = &[
    ("FUEL TANK LEFT MAIN QUANTITY", 1200.),
    ("FUEL TANK RIGHT MAIN QUANTITY", 1200.),
    ("FUEL TANK LEFT AUX QUANTITY", 228.),
    ("FUEL TANK RIGHT AUX QUANTITY", 228.),
    ("FUEL TANK CENTER QUANTITY", 0.),
];

/// Decode an FBW ARINC 429 encoded variable (fbw-common/.../shared/arinc429.rs).
/// Returns (value, sign status matrix: 0 failure warning, 1 NCD, 2 functional test, 3 normal).
pub fn decode_arinc429(raw: f64) -> (f64, u32) {
    let v = raw as u64;
    (f32::from_bits((v & 0xffff_ffff) as u32) as f64, (v >> 32) as u32)
}

/// Encode a value as an FBW ARINC 429 word with normal-operation SSM (inverse of decode_arinc429).
pub fn encode_arinc429(value: f64) -> f64 {
    (((value as f32).to_bits() as u64) | (3u64 << 32)) as f64
}

pub struct SimCore {
    aux: AuxSystems,
    engines: [Engine; 2],
    log: Vec<(f64, InputEvent)>,
    recording: bool,
    bed: SimulationTestBed<A320>,
    names: Vec<String>,
    ids: FxHashMap<String, VariableIdentifier>,
    failure_map: FxHashMap<u64, FailureType>,
    cb_out: FxHashSet<u64>,
    active_failures: FxHashSet<u64>,
    sim_time_s: f64,
}

impl SimCore {
    pub fn new_cold_and_dark() -> Self {
        let names = collect_variable_names(StartState::Hangar, A320::new);
        let mut bed = SimulationTestBed::new_with_start_state(StartState::Hangar, A320::new);
        let mut ids = FxHashMap::default();
        for n in &names {
            if let Some(id) = bed.get_variable_identifier(n).copied() {
                ids.insert(n.clone(), id);
            }
        }
        let mut core = Self {
            aux: AuxSystems::new(),
            engines: [Engine::new(1), Engine::new(2)],
            log: Vec::new(),
            recording: false,
            bed,
            names,
            ids,
            failure_map: failures::failure_map().into_iter().collect(),
            cb_out: Default::default(),
            active_failures: FxHashSet::default(),
            sim_time_s: 0.,
        };
        core.apply_environment(&Environment::default());
        // Cold & dark: BAT pbs OFF so the battery charge limiter starts in its
        // `Off` state (fbw-common/.../electrical/battery_charge_limiter.rs). The
        // contactor then closes 1 s after the pb is selected AUTO, as on the aircraft.
        // Default fuel load (MSFS normally provides tank quantities, in US gallons).
        // Trainer default, adjustable from the instructor station: 2 x 1200 gal inner,
        // 2 x 228 gal outer, centre empty (about 8.4 t). UNVERIFIED scenario value.
        for (tank, gal) in DEFAULT_FUEL_GAL {
            core.set_raw(tank, *gal);
        }
        core.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 0.);
        core.set("OVHD_ELEC_BAT_2_PB_IS_AUTO", 0.);
        // FBW seeds APU BLEED ON; a cold & dark aircraft has it OFF (normal before APU start).
        core.set("OVHD_PNEU_APU_BLEED_PB_IS_ON", 0.);
        // Values MSFS (not FBW Rust) seeds in a parked aircraft: parking brake set, gear lever
        // down, A/SKID & N/W STRG ON, ND in ARC. Found by the initial-value audit (Phase 7).
        for (n, v) in [("PARK_BRAKE_LEVER_POS", 1.), ("GEAR_LEVER_POSITION_REQUEST", 1.), ("ANTISKID BRAKES ACTIVE", 1.), ("EFIS_L_ND_MODE", 3.), ("EFIS_R_ND_MODE", 3.)] {
            core.set(n, v);
        }
        // ENG MODE SEL rests in NORM (MSFS would seed the ignition switch).
        core.set("TURB ENG IGNITION SWITCH EX1:1", 1.);
        core.step(100.);
        core.sim_time_s = 0.;
        core.recording = true;
        core
    }

    fn record(&mut self, ev: InputEvent) {
        if self.recording {
            self.log.push((self.sim_time_s, ev));
        }
    }

    pub fn input_log(&self) -> &[(f64, InputEvent)] {
        &self.log
    }

    /// Rebuild a sim from cold & dark by replaying `log` up to `until_s`.
    pub fn replay(log: &[(f64, InputEvent)], until_s: f64) -> Self {
        let mut core = Self::new_cold_and_dark();
        for (t, ev) in log.iter().filter(|(t, _)| *t <= until_s) {
            let dt = (t - core.sim_time_s) * 1000.;
            if dt > 0. {
                core.step(dt);
            }
            core.apply(ev.clone());
        }
        let dt = (until_s - core.sim_time_s) * 1000.;
        if dt > 0. {
            core.step(dt);
        }
        core
    }

    pub fn apply(&mut self, ev: InputEvent) {
        match ev {
            InputEvent::Set(n, v) => {
                self.set(&n, v);
            }
            InputEvent::Fail(id) => {
                self.fail(id);
            }
            InputEvent::Unfail(id) => {
                self.unfail(id);
            }
            InputEvent::World(w) => self.apply_world(w),
            InputEvent::Env(g, t, p, ias, lat) => self.apply_environment(&Environment {
                on_ground: g,
                ambient_temperature_c: t,
                ambient_pressure_inhg: p,
                indicated_airspeed_kt: ias,
                latitude_deg: lat,
            }),
        }
    }

    /// Text form of the log: one event per line, tab separated.
    pub fn log_to_text(&self) -> String {
        let mut out = String::new();
        for (t, ev) in &self.log {
            let line = match ev {
                InputEvent::Set(n, v) => format!("{t}\tset\t{n}\t{v}"),
                InputEvent::Fail(id) => format!("{t}\tfail\t{id}"),
                InputEvent::Unfail(id) => format!("{t}\tunfail\t{id}"),
                InputEvent::Env(g, a, b, c, d) => format!("{t}\tenv\t{}\t{a}\t{b}\t{c}\t{d}", *g as u8),
                InputEvent::World(w) => format!("{t}\tworld\t{}", w.iter().map(|x| x.to_string()).collect::<Vec<_>>().join("\t")),
            };
            out.push_str(&line);
            out.push('\n');
        }
        out
    }

    pub fn log_from_text(text: &str) -> Vec<(f64, InputEvent)> {
        text.lines()
            .filter_map(|l| {
                let p: Vec<&str> = l.split('\t').collect();
                let t: f64 = p.first()?.parse().ok()?;
                let ev = match *p.get(1)? {
                    "set" => InputEvent::Set(p.get(2)?.to_string(), p.get(3)?.parse().ok()?),
                    "fail" => InputEvent::Fail(p.get(2)?.parse().ok()?),
                    "unfail" => InputEvent::Unfail(p.get(2)?.parse().ok()?),
                    "world" => {
                        let mut w = [0.; 9];
                        for (i, x) in w.iter_mut().enumerate() { *x = p.get(2 + i)?.parse().ok()?; }
                        InputEvent::World(w)
                    }
                    "env" => InputEvent::Env(
                        *p.get(2)? == "1",
                        p.get(3)?.parse().ok()?,
                        p.get(4)?.parse().ok()?,
                        p.get(5)?.parse().ok()?,
                        p.get(6)?.parse().ok()?,
                    ),
                    _ => return None,
                };
                Some((t, ev))
            })
            .collect()
    }

    /// FADEC port (fadec.rs). Inputs/outputs use the variable names FBW's FADEC uses.
    fn update_fadec(&mut self, dt: f64) {
        let igniter = self.get("TURB ENG IGNITION SWITCH EX1:1").round() as i32;
        // MSFS keeps both ignition switches and the FBW XML selector in step.
        self.set_raw("TURB ENG IGNITION SWITCH EX1:2", igniter as f64);
        self.set_raw("XMLVAR_ENG_MODE_SEL", igniter as f64);
        let ambient_c = self.get("AMBIENT TEMPERATURE");
        let p_hpa = self.get("AMBIENT PRESSURE") * 33.8639;
        for idx in 0..2 {
            let n = idx + 1;
            // LP fuel valve: open with ENG MASTER ON unless the ENG FIRE pb is released.
            // MSFS valve travel time not modelled (UNVERIFIED: instant).
            let master = self.get(&format!("FUELSYSTEM VALVE SWITCH:{n}")) > 0.5;
            let fire = self.get(&format!("FIRE_BUTTON_ENG{n}")) > 0.5;
            let open = master && !fire;
            self.set_raw(&format!("FUELSYSTEM VALVE OPEN:{n}"), if open { 1. } else { 0. });
            let inputs = Inputs {
                igniter,
                fuel_valve_open: open,
                starter_pressurized: self.get(&format!("PNEU_ENG_{n}_STARTER_PRESSURIZED")) > 0.5,
                ambient_c,
                alt_ft: 0.,
                mach: 0.,
                p_hpa,
                tla: self.get(&format!("AUTOTHRUST_TLA:{n}")),
            };
            self.engines[idx].update(dt, &inputs);
            let e = &self.engines[idx];
            let (state, n1, n2, egt, ff, oil, starter, used) = (e.state as i32 as f64, e.n1, e.n2, e.egt, e.ff, e.oil_temp, e.starter_active(), e.fuel_used);
            let theta_sqrt = fadec::model::theta(ambient_c).sqrt();
            for (name, v) in [
                (format!("ENGINE_STATE:{n}"), state),
                (format!("ENGINE_N1:{n}"), n1),
                (format!("ENGINE_N2:{n}"), n2),
                (format!("ENGINE_EGT:{n}"), egt),
                (format!("ENGINE_FF:{n}"), ff),
                (format!("ENGINE_OIL_TEMPERATURE:{n}"), oil),
                (format!("ENGINE_FUEL_USED:{n}"), used),
                (format!("TURB ENG CORRECTED N1:{n}"), n1 / theta_sqrt),
                (format!("TURB ENG CORRECTED N2:{n}"), n2 / theta_sqrt),
                (format!("GENERAL ENG STARTER ACTIVE:{n}"), if starter { 1. } else { 0. }),
            ] {
                self.set_raw(&name, v);
            }
        }
    }

    /// FCU glue: the EFIS baro knobs store hPa in EFIS_L/R_BARO_HPA (trainer variables);
    /// FBW ADIRS reads the FCU output as an ARINC 429 word (adirs.rs read_arinc429).
    fn update_fcu_glue(&mut self) {
        for (efis, fcu) in [("EFIS_L_BARO_HPA", "FCU_LEFT_EIS_BARO_HPA"), ("EFIS_R_BARO_HPA", "FCU_RIGHT_EIS_BARO_HPA")] {
            let v = self.aux.get(efis).unwrap_or(1013.);
            self.set_raw(fcu, encode_arinc429(v));
        }
    }

    fn update_aux(&mut self) {
        let mut aux = std::mem::take(&mut self.aux);
        let mut pending: Vec<(String, f64)> = Vec::new();
        {
            let me = &mut *self;
            let mut read = |n: &str| -> f64 { me.get(n) };
            let mut write = |n: &str, v: f64| pending.push((n.to_string(), v));
            aux.update(&mut read, &mut write);
        }
        self.aux = aux;
        for (n, v) in pending {
            self.set_raw(&n, v);
        }
    }

    /// Replicates `builder.copy(...)` aspects from FBW's MSFS glue
    /// (fbw-a32nx/src/wasm/systems/a320_systems_wasm/src/lib.rs) that are
    /// pure variable-to-variable copies.
    fn apply_glue(&mut self) {
        for (from, to) in GLUE_COPIES {
            let v = self.get(from);
            self.set_raw(to, v);
        }
    }

    /// World state for scripted flight profiles (trainer kinematics, not a flight model):
    /// [on_ground, ias_kt, tas_kt, gs_kt, pressure_alt_ft, agl_ft, vs_fpm, heading_deg, mach].
    /// Writes the same simulator variables MSFS provides to FBW's systems (UpdateContext keys),
    /// with an ISA atmosphere at the given pressure altitude.
    pub fn apply_world(&mut self, w: [f64; 9]) {
        self.record(InputEvent::World(w));
        let [g, ias, tas, gs, alt, agl, vs, hdg, mach] = w;
        self.bed.set_on_ground(g > 0.5);
        let isa_dev = self.aux.get("TRAINER_ISA_DEV").unwrap_or(0.);
        let isa_t = isa_dev + if alt < 36089. { 15. - 1.98 * alt / 1000. } else { -56.5 };
        let p_inhg = 29.92126 * (1. - 6.8756e-6 * alt.min(36089.)).powf(5.2559)
            * if alt > 36089. { (-(alt - 36089.) / 20806.).exp() } else { 1. };
        for (n, v) in [
            ("AIRSPEED INDICATED", ias), ("AIRSPEED TRUE", tas), ("GPS GROUND SPEED", gs),
            ("PRESSURE ALTITUDE", alt), ("PLANE ALT ABOVE GROUND", if g > 0.5 { 0. } else { agl }),
            ("VELOCITY WORLD Y", vs), ("VELOCITY BODY Z", tas * 1.68781), ("PLANE HEADING DEGREES TRUE", hdg),
            ("AIRSPEED MACH", mach), ("AMBIENT TEMPERATURE", isa_t), ("AMBIENT PRESSURE", p_inhg),
        ] {
            self.set_raw(n, v);
        }
        self.aux.vars.insert("TRAINER_RADIO_HEIGHT".into(), if g > 0.5 { 0. } else { agl });
    }

    pub fn apply_environment(&mut self, env: &Environment) {
        self.record(InputEvent::Env(
            env.on_ground,
            env.ambient_temperature_c,
            env.ambient_pressure_inhg,
            env.indicated_airspeed_kt,
            env.latitude_deg,
        ));
        use uom::si::{
            angle::degree, f64::*, pressure::inch_of_mercury,
            thermodynamic_temperature::degree_celsius, velocity::knot,
        };
        self.bed.set_on_ground(env.on_ground);
        self.bed
            .set_ambient_temperature(ThermodynamicTemperature::new::<degree_celsius>(
                env.ambient_temperature_c,
            ));
        self.bed
            .set_ambient_pressure(Pressure::new::<inch_of_mercury>(env.ambient_pressure_inhg));
        self.bed
            .set_indicated_airspeed(Velocity::new::<knot>(env.indicated_airspeed_kt));
        self.bed
            .set_true_airspeed(Velocity::new::<knot>(env.indicated_airspeed_kt));
        self.bed.set_latitude(Angle::new::<degree>(env.latitude_deg));
    }

    /// Advance the simulation; large deltas are sub-stepped at 50 ms (20 Hz).
    pub fn step(&mut self, delta_ms: f64) {
        let mut remaining = delta_ms.max(0.);
        while remaining > 0. {
            let dt = remaining.min(50.);
            self.apply_glue();
            self.update_aux();
            self.update_fcu_glue();
            self.update_fadec(dt / 1000.);
            self.update_circuit_breakers();
            self.bed.run_with_delta(Duration::from_secs_f64(dt / 1000.));
            self.sim_time_s += dt / 1000.;
            remaining -= dt;
        }
    }

    pub fn sim_time(&self) -> f64 {
        self.sim_time_s
    }

    pub fn has(&self, name: &str) -> bool {
        self.ids.contains_key(name)
    }

    pub fn get(&mut self, name: &str) -> f64 {
        match self.ids.get(name).copied() {
            Some(id) => self.bed.read_f64(&id),
            None => self.aux.get(name).unwrap_or(0.),
        }
    }

    /// True when the variable is owned by FBW's Rust systems (not the aux store).
    pub fn is_fbw(&self, name: &str) -> bool {
        self.ids.contains_key(name)
    }

    /// Returns false when the variable is not known to the FBW systems.
    pub fn set(&mut self, name: &str, value: f64) -> bool {
        self.record(InputEvent::Set(name.to_string(), value));
        self.set_raw(name, value)
    }

    fn set_raw(&mut self, name: &str, value: f64) -> bool {
        match self.ids.get(name).copied() {
            Some(id) => {
                self.bed.write_f64(&id, value);
                true
            }
            None => {
                self.aux.vars.insert(name.to_string(), value);
                false
            }
        }
    }

    pub fn variable_names(&self) -> &[String] {
        &self.names
    }

    pub fn failure_ids(&self) -> Vec<u64> {
        let mut v: Vec<u64> = self.failure_map.keys().copied().collect();
        v.extend(aux_systems::TRAINER_FAILURES.iter().map(|(id, _, _)| *id));
        v.sort_unstable();
        v
    }

    pub fn fail(&mut self, id: u64) -> bool {
        self.record(InputEvent::Fail(id));
        if let Some(v) = aux_systems::trainer_failure_var(id) {
            self.aux.vars.insert(v.to_string(), 1.);
            self.active_failures.insert(id);
            return true;
        }
        match self.failure_map.get(&id).copied() {
            Some(f) => {
                self.bed.fail(f);
                self.active_failures.insert(id);
                true
            }
            None => false,
        }
    }

    pub fn unfail(&mut self, id: u64) -> bool {
        self.record(InputEvent::Unfail(id));
        if let Some(v) = aux_systems::trainer_failure_var(id) {
            self.aux.vars.insert(v.to_string(), 0.);
            self.active_failures.remove(&id);
            return true;
        }
        match self.failure_map.get(&id).copied() {
            Some(f) => {
                self.bed.unfail(f);
                self.active_failures.remove(&id);
                true
            }
            None => false,
        }
    }

    /// Emergency C/B panel (overhead aft). FBW has no circuit breaker model; a pulled trainer C/B
    /// fails the FBW element it feeds (UNVERIFIED approximation). Not recorded separately: the
    /// C/B variable itself is in the input log.
    fn update_circuit_breakers(&mut self) {
        for (var, id) in aux_systems::CIRCUIT_BREAKERS {
            let out = self.aux.get(var).unwrap_or(0.) > 0.5;
            let tripped = self.cb_out.contains(id);
            if out == tripped { continue; }
            let Some(f) = self.failure_map.get(id).copied() else { continue };
            if out {
                self.bed.fail(f);
                self.cb_out.insert(*id);
            } else {
                self.cb_out.remove(id);
                if !self.active_failures.contains(id) { self.bed.unfail(f); }
            }
        }
    }

    pub fn active_failures(&self) -> Vec<u64> {
        let mut v: Vec<u64> = self.active_failures.iter().copied().collect();
        v.sort_unstable();
        v
    }

    /// Full variable snapshot (name order == variable_names()).
    pub fn snapshot(&mut self) -> Vec<f64> {
        let names = self.names.clone();
        names.iter().map(|n| self.get(n)).collect()
    }
}

#[cfg(target_arch = "wasm32")]
pub mod wasm;
