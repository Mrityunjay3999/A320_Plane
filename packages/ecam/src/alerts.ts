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
  status?: { inop?: string[]; limitations?: string[] };
  source: string;
  status_: 'verified' | 'unverified';
  activation: 'fbw' | 'simplified' | 'trainer';
  note?: string;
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
    key: `ENG ${n} FIRE`, title: { group: `ENG ${n} FIRE$1` }, level: 3, phaseInhib: [], sysPage: 'ENG',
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
  key: 'ELEC EMER CONFIG', title: { group: 'ELEC$1', code: '240003101' }, level: 3, phaseInhib: [4, 8], sysPage: 'ELEC',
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
];

// ------------------------------------------------------------------ engine
export interface ActiveAlert { def: AlertDef; lines: Line[]; since: number }
export interface FwcOutput {
  shown: ActiveAlert[];
  cleared: AlertDef[];
  masterWarning: boolean;
  masterCaution: boolean;
  aural: 'crc' | 'single' | null;
  sysPage: SysPage;
  clrAvailable: boolean;
  status: { inop: string[]; limitations: string[]; cancelled: string[] };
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
      status: {
        inop: [...new Set(statusDefs.flatMap((d) => d.status?.inop ?? []))],
        limitations: [...new Set(statusDefs.flatMap((d) => d.status?.limitations ?? []))],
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
