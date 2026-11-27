// SPDX-License-Identifier: GPL-3.0-only
//! Logic that FBW implements outside its Rust systems (MSFS model-behaviour XML,
//! MSFS built-ins). Each rule cites its FBW source. Anything not traceable is
//! flagged `UNVERIFIED` here and in docs/UNVERIFIED.md.
use rustc_hash::FxHashMap;

/// Trainer-owned failures (FBW has no fire failures: MSFS provides fire state).
/// (id, variable set while active, name). UNVERIFIED scenario logic.
pub const TRAINER_FAILURES: &[(u64, &str, &str)] = &[
    (90_001, "TRAINER_FIRE_ENG1", "ENG 1 fire"),
    (90_002, "TRAINER_FIRE_ENG2", "ENG 2 fire"),
    (90_003, "TRAINER_FIRE_APU", "APU fire"),
    (90_011, "TRAINER_FIRE_ENG1_PERSIST", "ENG 1 fire, persists after agent 1"),
    (90_012, "TRAINER_FIRE_ENG2_PERSIST", "ENG 2 fire, persists after agent 1"),
];

pub fn trainer_failure_var(id: u64) -> Option<&'static str> {
    TRAINER_FAILURES.iter().find(|(i, _, _)| *i == id).map(|(_, v, _)| *v)
}

pub struct AuxSystems {
    pub vars: FxHashMap<String, f64>,
}

impl AuxSystems {
    pub fn new() -> Self {
        Self { vars: FxHashMap::default() }
    }

    pub fn get(&self, name: &str) -> Option<f64> {
        self.vars.get(name).copied()
    }

    fn g(&self, name: &str) -> f64 {
        self.vars.get(name).copied().unwrap_or(0.)
    }

    fn put(&mut self, name: &str, v: f64) {
        self.vars.insert(name.to_string(), v);
    }

    /// Called before every FBW tick. `rust` reads a variable owned by FBW Rust.
    pub fn update(&mut self, rust: &mut dyn FnMut(&str) -> f64, rust_set: &mut dyn FnMut(&str, f64)) {
        // --- Fire agents ---------------------------------------------------
        // Source: fbw-a32nx/src/behavior/src/A32NX_Interior_Fire.xml, template
        // FBW_Airbus_FIRE_AGENT: pressing the (momentary) agent pb latches
        // FIRE_<TYPE><ID>_AGENT<N>_Discharge only if FIRE_BUTTON_<TYPE><ID> is set.
        for (ty, id, agents) in [("ENG", "1", 2), ("ENG", "2", 2), ("APU", "", 1)] {
            let fire_button = rust(&format!("FIRE_BUTTON_{ty}{id}"));
            for n in 1..=agents {
                let pressed = format!("FIRE_{ty}{id}_AGENT{n}_PB_PRESSED");
                let disch = format!("FIRE_{ty}{id}_AGENT{n}_Discharge");
                if self.g(&pressed) > 0.5 && fire_button > 0.5 {
                    self.put(&disch, 1.);
                }
            }
        }

        // --- Flight control computers (stand-in) -----------------------------
        // FBW computes ELAC/SEC/FAC health in C++ (fbw-a32nx/src/wasm/fbw_a320),
        // not yet compiled into the trainer. UNVERIFIED stand-in: a computer is
        // healthy when its pb is ON and its assumed DC supply is powered
        // (ELAC1/SEC1/FAC1: DC ESS, ELAC2/SEC2/SEC3/FAC2: DC 2). Light logic itself
        // is FBW (A32NX_Interior_EFCS.xml).
        for (c, n, bus) in [("ELAC", 1, "ELEC_DC_ESS_BUS_IS_POWERED"), ("ELAC", 2, "ELEC_DC_2_BUS_IS_POWERED"), ("SEC", 1, "ELEC_DC_ESS_BUS_IS_POWERED"), ("SEC", 2, "ELEC_DC_2_BUS_IS_POWERED"), ("SEC", 3, "ELEC_DC_2_BUS_IS_POWERED"), ("FAC", 1, "ELEC_DC_ESS_BUS_IS_POWERED"), ("FAC", 2, "ELEC_DC_2_BUS_IS_POWERED")] {
            let pressed = self.g(&format!("{c}_{n}_PUSHBUTTON_PRESSED")) > 0.5;
            let powered = rust(bus) > 0.5;
            let healthy = if pressed && powered { 1. } else { 0. };
            match c {
                "ELAC" => self.put(&format!("ELAC_{n}_DIGITAL_OP_VALIDATED"), healthy),
                "FAC" => self.put(&format!("FAC_{n}_HEALTHY"), healthy),
                _ => self.put(&format!("SEC_{n}_FAULT_LIGHT_ON"), if pressed && !powered { 1. } else { 0. }),
            }
        }

        // --- Trainer fire scenarios (UNVERIFIED) ------------------------------
        // A fire failure sets the detection variable FBW reads from MSFS (ENG ON FIRE:n,
        // APU fire). The fire goes out once an agent is discharged into it; the
        // "persists" variant needs agent 2. Clearing the failure removes the fire.
        for n in [1, 2] {
            let normal = self.g(&format!("TRAINER_FIRE_ENG{n}")) > 0.5;
            let persist = self.g(&format!("TRAINER_FIRE_ENG{n}_PERSIST")) > 0.5;
            let a1 = self.g(&format!("FIRE_ENG{n}_AGENT1_Discharge")) > 0.5;
            let a2 = self.g(&format!("FIRE_ENG{n}_AGENT2_Discharge")) > 0.5;
            let burning = (normal && !(a1 || a2)) || (persist && !a2);
            self.put(&format!("ENG ON FIRE:{n}"), if burning { 1. } else { 0. });
        }
        {
            let fire = self.g("TRAINER_FIRE_APU") > 0.5 && self.g("FIRE_APU_AGENT1_Discharge") < 0.5;
            self.put("APU_ON_FIRE", if fire { 1. } else { 0. });
        }

        // --- RMP transfer (trainer): XFER swaps active and standby frequencies on press.
        for n in [1, 2] {
            let pressed = self.g(&format!("RMP_{n}_XFER")) > 0.5;
            let was = self.g(&format!("RMP_{n}_XFER_LATCH")) > 0.5;
            if pressed && !was {
                let a = self.vars.get(&format!("RMP_{n}_ACTIVE_FREQ")).copied().unwrap_or(121.5);
                let sb = self.vars.get(&format!("RMP_{n}_STBY_FREQ")).copied().unwrap_or(122.8);
                self.put(&format!("RMP_{n}_ACTIVE_FREQ"), sb);
                self.put(&format!("RMP_{n}_STBY_FREQ"), a);
            }
            self.put(&format!("RMP_{n}_XFER_LATCH"), if pressed { 1. } else { 0. });
        }

        // --- Fuel pumps ------------------------------------------------------
        // FBW Rust fuel reads MSFS `FUELSYSTEM PUMP ACTIVE:n` (a320_systems_wasm
        // provides_aircraft_variable_range 1..=7). In MSFS the pump is active when
        // its switch is on and its electrical circuit is powered (systems.cfg).
        // UNVERIFIED: circuit-to-bus mapping (systems.cfg not vendored). Assumed
        // L1/R1 on AC 1, L2/R2 on AC 2, C1/C2 jet-pump valves follow switch.
        for (idx, bus) in [(2, "ELEC_AC_1_BUS_IS_POWERED"), (3, "ELEC_AC_1_BUS_IS_POWERED"), (5, "ELEC_AC_2_BUS_IS_POWERED"), (6, "ELEC_AC_2_BUS_IS_POWERED")] {
            let sw = self.g(&format!("FUELSYSTEM PUMP SWITCH:{idx}"));
            let active = if sw > 0.5 && rust(bus) > 0.5 { 1. } else { 0. };
            self.put(&format!("FUELSYSTEM PUMP ACTIVE:{idx}"), active);
            rust_set(&format!("FUELSYSTEM PUMP ACTIVE:{idx}"), active);
        }
    }
}

impl Default for AuxSystems {
    fn default() -> Self {
        Self::new()
    }
}

/// Trainer emergency C/Bs (overhead aft panel) and the FBW failure id of the element each one
/// feeds. FBW A32NX has no C/B model (FBW docs: "INOP"); mapping is a trainer approximation.
pub const CIRCUIT_BREAKERS: &[(&str, u64)] = &[
    ("TRAINER_CB_ESS_TR", 24002),
    ("TRAINER_CB_STAT_INV", 24004),
    ("TRAINER_CB_AC_ESS_SHED", 24103),
    ("TRAINER_CB_DC_ESS_SHED", 24109),
    ("TRAINER_CB_TR1", 24000),
    ("TRAINER_CB_TR2", 24001),
    ("TRAINER_CB_RA1", 34000),
    ("TRAINER_CB_RA2", 34001),
    ("TRAINER_CB_EGPWC", 34030),
];
