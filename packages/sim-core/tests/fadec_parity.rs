//! Parity: the Rust FADEC port must match FlyByWire's C++ polynomials and tables,
//! compiled natively from the vendored FBW headers.
use sim_core::fadec::model;
use std::process::Command;

#[test]
fn fadec_port_matches_fbw_cpp() {
    let fadec = "../../vendor/aircraft/fbw-a32nx/src/wasm/fadec_a32nx/src/Fadec";
    let out = std::env::temp_dir().join("a320pt_fadec_parity");
    let cc = Command::new("clang++")
        .args(["-std=c++20", "-O1", "-Itests/fadec_parity/stub", "-I", fadec, "tests/fadec_parity/harness.cpp", "-o"])
        .arg(&out)
        .status();
    let Ok(status) = cc else { eprintln!("clang++ not available: parity test skipped"); return; };
    assert!(status.success(), "FBW headers failed to compile");
    let text = String::from_utf8(Command::new(&out).output().unwrap().stdout).unwrap();
    let (idle_n2, idle_n1, idle_ff, idle_egt, amb) = (68.2, 19.6, 300., 375., 15.);
    let mut n = 0;
    for line in text.lines() {
        let p: Vec<&str> = line.split_whitespace().collect();
        let (f, x, want): (&str, f64, f64) = (p[0], p[1].parse().unwrap(), p[2].parse().unwrap());
        let got = match f {
            "startN2" => model::start_n2(x, 0., idle_n2),
            "startN1" => model::start_n1(x, idle_n2, idle_n1),
            "startFF" => model::start_ff(x, idle_n2, idle_ff),
            "startEGT" => model::start_egt(x, idle_n2, amb, idle_egt),
            "shutdownN2" => model::shutdown_n2(x, 0.05),
            "shutdownN1" => model::shutdown_n1(x, 0.05),
            "shutdownEGT" => model::shutdown_egt(x, amb, 0.05),
            "iCN1" => model::icn1(x, 0.),
            "iCN2" => model::icn2(x, 0.),
            "cFF" => model::corrected_ff(20., 0., x),
            "cEGT" => model::corrected_egt(20., 600., 0., x),
            _ => unreachable!(),
        };
        let tol = 1e-9 * want.abs().max(1.);
        assert!((got - want).abs() <= tol, "{f}({x}): rust {got} vs FBW C++ {want}");
        n += 1;
    }
    assert!(n > 500);
    println!("FADEC parity: {n} values match FBW C++");
}
