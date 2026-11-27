use sim_core::SimCore;
fn main() {
    let mut sim = SimCore::new_cold_and_dark();
    let vars = ["OVHD_ELEC_BAT_1_PB_IS_AUTO","OVHD_ELEC_BAT_2_PB_IS_AUTO","ELEC_DC_BAT_BUS_IS_POWERED","ELEC_BAT_1_POTENTIAL","ELEC_CONTACTOR_6PB1_IS_CLOSED","ELEC_DC_HOT_1_BUS_IS_POWERED","EXT_PWR_AVAIL:1","OVHD_ELEC_EXT_PWR_PB_IS_AVAILABLE","ELEC_AC_1_BUS_IS_POWERED"];
    for t in 0..12 {
        if t==1 { sim.set("OVHD_ELEC_BAT_1_PB_IS_AUTO",1.); }
        if t==4 { sim.set("EXT_PWR_AVAIL:1",1.); }
        if t==6 { sim.set("OVHD_ELEC_EXT_PWR_PB_IS_ON",1.); }
        sim.step(1000.);
        let s: Vec<String> = vars.iter().map(|v| format!("{}={:.1}", v.replace("OVHD_ELEC_",""), sim.get(v))).collect();
        println!("t={} {}", t+1, s.join(" "));
    }
    let n = sim.variable_names();
    println!("{} vars", n.len());
    for v in n.iter().filter(|v| v.contains("EXT_PWR") || v.contains("CONTACTOR")) { print!("{v} "); }
}
