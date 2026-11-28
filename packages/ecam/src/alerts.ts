// SPDX-License-Identifier: GPL-3.0-only
// Warning/caution logic for the trainer's FWC.
//
// For alerts that FlyByWire defines in PseudoFWC.ts the trainer keeps FBW's level,
// flight-phase inhibits, SD page and message codes (text from data/ecam-messages.json)
// and cites the FBW line. FBW computes activation from SDAC words and memory nodes that
// the trainer does not have, so activation and line completion are derived from the
// simulated system state instead: those parts are marked `activation: 'simplified'`.
// Alerts FBW does not have are trainer-authored (`status: 'unverified'`).
import { arinc, type Get } from './fwc';

const FWC = 'fbw-a32nx/src/systems/systems-host/systems/FWC/PseudoFWC.ts';

export type Level = 1 | 2 | 3;
export type SysPage = 'ENG' | 'BLEED' | 'PRESS' | 'ELEC' | 'HYD' | 'FUEL' | 'APU' | 'COND' | 'DOOR' | 'WHEEL' | 'FCTL' | null;

export interface Ctx {
  get: Get;
  onGround: boolean;
  phase: number;
  /** Seconds `cond` has been continuously true (0 when false). Advanced once per tick. */
  since(name: string, cond: boolean): number;
  /** True once `cond` has been true while this alert is active (reset when the alert ends). */
  latch(name: string, cond: boolean): boolean;
}

/** A procedure line: a message code or trainer text, shown while `show` is true. */
export interface Line { code?: string; text?: string; show: (c: Ctx) => boolean }

export interface AlertDef {
  key: string;
  title: { code?: string; group?: string; text?: string };
  level: Level;
  phaseInhib: number[];
  sysPage: SysPage;
  active: (c: Ctx) => boolean;
  lines: Line[];
  /** STATUS page content while active (or after being cleared). */
  status?: { inop?: string[]; limitations?: string[]; appr?: string[]; info?: string[] };
  source: string;
  status_: 'verified' | 'unverified';
  activation: 'fbw' | 'simplified' | 'trainer';
  note?: string;
  /** LAND ASAP memo shown while this alert is active (FBW memo 0000350 red / 0000360 amber). */
  landAsap?: 'red' | 'amber';
  /** Primary failure: other systems it degrades are listed as secondary failures (*SYS). */
  primary?: boolean;
}

const on = (c: Ctx, n: string) => c.get(n) > 0.5;
const always = () => true;

// ------------------------------------------------------------------ fire
function engFire(n: 1 | 2): AlertDef {
  const pb = `FIRE_BUTTON_ENG${n}`;
  const a1 = `FIRE_ENG${n}_AGENT1_Discharge`, a2 = `FIRE_ENG${n}_AGENT2_Discharge`;
  const base = `26000${n}0`;
  const code = (i: number) => `${base}${String(i).padStart(2, '0')}`;
  // FBW agent timer: NXLogicClockNode(10, 0) on FIRE pb pushed. 1 = counting, 2 = elapsed (assumed semantics).
  const t = (c: Ctx) => { const s = c.since('agent', on(c, pb)); return !on(c, pb) ? 0 : s < 10 ? 1 : 2; };
  return {
    key: `ENG ${n} FIRE`, landAsap: 'red', title: { group: `ENG ${n} FIRE$1` }, level: 3, phaseInhib: [], sysPage: 'ENG',
    // FBW: active = FIRE TEST || FIRE pb pushed (PseudoFWC 2600010). Trainer adds fire detection
    // (ENG ON FIRE, set by the trainer fire failure) so the warning precedes the crew action.
    active: (c) => on(c, `FIRE_TEST_ENG${n}`) || on(c, pb) || on(c, `ENG ON FIRE:${n}`),
    lines: [
      { code: code(2), show: (c) => !c.onGround && c.get(`AUTOTHRUST_TLA:${n}`) !== 0 },
      { code: code(3), show: (c) => c.onGround && (c.get('AUTOTHRUST_TLA:1') !== 0 || c.get('AUTOTHRUST_TLA:2') !== 0) },
      { code: code(4), show: (c) => c.onGround && !on(c, 'PARK_BRAKE_LEVER_POS') },
      { code: code(5), show: (c) => c.onGround && !on(c, 'PARK_BRAKE_LEVER_POS') },
      { code: code(6), show: (c) => c.onGround },
      { code: code(7), show: (c) => c.onGround },
      { code: code(8), show: (c) => on(c, `FUELSYSTEM VALVE SWITCH:${n}`) },
      { code: code(9), show: (c) => !on(c, pb) },
      { code: code(10), show: (c) => !c.onGround && t(c) === 1 && !on(c, a1) },
      { code: code(11), show: (c) => !c.onGround && t(c) === 2 && !on(c, a1) },
      { code: code(12), show: (c) => c.onGround && !on(c, a1) },
      { code: code(13), show: (c) => c.onGround && !on(c, a2) },
      { code: code(14), show: (c) => c.onGround },
      { code: code(15), show: (c) => !c.onGround },
      { code: code(16), show: (c) => !c.onGround && on(c, a1) && !on(c, a2) },
      { code: code(17), show: (c) => !c.onGround && on(c, a1) && !on(c, a2) },
    ],
    source: `${FWC}:${n === 1 ? 5678 : 5732}`, status_: 'verified', activation: 'simplified',
    note: 'FBW raises ENG FIRE from TEST or the FIRE pb only; fire detection added by the trainer. Line conditions follow FBW whichCodeToReturn; THR LEVER lines wait for thrust levers.',
  };
}

const apuFire: AlertDef = {
  key: 'APU FIRE', title: { group: 'APU FIRE$1' }, level: 3, phaseInhib: [], sysPage: 'APU',
  active: (c) => on(c, 'FIRE_TEST_APU') || on(c, 'FIRE_BUTTON_APU') || on(c, 'APU_ON_FIRE'),
  lines: [
    { code: '260003002', show: (c) => !on(c, 'FIRE_BUTTON_APU') },
    { code: '260003003', show: (c) => on(c, 'FIRE_BUTTON_APU') && c.since('agent', on(c, 'FIRE_BUTTON_APU')) < 10 && !on(c, 'FIRE_APU_AGENT1_Discharge') },
    { code: '260003004', show: (c) => on(c, 'FIRE_BUTTON_APU') && c.since('agent', on(c, 'FIRE_BUTTON_APU')) >= 10 && !on(c, 'FIRE_APU_AGENT1_Discharge') },
    { code: '260003005', show: (c) => on(c, 'OVHD_APU_MASTER_SW_PB_IS_ON') },
  ],
  source: `${FWC}:5786`, status_: 'verified', activation: 'simplified',
  note: 'Detection (APU_ON_FIRE) added by the trainer; lines follow FBW whichCodeToReturn.',
};

// ------------------------------------------------------------------ electrical
const engRunning = (c: Ctx, n: number) => c.get(`ENGINE_STATE:${n}`) === 1;
function genFault(n: 1 | 2): AlertDef {
  const pbOn = `OVHD_ELEC_ENG_GEN_${n}_PB_IS_ON`;
  return {
    key: `ELEC GEN ${n} FAULT`, title: { code: `240000${n}01` }, level: 2, phaseInhib: [1, 4, 5, 7, 8, 10], sysPage: 'ELEC',
    active: (c) => engRunning(c, n) && on(c, `OVHD_ELEC_ENG_GEN_${n}_PB_HAS_FAULT`),
    lines: [
      { code: `240000${n}02`, show: (c) => !c.latch('cycled', !on(c, pbOn)) },
      { code: `240000${n}03`, show: (c) => c.latch('cycled', !on(c, pbOn)) && on(c, pbOn) },
      { code: `240000${n}04`, show: (c) => c.latch('cycled', !on(c, pbOn)) && on(c, pbOn) },
    ],
    status: { inop: [`GEN ${n}`] },
    source: `${FWC}:${n === 1 ? 5353 : 5369}`, status_: 'verified', activation: 'simplified',
  };
}
function genOff(n: 1 | 2): AlertDef {
  return {
    key: `ELEC GEN ${n} OFF`, title: { code: `2400${n === 1 ? '06' : '07'}001` }, level: 2, phaseInhib: [1, 4, 5, 7, 8, 10], sysPage: 'ELEC',
    active: (c) => engRunning(c, n) && !on(c, `OVHD_ELEC_ENG_GEN_${n}_PB_IS_ON`), lines: [],
    source: `${FWC}:${n === 1 ? 5401 : 5412}`, status_: 'verified', activation: 'simplified',
  };
}
const apuGenFault: AlertDef = {
  key: 'ELEC APU GEN FAULT', title: { code: '240000401' }, level: 2, phaseInhib: [4, 5, 7, 8], sysPage: 'ELEC',
  active: (c) => on(c, 'OVHD_ELEC_APU_GEN_PB_HAS_FAULT'),
  lines: [
    { code: '240000402', show: (c) => !c.latch('cycled', !on(c, 'OVHD_ELEC_APU_GEN_PB_IS_ON')) },
    { code: '240000403', show: (c) => c.latch('cycled', !on(c, 'OVHD_ELEC_APU_GEN_PB_IS_ON')) && on(c, 'OVHD_ELEC_APU_GEN_PB_IS_ON') },
    { code: '240000404', show: (c) => c.latch('cycled', !on(c, 'OVHD_ELEC_APU_GEN_PB_IS_ON')) && on(c, 'OVHD_ELEC_APU_GEN_PB_IS_ON') },
  ],
  status: { inop: ['APU GEN'] },
  source: `${FWC}:5385`, status_: 'verified', activation: 'simplified',
};
function batOff(n: 1 | 2): AlertDef {
  return {
    key: `ELEC BAT ${n} OFF`, title: { code: `24006${n - 1}001` }, level: 1, phaseInhib: [1, 3, 4, 5, 7, 8, 10], sysPage: 'ELEC',
    active: (c) => !on(c, `OVHD_ELEC_BAT_${n}_PB_IS_AUTO`), lines: [],
    source: `${FWC}:${n === 1 ? 5320 : 5331}`, status_: 'verified', activation: 'simplified',
  };
}
const emerConfig: AlertDef = {
  key: 'ELEC EMER CONFIG', landAsap: 'red', primary: true, title: { group: 'ELEC$1', code: '240003101' }, level: 3, phaseInhib: [4, 8], sysPage: 'ELEC',
  // FBW: elecEmergency && !engDualFault. Trainer: AC BUS 1 and 2 lost with an engine running or in flight.
  active: (c) => !on(c, 'ELEC_AC_1_BUS_IS_POWERED') && !on(c, 'ELEC_AC_2_BUS_IS_POWERED') && (!c.onGround || engRunning(c, 1) || engRunning(c, 2)),
  lines: [
    { code: '240003102', show: (c) => !c.onGround },
    { code: '240003103', show: always },
    { code: '240003107', show: (c) => (c.get('RAT_STOW_POSITION') ?? 0) < 0.1 },
    { code: '240003108', show: (c) => c.get('TURB ENG IGNITION SWITCH EX1:1') !== 2 },
    { code: '240003109', show: always },
    { code: '240003110', show: (c) => !c.onGround },
  ],
  status: { inop: ['GEN 1', 'GEN 2', 'MAIN GALLEY'], limitations: ['MIN RAT SPEED 140 KT'] },
  source: `${FWC}:5272`, status_: 'verified', activation: 'simplified',
};

// ------------------------------------------------------------------ air / pressurisation
/** FBW: pack fault = ACSC fault (PseudoFWC.ts ~3196, ~3313). Trainer reads the ACSC discrete word status. */
const acscFault = (c: Ctx, n: number) => arinc(c.get(`COND_ACSC_${n}_DISCRETE_WORD_1`)).ssm === 0;
function packFault(n: 1 | 2): AlertDef {
  return {
    key: `AIR PACK ${n} FAULT`, title: { code: `21612${n === 1 ? '02' : '03'}01` }, level: 2, phaseInhib: [3, 4, 5, 7, 8], sysPage: 'BLEED',
    active: (c) => acscFault(c, n) && !acscFault(c, 3 - n),
    lines: [{ code: `21612${n === 1 ? '02' : '03'}02`, show: (c) => on(c, `OVHD_COND_PACK_${n}_PB_IS_ON`) }],
    status: { inop: [`PACK ${n}`] },
    source: `${FWC}:${n === 1 ? 6412 : 6423}`, status_: 'verified', activation: 'simplified',
  };
}
const packs12: AlertDef = {
  key: 'AIR PACK 1+2 FAULT', title: { code: '216120601' }, level: 2, phaseInhib: [3, 4, 5, 7, 8], sysPage: 'BLEED',
  active: (c) => acscFault(c, 1) && acscFault(c, 2),
  lines: [
    { code: '216120602', show: (c) => on(c, 'OVHD_COND_PACK_1_PB_IS_ON') },
    { code: '216120603', show: (c) => on(c, 'OVHD_COND_PACK_2_PB_IS_ON') },
    { code: '216120604', show: (c) => !c.onGround },
  ],
  status: { inop: ['PACK 1', 'PACK 2'], limitations: ['MAX FL 100/MEA-MORA'] },
  source: `${FWC}:6383`, status_: 'verified', activation: 'simplified',
};
const cabSys12: AlertDef = {
  key: 'CAB PR SYS 1+2 FAULT', title: { group: 'CAB PR$1', code: '213122401' }, level: 2, phaseInhib: [4, 5, 7, 8], sysPage: 'PRESS',
  // Both cabin pressure controllers report failure warning (SSM 0) on their discrete word.
  active: (c) => [1, 2].every((n) => arinc(c.get(`PRESS_CPC_${n}_DISCRETE_WORD`)).ssm === 0),
  lines: [
    { code: '213122402', show: (c) => on(c, 'OVHD_PRESS_MODE_SEL_PB_IS_AUTO') },
    { code: '213122403', show: always },
  ],
  status: { inop: ['CAB PR 1', 'CAB PR 2'] },
  source: `${FWC}:6301`, status_: 'verified', activation: 'simplified',
};

// ------------------------------------------------------------------ hydraulics
function rsvrOvht(color: 'B' | 'Y' | 'G', key: string, line: number): AlertDef {
  const name = { B: 'BLUE', Y: 'YELLOW', G: 'GREEN' }[color];
  return {
    key: `HYD ${color} RSVR OVHT`, title: { group: 'HYD$2', code: `${key}01` }, level: 2, phaseInhib: [3, 4, 5, 7, 8], sysPage: 'HYD',
    active: (c) => on(c, `HYD_${name}_RESERVOIR_OVHT`),
    lines: [{ code: `${key}02`, show: always }],
    source: `${FWC}:${line}`, status_: 'verified', activation: 'simplified',
  };
}
/** HYD SYS LO PR is not in FBW's PseudoFWC at the pinned commit: trainer wording (UNVERIFIED). */
function hydLoPr(color: 'G' | 'B' | 'Y'): AlertDef {
  const name = { G: 'GREEN', B: 'BLUE', Y: 'YELLOW' }[color];
  const pump = color === 'G' ? 'OVHD_HYD_ENG_1_PUMP_PB_IS_AUTO' : color === 'Y' ? 'OVHD_HYD_ENG_2_PUMP_PB_IS_AUTO' : 'OVHD_HYD_EPUMPB_PB_IS_AUTO';
  const pumpLabel = color === 'G' ? 'ENG 1 PUMP' : color === 'Y' ? 'ENG 2 PUMP' : 'BLUE ELEC PUMP';
  const sourcesRunning = (c: Ctx) => (color === 'B' ? engRunning(c, 1) || engRunning(c, 2) : engRunning(c, color === 'G' ? 1 : 2));
  return {
    key: `HYD ${color} SYS LO PR`, title: { text: `\x1b<4m\x1b4mHYD\x1bm\x1b<4m ${color} SYS LO PR` }, level: 2, phaseInhib: [3, 4, 5, 7, 8], sysPage: 'HYD',
    active: (c) => sourcesRunning(c) && c.get(`HYD_${name}_SYSTEM_1_SECTION_PRESSURE`) < 1450,
    lines: [
      { text: `\x1b<5m -${pumpLabel}${'.'.repeat(Math.max(1, 19 - pumpLabel.length))}OFF`, show: (c) => on(c, pump) && on(c, `HYD_${name}_RESERVOIR_LEVEL_IS_LOW`) },
      { text: '\x1b<5m -PTU.................OFF', show: (c) => color !== 'B' && on(c, 'OVHD_HYD_PTU_PB_IS_AUTO') && on(c, `HYD_${name}_RESERVOIR_LEVEL_IS_LOW`) },
    ],
    status: { inop: [`${color} HYD`] },
    source: 'trainer (not in FBW PseudoFWC @ a8682e49)', status_: 'unverified', activation: 'trainer',
  };
}

// ------------------------------------------------------------------ flight controls
function fltCtl(comp: 'ELAC' | 'SEC', n: number, code: string, line: number): AlertDef {
  const pb = `${comp}_${n}_PUSHBUTTON_PRESSED`;
  const healthy = (c: Ctx) => (comp === 'ELAC' ? on(c, `ELAC_${n}_DIGITAL_OP_VALIDATED`) : !on(c, `SEC_${n}_FAULT_LIGHT_ON`));
  return {
    key: `F/CTL ${comp} ${n} FAULT`, title: { group: 'F/CTL$2', code: `${code}01` }, level: 2, phaseInhib: [3, 4, 5, 7, 8], sysPage: 'FCTL',
    active: (c) => on(c, pb) && !healthy(c) && (engRunning(c, 1) || engRunning(c, 2) || !c.onGround),
    lines: [{ code: `${code}02`, show: (c) => !c.latch('cycled', !on(c, pb)) }],
    status: { inop: [`${comp} ${n}`] },
    source: `${FWC}:${line}`, status_: 'verified', activation: 'simplified',
  };
}

// ------------------------------------------------------------------ T.O CONFIG warnings
/**
 * CONFIG warnings (PseudoFWC.ts 5818-6004, 6207): activation comes from the ported memory nodes
 * in phases.ts (Fws), exposed as FWS_CONFIG_* virtual variables. Title: red underlined CONFIG.
 */
function config(key: string, v: string, title: string, codes: [string, string], line: number, sysPage: SysPage, inhib = [5, 6, 7, 8]): AlertDef {
  return {
    key, title: { text: `\x1b<2m\x1b4mCONFIG\x1bm\x1b<2m${title}` }, level: 3, phaseInhib: inhib, sysPage,
    active: (c) => on(c, v),
    lines: [{ code: codes[1], show: always }],
    source: `${FWC}:${line}`, status_: 'verified', activation: 'fbw',
    note: 'Inputs: SFCC words (FBW Rust); trims and speed brake from trainer stand-ins (FCDC/FAC not compiled)',
  };
}
const CONFIG_ALERTS: AlertDef[] = [
  config('CONFIG SLATS', 'FWS_CONFIG_SLATS', '', ['270008501', '270008502'], 5818, null),
  config('CONFIG FLAPS', 'FWS_CONFIG_FLAPS', '', ['270009001', '270009002'], 5830, null),
  config('CONFIG SPD BRK', 'FWS_CONFIG_SPD_BRK', '', ['270034001', '270034002'], 5939, 'FCTL'),
  config('CONFIG PITCH TRIM', 'FWS_CONFIG_PITCH_TRIM', ' PITCH TRIM', ['270024001', '270024002'], 5927, 'FCTL'),
  config('CONFIG RUD TRIM', 'FWS_CONFIG_RUD_TRIM', ' RUD TRIM', ['270037301', '270037302'], 5993, 'FCTL'),
  { ...config('CONFIG PARK BRK', 'FWS_CONFIG_PARK_BRK', ' PARK BRK ON', ['320005001', ''], 6207, null, [1, 4, 5, 6, 7, 8, 9, 10]), lines: [] },
];

// ------------------------------------------------------------------ Phase 12: more FBW alerts
// Same rule as above: level, flight-phase inhibits, SD page and message codes are FBW's
// (PseudoFWC.ts line cited); activation is derived from trainer state ('simplified').
type G = keyof typeof GROUP_LEVEL;
const GROUP_LEVEL = { 'ELEC$3': 2, 'ELEC$1': 3, 'NAV$9': 2, 'OVER SPEED$1': 3, 'ENG$1': 3, 'ENG$2': 2, 'SMOKE$2': 3, 'BRAKES$1': 2, 'L/G$1': 3, 'L/G$4': 2, 'HYD$2': 2, 'FUEL$1': 2, 'CAB PR$1': 3, 'AIR$4': 2, 'T.O$2': 2 } as const;
/** FBW alert: codes[0] is the title message (with the system group), codes[1..] are the lines. */
function fbw(o: { key: string; group: G; codes: string[]; inhib: number[]; page: SysPage; line: number; active: (c: Ctx) => boolean; show?: (i: number, c: Ctx) => boolean; level?: Level; status?: AlertDef['status']; note?: string; landAsap?: 'red' | 'amber' }): AlertDef {
  return {
    key: o.key, title: { group: o.group, code: o.codes[0] }, level: o.level ?? GROUP_LEVEL[o.group], phaseInhib: o.inhib, sysPage: o.page,
    active: o.active,
    lines: o.codes.slice(1).map((code, i) => ({ code, show: (c: Ctx) => (o.show ? o.show(i + 1, c) : true) })),
    status: o.status, source: `${FWC}:${o.line}`, status_: 'verified', activation: 'simplified', note: o.note, landAsap: o.landAsap,
  };
}
const codes = (base: string, n: number) => Array.from({ length: n }, (_, i) => `${base}${String(i + 1).padStart(2, '0')}`);
const ph = (c: Ctx, ...p: number[]) => p.includes(c.phase);
const tla = (c: Ctx, n: number) => c.get(`AUTOTHRUST_TLA:${n}`);
const altnAccLo = (c: Ctx) => c.get('HYD_BRAKE_ALTN_ACC_PRESS') < 1500;
const yellowPress = (c: Ctx) => on(c, 'HYD_YELLOW_SYSTEM_1_SECTION_PRESSURE_SWITCH');
const parkBrk = (c: Ctx) => on(c, 'PARK_BRAKE_LEVER_POS');
const gearDn = (c: Ctx) => ['LEFT', 'RIGHT', 'NOSE'].every((g) => on(c, `LGCIU_1_${g}_GEAR_DOWNLOCKED`));
const gearUpLocked = (c: Ctx) => ['LEFT', 'RIGHT', 'NOSE'].every((g) => !on(c, `LGCIU_1_${g}_GEAR_DOWNLOCKED`) && !on(c, `LGCIU_1_${g}_GEAR_UNLOCKED`));
const leverDown = (c: Ctx) => on(c, 'GEAR_LEVER_POSITION_REQUEST');
const innerKg = (c: Ctx, side: 'LEFT' | 'RIGHT') => c.get(`FUEL TANK ${side} MAIN QUANTITY`) * 6.7 * 0.45359237;
const cabinAlt = (c: Ctx) => { const a = arinc(c.get('PRESS_CPC_1_CABIN_ALTITUDE')); return a.ssm === 3 ? a.value : 0; };
const vfe: [number, string, number][] = [[1, '3400240', 233], [2, '3400235', 219], [3, '3400230', 203], [4, '3400220', 189], [5, '3400210', 181]];

const MORE: AlertDef[] = [
  ...([1, 2] as const).map((n) => fbw({
    key: `ELEC IDG ${n} DISCONNECTED`, group: 'ELEC$3', codes: [`24004${n === 1 ? '00' : '05'}01`], inhib: [1, 4, 5, 6, 7, 8, 9, 10], page: 'ELEC', line: n === 1 ? 5423 : 5434,
    active: (c) => !on(c, `ELEC_ENG_GEN_${n}_IDG_IS_CONNECTED`), status: { inop: [`GEN ${n}`] },
  })),
  fbw({ key: 'ELEC EMER GEN 1 LINE OFF', group: 'ELEC$3', level: 1, codes: ['240062001'], inhib: [1, 3, 4, 5, 7, 8, 9, 10], page: null, line: 5342,
    active: (c) => !on(c, 'OVHD_EMER_ELEC_GEN_1_LINE_PB_IS_ON') && (c.phase === 2 || c.since('ph6', c.phase === 6) >= 60) }),
  fbw({ key: 'OVER SPEED VMO/MMO', group: 'OVER SPEED$1', codes: ['340017001', '340017002'], inhib: [2, 3, 4, 8, 9, 10], page: null, line: 5530,
    active: (c) => !c.onGround && (c.get('AIRSPEED INDICATED') > 358 || c.get('AIRSPEED MACH') > 0.826) }),
  ...vfe.map(([idx, key, kt]) => fbw({ key: `OVER SPEED FLAPS ${idx}`, group: 'OVER SPEED$1', codes: [`${key}01`, `${key}02`], inhib: [2, 3, 4, 8, 9, 10], page: null, line: 5542,
    active: (c) => !c.onGround && c.get('FLAPS_CONF_INDEX') === idx && Math.round(c.get('AIRSPEED INDICATED') / 2) * 2 > kt })),
  fbw({ key: 'NAV ATC/XPDR STBY', group: 'NAV$9', codes: ['340088001'], inhib: [1, 2, 3, 4, 5, 7, 8, 9, 10], page: null, line: 5622,
    active: (c) => c.since('stby', c.get('XPDR_MODE') === 0) >= 3 }),
  fbw({ key: 'ENG DUAL FAILURE', group: 'ENG$1', codes: codes('7700027', 12), inhib: [], page: 'ENG', line: 5633, landAsap: 'red',
    active: (c) => !c.onGround && !engRunning(c, 1) && !engRunning(c, 2),
    show: (i, c) => (i === 5 ? !on(c, 'OVHD_APU_MASTER_SW_PB_IS_ON') && c.get('TRAINER_RADIO_HEIGHT') < 2500 : i === 6 ? tla(c, 1) > 0 || tla(c, 2) > 0 : i === 7 ? false : [1, 4, 8, 9, 10].includes(i)),
    status: { inop: ['ENG 1', 'ENG 2'] } }),
  fbw({ key: 'ENG REV SET', group: 'ENG$2', codes: ['770038201', '770038202'], inhib: [1, 2, 3, 4, 8, 9, 10], page: null, line: 5667,
    active: (c) => !c.onGround && (tla(c, 1) < 0 || tla(c, 2) < 0) }),
  fbw({ key: 'ENG THR LEVERS NOT SET', group: 'ENG$2', codes: ['770064701', '770064702', '770064703'], inhib: [1, 4, 5, 6, 7, 8, 10], page: null, line: 6644,
    active: (c) => c.onGround && [1, 2].some((n) => engRunning(c, n) && ((c.get('AIRLINER_TO_FLEX_TEMP') !== 0 && tla(c, n) > 25.5 && tla(c, n) < 33.3) || (tla(c, n) > 36.7 && tla(c, n) < 43.3))),
    show: (i, c) => (i === 1 ? c.get('AIRLINER_TO_FLEX_TEMP') !== 0 : c.get('AIRLINER_TO_FLEX_TEMP') === 0) }),
  fbw({ key: 'SMOKE FWD CARGO SMOKE', group: 'SMOKE$2', codes: codes('2600150', 9), inhib: [4, 5, 7, 8], page: null, line: 6613,
    active: (c) => on(c, 'CARGOSMOKE_TEST'), note: 'FBW raises it from the cargo fire TEST (no cargo smoke model)',
    show: (i, c) => (i === 2 ? on(c, 'OVHD_VENT_CAB_FANS_PB_IS_ON') : i === 3 ? ph(c, 1, 10) && !on(c, 'CARGOSMOKE_FWD_DISCHARGED') : i === 4 ? !on(c, 'CARGOSMOKE_FWD_DISCHARGED') : i === 5 || i === 6 ? !c.onGround : i === 7 || i === 8 ? c.onGround : i === 1 ? false : true) }),
  fbw({ key: 'BRAKES A/SKID N/WS OFF', group: 'BRAKES$1', codes: ['320007001', '320007002'], inhib: [4, 5], page: 'WHEEL', line: 6660,
    active: (c) => !on(c, 'ANTISKID BRAKES ACTIVE') }),
  fbw({ key: 'BRAKES PARK BRK ON', group: 'BRAKES$1', codes: ['320008101', '320008102'], inhib: [1, 2, 3, 4, 5, 8, 9, 10], page: null, line: 6671,
    active: (c) => c.since('pb', parkBrk(c)) >= 2 && ph(c, 6, 7, 8) }),
  fbw({ key: 'BRAKES PARK BRK LO PR', group: 'BRAKES$1', codes: codes('3200087', 3), inhib: [3, 4, 5, 6, 7, 8], page: 'WHEEL', line: 6682,
    active: (c) => parkBrk(c) && altnAccLo(c) && !yellowPress(c) }),
  fbw({ key: 'BRAKES Y ACCU LO PR', group: 'BRAKES$1', codes: codes('3243085', 3), inhib: [3, 4, 5, 7, 8], page: 'WHEEL', line: 6810,
    active: (c) => altnAccLo(c) && !(parkBrk(c) && !yellowPress(c)) }),
  fbw({ key: 'BRAKES HOT', group: 'BRAKES$1', codes: codes('3200010', 9), inhib: [4, 8, 9, 10], page: 'WHEEL', line: 6869,
    active: (c) => on(c, 'BRAKES_HOT'),
    show: (i, c) => (i === 1 || i === 3 || i >= 6 ? !c.onGround : i === 2 ? ph(c, 1, 10) : i === 4 ? ph(c, 1, 2) && !on(c, 'BRAKE_FAN_BTN_PRESSED') : i === 5 ? c.onGround : true) }),
  fbw({ key: 'L/G GEAR NOT DOWNLOCKED', group: 'L/G$1', codes: codes('3200140', 5), inhib: [3, 4, 5, 8], page: 'WHEEL', line: 6697,
    active: (c) => c.since('nd', leverDown(c) && !gearDn(c)) >= 30 }),
  fbw({ key: 'L/G GEAR NOT DOWN', group: 'L/G$1', codes: ['320015001'], inhib: [3, 4, 5], page: null, line: 6714,
    active: (c) => !c.onGround && !gearDn(c) && c.get('FLAPS_CONF_INDEX') >= 4 && !on(c, 'FWS_TO_POWER') && c.get('TRAINER_RADIO_HEIGHT') < 750 }),
  fbw({ key: 'L/G GEAR NOT UPLOCKED', group: 'L/G$4', codes: codes('3200130', 3), inhib: [3, 4, 7, 8, 9, 10], page: 'WHEEL', line: 6742,
    active: (c) => !c.onGround && c.since('nu', !leverDown(c) && !gearUpLocked(c)) >= 30 }),
  fbw({ key: 'HYD RAT FAULT', group: 'HYD$2', codes: ['290014301'], inhib: [3, 4, 5, 6, 7, 8, 9], page: 'HYD', line: 6960,
    active: (c) => c.get('RAT_STOW_POSITION') > 0.1 && ph(c, 1, 2, 3) && c.get('ELEC_AC_1_BUS_IS_POWERED') > 0.5 }),
  fbw({ key: 'FUEL L+R WING TK LO LVL', group: 'FUEL$1', codes: codes('2800145', 14), inhib: [3, 4, 5, 7, 8, 9], page: 'FUEL', line: 6971,
    active: (c) => c.since('lr', innerKg(c, 'LEFT') < 750 && innerKg(c, 'RIGHT') < 750) >= 30,
    show: (i, c) => (i === 1 ? true : i === 2 ? !on(c, 'FUELSYSTEM PUMP SWITCH:2') : i === 3 ? !on(c, 'FUELSYSTEM PUMP SWITCH:3') : i === 6 ? !on(c, 'FUELSYSTEM PUMP SWITCH:5') : i === 7 ? !on(c, 'FUELSYSTEM PUMP SWITCH:6') : i === 10 || i === 11 ? true : false) }),
  ...(['LEFT', 'RIGHT'] as const).map((side) => fbw({
    key: `FUEL ${side[0]} WING TK LO LVL`, group: 'FUEL$1', codes: codes(side === 'LEFT' ? '2800130' : '2800140', 7), inhib: [3, 4, 5, 7, 8, 9], page: 'FUEL', line: side === 'LEFT' ? 7012 : 7031,
    active: (c) => c.since(`lo${side}`, innerKg(c, side) < 750 && innerKg(c, side === 'LEFT' ? 'RIGHT' : 'LEFT') >= 750) >= 30,
  })),
  fbw({ key: 'CAB PR EXCESS CAB ALT', group: 'CAB PR$1', codes: codes('2131221', 16), inhib: [1, 2, 3, 4, 5, 7, 8, 9, 10], page: 'PRESS', line: 6220,
    active: (c) => on(c, 'PRESS_MAN_EXCESSIVE_CABIN_ALTITUDE') || cabinAlt(c) > 9550,
    show: (i, c) => (i >= 14 ? true : c.get('PRESSURE ALTITUDE') > 16000 ? i !== 10 : c.get('PRESSURE ALTITUDE') > 10000 ? i === 1 || i === 4 || i === 10 : false) }),
  ...([1, 2] as const).map((n) => fbw({
    key: `AIR PACK ${n} OFF`, group: 'AIR$4', codes: [`21612${n === 1 ? '07' : '08'}01`], inhib: [1, 2, 3, 4, 5, 7, 8, 9, 10], page: 'BLEED', line: n === 1 ? 6434 : 6445,
    active: (c) => c.since(`pk${n}`, !on(c, `OVHD_COND_PACK_${n}_PB_IS_ON`) && arinc(c.get(`COND_ACSC_${n}_DISCRETE_WORD_1`)).ssm !== 0 && c.phase === 6) >= 60,
  })),
  fbw({ key: 'T.O SPEEDS NOT INSERTED', group: 'T.O$2', codes: ['221072001'], inhib: [1, 4, 5, 6, 7, 8, 9, 10], page: null, line: 5260,
    active: (c) => (on(c, 'FWS_TO_CONFIG_TEST') || c.phase === 3) && (c.get('TRAINER_FM_V1') === 0 || c.get('TRAINER_FM_VR') === 0 || c.get('TRAINER_FM_V2') === 0) }),
  fbw({ key: 'T.O V1/VR/V2 DISAGREE', group: 'T.O$2', codes: ['221071001'], inhib: [1, 4, 5, 6, 7, 8, 9, 10], page: null, line: 5249,
    active: (c) => (on(c, 'FWS_TO_CONFIG_TEST') || c.phase === 3) && c.get('TRAINER_FM_V1') > 0 && (c.get('TRAINER_FM_V1') > c.get('TRAINER_FM_VR') || c.get('TRAINER_FM_VR') > c.get('TRAINER_FM_V2')) }),
];

// Bus faults: not defined in FBW PseudoFWC at the pinned commit (spec 8.3 scenario list). Trainer-authored titles.
function busFault(bus: string, varName: string, inop: string[]): AlertDef {
  return {
    key: `ELEC ${bus} FAULT`, title: { text: `\x1b<4m\x1b4mELEC\x1bm\x1b<4m ${bus} FAULT` }, level: 2, phaseInhib: [3, 4, 5, 7, 8], sysPage: 'ELEC',
    // Fault = bus unpowered while the network is powered (another AC/DC bus is up).
    active: (c) => !on(c, varName) && (on(c, 'ELEC_AC_1_BUS_IS_POWERED') || on(c, 'ELEC_AC_2_BUS_IS_POWERED')) && (c.get('FWS_FLIGHT_PHASE') !== 1 || c.since('busok', true) > 0),
    lines: [], status: { inop, info: ['CHECK ECAM SYSTEM PAGES'] }, primary: true,
    source: 'trainer (not in FBW PseudoFWC @ a8682e49)', status_: 'unverified', activation: 'trainer',
  };
}
const BUS_FAULTS: AlertDef[] = [
  busFault('AC BUS 1', 'ELEC_AC_1_BUS_IS_POWERED', ['AC BUS 1']), busFault('AC BUS 2', 'ELEC_AC_2_BUS_IS_POWERED', ['AC BUS 2']),
  busFault('AC ESS BUS', 'ELEC_AC_ESS_BUS_IS_POWERED', ['AC ESS BUS']), busFault('DC BUS 1', 'ELEC_DC_1_BUS_IS_POWERED', ['DC BUS 1']),
  busFault('DC BUS 2', 'ELEC_DC_2_BUS_IS_POWERED', ['DC BUS 2']), busFault('DC ESS BUS', 'ELEC_DC_ESS_BUS_IS_POWERED', ['DC ESS BUS']),
];

export const ALERTS: AlertDef[] = [
  ...CONFIG_ALERTS,
  engFire(1), engFire(2), apuFire, emerConfig,
  hydLoPr('G'), hydLoPr('B'), hydLoPr('Y'),
  genFault(1), genFault(2), apuGenFault, genOff(1), genOff(2),
  packs12, packFault(1), packFault(2), cabSys12,
  rsvrOvht('B', '2900126', 6922), rsvrOvht('Y', '2900127', 6933), rsvrOvht('G', '2900128', 6949),
  fltCtl('ELAC', 1, '2700110', 5843), fltCtl('ELAC', 2, '2700120', 5861),
  fltCtl('SEC', 1, '2700210', 5879), fltCtl('SEC', 2, '2700220', 5896), fltCtl('SEC', 3, '2700230', 5912),
  batOff(1), batOff(2),
  ...MORE, ...BUS_FAULTS,
];

// ------------------------------------------------------------------ engine
/**
 * Secondary failures: systems that lost function because of a primary failure (trainer logic,
 * UNVERIFIED; FBW PseudoFWC has no secondary failures at the pinned commit). Each entry is shown
 * only when the simulation actually shows the degradation.
 */
export function secondaryFailures(get: Get, onGround: boolean): string[] {
  const o = (n: string) => get(n) > 0.5;
  const out: string[] = [];
  if ([1, 2].some((n) => !o(`ELAC_${n}_DIGITAL_OP_VALIDATED`)) || [1, 2, 3].some((n) => o(`SEC_${n}_FAULT_LIGHT_ON`))) out.push('*F/CTL');
  if ([2, 3, 5, 6].some((n) => o(`FUELSYSTEM PUMP SWITCH:${n}`) && !o(`FUELSYSTEM PUMP ACTIVE:${n}`))) out.push('*FUEL');
  if ([1, 2].some((n) => arinc(get(`COND_ACSC_${n}_DISCRETE_WORD_1`)).ssm === 0)) out.push('*AIR BLEED');
  if (!onGround && o('HYD_BLUE_EPUMP_LOW_PRESS')) out.push('*HYD');
  if ([1, 2, 3].some((n) => get(`ADIRS_ADIRU_${n}_STATE`) === 0 && get(`OVHD_ADIRS_IR_${n}_MODE_SELECTOR_KNOB`) > 0)) out.push('*NAV');
  if (!o('ANTISKID BRAKES ACTIVE') || !o('ELEC_DC_2_BUS_IS_POWERED')) out.push('*BRAKES');
  return out;
}

export interface ActiveAlert { def: AlertDef; lines: Line[]; since: number }
export interface FwcOutput {
  shown: ActiveAlert[];
  cleared: AlertDef[];
  masterWarning: boolean;
  masterCaution: boolean;
  aural: 'crc' | 'single' | null;
  sysPage: SysPage;
  clrAvailable: boolean;
  /** Secondary failures (*F/CTL, *FUEL...) caused by an active primary failure. Trainer logic: derived from what degrades in the simulation. */
  secondary: string[];
  /** LAND ASAP memo (FBW 0000350 red / 0000360 amber), in flight only. */
  landAsap: 'red' | 'amber' | null;
  status: { inop: string[]; limitations: string[]; appr: string[]; info: string[]; cancelled: string[] };
}

export class Fwc {
  private sinceState = new Map<string, { t: number; tick: number }>();
  private latches = new Set<string>();
  /** Time each alert has been inactive; its latches survive 10 s (like FBW cycle memory nodes). */
  private inactiveFor = new Map<string, number>();
  private tick = 0;
  private activeSince = new Map<string, number>();
  private cleared = new Set<string>();
  private cancelled = new Set<string>();
  private masterWarnLatched = false;
  private masterCautLatched = false;
  private crcSilenced = false;
  private chimePending = false;
  private time = 0;
  private last: FwcOutput | null = null;

  private ctx(key: string, get: Get, onGround: boolean, phase: number, dt: number): Ctx {
    return {
      get, onGround, phase,
      since: (name, cond) => {
        const k = `${key}|${name}`;
        const st = this.sinceState.get(k) ?? { t: 0, tick: -1 };
        if (st.tick !== this.tick) { st.t = cond ? st.t + dt : 0; st.tick = this.tick; this.sinceState.set(k, st); }
        return st.t;
      },
      latch: (name, cond) => {
        const k = `${key}|${name}`;
        if (cond) this.latches.add(k);
        return this.latches.has(k);
      },
    };
  }

  update(get: Get, onGround: boolean, phase: number, dt: number): FwcOutput {
    this.time += dt;
    this.tick++;
    const shown: ActiveAlert[] = [];
    const nowActive = new Set<string>();
    for (const def of ALERTS) {
      const c = this.ctx(def.key, get, onGround, phase, dt);
      if (!def.active(c) || def.phaseInhib.includes(phase) || this.cancelled.has(def.key)) {
        // Recently ended alerts keep observing crew actions (cycle memories).
        if (this.inactiveFor.has(def.key)) def.lines.forEach((l) => l.show(c));
        continue;
      }
      nowActive.add(def.key);
      if (!this.activeSince.has(def.key)) {
        this.activeSince.set(def.key, this.time);
        this.cleared.delete(def.key);
        if (def.level === 3) { this.masterWarnLatched = true; this.crcSilenced = false; }
        if (def.level === 2) { this.masterCautLatched = true; this.chimePending = true; }
      }
      if (this.cleared.has(def.key)) continue;
      shown.push({ def, lines: def.lines.filter((l) => l.show(c)), since: this.activeSince.get(def.key)! });
    }
    for (const k of [...this.activeSince.keys()]) {
      if (nowActive.has(k)) continue;
      this.activeSince.delete(k);
      this.cleared.delete(k);
      this.inactiveFor.set(k, 0);
    }
    for (const [k, t] of [...this.inactiveFor]) {
      if (nowActive.has(k)) { this.inactiveFor.delete(k); continue; }
      if (t + dt > 10) { this.inactiveFor.delete(k); for (const l of [...this.latches]) if (l.startsWith(`${k}|`)) this.latches.delete(l); }
      else this.inactiveFor.set(k, t + dt);
    }
    shown.sort((a, b) => b.def.level - a.def.level || a.since - b.since);
    const anyWarn = shown.some((s) => s.def.level === 3);
    if (!anyWarn) this.masterWarnLatched = false;
    let aural: FwcOutput['aural'] = null;
    if (this.masterWarnLatched && anyWarn && !this.crcSilenced) aural = 'crc';
    else if (this.chimePending) { aural = 'single'; this.chimePending = false; }
    const statusDefs = ALERTS.filter((d) => nowActive.has(d.key) && d.status);
    this.last = {
      shown,
      cleared: ALERTS.filter((d) => this.cleared.has(d.key) && nowActive.has(d.key)),
      masterWarning: this.masterWarnLatched && anyWarn,
      masterCaution: this.masterCautLatched && shown.some((s) => s.def.level === 2),
      aural,
      sysPage: shown[0]?.def.sysPage ?? null,
      clrAvailable: shown.some((s) => s.def.level >= 2),
      secondary: ALERTS.some((d) => d.primary && nowActive.has(d.key)) ? secondaryFailures(get, onGround) : [],
      landAsap: onGround ? null : [...nowActive].some((k) => ALERTS.find((d) => d.key === k)?.landAsap === 'red') ? 'red' : [...nowActive].some((k) => ALERTS.find((d) => d.key === k)?.landAsap === 'amber') ? 'amber' : null,
      status: {
        inop: [...new Set(statusDefs.flatMap((d) => d.status?.inop ?? []))],
        limitations: [...new Set(statusDefs.flatMap((d) => d.status?.limitations ?? []))],
        appr: [...new Set(statusDefs.flatMap((d) => d.status?.appr ?? []))],
        info: [...new Set(statusDefs.flatMap((d) => d.status?.info ?? []))],
        cancelled: [...this.cancelled],
      },
    };
    return this.last;
  }

  /** MASTER WARN pb: extinguishes the light and silences the CRC. */
  masterWarnPressed() { this.masterWarnLatched = false; this.crcSilenced = true; }
  /** MASTER CAUT pb: extinguishes the light. */
  masterCautPressed() { this.masterCautLatched = false; }
  /** CLR: removes the top displayed warning/caution from the E/WD (it stays on STATUS). */
  clr() {
    const top = this.last?.shown.find((s) => s.def.level >= 2 || s.def.level === 1);
    if (top) this.cleared.add(top.def.key);
  }
  /** RCL: brings back cleared alerts. */
  rcl() { this.cleared.clear(); }
  /** EMER CANC: silences the CRC for a warning; cancels the current caution for the rest of the flight. */
  emerCanc() {
    const top = this.last?.shown[0];
    if (!top) return;
    if (top.def.level === 3) { this.crcSilenced = true; return; }
    this.cancelled.add(top.def.key);
    this.masterCautLatched = false;
  }
  reset() { this.cancelled.clear(); this.cleared.clear(); this.activeSince.clear(); this.sinceState.clear(); this.latches.clear(); this.masterWarnLatched = false; this.masterCautLatched = false; }
}
