// SPDX-License-Identifier: GPL-3.0-only
// Pedestal panels (SPEC section 4.5). Built progressively: engine panel first (Phase 3).
import { pos, type PanelSpec, type Spec } from './dsl';

const FADEC = 'fbw-a32nx/src/wasm/fadec_a32nx/src/Fadec/EngineControlA32NX.cpp';
const API = 'https://docs.flybywiresim.com/aircraft/a32nx/a32nx-api/a32nx-flightdeck-api/#eng-panel';

const master = (n: 1 | 2): Spec => ({
  id: `eng.master${n}`, label: `ENG ${n} MASTER`, kind: 'toggle', simVar: `FUELSYSTEM VALVE SWITCH:${n}`, positions: pos(['ON', 1], ['OFF', 0]), initial: 0,
  guard: 'local',
  description: `Engine ${n} master lever (lift to move). ON opens the LP and HP fuel valves and, with the mode selector on IGN/START, starts the automatic start sequence. OFF closes the fuel valves and shuts the engine down.`,
  doc: 'pedestal/engine', heading: 'ENG MASTER 1 + 2', impl: 'aux-sourced',
  systemEffects: 'Opens the engine LP fuel valve (trainer: instant; MSFS models valve travel) which the FADEC port reads as engineFuelValveOpen; master ON with IGN/START triggers the FBW FADEC state machine OFF -> STARTING.',
  interlocks: 'Lever must be lifted before it can move (lift = first tap). Start needs IGN/START and starter air (APU bleed or crossbleed).',
  timing: 'Start time from the FADEC port: about 50 s from master ON to idle (core spool-up stand-in, unverified).',
  normal: { coldDark: 'OFF', afterStart: 'ON' },
  effects: [{ name: 'Master ON with IGN/START and APU bleed starts the engine', preset: 'extPwr', steps: [
    { set: ['OVHD_APU_MASTER_SW_PB_IS_ON', 1] }, { wait: 25000 }, { set: ['OVHD_APU_START_PB_IS_ON', 1] }, { wait: 70000 },
    { set: ['OVHD_PNEU_APU_BLEED_PB_IS_ON', 1] }, { wait: 5000 }, { select: ['eng.modesel', 'IGN/START'] }, { wait: 1000 },
    { select: [`eng.master${n}`, 'ON'] }, { wait: 2000 }, { expect: [`ENGINE_STATE:${n}`, '==', 2] }, { expect: [`PNEU_ENG_${n}_STARTER_VALVE_OPEN`, '==', 1] },
    { wait: 70000 }, { expect: [`ENGINE_STATE:${n}`, '==', 1] }, { expect: [`ENGINE_N2:${n}`, '>', 67] }, { expect: [`PNEU_ENG_${n}_STARTER_VALVE_OPEN`, '==', 0] }], source: FADEC }],
  source: [FADEC, API], unverified: ['timing'],
});

const API5 = 'https://docs.flybywiresim.com/aircraft/a32nx/a32nx-api/a32nx-flightdeck-api/';
const thrust = (n: 1 | 2): Spec => ({
  id: `thr.lever${n}`, label: `THR LEVER ${n}`, kind: 'lever', simVar: `AUTOTHRUST_TLA:${n}`,
  positions: pos(['TOGA', 45], ['FLX/MCT', 35], ['CL', 25], ['IDLE', 0], ['REV IDLE', -6], ['MAX REV', -20]), initial: 0,
  description: `Engine ${n} thrust lever with detents TOGA, FLX/MCT, CL and IDLE, and the reverse range (reverse idle, max reverse) behind idle. With autothrust active the CL detent is the normal position in flight.`,
  doc: 'pedestal/thrust-pitch-trim', heading: undefined, impl: 'fbw-rust',
  systemEffects: 'Writes the thrust lever angle FBW reads (AUTOTHRUST_TLA:n). The trainer FADEC port sets N1 from it (unverified mapping until FBW thrust tables are ported); FBW Rust uses it for reversers and FWC logic.',
  interlocks: 'Reverse only from IDLE (trainer enforces: select IDLE before REV).', timing: 'Engine spool-up from the FADEC stand-in.',
  normal: { coldDark: 'IDLE', takeoff: 'FLX/MCT or TOGA', cruise: 'CL' }, unverified: ['positions', 'systemEffects', 'timing'],
  source: [API5 + '#thrust-lever-and-trim-wheel'],
});
const LEVERS: PanelSpec = {
  id: 'ped.levers', title: 'THRUST / FLAPS / SPEED BRAKE / PARK BRK', area: 'pedestal', docPage: 'pedestal/thrust-pitch-trim', grid: { col: 1, row: 2 },
  controls: [[
    { id: 'spdbrk.lever', label: 'SPEED BRAKE', kind: 'lever', simVar: 'SPOILERS_HANDLE_POSITION', positions: pos(['RET', 0], ['ARM', -0.1], ['1/4', 0.25], ['1/2', 0.5], ['3/4', 0.75], ['FULL', 1]), initial: 0,
      description: 'Speed brake lever. RET: retracted. ARM (pulled up at RET): ground spoilers armed for landing or rejected take-off. 1/4 to FULL: speed brakes extended in flight.',
      doc: 'pedestal/speedbrake', impl: 'stored-only', systemEffects: 'FBW spoiler control is in the SEC (C++), compiled in Phase 7; position stored and shown on the F/CTL page.', unverified: ['systemEffects', 'simWrites'],
      ecam: 'GND SPLRS ARMED memo (PseudoFWC 0000055) when ARM.', source: [API5 + '#speed-brake'] },
    thrust(1), thrust(2),
    { id: 'flaps.lever', label: 'FLAPS', kind: 'lever', simVar: 'FLAPS_HANDLE_INDEX', positions: pos(['0', 0], ['1', 1], ['2', 2], ['3', 3], ['FULL', 4]), initial: 0,
      description: 'Flaps/slats lever: 0, 1, 2, 3, FULL. Position 1 gives CONF 1+F on the ground and below 100 kt, CONF 1 in flight. The lever must be pulled up to leave each detent.',
      doc: 'pedestal/flaps', impl: 'fbw-rust', systemEffects: 'FBW Rust flap/slat control (SFCC) moves the surfaces with the green and yellow (flaps) / green and blue (slats) hydraulic systems.',
      ecam: 'E/WD S/F indication; F/CTL page; T.O CONFIG.', timing: 'Surface travel from the FBW hydraulic/flap model.', normal: { taxi: '1+F/2/3 for take-off', cruise: '0' },
      effects: [{ name: 'Flaps 1 extends slats and flaps with hydraulics', preset: 'extPwr', steps: [{ select: ['hyd.yellowpump', 'ON'] }, { set: ['OVHD_HYD_PTU_PB_IS_AUTO', 1] }, { wait: 20000 }, { select: ['flaps.lever', '1'] }, { wait: 40000 }, { expect: ['FLAPS_CONF_INDEX', '>=', 1] }], source: 'fbw-a32nx/src/wasm/systems/a320_systems/src/hydraulic' }],
      source: [API5 + '#flaps', 'fbw-a32nx/src/wasm/systems/a320_systems/src/hydraulic/flaps_computer.rs'] },
    { id: 'parkbrk', label: 'PARK BRK', kind: 'toggle', simVar: 'PARK_BRAKE_LEVER_POS', positions: pos(['ON', 1], ['OFF', 0]), initial: 1,
      description: 'Parking brake handle: turn to ON to apply the parking brake from the yellow brake accumulator (alternate brakes, no anti-skid). The triple indicator shows the accumulator and brake pressures.',
      doc: 'pedestal/parking-brake', impl: 'fbw-rust', ecam: 'PARK BRK memo (PseudoFWC 0000200); CONFIG PARK BRK ON at T.O power.',
      effects: [{ name: 'Parking brake pressurises the alternate brakes from the accumulator', preset: 'extPwr', steps: [{ select: ['hyd.yellowpump', 'ON'] }, { wait: 10000 }, { select: ['parkbrk', 'ON'] }, { wait: 3000 }, { expect: ['HYD_BRAKE_ALTN_LEFT_PRESS', '>', 1000] }], source: 'fbw-common/src/wasm/systems/systems/src/hydraulic/brake_circuit.rs' }],
      normal: { coldDark: 'ON', taxi: 'OFF' }, source: [API5 + '#parking-brake'] },
  ]],
};

export const MAIN_PANEL: PanelSpec[] = [
  {
    id: 'main.gear', title: 'L/G · AUTO BRK · BRAKES', area: 'main', docPage: 'front/autobrake-gear', grid: { col: 1, row: 1 },
    controls: [[
      { id: 'gear.lever', label: 'LDG GEAR', kind: 'lever', simVar: 'GEAR_LEVER_POSITION_REQUEST', positions: pos(['UP', 0], ['DOWN', 1]), initial: 1,
        description: 'Landing gear lever. Pull out and move UP to retract (locked down on the ground by the LGCIU interlock), DOWN to extend. The red arrow lights if the gear is not down and locked with the aircraft in landing configuration.',
        doc: 'front/autobrake-gear', impl: 'fbw-rust', interlocks: 'Lever locked down on the ground (GEAR_LEVER_LOCKED from FBW Rust).',
        normal: { ground: 'DOWN' }, source: ['fbw-common/src/wasm/systems/systems/src/landing_gear/mod.rs'] },
      ...(['LDG GEAR L', 'LDG GEAR NOSE', 'LDG GEAR R'] as const).map((l, i) => ({
        id: `gear.ind${i}`, label: l.replace('LDG GEAR ', ''), kind: 'annunciator' as const, positions: [],
        upper: { text: '▼', color: 'green' as const, code: `(L:A32NX_LGCIU_1_${['LEFT', 'NOSE', 'RIGHT'][i]}_GEAR_DOWNLOCKED, Bool)`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool) (L:A32NX_ELEC_DC_1_BUS_IS_POWERED, Bool) or', source: 'FBW Rust LGCIU 1 discrete', unverified: true, noAnnTest: false },
        lights: [{ text: 'UNLK', color: 'red' as const, code: `(L:A32NX_LGCIU_1_${['LEFT', 'NOSE', 'RIGHT'][i]}_GEAR_UNLOCKED, Bool)`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'FBW Rust LGCIU 1 discrete', unverified: true }],
        description: 'Gear position indicator: green triangle when the gear is down and locked, red UNLK when it is not locked in the selected position.',
        doc: 'front/autobrake-gear', impl: 'fbw-rust' as const, unverified: ['lights'],
      })),
      ...(['LO', 'MED', 'MAX'] as const).map((m) => ({
        id: `abrk.${m.toLowerCase()}`, label: `AUTO BRK ${m}`, kind: 'pb' as const, simVar: `OVHD_AUTOBRK_${m === 'LO' ? 'LOW' : m}_ON_IS_PRESSED`, momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
        xml: { node: `PUSH_AUTOBKR_${m}` }, upper: { text: 'DECEL', color: 'green' as const }, lower: { text: 'ON', color: 'blue' as const },
        description: `Arms the ${m} autobrake mode (${m === 'MAX' ? 'take-off: maximum braking for a rejected take-off' : 'landing deceleration'}). ON (blue) when armed; DECEL (green) when the actual deceleration reaches about 80 % of the selected rate. Press again to disarm.`,
        doc: 'front/autobrake-gear', impl: 'fbw-rust' as const, ecam: 'AUTO BRK memo / T.O MEMO (Phase 7).', source: ['fbw-common/src/wasm/systems/systems/src/hydraulic/brake_circuit.rs'],
      })),
      { id: 'brkfan', label: 'BRK FAN', kind: 'pb', simVar: 'BRAKE_FAN_BTN_PRESSED', positions: pos(['OFF', 0], ['ON', 1]), xml: { node: 'PUSH_BKRFAN_IMPORTED' },
        upper: { text: 'HOT', color: 'amber' }, lower: { text: 'ON', color: 'blue' },
        description: 'Brake cooling fans. HOT (amber): a brake is above 300 °C. ON (blue): fans running (with the main gear down).', doc: 'front/autobrake-gear', impl: 'fbw-rust', ecam: 'BRAKE FAN memo.', source: ['fbw-a32nx/src/wasm/systems/a320_systems/src/hydraulic/mod.rs'] },
      { id: 'askid', label: 'A/SKID & N/W STRG', kind: 'toggle', simVar: 'ANTISKID BRAKES ACTIVE', positions: pos(['ON', 1], ['OFF', 0]), initial: 1,
        description: 'Anti-skid and nosewheel steering. OFF: anti-skid and nosewheel steering lost; braking on the alternate system with pressure limited by pedals.', doc: 'front/autobrake-gear', impl: 'fbw-rust', normal: { all: 'ON' }, source: [API5 + '#autobrake-gear-lever-and-gear-annunciation'] },
      { id: 'brk.accu', label: 'ACCU PRESS', kind: 'display', positions: [], display: { simVar: 'HYD_BRAKE_ALTN_ACC_PRESS', format: 'psi', power: '1', source: 'FBW Rust brake circuit (mechanical gauge)' },
        description: 'Triple indicator: yellow brake accumulator pressure (mechanical gauge, readable without power).', doc: 'front/accu', impl: 'fbw-rust', source: ['fbw-common/src/wasm/systems/systems/src/hydraulic/brake_circuit.rs'] },
      { id: 'brk.left', label: 'BRAKES L', kind: 'display', positions: [], display: { simVar: 'HYD_BRAKE_ALTN_LEFT_PRESS', format: 'psi', power: '1', source: 'FBW Rust brake circuit' },
        description: 'Triple indicator: left alternate brake pressure.', doc: 'front/accu', impl: 'fbw-rust', source: ['fbw-common/src/wasm/systems/systems/src/hydraulic/brake_circuit.rs'] },
      { id: 'brk.right', label: 'BRAKES R', kind: 'display', positions: [], display: { simVar: 'HYD_BRAKE_ALTN_RIGHT_PRESS', format: 'psi', power: '1', source: 'FBW Rust brake circuit' },
        description: 'Triple indicator: right alternate brake pressure.', doc: 'front/accu', impl: 'fbw-rust', source: ['fbw-common/src/wasm/systems/systems/src/hydraulic/brake_circuit.rs'] },
    ]],
  },
];

export const PEDESTAL: PanelSpec[] = [
  {
    id: 'ped.eng', title: 'ENG', area: 'pedestal', docPage: 'pedestal/engine', grid: { col: 1, row: 1 },
    controls: [[
      { id: 'eng.fire1', label: 'ENG 1 FIRE', kind: 'annunciator', positions: [],
        upper: { text: 'FIRE', color: 'red', code: '(L:A32NX_FIRE_TEST_ENG1, Bool) (A:ENG ON FIRE:1, Bool) or', power: '1', source: 'Same condition as the ENG 1 FIRE pb light (A32NX_Interior_Fire.xml)', unverified: true } ,
        description: 'Red FIRE light: engine 1 fire warning (same detection as the overhead FIRE pb).', doc: 'pedestal/engine', heading: 'FIRE and FAULT Light:', impl: 'aux-sourced', unverified: ['lights'] },
      { id: 'eng.fault1', label: 'ENG 1 FAULT', kind: 'annunciator', positions: [],
        upper: { text: 'FAULT', color: 'amber', code: '(L:A32NX_ENG_1_START_FAULT, Bool)', power: '1', source: 'Start faults not modelled yet (Phase 4)', unverified: true },
        description: 'Amber FAULT light: HP fuel valve position disagrees, automatic start aborted, or thrust control malfunction.', doc: 'pedestal/engine', heading: 'FIRE and FAULT Light:', impl: 'stored-only', unverified: ['lights', 'systemEffects'] },
      master(1),
      { id: 'eng.modesel', label: 'MODE', kind: 'rotary', simVar: 'TURB ENG IGNITION SWITCH EX1:1', positions: pos(['CRANK', 0], ['NORM', 1], ['IGN/START', 2]), initial: 1,
        description: 'Engine mode selector. IGN/START: arms the automatic start (with ENG MASTER ON) and calls the ENG page. CRANK: allows a dry or wet crank with the MAN START pb. NORM: normal position after start; continuous ignition is selected automatically when needed.',
        doc: 'pedestal/engine', heading: 'ENG MODE selector', impl: 'fbw-rust', ecam: 'IGNITION memo in IGN/START (PseudoFWC.ts 0000070); SD calls ENG page (DmcSdPageLogic.ts).',
        normal: { coldDark: 'NORM', start: 'IGN/START', afterStart: 'NORM' }, source: [FADEC, API, 'fbw-a32nx/src/wasm/systems/a320_systems/src/pneumatic.rs'],
        unverified: ['interlocks'], interlocks: 'CRANK / manual start not modelled yet (FBW handles it in MSFS starter events).' },
      master(2),
      { id: 'eng.fire2', label: 'ENG 2 FIRE', kind: 'annunciator', positions: [],
        upper: { text: 'FIRE', color: 'red', code: '(L:A32NX_FIRE_TEST_ENG2, Bool) (A:ENG ON FIRE:2, Bool) or', power: '1', source: 'Same condition as the ENG 2 FIRE pb light (A32NX_Interior_Fire.xml)', unverified: true },
        description: 'Red FIRE light: engine 2 fire warning.', doc: 'pedestal/engine', heading: 'FIRE and FAULT Light:', impl: 'aux-sourced', unverified: ['lights'] },
      { id: 'eng.fault2', label: 'ENG 2 FAULT', kind: 'annunciator', positions: [],
        upper: { text: 'FAULT', color: 'amber', code: '(L:A32NX_ENG_2_START_FAULT, Bool)', power: '1', source: 'Start faults not modelled yet (Phase 4)', unverified: true },
        description: 'Amber FAULT light for engine 2.', doc: 'pedestal/engine', heading: 'FIRE and FAULT Light:', impl: 'stored-only', unverified: ['lights', 'systemEffects'] },
    ]],
  },
  LEVERS,
];
