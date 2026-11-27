// SPDX-License-Identifier: GPL-3.0-only
// Glareshield (SPEC 4.3): FCU and both EFIS control panels. FBW's FCU and autoflight
// logic is C++ (fbw-a32nx/src/wasm/fbw_a320/src/fcu) and is compiled in Phase 7; until
// then the FCU stores selections, shows managed/selected states and feeds the PFD/ND.
import { pos, type PanelSpec, type Spec } from './dsl';

const API = 'https://docs.flybywiresim.com/aircraft/a32nx/a32nx-api/a32nx-flightdeck-api/';
const FCU_SRC = 'fbw-a32nx/src/wasm/fbw_a320/src/fcu (C++, not yet compiled)';

const fcuPb = (id: string, label: string, v: string, desc: string, heading: string): Spec => ({
  id: `fcu.${id}`, label, kind: 'pb', simVar: v, positions: pos(['OFF', 0], ['ON', 1]), initial: 0,
  lower: { text: '▬', color: 'green', code: `(L:A32NX_${v}, Bool)`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool) (L:A32NX_ELEC_DC_2_BUS_IS_POWERED, Bool) or', source: 'Trainer-authored (FBW FCU light logic in C++)', unverified: true },
  description: desc, doc: 'glareshield/fcu', heading, impl: 'stored-only',
  systemEffects: 'Autoflight engagement logic is FBW C++ (Phase 7). The pb toggles its light and is stored.', unverified: ['systemEffects', 'lights', 'interlocks'],
  source: [FCU_SRC, `${API}#fcu-panel`],
});

const knob = (id: string, label: string, k: NonNullable<Spec['knob']>, desc: string, heading: string, initial: number): Spec => ({
  id: `fcu.${id}`, label, kind: 'fcuKnob', simVar: k.valueVar, positions: [], initial, knob: k,
  description: desc, doc: 'glareshield/fcu', heading, impl: k.format === 'qnh' ? 'aux-sourced' : 'stored-only',
  systemEffects: k.format === 'qnh' ? 'Sets the barometric reference: sim-core encodes it as the FCU ARINC 429 word FBW Rust ADIRS reads (FCU_LEFT/RIGHT_EIS_BARO_HPA), giving the baro-corrected altitude on the PFD.' : 'Selected target stored and shown on the FCU and PFD; guidance (FBW autoflight, C++) in Phase 7.',
  unverified: k.format === 'qnh' ? ['interlocks'] : ['systemEffects', 'interlocks'], source: [FCU_SRC, `${API}#fcu-panel`],
});

const efis = (side: 'L' | 'R'): Spec[] => {
  const n = side === 'L' ? 1 : 2;
  const who = side === 'L' ? 'CAPT' : 'F/O';
  return [
    { ...knob(`qnh${n}`, `${who} QNH`, { valueVar: `EFIS_${side}_BARO_HPA`, managedVar: `EFIS_${side}_BARO_STD`, min: 745, max: 1100, step: 1, format: 'qnh' },
      'Barometric reference. Turn to set QNH (hPa), push for STD (1013 standard setting), pull to return to QNH. The setting goes to the ADIRS for the baro-corrected altitude.', 'BARO REF', 1013), doc: 'glareshield/efis_control', id: `efis.qnh${n}` },
    { id: `efis.fd${n}`, label: `${who} FD`, kind: 'pb', simVar: `FD_${n}_ON`, positions: pos(['ON', 1], ['OFF', 0]), initial: 1,
      lower: { text: '▬', color: 'green', code: `(L:A32NX_FD_${n}_ON, Bool)`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'Trainer-authored', unverified: true },
      description: 'Flight director bars on the onside PFD.', doc: 'glareshield/efis_control', heading: 'FD pb', impl: 'stored-only', unverified: ['systemEffects', 'lights'] },
    { id: `efis.ls${n}`, label: `${who} LS`, kind: 'pb', simVar: `EFIS_LS_${n}`, positions: pos(['OFF', 0], ['ON', 1]), initial: 0,
      lower: { text: '▬', color: 'green', code: `(L:A32NX_EFIS_LS_${n}, Bool)`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'Trainer-authored', unverified: true },
      description: 'Shows the localizer and glide slope scales on the PFD.', doc: 'glareshield/efis_control', heading: 'LS pb', impl: 'stored-only', unverified: ['systemEffects', 'lights'] },
    ...['CSTR', 'WPT', 'VOR.D', 'NDB', 'ARPT'].map((o, i) => ({
      id: `efis.${o.replace('.', '').toLowerCase()}${n}`, label: o, kind: 'pb' as const, simVar: `EFIS_${side}_OPTION_${i}`, positions: pos(['OFF', 0], ['ON', 1]), initial: 0,
      lower: { text: '▬', color: 'green' as const, code: `(L:A32NX_EFIS_${side}_OPTION_${i}, Bool)`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'Trainer-authored', unverified: true },
      description: `Shows ${o === 'CSTR' ? 'flight plan constraints' : o === 'WPT' ? 'waypoints' : o === 'VOR.D' ? 'VOR and DME stations' : o === 'NDB' ? 'NDB stations' : 'airports'} on the ND (one option at a time).`, doc: 'glareshield/efis_control', heading: 'Option pbs', impl: 'stored-only' as const, unverified: ['systemEffects', 'lights'],
    })),
    { id: `efis.ndmode${n}`, label: `${who} ND MODE`, kind: 'rotary', simVar: `EFIS_${side}_ND_MODE`, positions: pos(['LS', 0], ['VOR', 1], ['NAV', 2], ['ARC', 3], ['PLAN', 4]), initial: 3,
      source: ['fbw-common/src/wasm/systems/systems/src/enhanced_gpwc/navigation_display.rs (mode u8 0..4)'],
      description: 'Navigation display mode: rose LS, rose VOR, rose NAV, ARC (forward sector) or PLAN (north up, centred on the selected waypoint).', doc: 'glareshield/efis_control', heading: 'Mode Selector', impl: 'fbw-rust', systemEffects: 'Read by FBW Rust EGPWC (terrain on ND) and drives the trainer ND.' },
    { id: `efis.range${n}`, label: `${who} ND RANGE`, kind: 'rotary', simVar: `EFIS_${side}_ND_RANGE`, positions: pos(['10', 0], ['20', 1], ['40', 2], ['80', 3], ['160', 4], ['320', 5]), initial: 0,
      source: ['fbw-common/src/wasm/systems/systems/src/enhanced_gpwc/navigation_display.rs (knob position = index into 10..320 NM table)'],
      description: 'ND range in nautical miles.', doc: 'glareshield/efis_control', heading: 'Range Selector', impl: 'fbw-rust', systemEffects: 'Read by FBW Rust EGPWC (ND terrain range) and drives the trainer ND.' },
    ...[1, 2].map((k) => ({
      id: `efis.navaid${k}_${n}`, label: `ADF/VOR ${k}`, kind: 'toggle' as const, simVar: `EFIS_${side}_NAVAID_${k}_MODE`, positions: pos(['VOR', 2], ['OFF', 0], ['ADF', 1]), initial: 0,
      description: `Shows bearing pointer ${k} for the selected ADF or VOR on the ND.`, doc: 'glareshield/efis_control', heading: 'ADF/VOR Switches', impl: 'stored-only' as const, unverified: ['systemEffects'],
    })),
  ];
};

export const GLARESHIELD: PanelSpec[] = [
  { id: 'glare.efis.l', title: 'EFIS CAPT', area: 'glareshield', docPage: 'glareshield/efis_control', grid: { col: 1, row: 1 }, controls: [efis('L')] },
  {
    id: 'glare.fcu', title: 'FCU', area: 'glareshield', docPage: 'glareshield/fcu', grid: { col: 2, row: 1 },
    controls: [[
      fcuPb('spdmach', 'SPD/MACH', 'FCU_SPD_MACH_IS_MACH', 'Switches the speed target between IAS and Mach.', 'SPD MACH pb'),
      fcuPb('loc', 'LOC', 'FCU_LOC_ARMED', 'Arms or engages the localizer mode.', 'LOC pb'),
      knob('spd', 'SPD', { valueVar: 'FCU_SPD_VALUE', managedVar: 'FCU_SPD_MANAGED', min: 100, max: 399, step: 1, format: 'spd' }, 'Speed knob: push for managed speed (dashes and dot), pull for selected speed, turn to change the value (1 kt steps).', 'SPD-MACH window', 100),
      knob('hdg', 'HDG/TRK', { valueVar: 'FCU_HDG_VALUE', managedVar: 'FCU_HDG_MANAGED', min: 0, max: 359, step: 1, wrap: true, format: 'hdg' }, 'Heading knob: push for managed navigation (NAV), pull for selected heading, turn to change the value (1° steps).', 'HDG/TRK window', 0),
      fcuPb('trkfpa', 'HDG-V/S / TRK-FPA', 'FCU_TRK_FPA_MODE', 'Toggles the HDG and V/S references to TRK and FPA (and the PFD flight path vector).', 'HDG-V/S / TRK-FPA pb'),
      fcuPb('ap1', 'AP 1', 'FCU_AP_1_LIGHT_ON', 'Engages or disengages autopilot 1.', 'AP pbs'),
      fcuPb('ap2', 'AP 2', 'FCU_AP_2_LIGHT_ON', 'Engages or disengages autopilot 2.', 'AP pbs'),
      fcuPb('athr', 'A/THR', 'FCU_ATHR_LIGHT_ON', 'Arms, engages or disconnects autothrust.', 'A/THR pb'),
      knob('alt', 'ALT', { valueVar: 'FCU_ALT_VALUE', managedVar: 'FCU_ALT_MANAGED', min: 100, max: 49000, step: 100, bigStepVar: 'FCU_ALT_INCREMENT_1000', bigStep: 1000, format: 'alt' }, 'Altitude knob: turn to set the target altitude (100 ft or 1000 ft steps with the outer selector), push for a managed climb/descent (dot), pull for an open climb/descent.', 'ALT window', 5000),
      { id: 'fcu.altinc', label: 'ALT 100/1000', kind: 'toggle', simVar: 'FCU_ALT_INCREMENT_1000', positions: pos(['100', 0], ['1000', 1]), initial: 1, description: 'Selects the altitude knob increment: 100 ft or 1000 ft.', doc: 'glareshield/fcu', heading: 'ALT window', impl: 'stored-only', unverified: ['systemEffects'] },
      fcuPb('metric', 'METRIC ALT', 'FCU_METRIC_ALT', 'Shows the selected altitude in metres on the ECAM.', 'METRIC ALT pb'),
      fcuPb('exped', 'EXPED', 'FCU_EXPED_ON', 'Expedite climb or descent.', 'EXPED pb'),
      knob('vs', 'V/S/FPA', { valueVar: 'FCU_VS_VALUE', managedVar: 'FCU_VS_MANAGED', min: -6000, max: 6000, step: 100, format: 'vs', pushSetsValue: 0 }, 'Vertical speed knob: pull to engage V/S (or FPA) with the selected value, push for an immediate level-off (V/S 0), turn to change the value (100 ft/min steps).', 'V/S/FPA window', 0),
      fcuPb('appr', 'APPR', 'FCU_APPR_ARMED', 'Arms the approach modes (LOC and G/S, or the FMS approach).', 'APPR pb'),
    ]],
  },
  { id: 'glare.efis.r', title: 'EFIS F/O', area: 'glareshield', docPage: 'glareshield/efis_control', grid: { col: 3, row: 1 }, controls: [efis('R')] },
];
