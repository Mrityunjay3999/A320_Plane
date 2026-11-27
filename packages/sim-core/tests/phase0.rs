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
