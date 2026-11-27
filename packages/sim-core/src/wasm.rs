// SPDX-License-Identifier: GPL-3.0-only
use wasm_bindgen::prelude::*;

use crate::{Environment, SimCore};

#[wasm_bindgen]
pub struct Sim {
    core: SimCore,
}

#[wasm_bindgen]
impl Sim {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Sim {
        Sim { core: SimCore::new_cold_and_dark() }
    }
    pub fn step(&mut self, delta_ms: f64) {
        self.core.step(delta_ms);
    }
    pub fn get(&mut self, name: &str) -> f64 {
        self.core.get(name)
    }
    pub fn set(&mut self, name: &str, value: f64) -> bool {
        self.core.set(name, value)
    }
    #[wasm_bindgen(js_name = isFbw)]
    pub fn is_fbw(&self, name: &str) -> bool {
        self.core.is_fbw(name)
    }
    /// Value of an ARINC 429 encoded variable (NaN unless SSM is normal operation).
    #[wasm_bindgen(js_name = getArinc)]
    pub fn get_arinc(&mut self, name: &str) -> f64 {
        let (v, ssm) = crate::decode_arinc429(self.core.get(name));
        if ssm == 3 { v } else { f64::NAN }
    }
    pub fn has(&self, name: &str) -> bool {
        self.core.has(name)
    }
    #[wasm_bindgen(js_name = variableNames)]
    pub fn variable_names(&self) -> Vec<String> {
        self.core.variable_names().to_vec()
    }
    /// Reads many variables at once (one boundary crossing per frame).
    #[wasm_bindgen(js_name = getMany)]
    pub fn get_many(&mut self, names: Vec<String>) -> Vec<f64> {
        names.iter().map(|n| self.core.get(n)).collect()
    }
    pub fn snapshot(&mut self) -> Vec<f64> {
        self.core.snapshot()
    }
    #[wasm_bindgen(js_name = failureIds)]
    pub fn failure_ids(&self) -> Vec<f64> {
        self.core.failure_ids().into_iter().map(|v| v as f64).collect()
    }
    pub fn fail(&mut self, id: f64) -> bool {
        self.core.fail(id as u64)
    }
    pub fn unfail(&mut self, id: f64) -> bool {
        self.core.unfail(id as u64)
    }
    #[wasm_bindgen(js_name = setEnvironment)]
    pub fn set_environment(&mut self, on_ground: bool, oat_c: f64, pressure_inhg: f64, ias_kt: f64, lat_deg: f64) {
        self.core.apply_environment(&Environment {
            on_ground,
            ambient_temperature_c: oat_c,
            ambient_pressure_inhg: pressure_inhg,
            indicated_airspeed_kt: ias_kt,
            latitude_deg: lat_deg,
        });
    }
    /// Scripted flight profile world state, see `SimCore::apply_world`.
    #[wasm_bindgen(js_name = setWorld)]
    #[allow(clippy::too_many_arguments)]
    pub fn set_world(&mut self, on_ground: bool, ias_kt: f64, tas_kt: f64, gs_kt: f64, pressure_alt_ft: f64, agl_ft: f64, vs_fpm: f64, heading_deg: f64, mach: f64) {
        self.core.apply_world([on_ground as u8 as f64, ias_kt, tas_kt, gs_kt, pressure_alt_ft, agl_ft, vs_fpm, heading_deg, mach]);
    }
    /// Input log (save format), see `SimCore::log_to_text`.
    #[wasm_bindgen(js_name = inputLog)]
    pub fn input_log(&self) -> String {
        self.core.log_to_text()
    }
    /// Rebuild from an input log, replaying up to `until_s` seconds of sim time.
    #[wasm_bindgen(js_name = fromLog)]
    pub fn from_log(log: &str, until_s: f64) -> Sim {
        let log = SimCore::log_from_text(log);
        Sim { core: SimCore::replay(&log, until_s) }
    }
    #[wasm_bindgen(js_name = simTime)]
    pub fn sim_time(&self) -> f64 {
        self.core.sim_time()
    }
}

impl Default for Sim {
    fn default() -> Self {
        Self::new()
    }
}
