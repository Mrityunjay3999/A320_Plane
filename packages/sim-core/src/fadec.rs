// SPDX-License-Identifier: GPL-3.0-only
//! Engine control (FADEC) for the trainer.
//!
//! Ported from FlyByWire's A32NX FADEC (fbw-a32nx/src/wasm/fadec_a32nx/src/Fadec,
//! GPL-3.0, (c) FlyByWire Simulations): engine state machine, start and shutdown
//! procedures and idle parameters. Polynomial coefficients are read from FBW's own
//! headers at build time (build.rs), and `tests/fadec_parity.rs` checks this port
//! against FBW's C++ compiled natively.
//!
//! MSFS provides the engine core (the "sim N2" that the starter spins up, fuel valve
//! travel, starter events). Those parts are trainer stand-ins and are marked UNVERIFIED.

include!(concat!(env!("OUT_DIR"), "/fadec_coeffs.rs"));

const FADEC_SRC: &str = "fbw-a32nx/src/wasm/fadec_a32nx/src/Fadec/EngineControlA32NX.cpp";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EngineState {
    Off = 0,
    On = 1,
    Starting = 2,
    Restarting = 3,
    Shutting = 4,
}

fn poly(c: &[f64], x: f64) -> f64 {
    c.iter().enumerate().map(|(i, k)| k * x.powi(i as i32)).sum()
}

/// FBW Fadec::interpolate (clamped linear interpolation).
pub fn interpolate(x: f64, x0: f64, x1: f64, y0: f64, y1: f64) -> f64 {
    if x0 == x1 || x < x0 {
        return y0;
    }
    if x > x1 {
        return y1;
    }
    (y0 * (x1 - x) + y1 * (x - x0)) / (x1 - x0)
}

/// Port of FBW Polynomial_A32NX / Tables1502_A32NX / EngineRatios functions.
pub mod model {
    use super::*;

    pub fn theta(t: f64) -> f64 { (273.15 + t) / 288.15 }
    pub fn delta(p_hpa: f64) -> f64 { p_hpa / 1013.0 }
    pub fn theta2(mach: f64, t: f64) -> f64 { theta(t) * (1. + 0.2 * mach * mach) }
    pub fn delta2(mach: f64, p_hpa: f64) -> f64 { delta(p_hpa) * (1. + 0.2 * mach * mach).powf(3.5) }

    pub fn icn2(alt_ft: f64, mach: f64) -> f64 {
        68.2 / (((288.15 - 1.98 * alt_ft / 1000.) / 288.15).sqrt() * (1. + 0.2 * mach * mach).sqrt())
    }

    pub fn icn1(alt_ft: f64, mach: f64) -> f64 {
        let cn2 = icn2(alt_ft, mach);
        let mut i = 0;
        while i < 13 && TABLE_1502[i][0] <= cn2 {
            i += 1;
        }
        let i = i.clamp(1, 12);
        let (lo, hi) = (TABLE_1502[i - 1], TABLE_1502[i]);
        let cn1_lo = interpolate(cn2, lo[0], hi[0], lo[1], hi[1]);
        let cn1_hi = interpolate(cn2, lo[0], hi[0], lo[3], hi[3]);
        interpolate(mach, 0.2, 0.9, cn1_lo, cn1_hi)
    }

    pub fn corrected_egt(cn1: f64, cff: f64, mach: f64, alt: f64) -> f64 {
        let c = &CORRECTED_EGT;
        c[0] + c[1] + c[2] * cn1 + c[3] * cff + c[4] * mach + c[5] * alt + c[6] * cn1 * cn1 + c[7] * cn1 * cff
            + c[8] * cn1 * mach + c[9] * cn1 * alt + c[10] * cff * cff + c[11] * mach * cff + c[12] * cff * alt
            + c[13] * mach * mach + c[14] * mach * alt + c[15] * alt * alt
    }

    pub fn corrected_ff(cn1: f64, mach: f64, alt: f64) -> f64 {
        let c = &CORRECTED_FF;
        c[0] + c[1] + c[2] * cn1 + c[3] * mach + c[4] * alt + c[5] * cn1.powi(2) + c[6] * cn1 * mach + c[7] * cn1 * alt
            + c[8] * mach.powi(2) + c[9] * mach * alt + c[10] * alt.powi(2) + c[11] * cn1.powi(3) + c[12] * cn1.powi(2) * mach
            + c[13] * cn1.powi(2) * alt + c[14] * cn1 * mach.powi(2) + c[15] * cn1 * mach * alt + c[16] * cn1 * alt.powi(2)
            + c[17] * mach.powi(3) + c[18] * mach.powi(2) * alt + c[19] * mach * alt.powi(2) + c[20] * alt.powi(3)
    }

    pub fn start_n2(n2: f64, pre_n2: f64, idle_n2: f64) -> f64 {
        let normal = n2 * 68.2 / idle_n2;
        let out = poly(&START_N2, normal) * n2;
        out.max(pre_n2 + 0.002).min(idle_n2 + 0.1)
    }

    pub fn start_n1(fbw_n2: f64, idle_n2: f64, idle_n1: f64) -> f64 {
        let x = fbw_n2 / idle_n2;
        let pre = -2.4698087 * x.powi(3) + 0.9662026 * x.powi(2) + 0.0701367 * x;
        let post = poly(&START_N1, x);
        (if post >= pre { post } else { pre }) * idle_n1
    }

    pub fn start_ff(fbw_n2: f64, idle_n2: f64, idle_ff: f64) -> f64 {
        let x = fbw_n2 / idle_n2;
        let f = if x <= 0.37 { 0. } else { poly(&START_FF, x) };
        f.max(0.) * idle_ff
    }

    pub fn start_egt(fbw_n2: f64, idle_n2: f64, ambient: f64, idle_egt: f64) -> f64 {
        let x = fbw_n2 / idle_n2;
        let e = if x < 0.17 { 0. } else if x <= 0.4 { 0.04783 * x - 0.00813 } else { poly(&START_EGT, x) };
        e * (idle_egt - ambient) + ambient
    }

    pub fn start_oil_temp(fbw_n2: f64, idle_n2: f64, ambient: f64) -> f64 {
        if fbw_n2 < 0.79 * idle_n2 { ambient } else if fbw_n2 < 0.98 * idle_n2 { ambient + 5. } else { ambient + 10. }
    }

    pub fn shutdown_n2(pre: f64, dt: f64) -> f64 { pre * ((if pre < 30. { -0.0515 } else { -0.08183 }) * dt).exp() }
    pub fn shutdown_n1(pre: f64, dt: f64) -> f64 { pre * ((if pre < 4. { -0.08 } else { -0.164 }) * dt).exp() }
    pub fn shutdown_egt(pre: f64, ambient: f64, dt: f64) -> f64 {
        let thr = ambient + 140.;
        let (rate, steady) = if pre > thr { (0.0257743, 135. + ambient) } else { (0.00072756, 30. + ambient) };
        steady + (pre - steady) * (-rate * dt).exp()
    }

    /// FBW oilPressure(simN2) is not used here; oil pressure follows the stand-in below.
    pub struct Idle { pub n1: f64, pub n2: f64, pub ff: f64, pub egt: f64 }

    /// FBW generateIdleParameters (EngineControlA32NX.cpp ~364).
    pub fn idle(alt_ft: f64, mach: f64, ambient: f64, p_hpa: f64) -> Idle {
        let icn1 = icn1(alt_ft, mach);
        let n1 = icn1 * theta2(0., ambient).sqrt();
        let n2 = icn2(alt_ft, mach) * theta(ambient).sqrt();
        let icff = corrected_ff(icn1, 0., alt_ft); // lbs/hr
        let ff = icff * 0.453592 * delta2(0., p_hpa) * theta2(0., ambient).sqrt(); // kg/h
        let egt = corrected_egt(icn1, icff, 0., alt_ft) * theta2(0., ambient);
        Idle { n1, n2, ff, egt }
    }
}

/// One engine's FADEC channel plus the trainer's engine-core stand-in.
pub struct Engine {
    pub number: usize,
    pub state: EngineState,
    pub n1: f64,
    pub n2: f64,
    pub egt: f64,
    pub ff: f64,
    pub oil_temp: f64,
    /// Fuel used since engine start, kg (FBW resets it on the ground at start).
    pub fuel_used: f64,
    timer: f64,
    /// Engine core N2 (MSFS turbine model in FBW). UNVERIFIED stand-in.
    pub sim_n2: f64,
    starter: bool,
    prev_starter: bool,
    prev_master_open: bool,
    initialised: bool,
}

/// Inputs FBW's FADEC reads from MSFS / other systems.
pub struct Inputs {
    pub igniter: i32,            // TURB ENG IGNITION SWITCH EX1: 0 crank, 1 norm, 2 ign/start
    pub fuel_valve_open: bool,   // LP valve fully open (ENG MASTER ON, FIRE pb in)
    pub starter_pressurized: bool, // PNEU_ENG_n_STARTER_PRESSURIZED (FBW Rust pneumatics)
    pub ambient_c: f64,
    pub alt_ft: f64,
    pub mach: f64,
    pub p_hpa: f64,
    /// Thrust lever angle (AUTOTHRUST_TLA:n), degrees: IDLE 0, CL 25, FLX/MCT 35, TOGA 45, reverse < 0.
    pub tla: f64,
}

/// UNVERIFIED engine-core stand-in parameters (MSFS turbine model replacement).
const MOTORING_RATE: f64 = 2.6; // %N2 per s with starter air at low N2
const MOTORING_MAX: f64 = 28.; // dry motoring stabilises around this N2
const COMBUSTION_RATE: f64 = 0.11; // 1/s toward idle once fuel flows
/// UNVERIFIED thrust mapping end points (sea level ISA, LEAP-1A): TOGA N1/N2, max reverse N1.
const TOGA_N1: f64 = 93.0;
const TOGA_N2: f64 = 98.0;
const MAX_REV_N1: f64 = 70.0;

impl Engine {
    pub fn new(number: usize) -> Self {
        Self { number, state: EngineState::Off, n1: 0., n2: 0., egt: 15., ff: 0., oil_temp: 15., fuel_used: 0., timer: 0., sim_n2: 0., starter: false, prev_starter: false, prev_master_open: false, initialised: false }
    }

    pub fn update(&mut self, dt: f64, i: &Inputs) {
        let dt = dt.max(0.002);
        if !self.initialised {
            self.egt = i.ambient_c;
            self.oil_temp = i.ambient_c;
            self.initialised = true;
        }
        let idle = model::idle(i.alt_ft, i.mach, i.ambient_c, i.p_hpa);

        // --- engine core stand-in (UNVERIFIED): starter air spins the core; fuel accelerates it
        let fuel_on = self.ff > 0. && i.fuel_valve_open;
        let mut accel = 0.;
        if self.starter && i.starter_pressurized {
            accel += MOTORING_RATE * (1. - self.sim_n2 / MOTORING_MAX).max(0.);
        }
        if fuel_on || (self.state == EngineState::On && i.fuel_valve_open) {
            accel += COMBUSTION_RATE * (idle.n2 + 1. - self.sim_n2).max(0.);
        }
        let decay = if accel == 0. { self.sim_n2 * (1. - (-0.06 * dt).exp()) / dt } else { 0. };
        self.sim_n2 = (self.sim_n2 + (accel - decay) * dt).clamp(0., idle.n2 + 1.);

        // --- FBW starter logic (EngineControlA32NX.cpp update(), ~line 86)
        let master_turned_on = !self.prev_master_open && i.fuel_valve_open;
        let master_turned_off = self.prev_master_open && !i.fuel_valve_open;
        if !self.starter && i.fuel_valve_open && (i.starter_pressurized || self.sim_n2 >= 20.) {
            self.starter = true;
        } else if self.starter && (!i.fuel_valve_open || (i.fuel_valve_open && !i.starter_pressurized && self.sim_n2 < 20.)) {
            self.starter = false;
        }
        let starter_turned_off = self.prev_starter && !self.starter;

        // --- FBW engineStateMachine
        let mut reset_timer = false;
        self.state = match self.state {
            EngineState::Off if i.igniter == 1 && self.starter && self.sim_n2 > 20. => EngineState::On,
            EngineState::Off if i.igniter == 2 && master_turned_on => EngineState::Starting,
            EngineState::Off => EngineState::Off,
            EngineState::On => if self.starter { EngineState::On } else { EngineState::Shutting },
            s @ (EngineState::Starting | EngineState::Restarting) => {
                if self.starter && self.sim_n2 >= idle.n2 - 0.1 { reset_timer = true; EngineState::On }
                else if starter_turned_off || master_turned_off { reset_timer = true; EngineState::Shutting }
                else { s }
            }
            EngineState::Shutting => {
                if i.igniter == 2 && master_turned_on { reset_timer = true; EngineState::Restarting }
                else if !self.starter && self.sim_n2 < 0.05 && self.egt <= i.ambient_c { reset_timer = true; EngineState::Off }
                else if self.starter && self.sim_n2 > 50. { reset_timer = true; EngineState::Restarting }
                else { EngineState::Shutting }
            }
        };
        if reset_timer { self.timer = 0.; }

        // --- procedures
        match self.state {
            EngineState::Starting | EngineState::Restarting if self.starter => {
                // FBW engineStartProcedure: fuel used reset on the ground
                if self.state == EngineState::Starting && self.n2 < 1. { self.fuel_used = 0.; }
                let pre_egt = self.egt;
                let n2 = model::start_n2(self.sim_n2, self.n2, idle.n2);
                self.n2 = n2;
                self.n1 = model::start_n1(n2, idle.n2, idle.n1);
                self.ff = model::start_ff(n2, idle.n2, idle.ff);
                let start_egt = model::start_egt(n2, idle.n2, i.ambient_c, idle.egt);
                if self.state == EngineState::Restarting {
                    if (start_egt - pre_egt).abs() <= 1.5 { self.egt = start_egt; self.state = EngineState::Starting; }
                    else if start_egt > pre_egt { self.egt = pre_egt + 0.75 * dt * (idle.n2 - n2); }
                    else { self.egt = model::shutdown_egt(pre_egt, i.ambient_c, dt); }
                } else {
                    self.egt = start_egt;
                }
                self.oil_temp = model::start_oil_temp(n2, idle.n2, i.ambient_c);
            }
            EngineState::Shutting => {
                self.ff = 0.;
                if self.timer < 1.8 { self.timer += dt; }
                else {
                    self.n1 = model::shutdown_n1(self.n1, dt);
                    self.n2 = model::shutdown_n2(self.n2, dt);
                    self.egt = model::shutdown_egt(self.egt, i.ambient_c, dt);
                }
                self.sim_n2 = self.sim_n2.min(self.n2.max(0.));
            }
            EngineState::On => {
                // N1 from thrust lever angle (UNVERIFIED linear mapping until FBW's thrust limit
                // tables are ported), spooling with a first-order lag. EGT and FF at that N1 use
                // FBW's corrected EGT / fuel-flow polynomials as in generateIdleParameters.
                let target_n1 = if i.tla >= 0. {
                    idle.n1 + (i.tla.min(45.) / 45.) * (TOGA_N1 - idle.n1)
                } else {
                    idle.n1 + (-i.tla).min(20.) / 20. * (MAX_REV_N1 - idle.n1)
                };
                let tau = if target_n1 > self.n1 { 3.0 } else { 2.0 };
                self.n1 += (target_n1 - self.n1) * (1. - (-dt / tau).exp());
                let frac = ((self.n1 - idle.n1) / (TOGA_N1 - idle.n1)).clamp(0., 1.2);
                self.n2 = idle.n2 + frac * (TOGA_N2 - idle.n2);
                let t2 = model::theta2(i.mach, i.ambient_c);
                let cn1 = self.n1 / t2.sqrt();
                let cff = model::corrected_ff(cn1, i.mach, i.alt_ft).max(0.);
                self.ff = cff * 0.453592 * model::delta2(i.mach, i.p_hpa) * t2.sqrt();
                let egt_target = model::corrected_egt(cn1, cff, i.mach, i.alt_ft) * t2;
                self.egt += (egt_target - self.egt) * (1. - (-0.5 * dt).exp());
                self.oil_temp += (i.ambient_c + 75. - self.oil_temp) * (1. - (-0.01 * dt).exp());
            }
            _ => {
                self.ff = 0.;
                self.egt = model::shutdown_egt(self.egt, i.ambient_c, dt);
            }
        }
        self.fuel_used += self.ff * dt / 3600.;
        self.prev_starter = self.starter;
        self.prev_master_open = i.fuel_valve_open;
    }

    pub fn starter_active(&self) -> bool { self.starter }
    pub fn source() -> &'static str { FADEC_SRC }
}
