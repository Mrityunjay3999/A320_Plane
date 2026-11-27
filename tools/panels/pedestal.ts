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
];
