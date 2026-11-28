// SPDX-License-Identifier: GPL-3.0-only
// FWC flight phases, T.O / LDG memo, T.O / LDG INHIBIT and T.O CONFIG logic, ported from FlyByWire
// (GPL-3.0) at a8682e49:
//   fbw-a32nx/src/systems/systems-host/systems/FWC/FwsLegacyFlightPhases.ts (whole file)
//   fbw-a32nx/src/systems/systems-host/systems/FWC/PseudoFWC.ts (lines cited per block)
//   fbw-common/src/systems/instruments/src/NXLogic.ts (logic nodes)
// Inputs FBW reads from MSFS or from computers not compiled here are replaced by the trainer
// equivalents listed in INPUTS (see docs/UNVERIFIED.md).
import { arinc, type Get } from './fwc';

const PHASES_SRC = 'fbw-a32nx/src/systems/systems-host/systems/FWC/FwsLegacyFlightPhases.ts';

// ------------------------------------------------------------------ NXLogic nodes (deltaTime in ms, as in FBW)
export class MonostableNode {
  private timer = 0;
  private prev: boolean | null = null;
  private out = false;
  constructor(private t: number, private rising = true, private retrig = false) {}
  write(v: boolean, dtMs: number) {
    if (this.prev === null) this.prev = v; // FWC_SKIP_STARTUP behaviour
    if (this.timer > 0) this.timer = Math.max(this.timer - dtMs / 1000, 0);
    if ((this.retrig || this.timer === 0) && ((this.rising && v && !this.prev) || (!this.rising && !v && this.prev))) this.timer = this.t;
    this.prev = v;
    this.out = this.timer > 0;
    return this.out;
  }
  read() { return this.out; }
}

export class ConfirmNode {
  private timer = 0;
  private prevIn: boolean | null = null;
  private prevOut: boolean | null = null;
  constructor(private t: number, private rising = true) {}
  write(v: boolean, dtMs: number): boolean {
    if (this.prevIn === null) { this.prevIn = v; this.prevOut = v; }
    if (this.rising) {
      if (!v) this.timer = 0;
      else if (this.timer > 0) { this.timer = Math.max(this.timer - dtMs / 1000, 0); this.prevIn = v; this.prevOut = !v; return !v; }
      else if (!this.prevIn && v) { this.timer = this.t; this.prevIn = v; this.prevOut = !v; return !v; }
    } else if (v) this.timer = 0;
    else if (this.timer > 0) { this.timer = Math.max(this.timer - dtMs / 1000, 0); this.prevIn = v; this.prevOut = !v; return !v; }
    else if (this.prevIn && !v) { this.timer = this.t; this.prevIn = v; this.prevOut = !v; return !v; }
    this.prevIn = v; this.prevOut = v;
    return v;
  }
  read() { return this.prevOut ?? false; }
}

export class MemoryNode {
  value = false;
  constructor(private setStar = true) {}
  write(set: boolean, reset: boolean) {
    if (set && reset) this.value = this.setStar;
    else if (set && !this.value) this.value = true;
    else if (reset && this.value) this.value = false;
    return this.value;
  }
  read() { return this.value; }
}

/** Trainer stand-ins for the FBW inputs (name in FBW → trainer variable). */
export const INPUTS = {
  radioHeight: 'TRAINER_RADIO_HEIGHT', // FBW: A32NX_RA_1/2_RADIO_ALTITUDE (ARINC); RA not compiled. Written by the flight profile.
  n1: 'ENGINE_N1', // FBW: MSFS ENG N1 RPM:n; trainer FADEC port output
  onGround: 'SIM ON GROUND', // FBW: Simplane.getIsGrounded()
  flexTemp: 'AIRLINER_TO_FLEX_TEMP', // set from MCDU PERF TAKE OFF FLEX TO TEMP
  pitchTrim: 'THS_1_COMMANDED_POSITION', // FBW: FCDC elevator trim position word (FCDC not compiled)
  rudderTrim: 'RUDDER_TRIM_1_COMMANDED_POSITION', // FBW: FAC rudder trim position word (FAC not compiled)
  speedBrake: 'SPOILERS_HANDLE_POSITION', // FBW: FCDC discrete word 4 bit 28 (speed brake not retracted)
} as const;

// ------------------------------------------------------------------ flight phases (FwsLegacyFlightPhases.ts)
export class FlightPhases {
  phase: number | null = null;
  /** Take-off power signal (eng1Or2TOPower), exposed for other FWC logic. */
  toPower = false;
  private gndMemo = new ConfirmNode(1);
  private eng1OrTwoRunningConf = new ConfirmNode(30);
  private speedAbove80KtsMemo = new MemoryNode(true);
  private mctMemo = new ConfirmNode(60, false);
  private firePBOutConf = new ConfirmNode(0.2);
  private firePBOutMemo = new MonostableNode(2);
  private firePBClear10 = new MemoryNode(false);
  private phase110Memo = new MonostableNode(300);
  private phase8GroundMemo = new MonostableNode(2);
  private ac80KtsMemo = new MonostableNode(2);
  private prevPhase9InvertMemo = new MonostableNode(3, false);
  private eng1Or2TOPowerInvertMemo = new MonostableNode(1, false);
  private phase9Nvm = new MemoryNode(true);
  private prevPhase9 = false;
  private groundImmediateMemo = new MonostableNode(2);
  private phase5Memo = new MonostableNode(120);
  private phase67Memo = new MonostableNode(180);

  update(get: Get, dtMs: number): number {
    const rh = get(INPUTS.radioHeight);
    const hFail = false; // RA failure not modelled
    const eng1N1 = get(`${INPUTS.n1}:1`), eng2N1 = get(`${INPUTS.n1}:2`);
    const oneEngRunning = eng1N1 > 15 || eng2N1 > 15;
    const eng1Or2Running = this.eng1OrTwoRunningConf.write(oneEngRunning, dtMs);
    const engOneAndTwoNotRunning = !eng1Or2Running;
    const adcTestInhib = false;

    const groundImmediate = get(INPUTS.onGround) > 0.5;
    const ground = this.gndMemo.write(groundImmediate, dtMs);
    const ias = get('AIRSPEED INDICATED');
    const acSpeedAbove80kts = this.speedAbove80KtsMemo.write(ias > 83, ias < 77);
    const hAbv1500 = rh > 1500;
    const hAbv800 = rh > 800;

    const eng1TLA = get('AUTOTHRUST_TLA:1'), eng2TLA = get('AUTOTHRUST_TLA:2');
    const eng1TLAFTO = get(INPUTS.flexTemp) !== 0;
    const eng1MCT = eng1TLA > 33.3 && eng1TLA < 36.7, eng2MCT = eng2TLA > 33.3 && eng2TLA < 36.7;
    const eng1TLAFullPwr = eng1TLA > 43.3, eng2TLAFullPwr = eng2TLA > 43.3;
    const eng1OrEng2SupMCT = !(eng1TLA < 36.7) || !(eng2TLA < 36.7);
    const eng1AndEng2MCL = eng1TLA > 22.9 && eng2TLA > 22.9;
    const sig = (eng1TLAFTO && eng1MCT) || (eng1TLAFTO && eng2MCT) || eng1OrEng2SupMCT || eng1TLAFullPwr || eng2TLAFullPwr;
    const eng1Or2TOPower = sig || (this.mctMemo.write(sig, dtMs) && !hAbv1500 && eng1AndEng2MCL);
    this.toPower = eng1Or2TOPower;

    const eng1FirePbOut = get('FIRE_BUTTON_ENG1') > 0.5;
    const eng1FirePbMemo = this.firePBOutMemo.write(this.firePBOutConf.write(eng1FirePbOut, dtMs), dtMs);
    const resetFirePbClear10 = eng1FirePbMemo && ground;

    const phase8 = (this.phase8GroundMemo.write(groundImmediate, dtMs) || groundImmediate) && !eng1Or2TOPower && acSpeedAbove80kts;
    const phase34Cond = ground && eng1Or2TOPower;
    const phase3 = !acSpeedAbove80kts && eng1Or2Running && phase34Cond;
    const phase4 = acSpeedAbove80kts && phase34Cond;

    const setPhase9Nvm = phase3 || phase8;
    const resetPhase9Nvm =
      (!this.ac80KtsMemo.write(!acSpeedAbove80kts, dtMs) &&
        ((ground && this.prevPhase9InvertMemo.write(this.prevPhase9, dtMs)) || resetFirePbClear10 || (ground && this.eng1Or2TOPowerInvertMemo.write(eng1Or2TOPower, dtMs))) &&
        !this.prevPhase9) || adcTestInhib;
    const phase9Nvm = this.phase9Nvm.write(setPhase9Nvm, resetPhase9Nvm);
    const phase29Cond = ground && !eng1Or2TOPower && !acSpeedAbove80kts;
    const phase9 = oneEngRunning && phase9Nvm && phase29Cond;
    const phase2 = phase29Cond && !phase9Nvm && eng1Or2Running;

    const phase110MemoA = this.firePBClear10.write(phase9, resetFirePbClear10);
    const phase110Cond = !phase9 && engOneAndTwoNotRunning && groundImmediate;
    const phase110Memo = this.phase110Memo.write(phase110MemoA && phase110Cond, dtMs);
    const phase1 = phase110Cond && !phase110Memo;
    const phase10 = phase110Cond && phase110Memo;
    this.prevPhase9 = phase9;

    const ground2sMemorized = this.groundImmediateMemo.write(groundImmediate, dtMs) || groundImmediate;
    const phase5Cond = !hAbv1500 && eng1Or2TOPower && !hFail && !ground2sMemorized;
    const phase5 = this.phase5Memo.write(phase5Cond, dtMs) && phase5Cond;
    const phase67Cond = !ground2sMemorized && !hFail && !eng1Or2TOPower && !hAbv1500 && !hAbv800;
    const phase67Memo = this.phase67Memo.write(phase67Cond, dtMs) && phase67Cond;
    const phase6 = !phase5 && !ground2sMemorized && !phase67Memo;
    const phase7 = phase67Memo && !phase8;

    const phases = [phase1, phase2, phase3, phase4, phase5, phase6, phase7, phase8, phase9, phase10];
    const active = phases.map((x, i) => (x ? i + 1 : 0)).filter((x) => x > 0);
    if (this.phase === null && active.length) this.phase = active[0];
    else if (active.length === 1) this.phase = active[0];
    else if (active.length > 1 && (this.phase === null || !active.includes(this.phase))) this.phase = active[0];
    return this.phase ?? 1;
  }
}

// ------------------------------------------------------------------ memos and configuration logic (PseudoFWC.ts)
export interface FwsOutput {
  phase: number;
  toMemo: boolean;
  ldgMemo: boolean;
  toInhibit: boolean;
  ldgInhibit: boolean;
  toConfigNormal: boolean; // T.O CONFIG NORMAL shown in the T.O memo
  /** Virtual variables read by the CONFIG alerts (alerts.ts). */
  vars: Record<string, number>;
}

/**
 * Stateful FWS logic around the alert engine. Call `update` every tick (dt in seconds) and
 * `toConfigPressed` when the ECP T.O CONFIG key is pushed.
 */
export class Fws {
  phases = new FlightPhases();
  out: FwsOutput = { phase: 1, toMemo: false, ldgMemo: false, toInhibit: false, ldgInhibit: false, toConfigNormal: false, vars: {} };
  private toConfigKey = false;
  private cabinReady = false;
  // PseudoFWC 1547-1555
  private toMemoFlipFlop = new MemoryNode(false);
  private toMemoConf = new ConfirmNode(120, true);
  private ldgMemoConf1 = new ConfirmNode(1, true);
  private ldgMemoConf2 = new ConfirmNode(10, true);
  private ldgMemoFlipFlop1 = new MemoryNode(false);
  private ldgMemoFlipFlop2 = new MemoryNode(true);
  // PseudoFWC 1121-1123
  private ldgInhibitTimer = new ConfirmNode(3);
  private toInhibitTimer = new ConfirmNode(3);
  private eng1Or2RunningConf = new ConfirmNode(30);
  // T.O CONFIG test (PseudoFWC ~2368, 4579-4589)
  private toConfigHeldPulse = new MonostableNode(1.5);
  private toConfigHalfSecond = new MonostableNode(0.5);
  private toConfigNormalConf = new ConfirmNode(0.3, false);
  private toConfigTestMemory = new MemoryNode(false);
  // CONFIG warnings (PseudoFWC 3626-3770)
  private flapConfigSr = new MemoryNode(true);
  private slatConfigSr = new MemoryNode(true);
  private speedbrakesConfigSr = new MemoryNode(true);
  private pitchConfigSr = new MemoryNode(true);
  private rudderConfigSr = new MemoryNode(true);
  private parkBrkMemory = new MemoryNode(true);
  private phase3ParkBrkPulse = new MonostableNode(0.1);

  /** ECP T.O CONFIG key (momentary). */
  toConfigPressed() { this.toConfigKey = true; }
  reset() { Object.assign(this, new Fws()); }

  update(get: Get, dt: number): FwsOutput {
    const dtMs = dt * 1000;
    const phase = this.phases.update(get, dtMs);
    const rh = get(INPUTS.radioHeight);
    const onGround = get(INPUTS.onGround) > 0.5;
    const raInvalid = onGround ? false : false; // both RA valid while powered (no RA failure model)
    const engRunning = this.eng1Or2RunningConf.write(get('ENGINE_N1:1') > 15 || get('ENGINE_N1:2') > 15, dtMs);

    // CABIN READY (PseudoFWC 4533-4539): set by a CALLS pb push (cabin crew report), never reset here
    if (['PUSH_OVHD_CALLS_AFT', 'PUSH_OVHD_CALLS_ALL', 'PUSH_OVHD_CALLS_FWD'].some((n) => get(n) > 0.5)) this.cabinReady = true;

    // T.O CONFIG test pulse
    const toConfigTest = this.toConfigKey;
    this.toConfigKey = false;
    const heldPulse = this.toConfigHeldPulse.write(toConfigTest, dtMs) || toConfigTest;
    const halfSecond = this.toConfigHalfSecond.write(toConfigTest, dtMs) || toConfigTest;

    const p = (...ps: number[]) => ps.includes(phase);
    const phase129 = p(1, 2, 9), phase34 = p(3, 4);

    // ---- surfaces (PseudoFWC 3613-3643): SFCC actual position words
    const flaps = arinc(get('SFCC_1_FLAP_ACTUAL_POSITION_WORD'));
    const slats = arinc(get('SFCC_1_SLAT_ACTUAL_POSITION_WORD'));
    const flapsOk = flaps.ssm === 3, slatsOk = slats.ssm === 3;
    const flapsNotInToPos = (flapsOk && flaps.value > 179) || (flapsOk && flaps.value < 65);
    const slatsNotInToPos = (slatsOk && slats.value < 210.46) || (slatsOk && slats.value > 309.53);
    this.flapConfigSr.write(phase34 && flapsNotInToPos, !flapsNotInToPos || phase === 5);
    this.slatConfigSr.write(phase34 && slatsNotInToPos, !slatsNotInToPos || phase === 5);
    const flapsNotTo = phase129 && flapsNotInToPos, slatsNotTo = phase129 && slatsNotInToPos;
    const flapWarn = (heldPulse && flapsNotTo) || this.flapConfigSr.read();
    // FBW 3640 uses slatConfigSr for the FLAPS warning (looks like a typo); trainer uses flapConfigSr. UNVERIFIED.
    const slatWarn = (heldPulse && slatsNotTo) || this.slatConfigSr.read();

    const sbNotInTo = get(INPUTS.speedBrake) > 0.05;
    this.speedbrakesConfigSr.write(phase34 && sbNotInTo, !sbNotInTo || phase === 5);
    const sbNotTo = phase129 && sbNotInTo;
    const sbWarn = (heldPulse && sbNotTo) || this.speedbrakesConfigSr.read();

    const ths = get(INPUTS.pitchTrim);
    const pitchConfig = ths > 2.6 || ths < -3.9;
    const pitchNotTo = phase129 && pitchConfig;
    this.pitchConfigSr.write(phase34 && pitchConfig, phase === 5 || !pitchConfig);
    const pitchWarn = (pitchConfig && heldPulse && phase129) || this.pitchConfigSr.read();

    const rudderConfig = Math.abs(get(INPUTS.rudderTrim)) > 3.6;
    const rudderNotTo = phase129 && rudderConfig;
    this.rudderConfigSr.write(phase34 && rudderConfig, phase === 5 || !rudderConfig);
    const rudderWarn = (heldPulse && phase129 && rudderConfig) || this.rudderConfigSr.read();

    const parkBrk = get('PARK_BRAKE_LEVER_POS') > 0.5;
    const phase3ParkBrakeOn = phase === 3 && parkBrk;
    this.parkBrkMemory.write(phase3ParkBrakeOn, !parkBrk || phase === 5);
    const parkWarn = !this.phase3ParkBrkPulse.write(phase3ParkBrakeOn, dtMs) && this.parkBrkMemory.read();

    // ---- T.O CONFIG NORMAL (PseudoFWC 4552-4589): system status subset available in the trainer
    const systemStatus =
      get('ELEC_AC_1_BUS_IS_POWERED') > 0.5 && get('ELEC_AC_2_BUS_IS_POWERED') > 0.5 &&
      get('HYD_GREEN_SYSTEM_1_SECTION_PRESSURE_SWITCH') > 0.5 && get('HYD_YELLOW_SYSTEM_1_SECTION_PRESSURE_SWITCH') > 0.5 && get('HYD_BLUE_SYSTEM_1_SECTION_PRESSURE_SWITCH') > 0.5 &&
      get('OVHD_HYD_ENG_1_PUMP_PB_IS_AUTO') > 0.5 && get('OVHD_HYD_ENG_2_PUMP_PB_IS_AUTO') > 0.5;
    const surfacesNotTo = flapsNotInToPos || slatsNotInToPos || sbNotTo || rudderNotTo || pitchNotTo;
    const toConfigSystemStatusNormal = systemStatus && !surfacesNotTo && !parkBrk;
    const toConfigNormal = this.toConfigNormalConf.write(toConfigSystemStatusNormal, dtMs);
    this.toConfigTestMemory.write(halfSecond && (phase === 2 || phase === 9), phase === 6 || !toConfigNormal);
    const toConfigMemoNormal = this.toConfigTestMemory.read() && toConfigNormal;

    // ---- T.O / LDG memo (PseudoFWC 2995-3022)
    this.toMemoFlipFlop.write((phase === 2 || phase === 9) && toConfigTest, phase === 1 || phase === 3 || phase === 6 || phase === 10);
    this.toMemoConf.write(engRunning, dtMs);
    const toMemo = this.toMemoFlipFlop.read() || (this.toMemoConf.read() && phase === 2);
    const rhv = onGround ? 0 : rh;
    const bothAbove2200 = rhv > 2200;
    this.ldgMemoConf1.write(!raInvalid && bothAbove2200, dtMs);
    this.ldgMemoConf2.write(false, dtMs); // both RA invalid + gear down: no RA failure model
    this.ldgMemoFlipFlop1.write(this.ldgMemoConf1.read(), !p(6, 7, 8));
    this.ldgMemoFlipFlop2.write(rhv < 2000, bothAbove2200);
    const ldgMemo = (this.ldgMemoFlipFlop1.read() && this.ldgMemoFlipFlop2.read() && phase === 6) || this.ldgMemoConf2.read() || phase === 7 || phase === 8;

    // ---- T.O / LDG INHIBIT (PseudoFWC 2377-2382); RCL override not modelled
    const toInhibit = this.toInhibitTimer.write(p(3, 4, 5), dtMs);
    const ldgInhibit = this.ldgInhibitTimer.write(p(7, 8), dtMs);

    this.out = {
      phase, toMemo, ldgMemo, toInhibit, ldgInhibit, toConfigNormal: toConfigMemoNormal,
      vars: {
        FWS_FLIGHT_PHASE: phase,
        FWS_CONFIG_FLAPS: +flapWarn, FWS_CONFIG_SLATS: +slatWarn, FWS_CONFIG_SPD_BRK: +sbWarn,
        FWS_TO_CONFIG_TEST: +heldPulse, FWS_TO_POWER: +this.phases.toPower,
        FWS_CONFIG_PITCH_TRIM: +pitchWarn, FWS_CONFIG_RUD_TRIM: +rudderWarn, FWS_CONFIG_PARK_BRK: +parkWarn,
        FWS_TO_MEMO: +toMemo, FWS_LDG_MEMO: +ldgMemo, CABIN_READY: +this.cabinReady,
      },
    };
    return this.out;
  }

  /** A `get` that also answers the FWS virtual variables. */
  withVars(get: Get): Get {
    const v = this.out.vars;
    return (n) => (n in v ? v[n] : get(n));
  }
}

export const PHASE_SOURCE = PHASES_SRC;
