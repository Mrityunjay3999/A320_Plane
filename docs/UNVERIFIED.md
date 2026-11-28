# Unverified behaviours

Behaviour that could not be traced to a source in SPEC section 2 is listed here and carries an "unverified" badge in the UI.

| Item | Why unverified | Status |
|---|---|---|
| Cold & dark initial state: BAT 1/2 pb OFF | FBW's Rust pb is created `new_auto`; the MSFS cold & dark preset (outside Rust) sets them OFF. The trainer seeds OFF so FBW's battery charge limiter starts in its `Off` state. The contactor closing logic itself is FBW (`fbw-common/src/wasm/systems/systems/src/electrical/battery_charge_limiter.rs`) | Seed choice only; check against the FBW flyPad/preset code in Phase 2 |
| Annunciator light power where FBW XML has no power expression | FBW's legend templates default to "always powered"; in MSFS the cockpit emissives are additionally gated by electrical circuits in `systems.cfg`, which is not usable outside MSFS. Trainer rule: lit only if any of DC BAT / DC ESS / DC 1 / DC 2 is powered | Each affected control lists `lightPower` as unverified |
| Spec 5A.3 says GEN FAULT is "not shown when the engine is simply shut down on the ground" | FBW Rust (`a320_systems/src/electrical/mod.rs`: `gen.set_fault(gen_contactor_open && gen.is_on())`) lights GEN 1/2 FAULT on battery power with engines stopped, which matches the real aircraft on batteries. FBW behaviour kept (SPEC rule: FBW wins) | Spec discrepancy, resolved in favour of FBW |
| Default fuel load (2 × 1200 gal inner, 2 × 228 gal outer, centre empty) | MSFS normally provides tank quantities; trainer default, will be adjustable in the instructor station | Scenario value |
| Fuel pump power buses (L1/R1 on AC 1, L2/R2 on AC 2) and pump pressure logic | MSFS circuit config replaced by trainer aux logic (`packages/sim-core/src/aux_systems.rs`) | Replace when FBW fuel pumps are modelled in Rust |
| ELAC/SEC/FAC health (FAULT lights) | FBW computes this in C++ (`fbw-a32nx/src/wasm/fbw_a320`), not compiled yet. Stand-in: healthy when pb ON and supply DC bus powered (ELAC1/SEC1/FAC1 DC ESS, others DC 2) | Phase 7 compiles the FBW computers |
| Cold & dark: APU BLEED pb OFF | FBW Rust seeds the pb ON; trainer cold & dark sets it OFF (normal configuration before APU start) | Seed choice |
| FWC flight phase | Ported from FBW FwsLegacyFlightPhases.ts (Phase 7). Inputs: radio height from the flight profile (TRAINER_RADIO_HEIGHT; no RA model), N1 from the trainer FADEC port, flex from MCDU PERF | Input stand-ins |
| Scripted flight profile | Kinematic path, not a flight model: acceleration 2.6 kt/s on the take-off roll, lift-off 3 s after VR, 2000-2200 ft/min climb, -1800 ft/min descent, 3° approach (V/S = 5 × GS), flare below 30 ft, rollout 1.5-4 kt/s. TAS ≈ IAS + 2 %/1000 ft, ISA atmosphere | Trainer stand-in until Phase 8 |
| CONFIG warnings inputs | FBW uses SFCC words (used), FCDC speed brake bit, FCDC elevator trim word and FAC rudder trim word (FCDC/FAC are C++, not compiled). Stand-ins: speed brake lever > RET, THS and rudder trim commanded positions | Input stand-ins |
| CONFIG FLAPS warning source | FBW PseudoFWC line 3640 sets the FLAPS warning from the slat memory node (likely a typo); the trainer uses the flap memory node | Deviation from FBW |
| T.O CONFIG NORMAL system status | FBW also checks brakes hot, doors, MCDU flap disagree and T.O speeds; the trainer checks generators, hydraulic pressures, engine pumps, surfaces, trims, speed brake and parking brake | Partial |
| NO SMOKING item in the T.O memo | FBW reads L:A32NX_NO_SMOKING_MEMO from the model XML; trainer: switch ON or AUTO | Approximation |
| FWC inhibit override by RCL | FBW lets RCL override T.O/LDG inhibit; not modelled | Gap |
| Cold & dark MSFS-seeded values | Parking brake set, gear lever down, A/SKID ON, ND ARC: seeded by the trainer (MSFS does it in the sim) | Seed choice |
| FWC flight phase (legacy) | Simplified to phase 1 (engines stopped) / 2 (an engine running) until the FBW flight-phase logic (FwsLegacyFlightPhases.ts) is ported in Phase 7 | Replaced in Phase 7 |
| IR IN ALIGN memo time | FBW reads align minutes from the IR discrete word; trainer derives them from ADIRS_REMAINING_IR_ALIGNMENT_TIME | Equivalent source |
| Engine core spool-up ("sim N2") | In FBW the MSFS turbine model spins the core from starter air and fuel; FBW's FADEC follows it. Trainer stand-in in `packages/sim-core/src/fadec.rs` (MOTORING_RATE, MOTORING_MAX, COMBUSTION_RATE) tuned to about 50 s from ENG MASTER ON to idle. The FADEC logic on top of it (state machine, start/shutdown polynomials, idle tables) is FBW's and passes the C++ parity test | Replace if an open core model becomes available |
| Engine LP fuel valve travel | Trainer opens/closes instantly (MSFS models travel time) | Unverified timing |
| Engine at idle when running | Thrust levers arrive in Phase 5; until then a running engine is held at FBW's idle parameters | Simplification |
| Engine oil pressure | FBW's oil model (`updateOil`) is disabled at the pinned commit; SD ENG oil pressure is a trainer stand-in | Stand-in |
| Fuel burn from tanks | FBW `updateFuel` (tank depletion) not ported yet; fuel used per engine is counted, tank quantities do not drop | Phase 4 |
| ENG MODE SEL CRANK / MAN START, start faults (hot, hung, no light-off), FAULT light | Not modelled yet (FBW drives these through MSFS starter events and FADEC checks) | Phase 4 |
| E/WD FADEC power | FBW `FADEC_POWERED_ENGn` includes a 5 min power-up period; trainer shows engine values when ENG MASTER is ON or the engine is not OFF | Simplification |
| FWC alert activation | For alerts FBW defines, the trainer keeps FBW's level, flight-phase inhibits, SD page, message codes and line order, but derives activation and line completion from system state (FBW uses SDAC words and memory/confirm nodes that are not available). Each alert carries `activation: 'simplified'` and its PseudoFWC line in `packages/ecam/src/alerts.ts` | Simplified |
| ENG/APU FIRE detection | FBW's FWC raises ENG/APU FIRE only from TEST or the FIRE pb (MSFS fire is not wired to it). The trainer adds detection from its fire failures (90001–90012) so the warning precedes the crew action | Trainer extension |
| Aircraft variant | A320neo (CFM LEAP-1A26) only; no ceo logic exists in FBW | Scope |
| Tank capacities and refuel order | Outer 228 gal, inner 1816 gal, centre 2179 gal each; fill outer → inner → centre | Trainer values |
| Chocks, ground air, ground crew call | Trainer flags with no system effect (no FBW model) | Stand-in |
| Weather mapping | METAR → FBW ambient temperature/pressure/wind/precipitation/in-cloud; icing = OAT ≤ 10 °C with visible moisture (trainer rule); no ice accretion | Approximation |
| T.O performance inputs | FBW calculator called with forward-CG tables, dry runway, packs ON, no anti-ice, zero slope/wind, lineup 90°, runway length from the navdb (3000 m if no runway) | Simplified inputs |
| Virtual PM | Callout set and wording are the trainer's own (standard style); timing rules are trainer choices | Trainer content |
| VR | WebXR session code untested on hardware; panels not shown in VR | Untested |
| Walk-around geometry and points | Procedural shapes and approximate dimensions; inspection items in the trainer's own words | Approximation |
| DOOR page oxygen pressure | Fixed 1850 PSI (no FBW oxygen model) | Stand-in |
| 3D cockpit geometry | Panel positions follow the 2D panel grid scaled to approximate real sizes (overhead 0.92 m, glareshield 1.42 m, pedestal 0.46 m, DU 0.165 m); control shapes are generic per kind (not per-part CAD). Procedural shapes with approximate proportions (eye point, panel sizes and angles from general knowledge of the A320 flight deck, not from drawings); for orientation only | Approximation |
| Phase 12 alert activation | FBW computes these from SDAC words and confirm nodes; the trainer derives them from system variables (thresholds and confirm times copied from FBW where visible, e.g. 30 s gear/fuel, 2 s park brake, 3 s XPDR, 60 s pack off) | Simplified |
| AC/DC bus fault alerts | Not in FBW PseudoFWC at the pinned commit; trainer titles and STATUS INOP lists | Trainer-authored |
| Secondary failures | Not in FBW at the pinned commit; trainer rule: shown while a primary failure is active and the system shows degradation in the sim | Trainer logic |
| Cargo smoke | Raised from the cargo smoke TEST only (no cargo smoke model) | Gap |
| CRUISE page OIL/VIB | No oil quantity / vibration model | Gap |
| Emergency C/B mapping | FBW A32NX has no circuit breaker model (FBW docs: INOP). A pulled trainer C/B fails the FBW element it feeds (ESS TR, STAT INV, AC/DC ESS SHED, TR 1/2, RA 1/2, EGPWC); real C/Bs protect individual feeders and the C/B TRIPPED caution is not modelled | Trainer approximation |
| Training flows, checklists and drills | Wording is the trainer's own, structured after general Airbus SOP philosophy and the FBW beginner guide; not an operator SOP. Step order, operator-variable items (◇) and acceptance values are trainer choices | Unverified content (by design) |
| Training scoring weights | SPEC 9.4 gives the categories; the weights (−5/−3/−2, cap 40, pass 80) are trainer choices | Trainer choice |
| Fire extinguishing | Trainer scenario logic: fire out when an agent is discharged; "persists" variants need agent 2 | Trainer scenario |
| Agent 10 s timer | FBW NXLogicClockNode(10, 0) semantics assumed: counting while < 10 s after FIRE pb, then elapsed | Assumed |
| HYD G/B/Y SYS LO PR | Not in FBW PseudoFWC at the pinned commit. Trainer wording and conditions (pressure < 1450 psi with the system's source running; pump/PTU OFF once reservoir low) | Trainer-authored |
| MASTER WARN/CAUT, CRC, single chime, CLR/RCL/EMER CANC | Behaviour written from the FBW docs ECAM pages and FWC structure; aurals are synthesised tones, not recordings | Trainer implementation |
| STATUS page content | INOP SYS and limitations per alert are trainer-authored from public descriptions | Trainer-authored |
| Thrust lever detent angles and N1 mapping | TOGA 45°, FLX/MCT 35°, CL 25°, IDLE 0°, REV IDLE −6°, MAX REV −20° (common published values, not taken from FBW); N1 linear between FBW idle and 93 % TOGA / 70 % max reverse until FBW thrust limit tables are ported | Unverified |
| Speed brake lever | Stored only: FBW spoiler logic is in the SEC (C++), Phase 7 | Pending |
| FCU behaviour | FBW FCU/autoflight is C++ (fbw_a320), compiled in Phase 7. Trainer FCU stores selections and shows managed/selected states; power-up state (managed SPD/HDG/ALT, ALT 5000) and pb lights are trainer-authored | Unverified |
| Display unit power (PFD CAPT AC ESS, ND CAPT AC 1, PFD/ND F/O AC 2, ISIS/clock DC ESS or HOT 1) | Trainer assumption; FBW gives E/WD AC ESS and SD AC 2 only (those two are sourced) | Unverified |
| ISIS data | Approximated with ADIRU 3 words (the real ISIS has its own sensors) | Simplification |
| FMGS / MCDU | Trainer engine (packages/fmgs), not FBW's FMGC (needs the MSFS avionics framework). Page layouts and rules follow public descriptions; fuel predictions are simple approximations | Unverified |
| Nav database procedures | No SIDs/STARs/approaches: FAA CIFP not reachable from the build environment | Gap |
| Pitch/rudder trim routing | Trim controls write the THS / rudder trim commands that FBW's ELAC/FAC (C++) normally send | Unverified |
| Environment inputs (OAT, pressure, IAS, gear compression, latitude) | Provided by the trainer's static ground ISA model instead of MSFS | By design (SPEC section 3.2) |

<!-- BEGIN GENERATED CONTROLS (tools/build-panels.ts) -->
## Controls with unverified fields (318 of 324)

| Control | Panel | Implementation | Unverified fields |
|---|---|---|---|
| ON BAT (`adirs.onbat`) | ovhd.adirs | fbw-rust | ecam, lightPower |
| CDU DATA (`adirs.cdu`) | ovhd.adirs | stored-only | controlPower, ecam, lights, positions, simWrites, source, systemEffects |
| IR 1 (`adirs.ir1`) | ovhd.adirs | fbw-rust | ecam, lightPower |
| IR 2 (`adirs.ir2`) | ovhd.adirs | fbw-rust | ecam, lightPower |
| IR 3 (`adirs.ir3`) | ovhd.adirs | fbw-rust | ecam, lightPower |
| ADR 1 (`adirs.adr1`) | ovhd.adirs | fbw-rust | ecam, lightPower |
| ADR 2 (`adirs.adr2`) | ovhd.adirs | fbw-rust | ecam, lightPower |
| ADR 3 (`adirs.adr3`) | ovhd.adirs | fbw-rust | ecam, lightPower |
| IR 1 MODE (`adirs.mode1`) | ovhd.adirs | fbw-rust | ecam |
| IR 2 MODE (`adirs.mode2`) | ovhd.adirs | fbw-rust | ecam |
| IR 3 MODE (`adirs.mode3`) | ovhd.adirs | fbw-rust | ecam |
| ELAC 1 (`fltctl.elac1`) | ovhd.fltctl.l | aux-unverified | controlPower, ecam, lightPower, systemEffects |
| SEC 1 (`fltctl.sec1`) | ovhd.fltctl.l | aux-unverified | controlPower, ecam, lightPower, systemEffects |
| FAC 1 (`fltctl.fac1`) | ovhd.fltctl.l | aux-unverified | controlPower, ecam, lightPower, systemEffects |
| EVAC COMMAND (`evac.command`) | ovhd.evac | stored-only | controlPower, ecam, sounds, source, systemEffects |
| HORN SHUT OFF (`evac.horn`) | ovhd.evac | stored-only | controlPower, ecam, sounds, source, systemEffects |
| CAPT / CAPT & PURS (`evac.captpurs`) | ovhd.evac | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| RAT & EMER GEN (`emerelec.ratfault`) | ovhd.emerelec | fbw-rust | ecam |
| EMER GEN TEST (`emerelec.mantest`) | ovhd.emerelec | stored-only | controlPower, ecam, source, systemEffects |
| GEN 1 LINE (`emerelec.gen1line`) | ovhd.emerelec | fbw-rust | ecam |
| MAN ON (`emerelec.manon`) | ovhd.emerelec | fbw-rust | ecam |
| TERR (`gpws.terr`) | ovhd.gpws | fbw-rust | ecam |
| SYS (`gpws.sys`) | ovhd.gpws | fbw-rust | ecam |
| G/S MODE (`gpws.gsmode`) | ovhd.gpws | fbw-rust | ecam |
| FLAP MODE (`gpws.flapmode`) | ovhd.gpws | fbw-rust | ecam |
| LDG FLAP 3 (`gpws.ldgflap3`) | ovhd.gpws | fbw-rust | ecam |
| GND CTL (`rcdr.gndctl`) | ovhd.rcdr | stored-only | controlPower, ecam, source, systemEffects |
| CVR ERASE (`rcdr.cvrerase`) | ovhd.rcdr | stored-only | controlPower, ecam, interlocks, simWrites, source, systemEffects, timing |
| CVR TEST (`rcdr.cvrtest`) | ovhd.rcdr | stored-only | controlPower, ecam, sounds, source, systemEffects |
| MASK MAN ON (`oxy.maskmanon`) | ovhd.oxygen | stored-only | controlPower, ecam, interlocks, source, systemEffects |
| PASSENGER SYS ON (`oxy.passenger`) | ovhd.oxygen | stored-only | controlPower, ecam, source, systemEffects |
| CREW SUPPLY (`oxy.crew`) | ovhd.oxygen | stored-only | controlPower, ecam, lights, source, systemEffects |
| TMR RESET (`oxy.tmrreset`) | ovhd.oxygen | stored-only | controlPower, ecam, source, systemEffects |
| MECH (`calls.mech`) | ovhd.calls | stored-only | controlPower, ecam, sounds, source, systemEffects |
| FWD (`calls.fwd`) | ovhd.calls | stored-only | controlPower, ecam, sounds, source, systemEffects |
| AFT (`calls.aft`) | ovhd.calls | stored-only | controlPower, ecam, sounds, source, systemEffects |
| ALL (`calls.all`) | ovhd.calls | stored-only | controlPower, ecam, sounds, source, systemEffects |
| EMER CALL (`calls.emer`) | ovhd.calls | stored-only | controlPower, ecam, sounds, source, systemEffects |
| WIPER CAPT (`wiper.l`) | ovhd.wiper.l | stored-only | controlPower, ecam, simWrites, systemEffects |
| RAIN RPLNT CAPT (`wiper.rplntl`) | ovhd.wiper.l | stored-only | controlPower, ecam, interlocks, source, systemEffects |
| ENG 1 FIRE (`fire.eng1`) | ovhd.fire | fbw-rust | ecam |
| AGENT 1 (`fire.eng1agent1`) | ovhd.fire | aux-sourced | controlPower, ecam, lightPower, timing |
| AGENT 2 (`fire.eng1agent2`) | ovhd.fire | aux-sourced | controlPower, ecam, lightPower, timing |
| TEST (`fire.eng1test`) | ovhd.fire | aux-sourced | controlPower, ecam, sounds |
| APU FIRE (`fire.apu`) | ovhd.fire | fbw-rust | ecam |
| AGENT (`fire.apuagent1`) | ovhd.fire | aux-sourced | controlPower, ecam, lightPower, timing |
| TEST (`fire.aputest`) | ovhd.fire | aux-sourced | controlPower, ecam, sounds |
| ENG 2 FIRE (`fire.eng2`) | ovhd.fire | fbw-rust | ecam |
| AGENT 1 (`fire.eng2agent1`) | ovhd.fire | aux-sourced | controlPower, ecam, lightPower, timing |
| AGENT 2 (`fire.eng2agent2`) | ovhd.fire | aux-sourced | controlPower, ecam, lightPower, timing |
| TEST (`fire.eng2test`) | ovhd.fire | aux-sourced | controlPower, ecam, sounds |
| ENG 1 PUMP (`hyd.eng1pump`) | ovhd.hyd | fbw-rust | ecam |
| RAT MAN ON (`hyd.ratmanon`) | ovhd.hyd | fbw-rust | ecam |
| BLUE ELEC PUMP (`hyd.bluepump`) | ovhd.hyd | fbw-rust | ecam |
| PTU (`hyd.ptu`) | ovhd.hyd | fbw-rust | ecam, sounds |
| ENG 2 PUMP (`hyd.eng2pump`) | ovhd.hyd | fbw-rust | ecam |
| YELLOW ELEC PUMP (`hyd.yellowpump`) | ovhd.hyd | fbw-rust | ecam |
| L TK PUMP 1 (`fuel.l1`) | ovhd.fuel | aux-unverified | controlPower, ecam, lights, systemEffects |
| L TK PUMP 2 (`fuel.l2`) | ovhd.fuel | aux-unverified | controlPower, ecam, lights, systemEffects |
| MODE SEL (`fuel.modesel`) | ovhd.fuel | stored-only | controlPower, ecam, source, systemEffects |
| CTR TK PUMP 1 (`fuel.c1`) | ovhd.fuel | aux-unverified | controlPower, ecam, lights, systemEffects |
| CTR TK PUMP 2 (`fuel.c2`) | ovhd.fuel | aux-unverified | controlPower, ecam, lights, systemEffects |
| X FEED (`fuel.xfeed`) | ovhd.fuel | aux-unverified | controlPower, ecam, lights, source, systemEffects, timing |
| R TK PUMP 1 (`fuel.r1`) | ovhd.fuel | aux-unverified | controlPower, ecam, lights, systemEffects |
| R TK PUMP 2 (`fuel.r2`) | ovhd.fuel | aux-unverified | controlPower, ecam, lights, systemEffects |
| BAT 1 (`elec.bat1v`) | ovhd.elec | fbw-rust | ecam, lightPower |
| BAT 1 (`elec.bat1`) | ovhd.elec | fbw-rust | ecam |
| GALY & CAB (`elec.galycab`) | ovhd.elec | fbw-rust | ecam |
| IDG 1 (`elec.idg1`) | ovhd.elec | fbw-rust | ecam |
| GEN 1 (`elec.gen1`) | ovhd.elec | fbw-rust | ecam, lightPower |
| APU GEN (`elec.apugen`) | ovhd.elec | fbw-rust | ecam, lightPower |
| BUS TIE (`elec.bustie`) | ovhd.elec | fbw-rust | ecam |
| EXT PWR (`elec.extpwr`) | ovhd.elec | fbw-rust | ecam, lightPower |
| AC ESS FEED (`elec.acessfeed`) | ovhd.elec | fbw-rust | ecam |
| GEN 2 (`elec.gen2`) | ovhd.elec | fbw-rust | ecam, lightPower |
| IDG 2 (`elec.idg2`) | ovhd.elec | fbw-rust | ecam |
| COMMERCIAL (`elec.commercial`) | ovhd.elec | fbw-rust | ecam |
| BAT 2 (`elec.bat2v`) | ovhd.elec | fbw-rust | ecam, lightPower |
| BAT 2 (`elec.bat2`) | ovhd.elec | fbw-rust | ecam |
| PACK FLOW (`cond.packflow`) | ovhd.aircond | fbw-rust | ecam |
| COCKPIT (`cond.ckpt`) | ovhd.aircond | fbw-rust | ecam |
| FWD CABIN (`cond.fwd`) | ovhd.aircond | fbw-rust | ecam |
| AFT CABIN (`cond.aft`) | ovhd.aircond | fbw-rust | ecam |
| HOT AIR (`cond.hotair`) | ovhd.aircond | fbw-rust | ecam |
| ENG 1 BLEED (`cond.eng1bleed`) | ovhd.aircond | fbw-rust | ecam, lightPower |
| APU BLEED (`cond.apubleed`) | ovhd.aircond | fbw-rust | ecam, lightPower |
| X BLEED (`cond.xbleed`) | ovhd.aircond | fbw-rust | ecam |
| ENG 2 BLEED (`cond.eng2bleed`) | ovhd.aircond | fbw-rust | ecam, lightPower |
| PACK 1 (`cond.pack1`) | ovhd.aircond | fbw-rust | ecam |
| PACK 2 (`cond.pack2`) | ovhd.aircond | fbw-rust | ecam |
| RAM AIR (`cond.ramair`) | ovhd.aircond | stored-only | controlPower, ecam, source, systemEffects |
| WING (`aice.wing`) | ovhd.antiice | fbw-rust | ecam |
| ENG 1 (`aice.eng1`) | ovhd.antiice | stored-only | controlPower, ecam, lightPower, lights, source, systemEffects |
| ENG 2 (`aice.eng2`) | ovhd.antiice | stored-only | controlPower, ecam, lightPower, lights, source, systemEffects |
| PROBE/WINDOW HEAT (`aice.probe`) | ovhd.antiice | stored-only | controlPower, ecam, source, systemEffects |
| MAN V/S CTL (`press.mansvs`) | ovhd.cabpress | fbw-rust | ecam |
| MODE SEL (`press.modesel`) | ovhd.cabpress | fbw-rust | ecam |
| LDG ELEV (`press.ldgelev`) | ovhd.cabpress | fbw-rust | ecam |
| DITCHING (`press.ditching`) | ovhd.cabpress | fbw-rust | ecam |
| STROBE (`extlt.strobe`) | ovhd.extlt | stored-only | controlPower, ecam, systemEffects |
| BEACON (`extlt.beacon`) | ovhd.extlt | fbw-rust | ecam |
| WING (`extlt.wing`) | ovhd.extlt | stored-only | controlPower, ecam, source, systemEffects |
| NAV & LOGO (`extlt.navlogo`) | ovhd.extlt | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| RWY TURN OFF (`extlt.rwyturnoff`) | ovhd.extlt | stored-only | controlPower, ecam, source, systemEffects |
| LAND L (`extlt.landl`) | ovhd.extlt | stored-only | controlPower, ecam, interlocks, systemEffects |
| LAND R (`extlt.landr`) | ovhd.extlt | stored-only | controlPower, ecam, interlocks, systemEffects |
| NOSE (`extlt.nose`) | ovhd.extlt | stored-only | controlPower, ecam, systemEffects |
| MASTER SW (`apu.master`) | ovhd.apu | fbw-rust | ecam |
| START (`apu.start`) | ovhd.apu | fbw-rust | ecam, lightPower |
| SEAT BELTS (`signs.seatbelts`) | ovhd.signs | stored-only | controlPower, ecam, sounds, source, systemEffects |
| NO SMOKING (`signs.nosmoking`) | ovhd.signs | stored-only | controlPower, ecam, systemEffects |
| EMER EXIT LT (`signs.emerexit`) | ovhd.signs | stored-only | controlPower, ecam, systemEffects |
| OVHD INTEG LT (`intlt.ovhdinteg`) | ovhd.intlt | stored-only | controlPower, ecam, source, systemEffects |
| ICE IND & STBY COMPASS (`intlt.icestby`) | ovhd.intlt | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| DOME (`intlt.dome`) | ovhd.intlt | stored-only | controlPower, ecam, simWrites, systemEffects |
| ANN LT (`intlt.annlt`) | ovhd.intlt | aux-sourced | controlPower, ecam |
| ELAC 2 (`fltctl.elac2`) | ovhd.fltctl.r | aux-unverified | controlPower, ecam, lightPower, systemEffects |
| SEC 2 (`fltctl.sec2`) | ovhd.fltctl.r | aux-unverified | controlPower, ecam, lightPower, systemEffects |
| SEC 3 (`fltctl.sec3`) | ovhd.fltctl.r | aux-unverified | controlPower, ecam, lightPower, systemEffects |
| FAC 2 (`fltctl.fac2`) | ovhd.fltctl.r | aux-unverified | controlPower, ecam, lightPower, systemEffects |
| BLOWER (`vent.blower`) | ovhd.vent | stored-only | controlPower, ecam, source, systemEffects |
| EXTRACT (`vent.extract`) | ovhd.vent | stored-only | controlPower, ecam, source, systemEffects |
| CAB FANS (`vent.cabfans`) | ovhd.vent | fbw-rust | ecam |
| ENG 1 MAN START (`engman.start1`) | ovhd.engman | stored-only | controlPower, ecam, source, systemEffects |
| ENG 2 MAN START (`engman.start2`) | ovhd.engman | stored-only | controlPower, ecam, source, systemEffects |
| ENG 1 N1 MODE (`engman.n1mode1`) | ovhd.engman | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| ENG 2 N1 MODE (`engman.n1mode2`) | ovhd.engman | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| FWD SMOKE (`cargo.smokefwd`) | ovhd.cargo | stored-only | controlPower, ecam, lights, source, systemEffects |
| AFT SMOKE (`cargo.smokeaft`) | ovhd.cargo | stored-only | controlPower, ecam, lights, source, systemEffects |
| DISCH FWD (`cargo.dischfwd`) | ovhd.cargo | stored-only | controlPower, ecam, lights, source, systemEffects |
| DISCH AFT (`cargo.dischaft`) | ovhd.cargo | stored-only | controlPower, ecam, lights, source, systemEffects |
| BOTTLE DISCH (`cargo.bottledisch`) | ovhd.cargo | stored-only | controlPower, ecam, lights, source, systemEffects |
| CARGO SMOKE TEST (`cargo.test`) | ovhd.cargo | stored-only | controlPower, ecam, source, systemEffects |
| AFT ISOL VALVE (`cargo.aftisol`) | ovhd.cargo | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| PA IN USE (`pa.inuse`) | ovhd.pa | stored-only | controlPower, ecam, lights, source, systemEffects |
| COCKPIT DOOR VIDEO (`pa.doorvideo`) | ovhd.pa | stored-only | controlPower, ecam, source, systemEffects |
| VHF1 (`acp3.txvhf1`) | ovhd.acp3 | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| VHF2 (`acp3.txvhf2`) | ovhd.acp3 | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| VHF3 (`acp3.txvhf3`) | ovhd.acp3 | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| HF1 (`acp3.txhf1`) | ovhd.acp3 | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| HF2 (`acp3.txhf2`) | ovhd.acp3 | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| INT (`acp3.txint`) | ovhd.acp3 | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| CAB (`acp3.txcab`) | ovhd.acp3 | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| PA (`acp3.txpa`) | ovhd.acp3 | stored-only | controlPower, ecam, lights, simWrites, source, systemEffects |
| VHF1 VOL (`acp3.rxvhf1`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| VHF2 VOL (`acp3.rxvhf2`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| VHF3 VOL (`acp3.rxvhf3`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| HF1 VOL (`acp3.rxhf1`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| HF2 VOL (`acp3.rxhf2`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| INT VOL (`acp3.rxint`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| CAB VOL (`acp3.rxcab`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| PA VOL (`acp3.rxpa`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| INT/RAD (`acp3.intrad`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| VOICE (`acp3.voice`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| RESET (`acp3.reset`) | ovhd.acp3 | stored-only | controlPower, ecam, simWrites, source, systemEffects |
| WIPER F/O (`wiper.r`) | ovhd.wiper.r | stored-only | controlPower, ecam, simWrites, systemEffects |
| RAIN RPLNT F/O (`wiper.rplntr`) | ovhd.wiper.r | stored-only | controlPower, ecam, interlocks, source, systemEffects |
| ENG 1 FIRE (`eng.fire1`) | ped.eng | aux-sourced | controlPower, ecam, lights, source |
| ENG 1 FAULT (`eng.fault1`) | ped.eng | stored-only | controlPower, ecam, lights, source, systemEffects |
| ENG 1 MASTER (`eng.master1`) | ped.eng | aux-sourced | controlPower, ecam, timing |
| MODE (`eng.modesel`) | ped.eng | fbw-rust | interlocks |
| ENG 2 MASTER (`eng.master2`) | ped.eng | aux-sourced | controlPower, ecam, timing |
| ENG 2 FIRE (`eng.fire2`) | ped.eng | aux-sourced | controlPower, ecam, lights, source |
| ENG 2 FAULT (`eng.fault2`) | ped.eng | stored-only | controlPower, ecam, lights, source, systemEffects |
| SPEED BRAKE (`spdbrk.lever`) | ped.levers | stored-only | controlPower, simWrites, systemEffects |
| THR LEVER 1 (`thr.lever1`) | ped.levers | fbw-rust | ecam, positions, systemEffects, timing |
| THR LEVER 2 (`thr.lever2`) | ped.levers | fbw-rust | ecam, positions, systemEffects, timing |
| LDG GEAR (`gear.lever`) | main.gear | fbw-rust | ecam |
| L (`gear.ind0`) | main.gear | fbw-rust | ecam, lights, source |
| NOSE (`gear.ind1`) | main.gear | fbw-rust | ecam, lights, source |
| R (`gear.ind2`) | main.gear | fbw-rust | ecam, lights, source |
| A/SKID & N/W STRG (`askid`) | main.gear | fbw-rust | ecam |
| ACCU PRESS (`brk.accu`) | main.gear | fbw-rust | ecam |
| BRAKES L (`brk.left`) | main.gear | fbw-rust | ecam |
| BRAKES R (`brk.right`) | main.gear | fbw-rust | ecam |
| CAPT QNH (`efis.qnh1`) | glare.efis.l | aux-sourced | controlPower, ecam, interlocks |
| CAPT FD (`efis.fd1`) | glare.efis.l | stored-only | controlPower, ecam, lights, source, systemEffects |
| CAPT LS (`efis.ls1`) | glare.efis.l | stored-only | controlPower, ecam, lights, source, systemEffects |
| CSTR (`efis.cstr1`) | glare.efis.l | stored-only | controlPower, ecam, lights, source, systemEffects |
| WPT (`efis.wpt1`) | glare.efis.l | stored-only | controlPower, ecam, lights, source, systemEffects |
| VOR.D (`efis.vord1`) | glare.efis.l | stored-only | controlPower, ecam, lights, source, systemEffects |
| NDB (`efis.ndb1`) | glare.efis.l | stored-only | controlPower, ecam, lights, source, systemEffects |
| ARPT (`efis.arpt1`) | glare.efis.l | stored-only | controlPower, ecam, lights, source, systemEffects |
| CAPT ND MODE (`efis.ndmode1`) | glare.efis.l | fbw-rust | ecam |
| CAPT ND RANGE (`efis.range1`) | glare.efis.l | fbw-rust | ecam |
| ADF/VOR 1 (`efis.navaid1_1`) | glare.efis.l | stored-only | controlPower, ecam, source, systemEffects |
| ADF/VOR 2 (`efis.navaid2_1`) | glare.efis.l | stored-only | controlPower, ecam, source, systemEffects |
| SPD/MACH (`fcu.spdmach`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| LOC (`fcu.loc`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| SPD (`fcu.spd`) | glare.fcu | stored-only | controlPower, ecam, interlocks, systemEffects |
| HDG/TRK (`fcu.hdg`) | glare.fcu | stored-only | controlPower, ecam, interlocks, systemEffects |
| HDG-V/S / TRK-FPA (`fcu.trkfpa`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| AP 1 (`fcu.ap1`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| AP 2 (`fcu.ap2`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| A/THR (`fcu.athr`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| ALT (`fcu.alt`) | glare.fcu | stored-only | controlPower, ecam, interlocks, systemEffects |
| ALT 100/1000 (`fcu.altinc`) | glare.fcu | stored-only | controlPower, ecam, source, systemEffects |
| METRIC ALT (`fcu.metric`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| EXPED (`fcu.exped`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| V/S/FPA (`fcu.vs`) | glare.fcu | stored-only | controlPower, ecam, interlocks, systemEffects |
| APPR (`fcu.appr`) | glare.fcu | stored-only | controlPower, ecam, interlocks, lights, systemEffects |
| F/O QNH (`efis.qnh2`) | glare.efis.r | aux-sourced | controlPower, ecam, interlocks |
| F/O FD (`efis.fd2`) | glare.efis.r | stored-only | controlPower, ecam, lights, source, systemEffects |
| F/O LS (`efis.ls2`) | glare.efis.r | stored-only | controlPower, ecam, lights, source, systemEffects |
| CSTR (`efis.cstr2`) | glare.efis.r | stored-only | controlPower, ecam, lights, source, systemEffects |
| WPT (`efis.wpt2`) | glare.efis.r | stored-only | controlPower, ecam, lights, source, systemEffects |
| VOR.D (`efis.vord2`) | glare.efis.r | stored-only | controlPower, ecam, lights, source, systemEffects |
| NDB (`efis.ndb2`) | glare.efis.r | stored-only | controlPower, ecam, lights, source, systemEffects |
| ARPT (`efis.arpt2`) | glare.efis.r | stored-only | controlPower, ecam, lights, source, systemEffects |
| F/O ND MODE (`efis.ndmode2`) | glare.efis.r | fbw-rust | ecam |
| F/O ND RANGE (`efis.range2`) | glare.efis.r | fbw-rust | ecam |
| ADF/VOR 1 (`efis.navaid1_2`) | glare.efis.r | stored-only | controlPower, ecam, source, systemEffects |
| ADF/VOR 2 (`efis.navaid2_2`) | glare.efis.r | stored-only | controlPower, ecam, source, systemEffects |
| RMP 1 ACTIVE (`rmp1.active`) | ped.rmp1 | stored-only | controlPower, ecam, lightPower, source, systemEffects |
| RMP 1 STBY/CRS (`rmp1.standby`) | ped.rmp1 | stored-only | controlPower, ecam, positions, source, systemEffects |
| XFER (`rmp1.xfer`) | ped.rmp1 | stored-only | controlPower, ecam, source, systemEffects |
| VHF1 (`rmp1.vhf1`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF2 (`rmp1.vhf2`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF3 (`rmp1.vhf3`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| HF1 (`rmp1.hf1`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| HF2 (`rmp1.hf2`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| AM (`rmp1.am`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| NAV (`rmp1.nav`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VOR (`rmp1.vor`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| ILS (`rmp1.ils`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| MLS (`rmp1.mls`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| ADF (`rmp1.adf`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| BFO (`rmp1.bfo`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| ON/OFF (`rmp1.onoff`) | ped.rmp1 | stored-only | controlPower, ecam, source, systemEffects |
| SEL (`rmp1.sel`) | ped.rmp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| RMP 2 ACTIVE (`rmp2.active`) | ped.rmp2 | stored-only | controlPower, ecam, lightPower, source, systemEffects |
| RMP 2 STBY/CRS (`rmp2.standby`) | ped.rmp2 | stored-only | controlPower, ecam, positions, source, systemEffects |
| XFER (`rmp2.xfer`) | ped.rmp2 | stored-only | controlPower, ecam, source, systemEffects |
| VHF1 (`rmp2.vhf1`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF2 (`rmp2.vhf2`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF3 (`rmp2.vhf3`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| HF1 (`rmp2.hf1`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| HF2 (`rmp2.hf2`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| AM (`rmp2.am`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| NAV (`rmp2.nav`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VOR (`rmp2.vor`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| ILS (`rmp2.ils`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| MLS (`rmp2.mls`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| ADF (`rmp2.adf`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| BFO (`rmp2.bfo`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| ON/OFF (`rmp2.onoff`) | ped.rmp2 | stored-only | controlPower, ecam, source, systemEffects |
| SEL (`rmp2.sel`) | ped.rmp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF1 (`acp1.txvhf1`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF2 (`acp1.txvhf2`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF3 (`acp1.txvhf3`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| HF1 (`acp1.txhf1`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| HF2 (`acp1.txhf2`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| INT (`acp1.txint`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| CAB (`acp1.txcab`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| PA (`acp1.txpa`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| INT/RAD (`acp1.intrad`) | ped.acp1 | stored-only | controlPower, ecam, source, systemEffects |
| VOICE (`acp1.voice`) | ped.acp1 | stored-only | controlPower, ecam, lights, source, systemEffects |
| RESET (`acp1.reset`) | ped.acp1 | stored-only | controlPower, ecam, source, systemEffects |
| VHF1 (`acp2.txvhf1`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF2 (`acp2.txvhf2`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| VHF3 (`acp2.txvhf3`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| HF1 (`acp2.txhf1`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| HF2 (`acp2.txhf2`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| INT (`acp2.txint`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| CAB (`acp2.txcab`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| PA (`acp2.txpa`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| INT/RAD (`acp2.intrad`) | ped.acp2 | stored-only | controlPower, ecam, source, systemEffects |
| VOICE (`acp2.voice`) | ped.acp2 | stored-only | controlPower, ecam, lights, source, systemEffects |
| RESET (`acp2.reset`) | ped.acp2 | stored-only | controlPower, ecam, source, systemEffects |
| XPDR CODE (`atc.code`) | ped.atc | stored-only | controlPower, ecam, positions, source, systemEffects |
| XPDR (`atc.mode`) | ped.atc | stored-only | controlPower, ecam, source, systemEffects |
| ALT RPTG (`atc.altrptg`) | ped.atc | stored-only | controlPower, ecam, source, systemEffects |
| ATC SYS (`atc.sys`) | ped.atc | stored-only | controlPower, ecam, source, systemEffects |
| IDENT (`atc.ident`) | ped.atc | stored-only | controlPower, ecam, source, systemEffects |
| TCAS (`tcas.mode`) | ped.atc | stored-only | controlPower, source, systemEffects |
| TRAFFIC (`tcas.traffic`) | ped.atc | stored-only | controlPower, ecam, source, systemEffects |
| WX SYS (`wxr.sys`) | ped.wxr | stored-only | controlPower, ecam, source, systemEffects |
| PWS (`wxr.pws`) | ped.wxr | stored-only | controlPower, source, systemEffects |
| MODE (`wxr.mode`) | ped.wxr | stored-only | controlPower, ecam, source, systemEffects |
| GAIN (`wxr.gain`) | ped.wxr | stored-only | controlPower, ecam, source, systemEffects |
| TILT (`wxr.tilt`) | ped.wxr | stored-only | controlPower, ecam, source, systemEffects |
| MULTISCAN (`wxr.multiscan`) | ped.wxr | stored-only | controlPower, ecam, source, systemEffects |
| PITCH TRIM (`trim.pitch`) | ped.trim | fbw-rust | ecam, positions, systemEffects |
| RUD TRIM (`trim.rudder`) | ped.trim | fbw-rust | ecam, positions, systemEffects |
| COCKPIT DOOR (`door.switch`) | ped.trim | stored-only | controlPower, ecam, source, systemEffects |
| ATT HDG (`sw.atthdg`) | ped.trim | stored-only | controlPower, source, systemEffects |
| AIR DATA (`sw.airdata`) | ped.trim | stored-only | controlPower, ecam, source, systemEffects |
| EIS DMC (`sw.eisdmc`) | ped.trim | stored-only | controlPower, ecam, source, systemEffects |
| ECAM/ND XFR (`sw.ecamndxfr`) | ped.trim | stored-only | controlPower, ecam, source, systemEffects |
| PED FLOOD (`lt.flood`) | ped.trim | stored-only | controlPower, ecam, source, systemEffects |
| PED INTEG LT (`lt.integ`) | ped.trim | stored-only | controlPower, ecam, source, systemEffects |
| DFDR EVENT (`dfdr.event`) | ped.trim | stored-only | controlPower, ecam, source, systemEffects |
| PRINTER FEED (`printer.feed`) | ped.trim | stored-only | controlPower, ecam, source, systemEffects |
| GRAVITY GEAR EXTN (`gravgear`) | ped.trim | fbw-rust | ecam |
| ESS TR (`cb.esstr`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| STAT INV (`cb.statinv`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| AC ESS SHED (`cb.acessshed`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| DC ESS SHED (`cb.dcessshed`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| TR 1 (`cb.tr1`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| TR 2 (`cb.tr2`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| RA 1 (`cb.ra1`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| RA 2 (`cb.ra2`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| EGPWS (`cb.egpwc`) | aft.cb | aux-unverified | controlPower, ecam, lightPower, lights, positions, source, systemEffects |
| BLUE PUMP OVRD (`maint.bluepumpovrd`) | aft.maint | fbw-rust | ecam, lightPower, lights |
| LEAK MEAS G (`maint.leakg`) | aft.maint | fbw-rust | ecam, lightPower, lights |
| LEAK MEAS B (`maint.leakb`) | aft.maint | fbw-rust | ecam, lightPower, lights |
| LEAK MEAS Y (`maint.leaky`) | aft.maint | fbw-rust | ecam, lightPower, lights |
| APU AUTO EXTING TEST (`maint.apuauto`) | aft.maint | stored-only | controlPower, ecam, source, systemEffects |
| APU AUTO EXTING RESET (`maint.apureset`) | aft.maint | stored-only | controlPower, ecam, source, systemEffects |
| ENG 1 FADEC GND PWR (`maint.fadec1`) | aft.maint | stored-only | controlPower, ecam, source, systemEffects |
| ENG 2 FADEC GND PWR (`maint.fadec2`) | aft.maint | stored-only | controlPower, ecam, source, systemEffects |
| SVCE INT OVRD (`maint.svceint`) | aft.maint | stored-only | controlPower, ecam, source, systemEffects |
| AVIONICS COMPT LT (`maint.avncomp`) | aft.maint | stored-only | controlPower, ecam, source, systemEffects |
| OXY TMR RESET (`maint.oxytmr`) | aft.maint | stored-only | controlPower, ecam, source, systemEffects |
| COCKPIT DOOR CONT (`aft.doorpwr`) | aft.misc | stored-only | controlPower, ecam, source, systemEffects |
| ELT (`aft.elt`) | aft.misc | stored-only | controlPower, ecam, source, systemEffects |
| FMS LOAD (`aft.fmsload`) | aft.misc | stored-only | controlPower, ecam, source, systemEffects |
| READING LT JUMP SEAT (`aft.readcapt`) | aft.misc | stored-only | controlPower, ecam, source, systemEffects |

<!-- END GENERATED CONTROLS -->
