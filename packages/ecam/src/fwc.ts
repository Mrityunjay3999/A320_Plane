// SPDX-License-Identifier: GPL-3.0-only
// Flight Warning Computer: memo logic ported from FlyByWire PseudoFWC.ts
// (fbw-a32nx/src/systems/systems-host/systems/FWC/PseudoFWC.ts @ a8682e49, GPL-3.0).
// Each memo cites the FBW line of its definition. Inputs read from the sim.
import type { FwsOutput } from './phases';
const FWC = 'fbw-a32nx/src/systems/systems-host/systems/FWC/PseudoFWC.ts';

export type Get = (name: string) => number;

export interface MemoLine { key: string; code: string; side: 'LEFT' | 'RIGHT'; source: string; status: 'verified' | 'unverified'; note?: string }

/** Decode FBW ARINC 429 words: value or null when SSM is not normal operation. */
const dv = new DataView(new ArrayBuffer(4));
export function arinc(raw: number): { value: number; ssm: number } {
  const lo = raw % 2 ** 32;
  dv.setUint32(0, lo);
  return { value: dv.getFloat32(0), ssm: Math.floor(raw / 2 ** 32) };
}

export interface FwcState {
  flightPhase: number;
  engineRunning: boolean;
  alignTimeMin: number;
  irInAlign: boolean;
  irsInAlignMemo1: boolean;
  irsInAlignMemo2: boolean;
  powered: boolean;
}

/**
 * Simplified FWC flight phase (ground part only until Phase 7):
 * 1 = electrical power, engines stopped; 2 = first engine started.
 * FBW computes this in FwsLegacyFlightPhases.ts from many inputs. UNVERIFIED simplification.
 */
export function computeState(get: Get, fws?: FwsOutput): FwcState {
  // FBW: engine running = FADEC state ON (EngineControlA32NX.cpp states)
  const engineRunning = get('ENGINE_STATE:1') === 1 || get('ENGINE_STATE:2') === 1;
  // Ported FWC flight phase when the stateful FWS runs (phases.ts); legacy ground-only fallback otherwise.
  const flightPhase = fws ? fws.phase : engineRunning ? 2 : 1;
  // FBW: alignTime = minutes remaining encoded in the IR discrete word (PseudoFWC.ts ~3049).
  // Trainer: derived from ADIRS_REMAINING_IR_ALIGNMENT_TIME (seconds) written by FBW Rust ADIRS.
  const remaining = get('ADIRS_REMAINING_IR_ALIGNMENT_TIME');
  const alignTimeMin = remaining > 0 ? Math.min(7, Math.ceil(remaining / 60)) : 0;
  const irInAlign = [1, 2, 3].some((n) => get(`OVHD_ADIRS_IR_${n}_MODE_SELECTOR_KNOB`) === 1) && remaining > 0;
  return {
    flightPhase, engineRunning, alignTimeMin, irInAlign,
    // PseudoFWC.ts ~3073: memo 1 when alignTime >= 4, memo 2 when 1..3 (phases 1-2)
    irsInAlignMemo1: irInAlign && (flightPhase === 1 || flightPhase === 2) && alignTimeMin >= 4,
    irsInAlignMemo2: irInAlign && (flightPhase === 1 || flightPhase === 2) && alignTimeMin >= 1 && alignTimeMin <= 3,
    // FWC 1 is supplied by AC ESS in the aircraft; trainer gates memos on the E/WD supply.
    powered: get('ELEC_AC_ESS_BUS_IS_POWERED') > 0.5,
  };
}

const IR1_CODES: Record<number, string> = { 7: '000003001', 6: '000003004', 5: '000003007', 4: '000003010' };

export function computeMemos(get: Get, s = computeState(get), fws?: FwsOutput): MemoLine[] {
  const out: MemoLine[] = [];
  const add = (key: string, code: string, side: 'LEFT' | 'RIGHT', line: number, status: MemoLine['status'] = 'verified', note?: string) =>
    out.push({ key, code, side, source: `${FWC}:${line}`, status, note });

  const spoilersArmed = get('SPOILERS_HANDLE_POSITION') < -0.05;
  const belts = get('CABIN SEATBELTS ALERT SWITCH') > 0.5;
  // FBW L:A32NX_NO_SMOKING_MEMO comes from model XML; trainer: switch ON or AUTO. UNVERIFIED.
  const noSmoking = get('XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION') <= 1;
  const cabinReady = get('CABIN_READY') > 0.5;
  const flaps = get('FLAPS_HANDLE_INDEX');
  // T.O MEMO (PseudoFWC 7052): one line per item, code index from whichCodeToReturn
  if (fws?.toMemo) {
    const idx = [get('AUTOBRAKES_ARMED_MODE') === 3 ? 1 : 0, noSmoking && belts ? 3 : 2, cabinReady ? 5 : 4, spoilersArmed ? 7 : 6, flaps >= 1 && flaps <= 3 ? 9 : 8, fws.toConfigNormal ? 11 : 10];
    for (const i of idx) add('0000010', `0000010${String(i + 1).padStart(2, '0')}`, 'LEFT', 7052);
  }
  // LDG MEMO (PseudoFWC 7084). GPWS FLAP 3 pb selects the CONF 3 lines.
  if (fws?.ldgMemo) {
    const gearDn = ['LEFT', 'RIGHT', 'NOSE'].every((g) => get(`LGCIU_1_${g}_GEAR_DOWNLOCKED`) > 0.5);
    const f3 = get('GPWS_FLAPS3') > 0.5;
    const idx = [gearDn ? 1 : 0, belts ? 3 : 2, cabinReady ? 5 : 4, spoilersArmed ? 7 : 6, !f3 ? (flaps === 4 ? 9 : 8) : flaps === 3 ? 11 : 10];
    for (const i of idx) add('0000020', `0000020${String(i + 1).padStart(2, '0')}`, 'LEFT', 7084);
  }
  // Left memos below carry memoInhibit = T.O or LDG memo shown (PseudoFWC 7139-7335)
  const memoInhibit = !!fws && (fws.toMemo || fws.ldgMemo);
  if (fws?.toInhibit) add('0000140', '000014001', 'RIGHT', 7341);
  if (fws?.ldgInhibit) add('0000150', '000015001', 'RIGHT', 7350);

  // ---- LEFT memos ----
  if (s.irsInAlignMemo1 && !memoInhibit) {
    // greenSteady when no engine running; amberSteady with an engine running (codes +2)
    const base = IR1_CODES[s.alignTimeMin];
    if (base) add('0000030', s.engineRunning ? String(+base + 2).padStart(9, '0') : base, 'LEFT', 7143);
  }
  if (s.irsInAlignMemo2 && !memoInhibit) {
    const t = s.alignTimeMin;
    const code = t === 3 ? '000003101' : t === 2 ? '000003104' : '000003107';
    add('0000031', s.engineRunning ? String(+code + 2).padStart(9, '0') : code, 'LEFT', 7185, 'unverified', 'IR IN ALIGN 1-3 MN code selection follows the >= 4 MN pattern');
  }
  // GND SPLRS ARMED (PseudoFWC 0000055): spoilers armed = speed brake lever in ARM (trainer handle value -0.1)
  if (spoilersArmed && !memoInhibit) add('0000055', '000005501', 'LEFT', 7260);
  if (belts && !memoInhibit) add('0000080', '000008001', 'LEFT', 7269);
  // FBW reads L:A32NX_NO_SMOKING_MEMO (set by model XML). Trainer: switch ON (0). UNVERIFIED for AUTO.
  if (get('XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION') === 0 && !memoInhibit) add('0000090', '000009001', 'LEFT', 7278, 'unverified', 'NO_SMOKING_MEMO derived from switch ON; AUTO with gear down not modelled');

  // ---- RIGHT memos ----
  if (get('TURB ENG IGNITION SWITCH EX1:1') === 2) add('0000070', '000007001', 'RIGHT', 7450);
  if (get('HYD_PTU_ON_ECAM_MEMO') > 0.5) add('0000160', '000016001', 'RIGHT', 7423);
  if (get('RAT_STOW_POSITION') > 0.1) add('0000210', '000021001', 'RIGHT', 7432, 'unverified', 'RAT OUT from RAT stow position');
  if (get('ELEC_EMER_GEN_POTENTIAL') > 100) add('0000310', '000031001', 'RIGHT', 7441, 'unverified', 'EMER GEN from emergency generator potential');
  const eng1AI = get('BUTTON_OVHD_ANTI_ICE_ENG_1_POSITION') > 0.5;
  const eng2AI = get('BUTTON_OVHD_ANTI_ICE_ENG_2_POSITION') > 0.5;
  if (eng1AI || eng2AI) add('0000260', '000026001', 'RIGHT', 7512, 'unverified', 'FBW reads MSFS ENG ANTI ICE:n; trainer reads the pb position');
  if (get('PNEU_WING_ANTI_ICE_SYSTEM_SELECTED') > 0.5) add('0000270', '000027001', 'RIGHT', 7525);
  const apuAvail = get('OVHD_APU_START_PB_IS_AVAILABLE') > 0.5;
  const apuBleed = get('APU_BLEED_AIR_VALVE_OPEN') > 0.5;
  if (apuAvail && !apuBleed) add('0000170', '000017001', 'RIGHT', 7547);
  if (apuAvail && apuBleed) add('0000180', '000018001', 'RIGHT', 7560);
  // FBW: landing light animation >= 30 %. Trainer: switch not in RETRACT (no light animation). UNVERIFIED timing.
  const ldg = (v: number) => get(v === 2 ? 'LIGHTING_LANDING_2' : 'LIGHTING_LANDING_3') < 2;
  if (ldg(2) || ldg(3)) add('0000190', '000019001', 'RIGHT', 7573, 'unverified', 'Extended as soon as the switch leaves RETRACT');
  if (get('BRAKE_FAN_BTN_PRESSED') > 0.5) add('0000220', '000022001', 'RIGHT', 7587);
  // PARK BRK (PseudoFWC 0000200): parking brake set, flight phases 1, 2, 9, 10 (trainer: lever position, phases 1-2)
  if (get('PARK_BRAKE_LEVER_POS') > 0.5 && [1, 2, 9, 10].includes(s.flightPhase)) add('0000200', '000020001', 'RIGHT', 7395);
  return s.powered ? out : [];
}
