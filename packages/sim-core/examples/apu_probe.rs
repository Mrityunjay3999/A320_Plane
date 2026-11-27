use sim_core::SimCore;
fn main() {
    let mut sim = SimCore::new_cold_and_dark();
    sim.set("OVHD_ELEC_BAT_1_PB_IS_AUTO", 1.); sim.set("OVHD_ELEC_BAT_2_PB_IS_AUTO", 1.);
    sim.step(1500.);
    sim.set("OVHD_APU_MASTER_SW_PB_IS_ON", 1.);
    let apu: Vec<String> = sim.variable_names().iter().filter(|n| n.starts_with("APU_") || n.contains("APU_START") || n.contains("APU_MASTER")).cloned().collect();
    println!("{}", apu.join(" "));
    for t in 0..90 {
        if t == 30 { sim.set("OVHD_APU_START_PB_IS_ON", 1.); }
        sim.step(1000.);
        if t % 5 == 4 || t == 31 {
            let (n,_)=sim_core::decode_arinc429(sim.get("APU_N")); let (e,_)=sim_core::decode_arinc429(sim.get("APU_EGT")); println!("n={n:.1} egt={e:.0} lowfuel={} auto={} fuelL={} t={} flap={:.0} N={:.1} EGT={:.0} start={} avail={} master={} fault={} dcbat={}", sim.get("APU_LOW_FUEL_PRESSURE_FAULT"), sim.get("APU_IS_AUTO_SHUTDOWN"), sim.get("FUEL TANK LEFT MAIN QUANTITY"), t+1, sim.get("APU_FLAP_OPEN_PERCENTAGE"), sim.get("APU_N"), sim.get("APU_EGT"), sim.get("OVHD_APU_START_PB_IS_ON"), sim.get("OVHD_APU_START_PB_IS_AVAILABLE"), sim.get("OVHD_APU_MASTER_SW_PB_IS_ON"), sim.get("OVHD_APU_MASTER_SW_PB_HAS_FAULT"), sim.get("ELEC_DC_BAT_BUS_IS_POWERED"));
        }
    }
}
