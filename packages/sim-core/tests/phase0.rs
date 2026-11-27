// Phase 0 acceptance: BAT 1 on raises DC BAT bus; a failure can be injected and read.
use sim_core::SimCore;

#[test]
fn registry_names_match_test_bed_ids() {
    let sim = SimCore::new_cold_and_dark();
    assert!(sim.variable_names().len() > 500, "expected many FBW variables");
    assert!(sim.has("OVHD_ELEC_BAT_1_PB_IS_AUTO"));
    assert!(sim.has("ELEC_DC_BAT_BUS_IS_POWERED"));
}

#[test]
fn cold_and_dark_bat1_powers_dc_bat_bus() {
    let mut sim = SimCore::new_cold_and_dark();
    sim.step(1000.);
    assert_eq!(sim.get("ELEC_DC_BAT_BUS_IS_POWERED"), 0.);

    sim.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.);
    sim.step(1000.);
    assert_eq!(sim.get("ELEC_DC_BAT_BUS_IS_POWERED"), 1.);
    let v = sim.get("ELEC_BAT_1_POTENTIAL");
    assert!(v > 20. && v < 30., "battery 1 potential {v}");
    // AC stays dark on batteries only.
    assert_eq!(sim.get("ELEC_AC_1_BUS_IS_POWERED"), 0.);
}

#[test]
fn bcl_closes_contactor_only_after_1s_startup_delay() {
    let mut sim = SimCore::new_cold_and_dark();
    sim.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.);
    sim.step(500.);
    assert_eq!(sim.get("ELEC_DC_BAT_BUS_IS_POWERED"), 0.);
    sim.step(1000.);
    assert_eq!(sim.get("ELEC_DC_BAT_BUS_IS_POWERED"), 1.);
}

#[test]
fn failure_dc_bat_bus_can_be_injected_and_cleared() {
    let mut sim = SimCore::new_cold_and_dark();
    sim.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.);
    sim.step(1000.);
    assert_eq!(sim.get("ELEC_DC_BAT_BUS_IS_POWERED"), 1.);
    // 24_110 = ELEC DC BAT BUS failure (FBW a320_systems_wasm/src/lib.rs)
    assert!(sim.fail(24_110));
    sim.step(500.);
    assert_eq!(sim.get("ELEC_DC_BAT_BUS_IS_POWERED"), 0.);
    assert!(sim.active_failures().contains(&24_110));
    assert!(sim.unfail(24_110));
    sim.step(500.);
    assert_eq!(sim.get("ELEC_DC_BAT_BUS_IS_POWERED"), 1.);
}

#[test]
fn ext_pwr_powers_ac_network() {
    let mut sim = SimCore::new_cold_and_dark();
    sim.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.);
    sim.set("OVHD_ELEC_BAT_2_PB_IS_AUTO", 1.);
    sim.set("EXT_PWR_AVAIL:1", 1.);
    sim.step(2000.);
    assert_eq!(sim.get("ELEC_AC_1_BUS_IS_POWERED"), 0.);
    assert_eq!(sim.get("OVHD_ELEC_EXT_PWR_PB_IS_AVAILABLE"), 1.);
    sim.set("OVHD_ELEC_EXT_PWR_PB_IS_ON", 1.);
    sim.step(1000.);
    assert_eq!(sim.get("ELEC_AC_1_BUS_IS_POWERED"), 1.);
    assert_eq!(sim.get("ELEC_DC_ESS_BUS_IS_POWERED"), 1.);
    assert_eq!(sim.get("ELEC_AC_2_BUS_IS_POWERED"), 1.);
}

#[test]
fn input_log_replay_restores_internal_state() {
    let mut sim = SimCore::new_cold_and_dark();
    sim.step(2000.);
    sim.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.);
    sim.step(1500.);
    sim.fail(24_110);
    sim.step(500.);
    sim.unfail(24_110);
    sim.step(500.);
    let text = sim.log_to_text();
    let log = SimCore::log_from_text(&text);
    assert_eq!(log.len(), 3);
    let mut r = SimCore::replay(&log, sim.sim_time());
    assert!((r.sim_time() - sim.sim_time()).abs() < 1e-6);
    assert_eq!(r.get("ELEC_DC_BAT_BUS_IS_POWERED"), 1.);
    // Replaying only up to before the BAT selection gives a dark bus.
    let mut early = SimCore::replay(&log, 1.0);
    assert_eq!(early.get("ELEC_DC_BAT_BUS_IS_POWERED"), 0.);
}

#[test]
fn fire_agent_discharges_only_after_fire_pb_pushed() {
    // FBW A32NX_Interior_Fire.xml FBW_Airbus_FIRE_AGENT
    let mut sim = SimCore::new_cold_and_dark();
    sim.set("FIRE_ENG1_AGENT1_PB_PRESSED", 1.);
    sim.step(100.);
    sim.set("FIRE_ENG1_AGENT1_PB_PRESSED", 0.);
    sim.step(100.);
    assert_eq!(sim.get("FIRE_ENG1_AGENT1_Discharge"), 0.);
    sim.set("FIRE_BUTTON_ENG1", 1.);
    sim.set("FIRE_ENG1_AGENT1_PB_PRESSED", 1.);
    sim.step(100.);
    sim.set("FIRE_ENG1_AGENT1_PB_PRESSED", 0.);
    sim.step(100.);
    assert_eq!(sim.get("FIRE_ENG1_AGENT1_Discharge"), 1.);
    assert_eq!(sim.get("FIRE_ENG1_AGENT2_Discharge"), 0.);
}

#[test]
fn aux_vars_survive_replay() {
    let mut sim = SimCore::new_cold_and_dark();
    sim.set("OVHD_INTLT_ANN", 0.);
    sim.step(200.);
    let log = SimCore::log_from_text(&sim.log_to_text());
    let mut r = SimCore::replay(&log, sim.sim_time());
    assert_eq!(r.get("OVHD_INTLT_ANN"), 0.);
    assert!(!r.is_fbw("OVHD_INTLT_ANN"));
    assert!(r.is_fbw("OVHD_ELEC_BAT_1_PB_IS_AUTO"));
}

#[test]
fn apu_start_reaches_avail_on_batteries() {
    let mut sim = SimCore::new_cold_and_dark();
    sim.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.);
    sim.set("OVHD_ELEC_BAT_2_PB_IS_AUTO", 1.);
    sim.step(1500.);
    sim.set("OVHD_APU_MASTER_SW_PB_IS_ON", 1.);
    sim.step(25000.);
    assert!(sim.get("APU_FLAP_OPEN_PERCENTAGE") >= 100.);
    sim.set("OVHD_APU_START_PB_IS_ON", 1.);
    let mut avail_at = None;
    for s in 0..120 {
        sim.step(1000.);
        if avail_at.is_none() && sim.get("OVHD_APU_START_PB_IS_AVAILABLE") > 0.5 {
            avail_at = Some(s + 1);
        }
    }
    let (n, ssm) = sim_core::decode_arinc429(sim.get("APU_N"));
    assert_eq!(sim.get("OVHD_APU_MASTER_SW_PB_HAS_FAULT"), 0.);
    assert!(avail_at.is_some(), "APU never AVAIL, N={n} ssm={ssm}");
    assert!(n > 95., "APU N {n}");
    println!("APU AVAIL after {} s", avail_at.unwrap());
}

/// Phase 3 acceptance: automatic start of both engines on APU bleed.
#[test]
fn automatic_engine_start_both_engines() {
    let mut sim = SimCore::new_cold_and_dark();
    for (n, v) in [("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.), ("OVHD_ELEC_BAT_2_PB_IS_AUTO", 1.)] { sim.set(n, v); }
    sim.step(1500.);
    sim.set("OVHD_APU_MASTER_SW_PB_IS_ON", 1.);
    sim.step(25000.);
    sim.set("OVHD_APU_START_PB_IS_ON", 1.);
    sim.step(70000.);
    assert_eq!(sim.get("OVHD_APU_START_PB_IS_AVAILABLE"), 1.);
    sim.set("OVHD_PNEU_APU_BLEED_PB_IS_ON", 1.);
    sim.step(10000.);
    sim.set("TURB ENG IGNITION SWITCH EX1:1", 2.);
    sim.step(1000.);
    let mut log = vec![];
    for eng in [2, 1] {
        sim.set(&format!("FUELSYSTEM VALVE SWITCH:{eng}"), 1.);
        let mut t_on = None;
        let mut max_egt: f64 = 0.;
        for s in 0..150 {
            sim.step(1000.);
            max_egt = max_egt.max(sim.get(&format!("ENGINE_EGT:{eng}")));
            if s % 10 == 0 {
                log.push(format!("eng{eng} t={s} state={} N2={:.1} N1={:.1} EGT={:.0} FF={:.0} valve={} press={}", sim.get(&format!("ENGINE_STATE:{eng}")), sim.get(&format!("ENGINE_N2:{eng}")), sim.get(&format!("ENGINE_N1:{eng}")), sim.get(&format!("ENGINE_EGT:{eng}")), sim.get(&format!("ENGINE_FF:{eng}")), sim.get(&format!("PNEU_ENG_{eng}_STARTER_VALVE_OPEN")), sim.get(&format!("PNEU_ENG_{eng}_STARTER_PRESSURIZED"))));
            }
            if t_on.is_none() && sim.get(&format!("ENGINE_STATE:{eng}")) == 1. { t_on = Some(s + 1); }
        }
        println!("{}", log.join("\n"));
        assert!(t_on.is_some(), "engine {eng} did not reach ON\n{}", log.join("\n"));
        println!("engine {eng}: ON after {} s, peak EGT {max_egt:.0}", t_on.unwrap());
        assert_eq!(sim.get(&format!("PNEU_ENG_{eng}_STARTER_VALVE_OPEN")), 0., "start valve closed after start");
    }
    sim.set("TURB ENG IGNITION SWITCH EX1:1", 1.);
    sim.step(5000.);
    // Engine-driven generators and hydraulic pumps now supply the aircraft (FBW Rust)
    assert_eq!(sim.get("ELEC_CONTACTOR_9XU1_IS_CLOSED"), 1., "GEN 1 line contactor");
    assert_eq!(sim.get("ELEC_CONTACTOR_9XU2_IS_CLOSED"), 1., "GEN 2 line contactor");
    assert!(sim.get("HYD_GREEN_SYSTEM_1_SECTION_PRESSURE") > 2500.);
    assert!(sim.get("HYD_YELLOW_SYSTEM_1_SECTION_PRESSURE") > 2500.);
    // Shutdown: master OFF spins the engine down
    sim.set("FUELSYSTEM VALVE SWITCH:1", 0.);
    sim.step(30000.);
    assert_eq!(sim.get("ENGINE_STATE:1"), 4.);
    assert!(sim.get("ENGINE_N2:1") < 30.);
}

#[test]
fn trainer_engine_fire_goes_out_after_agent() {
    let mut sim = SimCore::new_cold_and_dark();
    assert!(sim.fail(90_001));
    sim.step(200.);
    assert_eq!(sim.get("ENG ON FIRE:1"), 1.);
    sim.set("FIRE_BUTTON_ENG1", 1.);
    sim.set("FIRE_ENG1_AGENT1_PB_PRESSED", 1.);
    sim.step(200.);
    assert_eq!(sim.get("ENG ON FIRE:1"), 0.);
    // persistent variant needs agent 2
    let mut sim = SimCore::new_cold_and_dark();
    sim.fail(90_011);
    sim.set("FIRE_BUTTON_ENG1", 1.);
    sim.set("FIRE_ENG1_AGENT1_PB_PRESSED", 1.);
    sim.step(200.);
    assert_eq!(sim.get("ENG ON FIRE:1"), 1.);
    sim.set("FIRE_ENG1_AGENT2_PB_PRESSED", 1.);
    sim.step(200.);
    assert_eq!(sim.get("ENG ON FIRE:1"), 0.);
}

#[test]
fn thrust_lever_drives_n1_egt_ff() {
    let mut sim = SimCore::new_cold_and_dark();
    for (n, v) in [("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.), ("OVHD_ELEC_BAT_2_PB_IS_AUTO", 1.)] { sim.set(n, v); }
    sim.step(1500.);
    sim.set("OVHD_APU_MASTER_SW_PB_IS_ON", 1.); sim.step(25000.);
    sim.set("OVHD_APU_START_PB_IS_ON", 1.); sim.step(70000.);
    sim.set("OVHD_PNEU_APU_BLEED_PB_IS_ON", 1.); sim.step(5000.);
    sim.set("TURB ENG IGNITION SWITCH EX1:1", 2.);
    sim.set("FUELSYSTEM VALVE SWITCH:1", 1.); sim.step(70000.);
    assert_eq!(sim.get("ENGINE_STATE:1"), 1.);
    let (n1_idle, ff_idle, egt_idle) = (sim.get("ENGINE_N1:1"), sim.get("ENGINE_FF:1"), sim.get("ENGINE_EGT:1"));
    sim.set("AUTOTHRUST_TLA:1", 45.);
    sim.step(20000.);
    let (n1, ff, egt) = (sim.get("ENGINE_N1:1"), sim.get("ENGINE_FF:1"), sim.get("ENGINE_EGT:1"));
    println!("idle N1 {n1_idle:.1} FF {ff_idle:.0} EGT {egt_idle:.0} -> TOGA N1 {n1:.1} FF {ff:.0} EGT {egt:.0}");
    assert!(n1 > 90. && ff > 3 as f64 * ff_idle && egt > egt_idle + 200.);
    sim.set("AUTOTHRUST_TLA:1", 0.);
    sim.step(20000.);
    assert!((sim.get("ENGINE_N1:1") - n1_idle).abs() < 1.);
}

#[test]
fn efis_baro_reaches_adirs_as_arinc_word() {
    let mut sim = SimCore::new_cold_and_dark();
    for (n, v) in [("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.), ("OVHD_ELEC_BAT_2_PB_IS_AUTO", 1.), ("EXT_PWR_AVAIL:1", 1.)] { sim.set(n, v); }
    sim.step(1500.);
    sim.set("OVHD_ELEC_EXT_PWR_PB_IS_ON", 1.);
    sim.set("OVHD_ADIRS_IR_1_MODE_SELECTOR_KNOB", 1.);
    sim.set("EFIS_L_BARO_HPA", 1013.);
    sim.step(20000.);
    let (alt_std, s1) = sim_core::decode_arinc429(sim.get("ADIRS_ADR_1_ALTITUDE"));
    let (alt_qnh, s2) = sim_core::decode_arinc429(sim.get("ADIRS_ADR_1_BARO_CORRECTED_ALTITUDE_1"));
    assert_eq!((s1, s2), (3, 3), "std and baro-corrected altitude valid");
    // Raising QNH by 10 hPa raises the corrected altitude by about 270 ft (~27 ft/hPa)
    sim.set("EFIS_L_BARO_HPA", 1023.);
    sim.step(2000.);
    let (alt_qnh2, _) = sim_core::decode_arinc429(sim.get("ADIRS_ADR_1_BARO_CORRECTED_ALTITUDE_1"));
    println!("std {alt_std:.0} ft, QNH1013 {alt_qnh:.0} ft, QNH1023 {alt_qnh2:.0} ft");
    assert!((alt_qnh2 - alt_qnh - 270.).abs() < 40.);
}
