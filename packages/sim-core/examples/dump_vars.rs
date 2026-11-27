// Writes the FBW variable registry and initial values as JSON (data/fbw-variables.json).
use sim_core::SimCore;
fn main() {
    let mut sim = SimCore::new_cold_and_dark();
    let names = sim.variable_names().to_vec();
    let mut out = String::from("{\n  \"source\": \"FBW systems + a320_systems @ a8682e49, registry order\",\n  \"variables\": {\n");
    for (i, n) in names.iter().enumerate() {
        let v = sim.get(n);
        out.push_str(&format!("    \"{}\": {}{}\n", n.replace('"', "\\\""), if v.is_finite() { format!("{v}") } else { "0".into() }, if i + 1 < names.len() { "," } else { "" }));
    }
    out.push_str("  }\n}\n");
    std::fs::create_dir_all("../../data").unwrap();
    std::fs::write("../../data/fbw-variables.json", out).unwrap();
    println!("{} variables", names.len());
}
