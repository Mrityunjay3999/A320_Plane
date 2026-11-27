// SPDX-License-Identifier: GPL-3.0-only
// A320 Procedure Trainer (unofficial) - sim-core
// Wraps FlyByWire's A32NX Rust systems (GPL-3.0, (c) FlyByWire Simulations)
// without modification and exposes a small set/get/step/failure API.

mod failures;

use std::time::Duration;

use a320_systems::A320;
use rustc_hash::{FxHashMap, FxHashSet};
use systems::{
    failures::FailureType,
    simulation::{
        test::{ReadByName, SimulationTestBed, TestBed, WriteByName},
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
}

pub struct SimCore {
    log: Vec<(f64, InputEvent)>,
    recording: bool,
    bed: SimulationTestBed<A320>,
    names: Vec<String>,
    ids: FxHashMap<String, VariableIdentifier>,
    failure_map: FxHashMap<u64, FailureType>,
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
            log: Vec::new(),
            recording: false,
            bed,
            names,
            ids,
            failure_map: failures::failure_map().into_iter().collect(),
            active_failures: FxHashSet::default(),
            sim_time_s: 0.,
        };
        core.apply_environment(&Environment::default());
        // Cold & dark: BAT pbs OFF so the battery charge limiter starts in its
        // `Off` state (fbw-common/.../electrical/battery_charge_limiter.rs). The
        // contactor then closes 1 s after the pb is selected AUTO, as on the aircraft.
        core.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 0.);
        core.set("OVHD_ELEC_BAT_2_PB_IS_AUTO", 0.);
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

    /// Replicates `builder.copy(...)` aspects from FBW's MSFS glue
    /// (fbw-a32nx/src/wasm/systems/a320_systems_wasm/src/lib.rs) that are
    /// pure variable-to-variable copies.
    fn apply_glue(&mut self) {
        for (from, to) in GLUE_COPIES {
            let v = self.get(from);
            self.set_raw(to, v);
        }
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
            None => ReadByName::<_, f64>::read_by_name(&mut self.bed, name),
        }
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
                WriteByName::<_, f64>::write_by_name(&mut self.bed, name, value);
                false
            }
        }
    }

    pub fn variable_names(&self) -> &[String] {
        &self.names
    }

    pub fn failure_ids(&self) -> Vec<u64> {
        let mut v: Vec<u64> = self.failure_map.keys().copied().collect();
        v.sort_unstable();
        v
    }

    pub fn fail(&mut self, id: u64) -> bool {
        self.record(InputEvent::Fail(id));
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
        match self.failure_map.get(&id).copied() {
            Some(f) => {
                self.bed.unfail(f);
                self.active_failures.remove(&id);
                true
            }
            None => false,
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
