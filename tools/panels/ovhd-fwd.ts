// SPDX-License-Identifier: GPL-3.0-only
// Overhead panel, forward (SPEC section 4.1). Descriptions are written in our own
// words; the FBW docs page is linked as the reference. Variable names and light
// logic come from FBW code (GPL-3.0), cited per control.
import { pb, pos, type PanelSpec, type Spec } from './dsl';

const RS = 'fbw-a32nx/src/wasm/systems/a320_systems/src';
const CS = 'fbw-common/src/wasm/systems/systems/src';
const INTERIOR = 'fbw-a32nx/src/base/flybywire-aircraft-a320-neo/SimObjects/AirPlanes/FlyByWire_A320_NEO/model/A320_NEO_INTERIOR.xml';
const FIRE_XML = 'fbw-a32nx/src/behavior/src/A32NX_Interior_Fire.xml';
const API_DOC = 'https://docs.flybywiresim.com/aircraft/a32nx/a32nx-api/a32nx-flightdeck-api/';

// ---------------------------------------------------------------- ADIRS
const adirs: Spec[] = [];
for (const n of [1, 2, 3]) {
  adirs.push(
    pb({
      id: `adirs.ir${n}`, label: `IR ${n}`, on: 'ON', simVar: `OVHD_ADIRS_IR_${n}_PB_IS_ON`,
      xml: { template: 'A32NX_Interior_ADIRS.xml:52', id: String(n) },
      upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
      description: `Connects inertial reference ${n} outputs to the user systems. Released (OFF) isolates the IR outputs; FAULT shows an IR fault or an alignment problem.`,
      doc: 'ovhd/adirs', impl: 'fbw-rust', normal: { all: 'ON' },
      source: [`${CS}/navigation/adirs.rs`],
    }),
  );
}
for (const n of [1, 2, 3]) {
  adirs.push({
    id: `adirs.mode${n}`, label: `IR ${n} MODE`, kind: 'rotary', simVar: `OVHD_ADIRS_IR_${n}_MODE_SELECTOR_KNOB`,
    positions: pos(['OFF', 0], ['NAV', 1], ['ATT', 2]),
    description: `Mode selector for ADIRU ${n}. NAV starts a full alignment (duration depends on latitude); ATT gives attitude only and needs a manual heading; OFF removes power from the unit.`,
    doc: 'ovhd/adirs', impl: 'fbw-rust', timing: 'Alignment time from FBW ADIRS model (latitude dependent).',
    normal: { coldDark: 'OFF', preflight: 'NAV' },
    effects: [{ name: 'NAV starts alignment on DC power', preset: 'batteries', steps: [{ select: [`adirs.mode${n}`, 'NAV'] }, { wait: 3000 }, { expect: ['ADIRS_REMAINING_IR_ALIGNMENT_TIME', '>', 0] }], source: `${CS}/navigation/adirs.rs` }],
    source: [`${CS}/navigation/adirs.rs`, `${API_DOC}#adirs-panel`],
  });
}
for (const n of [1, 2, 3]) {
  adirs.push(
    pb({
      id: `adirs.adr${n}`, label: `ADR ${n}`, on: 'ON', simVar: `OVHD_ADIRS_ADR_${n}_PB_IS_ON`,
      xml: { template: 'A32NX_Interior_ADIRS.xml:75', id: String(n) },
      upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
      description: `Connects air data reference ${n} outputs. Released (OFF) isolates the ADR outputs; FAULT shows an ADR fault.`,
      doc: 'ovhd/adirs', impl: 'fbw-rust', normal: { all: 'ON' }, source: [`${CS}/navigation/adirs.rs`],
    }),
  );
}
adirs.push({
  id: 'adirs.onbat', label: 'ON BAT', kind: 'annunciator', positions: [],
  xml: { node: 'PUSH_OVHD_ADIRS' }, upper: { text: 'ON BAT', color: 'amber' },
  description: 'Comes on when at least one ADIRU is being supplied by the aircraft battery only (it also comes on briefly at the start of an alignment).',
  doc: 'ovhd/adirs', impl: 'fbw-rust', source: [`${CS}/navigation/adirs.rs`],
});
adirs.push({
  id: 'adirs.cdu', label: 'CDU DATA', kind: 'rotary', positions: pos(['TEST', 0], ['TK/GS', 1], ['PPOS', 2], ['WIND', 3], ['HDG', 4], ['STS', 5]),
  simVar: 'ADIRS_CDU_DATA_SELECTOR', initial: 1,
  description: 'ADIRS control/display unit with DATA and SYS selectors and keypad. Not modelled by FlyByWire (the A32NX flight deck has no CDU); the selectors are stored but drive nothing yet.',
  doc: 'ovhd/adirs', impl: 'stored-only', unverified: ['positions', 'simWrites', 'systemEffects', 'lights'],
});

// ---------------------------------------------------------------- FLT CTL
function fltCtl(c: 'ELAC' | 'SEC' | 'FAC', n: number): Spec {
  const tpl = { ELAC: 7, SEC: 29, FAC: 51 }[c];
  return pb({
    id: `fltctl.${c.toLowerCase()}${n}`, label: `${c} ${n}`, on: 'ON', simVar: `${c}_${n}_PUSHBUTTON_PRESSED`, initial: 1,
    xml: { template: `A32NX_Interior_EFCS.xml:${tpl}`, id: String(n) },
    upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: `Engages or disengages flight control computer ${c} ${n}. OFF disengages it (and resets it when pushed again); FAULT shows a detected failure or a disagreement after self-test.`,
    effects: [
      ...(c === 'ELAC' && n === 1 || c === 'SEC' && n === 1 || c === 'FAC' && n === 1 ? [] : [{ name: 'FAULT lit on batteries (DC 2 unpowered)', preset: 'batteries' as const, steps: [{ wait: 100 }, { light: [`fltctl.${c.toLowerCase()}${n}`, 'upper', true] as [string, 'upper', boolean] }], source: 'packages/sim-core/src/aux_systems.rs (stand-in) + A32NX_Interior_EFCS.xml' }]),
      { name: 'FAULT out once its supply is powered (EXT PWR)', preset: 'extPwr', steps: [{ wait: 200 }, { light: [`fltctl.${c.toLowerCase()}${n}`, 'upper', false] }], source: 'packages/sim-core/src/aux_systems.rs (stand-in) + A32NX_Interior_EFCS.xml' },
    ],
    doc: 'ovhd/flight-control-computer', impl: 'aux-unverified',
    systemEffects: 'FBW implements the ELAC/SEC/FAC computers in C++ (fbw-a32nx/src/wasm/fbw_a320), compiled in a later phase. Until then the trainer derives the computer health from the pb and its supply bus.',
    unverified: ['systemEffects', 'controlPower'],
    normal: { all: 'ON' }, source: ['fbw-a32nx/src/behavior/src/A32NX_Interior_EFCS.xml'],
  });
}

// ---------------------------------------------------------------- EVAC
const evac: Spec[] = [
  {
    id: 'evac.command', label: 'EVAC COMMAND', kind: 'guardedPb', simVar: 'EVAC_COMMAND_TOGGLE', positions: pos(['NORM', 1], ['ON', 0]), initial: 1,
    guard: 'local', xml: { node: 'PUSH_OVHD_EVAC_COMMAND' },
    upper: { text: 'EVAC', color: 'red' }, lower: { text: 'ON', color: 'white' },
    description: 'Triggers the evacuation alert in the cabin and cockpit. EVAC flashes red while the command is active; ON shows the command has been given.',
    doc: 'ovhd/evacuation', impl: 'stored-only', unverified: ['systemEffects', 'sounds'], normal: { all: 'NORM (guard closed)' },
  },
  {
    id: 'evac.horn', label: 'HORN SHUT OFF', kind: 'pb', simVar: 'PUSH_OVHD_EVAC_HORN', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Silences the evacuation horn in the cockpit.', doc: 'ovhd/evacuation', impl: 'stored-only', unverified: ['systemEffects', 'sounds'],
  },
  {
    id: 'evac.captpurs', label: 'CAPT / CAPT & PURS', kind: 'toggle', simVar: 'EVAC_CAPT_PURS_SWITCH', positions: pos(['CAPT & PURS', 1], ['CAPT', 0]), initial: 1,
    description: 'Selects who can trigger the evacuation alert: the cockpit only (CAPT) or the cockpit and the purser station (CAPT & PURS).',
    doc: 'ovhd/evacuation', impl: 'stored-only', unverified: ['simWrites', 'systemEffects'],
  },
];

// ---------------------------------------------------------------- EMER ELEC PWR
const emerElec: Spec[] = [
  {
    id: 'emerelec.ratfault', label: 'RAT & EMER GEN', kind: 'annunciator', positions: [], xml: { node: 'PUSH_OVHD_EMERELECPWR_RAT' },
    upper: { text: 'FAULT', color: 'red' },
    description: 'Red FAULT when the emergency generator is not supplying power with AC BUS 1 and 2 lost (not shown with the nose gear compressed).',
    doc: 'ovhd/emergency-electric', heading: 'FAULT LIGHT:', impl: 'fbw-rust', source: [`${RS}/electrical/mod.rs`],
  },
  {
    id: 'emerelec.mantest', label: 'EMER GEN TEST', kind: 'guardedPb', simVar: 'EMERELECPWR_GEN_TEST', momentary: true, guard: 'local', positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Maintenance test of the emergency generator (needs the blue hydraulic system pressurised). Guarded.',
    doc: 'ovhd/emergency-electric', heading: 'EMER GEN TEST (guarded)', impl: 'stored-only', unverified: ['systemEffects'],
  },
  pb({
    id: 'emerelec.gen1line', label: 'GEN 1 LINE', on: 'ON', simVar: 'OVHD_EMER_ELEC_GEN_1_LINE_PB_IS_ON', xml: { node: 'PUSH_OVHD_EMERELECPWR_GEN1' },
    upper: { text: 'SMOKE', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'OFF opens the generator 1 line contactor: AC BUS 1 is then fed from AC BUS 2 through the bus tie, while generator 1 keeps powering one fuel pump in each wing tank. SMOKE shows smoke in the avionics ventilation duct.',
    doc: 'ovhd/emergency-electric', heading: 'GEN 1 LINE', impl: 'fbw-rust', normal: { all: 'ON' }, source: [`${RS}/electrical/mod.rs`],
  }),
  {
    id: 'emerelec.manon', label: 'MAN ON', kind: 'guardedPb', simVar: 'OVHD_EMER_ELEC_RAT_AND_EMER_GEN_IS_PRESSED', momentary: true, guard: 'local', positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Deploys the ram air turbine manually and couples the emergency generator to the network. Guarded. RAT deployment cannot be undone in flight.',
    doc: 'ovhd/emergency-electric', heading: 'MAN ON (guarded)', impl: 'fbw-rust', interlocks: 'RAT stays deployed (one-way) until instructor reset.',
    source: [`${RS}/electrical/mod.rs`, `${RS}/hydraulic/mod.rs`],
  },
];

// ---------------------------------------------------------------- GPWS
const gpws: Spec[] = [
  ['TERR', 'GPWS_TERR_OFF', 'PUSH_OVHD_GPWS_TERR', 'Terrain:', 'Switches the terrain awareness and display functions (predictive) on or off.'],
  ['SYS', 'GPWS_SYS_OFF', 'PUSH_OVHD_GPWS_SYS', 'SYS:', 'Switches all basic GPWS modes on or off.'],
  ['G/S MODE', 'GPWS_GS_OFF', 'PUSH_OVHD_GPWS_GSMODE', 'G/S MODE:', 'Inhibits the glide slope deviation alert (mode 5) when OFF.'],
  ['FLAP MODE', 'GPWS_FLAP_OFF', 'PUSH_OVHD_GPWS_FLAP', 'FLAP MODE:', 'Inhibits the "too low flaps" alert when OFF, e.g. for a landing with flaps not in landing configuration.'],
].map(([label, v, node, heading, desc]) =>
  ({
    id: `gpws.${label.toLowerCase().replace(/[^a-z]/g, '')}`, label, kind: 'pb' as const, simVar: v, positions: pos(['ON', 0], ['OFF', 1]),
    xml: { node }, upper: node.endsWith('TERR') || node.endsWith('SYS') ? { text: 'FAULT', color: 'amber' as const } : undefined, lower: { text: 'OFF', color: 'white' as const, code: `(L:A32NX_${v}, Bool)`, source: `${INTERIOR} ${node} TOGGLE_SIMVAR` },
    description: desc, doc: 'ovhd/gpws', heading, impl: 'fbw-rust' as const, normal: { all: 'ON' }, source: [`${CS}/enhanced_gpwc`, `${CS}/surveillance/egpws`],
  }),
);
gpws.push({
  id: 'gpws.ldgflap3', label: 'LDG FLAP 3', kind: 'pb', simVar: 'GPWS_FLAPS3', positions: pos(['OFF', 0], ['ON', 1]), xml: { node: 'PUSH_OVHD_GPWS_LDG' },
  lower: { text: 'ON', color: 'blue', code: '(L:A32NX_GPWS_FLAPS3, Bool)', source: `${INTERIOR} PUSH_OVHD_GPWS_LDG TOGGLE_SIMVAR` },
  description: 'Tells the GPWS that CONF 3 is the landing configuration, so the flap mode alert is not triggered in CONF 3.',
  doc: 'ovhd/gpws', heading: 'LDG FLAP 3:', impl: 'fbw-rust', normal: { all: 'OFF unless CONF 3 landing' }, source: [`${CS}/enhanced_gpwc`],
});

// ---------------------------------------------------------------- RCDR
const rcdr: Spec[] = [
  {
    id: 'rcdr.gndctl', label: 'GND CTL', kind: 'pb', simVar: 'RCDR_GROUND_CONTROL_ON', positions: pos(['AUTO', 0], ['ON', 1]), xml: { node: 'PUSH_OVHD_RCDR_GNDCTL' },
    lower: { text: 'ON', color: 'blue' },
    description: 'Powers the cockpit voice and flight data recorders on the ground. In AUTO they run on the ground only once an engine is started, and always in flight.',
    doc: 'ovhd/voice-recorder', impl: 'stored-only', unverified: ['systemEffects'],
  },
  {
    id: 'rcdr.cvrerase', label: 'CVR ERASE', kind: 'pb', simVar: 'RCDR_CVR_ERASE', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Erases the voice recording when held for about 2 s, only on the ground with the parking brake set. Not modelled by FlyByWire.',
    doc: 'ovhd/voice-recorder', impl: 'stored-only', unverified: ['simWrites', 'systemEffects', 'interlocks', 'timing'],
  },
  {
    id: 'rcdr.cvrtest', label: 'CVR TEST', kind: 'pb', simVar: 'RCDR_TEST', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Tests the cockpit voice recorder; a test tone is heard through the cockpit loudspeakers when it is powered and the parking brake is set.',
    doc: 'ovhd/voice-recorder', impl: 'stored-only', unverified: ['systemEffects', 'sounds'],
  },
];

// ---------------------------------------------------------------- OXYGEN
const oxygen: Spec[] = [
  {
    id: 'oxy.maskmanon', label: 'MASK MAN ON', kind: 'guardedPb', simVar: 'OXYGEN_MASKS_DEPLOYED', momentary: false, positions: pos(['AUTO', 0], ['ON', 1]), guard: 'local',
    description: 'Manually releases the cabin oxygen masks (they also drop automatically above a cabin altitude of about 14 000 ft). Guarded.',
    doc: 'ovhd/oxygen', heading: 'MASK MAN ON:', impl: 'stored-only', oneWay: true, unverified: ['systemEffects', 'interlocks'],
  },
  {
    id: 'oxy.passenger', label: 'PASSENGER SYS ON', kind: 'annunciator', positions: [], xml: { node: 'PUSH_OVHD_OXYGEN_PASSENGER' },
    upper: { text: 'SYS ON', color: 'white' },
    description: 'Shows that the passenger oxygen masks have been released (automatically or manually).',
    doc: 'ovhd/oxygen', heading: 'PASSENGER SYS ON:', impl: 'stored-only', unverified: ['systemEffects'],
  },
  {
    id: 'oxy.crew', label: 'CREW SUPPLY', kind: 'pb', simVar: 'PUSH_OVHD_OXYGEN_CREW', positions: pos(['ON', 1], ['OFF', 0]), initial: 0, xml: { node: 'PUSH_OVHD_OXYGEN_CREW' },
    lower: { text: 'OFF', color: 'white', code: '(L:PUSH_OVHD_OXYGEN_CREW, Bool) !', source: `${INTERIOR} PUSH_OVHD_OXYGEN_CREW TOGGLE_SIMVAR`, unverified: true },
    description: 'Opens the crew oxygen supply valve. OFF (white) when the valve is closed; it is set ON during the cockpit preparation.',
    doc: 'ovhd/oxygen', heading: 'CREW SUPPLY:', impl: 'stored-only', unverified: ['systemEffects'], normal: { coldDark: 'OFF', preflight: 'ON' },
  },
  {
    id: 'oxy.tmrreset', label: 'TMR RESET', kind: 'pb', simVar: 'OXYGEN_TMR_RESET', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), xml: { node: 'PUSH_OXYGEN_TWRRESET' },
    upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'ON', color: 'white' },
    description: 'Resets the passenger oxygen timer; FAULT shows a timer fault.',
    doc: 'ovhd/oxygen', impl: 'stored-only', unverified: ['systemEffects'],
  },
];

// ---------------------------------------------------------------- CALLS
const calls: Spec[] = [
  ...(['MECH', 'FWD', 'AFT', 'ALL'] as const).map((c) => ({
    id: `calls.${c.toLowerCase()}`, label: c, kind: 'pb' as const, simVar: `PUSH_OVHD_CALLS_${c}`, momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
    description: c === 'MECH' ? 'Calls the ground mechanic (external horn sounds while pressed).' : c === 'ALL' ? 'Calls all cabin attendant stations.' : `Calls the ${c === 'FWD' ? 'forward' : 'aft'} cabin attendant station.`,
    doc: 'ovhd/calls', heading: c === 'ALL' ? 'All' : c === 'MECH' ? 'MECH' : 'FWD/AFT', impl: 'stored-only' as const, unverified: ['systemEffects', 'sounds'],
  })),
  {
    id: 'calls.emer', label: 'EMER CALL', kind: 'guardedPb', simVar: 'CALLS_EMER_ON', positions: pos(['OFF', 0], ['ON', 1]), guard: 'CALLS_EMER_ON_LOCK', xml: { node: 'PUSH_OVHD_CALLS_EMER' },
    upper: { text: 'CALL', color: 'amber' }, lower: { text: 'ON', color: 'white' },
    description: 'Emergency call to all cabin attendant stations; the lights flash while the call is active.',
    doc: 'ovhd/calls', heading: 'EMER', impl: 'stored-only', unverified: ['systemEffects', 'sounds'],
  },
];

// ---------------------------------------------------------------- WIPERS
const wiper = (side: 'L' | 'R', who: string): Spec[] => [
  {
    id: `wiper.${side.toLowerCase()}`, label: `WIPER ${who}`, kind: 'rotary', simVar: `WIPER_${side}_SELECTOR`, positions: pos(['OFF', 0], ['SLOW', 1], ['FAST', 2]),
    description: 'Selects the windshield wiper speed. In OFF the wiper parks out of the field of view.',
    doc: 'ovhd/wipers', heading: 'WIPER SELECTOR:', impl: 'stored-only', unverified: ['simWrites', 'systemEffects'],
    source: [`${API_DOC}#wiper-panel (MSFS circuit 77/80, power setting 0/75/100)`],
  },
  {
    id: `wiper.rplnt${side.toLowerCase()}`, label: `RAIN RPLNT ${who}`, kind: 'pb', simVar: `RAIN_REPELLENT_${side === 'L' ? 'LEFT' : 'RIGHT'}_ON`, momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Sprays rain repellent on the windshield (inhibited on the ground with engines stopped).',
    doc: 'ovhd/wipers', heading: 'RAIN RPLNT', impl: 'stored-only', unverified: ['systemEffects', 'interlocks'],
  },
];

// ---------------------------------------------------------------- FIRE
function fireGroup(ty: 'ENG' | 'APU', id: '1' | '2' | ''): Spec[] {
  const name = ty === 'APU' ? 'APU' : `ENG ${id}`;
  const key = `${ty}${id}`;
  const fireCode = ty === 'APU'
    ? `(L:A32NX_FIRE_TEST_APU, Bool) (L:A32NX_APU_ON_FIRE, Bool) or`
    : `(L:A32NX_FIRE_TEST_ENG${id}, Bool) (A:ENG ON FIRE:${id}, Bool) 1 == or`;
  const agents = ty === 'APU' ? [1] : [1, 2];
  return [
    {
      id: `fire.${key.toLowerCase()}`, label: `${name} FIRE`, kind: 'firePb', simVar: `FIRE_BUTTON_${key}`, positions: pos(['IN', 0], ['RELEASED OUT', 1]),
      guard: `FIRE_GUARD_${key}`, oneWay: true,
      upper: { text: 'FIRE', color: 'red', code: fireCode, power: '1', source: `${FIRE_XML} FBW_Airbus_FIRE_BUTTON (SEQ1_POWERED=1, ON_FIRE)`, note: ty === 'APU' ? 'APU fire detection variable is trainer-owned (MSFS provides fire state).' : 'ENG ON FIRE is an MSFS variable; the trainer sets it from fire failures.' },
      description: `Guarded. The red light comes on with ${name} fire warning. Releasing it out silences the aural warning, arms the extinguisher squibs and isolates the ${ty === 'APU' ? 'APU (fuel, bleed, generator)' : 'engine (fuel LP valve, hydraulic fire valve, bleed and pack valves, generator)'}. Cannot be pushed back (instructor reset).`,
      doc: 'ovhd/fire', heading: ty === 'APU' ? 'APU FIRE' : 'ENG 1 + 2 FIRE', impl: 'fbw-rust',
      systemEffects: ty === 'ENG' ? 'FBW Rust reads FIRE_BUTTON_ENGx: hydraulic fire shut-off valve closes, bleed/pack isolation, generator.' : 'FBW Rust reads FIRE_BUTTON_APU: APU shutdown, bleed and generator isolation.',
      interlocks: 'Guard must be lifted first. One-way per FBW API ("Can\'t be reset").',
      effects: ty === 'ENG' ? [{ name: 'Releasing the fire pb closes the hydraulic fire valve', preset: 'extPwr', steps: [{ expect: [`HYD_${id === '1' ? 'GREEN' : 'YELLOW'}_PUMP_1_FIRE_VALVE_OPENED`, '==', 1] }, { press: `fire.${key.toLowerCase()}` }, { wait: 2000 }, { expect: [`HYD_${id === '1' ? 'GREEN' : 'YELLOW'}_PUMP_1_FIRE_VALVE_OPENED`, '==', 0] }], source: `${RS}/hydraulic/mod.rs` }] : [],
      normal: { all: 'IN, guard closed' }, source: [FIRE_XML, `${API_DOC}#fire-panel`],
    },
    ...agents.map((a) => ({
      id: `fire.${key.toLowerCase()}agent${a}`, label: ty === 'APU' ? 'AGENT' : `AGENT ${a}`, kind: 'pb' as const, simVar: `FIRE_${key}_AGENT${a}_PB_PRESSED`, momentary: true,
      positions: pos(['PRESS', 1], ['REL', 0]),
      upper: { text: 'SQUIB', color: 'white' as const, code: `(L:A32NX_FIRE_TEST_${key}, Bool) (L:A32NX_FIRE_BUTTON_${key}, Bool) or`, source: `${FIRE_XML} FBW_Airbus_FIRE_AGENT SEQ1_CODE` },
      lower: { text: 'DISCH', color: 'amber' as const, code: `(L:A32NX_FIRE_TEST_${key}, Bool) (L:A32NX_FIRE_${key}_AGENT${a}_Discharge) or`, source: `${FIRE_XML} FBW_Airbus_FIRE_AGENT SEQ2_CODE` },
      description: `Discharges fire bottle ${a} into the ${ty === 'APU' ? 'APU' : 'engine'} nacelle. Only works once the ${name} FIRE pb has been released out (SQUIB lit). DISCH shows the bottle has lost pressure. Cannot be undone.`,
      doc: 'ovhd/fire', heading: ty === 'APU' ? 'APU AGENT' : 'ENG 1 + 2 AGENT 1 + 2', impl: 'aux-sourced' as const,
      interlocks: `No effect unless FIRE_BUTTON_${key} = 1 (FBW_Airbus_FIRE_AGENT LEFT_SINGLE_CODE).`,
      effects: [
        { name: 'Agent has no effect before the FIRE pb is released', preset: 'batteries', steps: [{ press: `fire.${key.toLowerCase()}agent${a}` }, { wait: 200 }, { expect: [`FIRE_${key}_AGENT${a}_Discharge`, '==', 0] }], source: FIRE_XML },
        { name: 'Agent discharges after the FIRE pb is released', preset: 'batteries', steps: [{ press: `fire.${key.toLowerCase()}` }, { wait: 200 }, { light: [`fire.${key.toLowerCase()}agent${a}`, 'upper', true] }, { press: `fire.${key.toLowerCase()}agent${a}` }, { wait: 200 }, { expect: [`FIRE_${key}_AGENT${a}_Discharge`, '==', 1] }, { light: [`fire.${key.toLowerCase()}agent${a}`, 'lower', true] }], source: FIRE_XML },
      ],
      source: [FIRE_XML], timing: 'Real squib discharge/pressure drop time not modelled by FBW (instant latch).', unverified: ['timing'],
    })),
    {
      id: `fire.${key.toLowerCase()}test`, label: 'TEST', kind: 'pb', simVar: `FIRE_TEST_${key}`, momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
      description: `Tests the ${name} fire detection and extinguishing circuits: FIRE light, SQUIB and DISCH lights, master warning and the continuous chime while pressed.`,
      doc: 'ovhd/fire', heading: ty === 'APU' ? 'APU TEST' : 'ENG 1 + 2 TEST', impl: 'aux-sourced',
      effects: [{ name: 'TEST lights the FIRE and agent lights', preset: 'batteries', steps: [{ set: [`FIRE_TEST_${key}`, 1] }, { wait: 100 }, { light: [`fire.${key.toLowerCase()}`, 'upper', true] }, { light: [`fire.${key.toLowerCase()}agent1`, 'upper', true] }, { light: [`fire.${key.toLowerCase()}agent1`, 'lower', true] }], source: FIRE_XML }],
      ecam: 'Fire warning ECAM/MASTER WARN/CRC during test: Phase 4 (FWC).', source: [FIRE_XML], unverified: ['ecam', 'sounds'],
    },
  ];
}

// ---------------------------------------------------------------- HYD
const hyd: Spec[] = [
  pb({ id: 'hyd.eng1pump', label: 'ENG 1 PUMP', simVar: 'OVHD_HYD_ENG_1_PUMP_PB_IS_AUTO', xml: { node: 'PUSH_OVHD_HYD_ENG1PUMP' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Green system engine-driven pump. AUTO: the pump pressurises whenever engine 1 turns. OFF depressurises the pump. FAULT: low pressure, reservoir low level/low air pressure, or overheat (not shown when the engine is stopped).',
    doc: 'ovhd/hyd', heading: 'ENG 1 + 2 PUMP', impl: 'fbw-rust', failureModes: [29000, 29003, 29006, 29009], normal: { all: 'AUTO' }, source: [`${RS}/hydraulic/mod.rs`] }),
  { id: 'hyd.ratmanon', label: 'RAT MAN ON', kind: 'guardedPb', simVar: 'OVHD_HYD_RAT_MAN_ON_IS_PRESSED', momentary: true, guard: 'local', positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Deploys the ram air turbine to pressurise the blue system. Guarded. The RAT cannot be stowed in flight.', doc: 'ovhd/hyd', heading: 'RAT MAN ON', impl: 'fbw-rust', interlocks: 'One-way (RAT deployment).', source: [`${RS}/hydraulic/mod.rs`] },
  pb({ id: 'hyd.bluepump', label: 'BLUE ELEC PUMP', simVar: 'OVHD_HYD_EPUMPB_PB_IS_AUTO', xml: { node: 'PUSH_OVHD_HYD_ELECPUMP' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Blue system electric pump. AUTO: runs with AC power in flight, or on the ground once an engine is running (or with BLUE PUMP OVRD). FAULT: low pressure, reservoir or overheat condition.',
    doc: 'ovhd/hyd', heading: 'BLUE ELEC PUMP', impl: 'fbw-rust', normal: { all: 'AUTO' }, source: [`${RS}/hydraulic/mod.rs`] }),
  pb({ id: 'hyd.ptu', label: 'PTU', simVar: 'OVHD_HYD_PTU_PB_IS_AUTO', xml: { node: 'PUSH_OVHD_HYD_PTU' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Power transfer unit between green and yellow. AUTO arms it: it runs by itself when the pressure difference exceeds about 500 psi. FAULT: green or yellow reservoir overheat, low air pressure or low level.',
    doc: 'ovhd/hyd', heading: 'PTU', impl: 'fbw-rust', normal: { all: 'AUTO' }, sounds: 'PTU "barking" when running (Phase 9 sound engine).', unverified: ['sounds'], source: [`${RS}/hydraulic/mod.rs`] }),
  pb({ id: 'hyd.eng2pump', label: 'ENG 2 PUMP', simVar: 'OVHD_HYD_ENG_2_PUMP_PB_IS_AUTO', xml: { node: 'PUSH_OVHD_HYD_ENG2PUMP' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Yellow system engine-driven pump; behaves like ENG 1 PUMP for engine 2.', doc: 'ovhd/hyd', heading: 'ENG 1 + 2 PUMP', impl: 'fbw-rust', normal: { all: 'AUTO' }, source: [`${RS}/hydraulic/mod.rs`] }),
  { id: 'hyd.yellowpump', label: 'YELLOW ELEC PUMP', kind: 'pb', simVar: 'OVHD_HYD_EPUMPY_PB_IS_AUTO', positions: pos(['AUTO', 1], ['ON', 0]), xml: { node: 'PUSH_OVHD_HYD_ELECPUMPY' },
    upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'ON', color: 'blue' },
    description: 'Yellow system electric pump. ON runs the pump (e.g. for ground operation of the yellow system). In AUTO it also runs automatically when the cargo door is operated. FAULT: low pressure, reservoir or overheat condition.',
    doc: 'ovhd/hyd', heading: 'YELLOW ELEC PUMP', impl: 'fbw-rust', normal: { all: 'AUTO (light out)' },
    effects: [{ name: 'Yellow elec pump pressurises the yellow system on AC power', preset: 'extPwr', steps: [{ select: ['hyd.yellowpump', 'ON'] }, { wait: 10000 }, { expect: ['HYD_YELLOW_SYSTEM_1_SECTION_PRESSURE', '>', 2500] }], source: `${RS}/hydraulic/mod.rs` }],
    source: [`${RS}/hydraulic/mod.rs`] },
];

// ---------------------------------------------------------------- FUEL
const fuelPump = (id: string, label: string, idx: number, heading: string): Spec => ({
  id, label, kind: 'pb', simVar: `FUELSYSTEM PUMP SWITCH:${idx}`, positions: pos(['ON', 1], ['OFF', 0]), initial: 1,
  upper: { text: 'FAULT', color: 'amber', code: `(A:FUELSYSTEM PUMP SWITCH:${idx}, Bool) (A:FUELSYSTEM PUMP ACTIVE:${idx}, Bool) ! and`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'Paraphrased from FBW docs ovhd/fuel (FAULT = low delivery pressure); expression is trainer-authored', unverified: true },
  lower: { text: 'OFF', color: 'white', code: `(A:FUELSYSTEM PUMP SWITCH:${idx}, Bool) !`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'Trainer-authored from FBW docs ovhd/fuel', unverified: true },
  description: 'Wing tank fuel pump. ON: pump runs when its AC bus is powered. OFF (white): pump stopped. FAULT (amber): low delivery pressure with the pump selected ON.',
  doc: 'ovhd/fuel', heading, impl: 'aux-unverified', controlPower: 'AC 1 (pumps 1) / AC 2 (pumps 2) — assumed',
  systemEffects: 'Feeds FBW Rust fuel model through FUELSYSTEM PUMP ACTIVE (MSFS circuit logic replaced by trainer aux logic).',
  normal: { coldDark: 'ON (lights only when powered)', all: 'ON' }, unverified: ['controlPower', 'lights', 'systemEffects'],
  source: [`${API_DOC}#fuel-panel`, 'packages/sim-core/src/aux_systems.rs'],
});
const fuel: Spec[] = [
  fuelPump('fuel.l1', 'L TK PUMP 1', 2, 'L + R TK PUMPS 1 + 2'), fuelPump('fuel.l2', 'L TK PUMP 2', 5, 'L + R TK PUMPS 1 + 2'),
  { id: 'fuel.modesel', label: 'MODE SEL', kind: 'pb', simVar: 'OVHD_FUEL_MODESEL_MANUAL', positions: pos(['AUTO', 0], ['MAN', 1]), initial: 0, xml: { node: 'PUSH_OVHD_FUEL_MODESEL' },
    upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'MAN', color: 'white' },
    description: 'Centre tank transfer mode. AUTO: centre tank jet pumps are controlled automatically (wing tanks kept full). MAN: the CTR TK pb control the transfer. FAULT: centre tank has fuel while a wing tank is below its threshold in AUTO.',
    doc: 'ovhd/fuel', heading: 'MODE SEL', impl: 'stored-only', unverified: ['systemEffects'], normal: { all: 'AUTO' } },
  { ...fuelPump('fuel.c1', 'CTR TK PUMP 1', 9, 'CTR TK PUMP 1 + 2'), simVar: 'FUELSYSTEM VALVE SWITCH:9',
    upper: { text: 'FAULT', color: 'amber', code: '0', power: '1', source: 'Not modelled (neo jet pumps)', unverified: true },
    lower: { text: 'OFF', color: 'white', code: '(A:FUELSYSTEM VALVE SWITCH:9, Bool) !', power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'Trainer-authored', unverified: true },
    description: 'Centre tank transfer (neo: jet pump valve). ON allows transfer to the wing tank under MODE SEL control; OFF stops it.' },
  { ...fuelPump('fuel.c2', 'CTR TK PUMP 2', 10, 'CTR TK PUMP 1 + 2'), simVar: 'FUELSYSTEM VALVE SWITCH:10',
    upper: { text: 'FAULT', color: 'amber', code: '0', power: '1', source: 'Not modelled (neo jet pumps)', unverified: true },
    lower: { text: 'OFF', color: 'white', code: '(A:FUELSYSTEM VALVE SWITCH:10, Bool) !', power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'Trainer-authored', unverified: true },
    description: 'Centre tank transfer (neo: jet pump valve) for the right side.' },
  { id: 'fuel.xfeed', label: 'X FEED', kind: 'pb', simVar: 'FUELSYSTEM VALVE SWITCH:3', positions: pos(['OFF', 0], ['ON', 1]), initial: 0,
    upper: { text: 'OPEN', color: 'green', code: '(A:FUELSYSTEM VALVE OPEN:3, Bool)', power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: `${API_DOC}#fuel-panel (FUELSYSTEM VALVE OPEN:3)`, unverified: true },
    lower: { text: 'ON', color: 'blue', code: '(A:FUELSYSTEM VALVE SWITCH:3, Bool)', power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: `${API_DOC}#fuel-panel (FUELSYSTEM VALVE SWITCH:3)`, unverified: true },
    description: 'Crossfeed valve. ON (blue) commands the valve open; OPEN (green) when it is fully open. Lets either engine be fed from either side.',
    doc: 'ovhd/fuel', heading: 'X FEED', impl: 'aux-unverified', unverified: ['systemEffects', 'timing'],
    systemEffects: 'Valve travel modelled by MSFS in FBW; trainer opens the valve immediately (aux). To be replaced by FBW fuel valve model.', normal: { all: 'OFF' } },
  fuelPump('fuel.r1', 'R TK PUMP 1', 3, 'L + R TK PUMPS 1 + 2'), fuelPump('fuel.r2', 'R TK PUMP 2', 6, 'L + R TK PUMPS 1 + 2'),
];

// ---------------------------------------------------------------- ELEC
const bat = (n: number): Spec[] => [
  {
    id: `elec.bat${n}v`, label: `BAT ${n}`, kind: 'display', positions: [],
    display: { simVar: `ELEC_BAT_${n}_POTENTIAL`, format: '0.0', power: '(L:A32NX_ELEC_DC_BAT_BUS_IS_POWERED, Bool) (L:A32NX_ELEC_DC_HOT_1_BUS_IS_POWERED, Bool) or', source: 'Trainer assumption: indicator works whenever the battery is connected to a hot bus' },
    description: `Shows battery ${n} voltage (normal 25-31 V).`, doc: 'ovhd/elec', heading: 'BAT 1 + 2', impl: 'fbw-rust', unverified: ['lightPower'],
    source: [`${CS}/electrical/battery.rs`, 'fbw-a32nx/src/systems/instruments/src/BAT'],
  },
  pb({
    id: `elec.bat${n}`, label: `BAT ${n}`, simVar: `OVHD_ELEC_BAT_${n}_PB_IS_AUTO`, xml: { template: 'A32NX_Interior_Elec.xml:65', id: String(n) },
    upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: `Battery ${n} charge limiter. AUTO: the limiter connects the battery to the DC BAT bus when needed (APU start, battery charging, AC lost at low speed). OFF: limiter off and contactor open; the hot bus stays powered. FAULT: charging current out of limits (contactor opens).`,
    doc: 'ovhd/elec', heading: 'BAT 1 + 2', impl: 'fbw-rust', timing: 'BCL startup delay 1 s (battery_charge_limiter.rs Off::STARTUP_DELAY_IN_SECONDS).',
    controlPower: 'Battery charge limiter is supplied by its hot bus.', normal: { coldDark: 'OFF', preflight: 'AUTO' },
    effects: [
      { name: 'AUTO connects the battery to DC BAT bus after 1 s', steps: [{ select: [`elec.bat${n}`, 'AUTO'] }, { wait: 500 }, { expect: ['ELEC_DC_BAT_BUS_IS_POWERED', '==', 0] }, { wait: 1000 }, { expect: ['ELEC_DC_BAT_BUS_IS_POWERED', '==', 1] }], source: `${CS}/electrical/battery_charge_limiter.rs` },
      { name: 'OFF disconnects the battery', preset: 'batteries', steps: [{ select: ['elec.bat1', 'OFF'] }, { select: ['elec.bat2', 'OFF'] }, { wait: 500 }, { expect: ['ELEC_DC_BAT_BUS_IS_POWERED', '==', 0] }], source: `${CS}/electrical/battery_charge_limiter.rs` },
    ],
    failureModes: [24110], source: [`${CS}/electrical/battery_charge_limiter.rs`, `${RS}/electrical/direct_current.rs`],
  }),
];
const elec: Spec[] = [
  ...bat(1),
  pb({ id: 'elec.galycab', label: 'GALY & CAB', simVar: 'OVHD_ELEC_GALY_AND_CAB_PB_IS_AUTO', xml: { node: 'PUSH_OVHD_ELEC_GALYCAB' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'AUTO: galley and cabin loads are supplied, and shed automatically when only one generator is available. OFF: galley, cabin and in-seat power are cut. FAULT: a generator is overloaded.', doc: 'ovhd/elec', heading: 'GALY & CAB', impl: 'fbw-rust', normal: { all: 'AUTO' }, source: [`${RS}/electrical/galley.rs`] }),
  pb({ id: 'elec.idg1', kind: 'guardedPb', label: 'IDG 1', on: 'NORM', off: 'DISC', simVar: 'OVHD_ELEC_IDG_1_PB_IS_RELEASED', guard: 'local', oneWay: true, xml: { node: 'PUSH_OVHD_ELEC_IDG1' },
    positions: pos(['NORM', 0], ['DISC', 1]), initial: 0, upper: { text: 'FAULT', color: 'amber' },
    description: 'Guarded. FAULT: IDG oil outlet overheat or low oil pressure (not when the engine is stopped). Pressing disconnects the IDG from the engine; it can only be reconnected on the ground by maintenance (instructor reset).',
    doc: 'ovhd/elec', heading: 'IDG 1 + 2 (guarded)', impl: 'fbw-rust', interlocks: 'One-way. Do not hold for more than 3 s (real aircraft).', normal: { all: 'NORM (guard closed)' }, source: [`${RS}/electrical/mod.rs`, `${CS}/electrical/engine_generator.rs`] }),
  pb({ id: 'elec.gen1', label: 'GEN 1', on: 'ON', simVar: 'OVHD_ELEC_ENG_GEN_1_PB_IS_ON', xml: { template: 'A32NX_Interior_Elec.xml:27', id: '1' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Engine 1 generator. ON: the generator is excited and its line contactor closes when parameters are good. OFF: de-excited, line contactor open, fault circuit reset. FAULT: protection trip or contactor open with the pb ON.', doc: 'ovhd/elec', heading: 'GEN 1 + 2', impl: 'fbw-rust', failureModes: [24020], normal: { all: 'ON' }, source: [`${CS}/electrical/engine_generator.rs`] }),
  pb({ id: 'elec.apugen', label: 'APU GEN', on: 'ON', simVar: 'OVHD_ELEC_APU_GEN_PB_IS_ON', xml: { template: 'A32NX_Interior_Elec.xml:10', id: '1' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'APU generator. ON: connects to the network when the APU is available and neither external power nor both engine generators supply it. FAULT: protection trip (not shown at low APU speed or when other sources supply the network).', doc: 'ovhd/elec', heading: 'APU GEN', impl: 'fbw-rust', failureModes: [24030], normal: { all: 'ON' }, source: [`${RS}/electrical/mod.rs`] }),
  pb({ id: 'elec.bustie', label: 'BUS TIE', simVar: 'OVHD_ELEC_BUS_TIE_PB_IS_AUTO', xml: { node: 'PUSH_OVHD_ELEC_BUSTIE' }, lower: { text: 'OFF', color: 'white' },
    description: 'AUTO: the bus tie contactors open and close automatically so that one source can feed both AC buses. OFF: both bus tie contactors open.', doc: 'ovhd/elec', heading: 'BUS TIE', impl: 'fbw-rust', normal: { all: 'AUTO' }, source: [`${RS}/electrical/alternating_current.rs`] }),
  pb({ id: 'elec.extpwr', label: 'EXT PWR', on: 'ON', off: 'OFF', simVar: 'OVHD_ELEC_EXT_PWR_PB_IS_ON', positions: pos(['OFF', 0], ['ON', 1]), initial: 0, xml: { template: 'A32NX_Interior_Elec.xml:44', id: '1' },
    upper: { text: 'AVAIL', color: 'green' }, lower: { text: 'ON', color: 'blue' },
    description: 'AVAIL (green): ground power plugged in with normal parameters. Pressing closes the external power contactor (ON, blue) and ground power feeds the network; engine generators keep priority. Pressing again opens it.',
    doc: 'ovhd/elec', heading: 'EXT PWR', impl: 'fbw-rust', interlocks: 'AVAIL requires the GPU (instructor station).', normal: { coldDark: 'OFF', turnaround: 'ON' },
    effects: [{ name: 'EXT PWR ON powers AC BUS 1 and 2', preset: 'batteries', steps: [{ set: ['EXT_PWR_AVAIL:1', 1] }, { wait: 200 }, { light: ['elec.extpwr', 'upper', true] }, { expect: ['ELEC_AC_1_BUS_IS_POWERED', '==', 0] }, { select: ['elec.extpwr', 'ON'] }, { wait: 1000 }, { expect: ['ELEC_AC_1_BUS_IS_POWERED', '==', 1] }, { expect: ['ELEC_AC_2_BUS_IS_POWERED', '==', 1] }, { light: ['elec.extpwr', 'lower', true] }, { light: ['elec.extpwr', 'upper', false] }], source: `${CS}/electrical/external_power_source.rs` }],
    source: [`${CS}/electrical/external_power_source.rs`, 'fbw-a32nx/src/behavior/src/A32NX_Interior_Elec.xml'] }),
  pb({ id: 'elec.acessfeed', label: 'AC ESS FEED', on: 'NORM', off: 'ALTN', simVar: 'OVHD_ELEC_AC_ESS_FEED_PB_IS_NORMAL', xml: { node: 'PUSH_OVHD_ELEC_ACESSFEED' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'ALTN', color: 'white' },
    description: 'NORM: AC ESS bus is fed from AC BUS 1. ALTN: fed from AC BUS 2. FAULT: AC ESS bus not powered.', doc: 'ovhd/elec', heading: 'AC ESS FEED', impl: 'fbw-rust', normal: { all: 'NORM' }, source: [`${RS}/electrical/alternating_current.rs`] }),
  pb({ id: 'elec.gen2', label: 'GEN 2', on: 'ON', simVar: 'OVHD_ELEC_ENG_GEN_2_PB_IS_ON', xml: { template: 'A32NX_Interior_Elec.xml:27', id: '2' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Engine 2 generator; same logic as GEN 1.', doc: 'ovhd/elec', heading: 'GEN 1 + 2', impl: 'fbw-rust', failureModes: [24021], normal: { all: 'ON' }, source: [`${CS}/electrical/engine_generator.rs`] }),
  pb({ id: 'elec.idg2', kind: 'guardedPb', label: 'IDG 2', on: 'NORM', off: 'DISC', simVar: 'OVHD_ELEC_IDG_2_PB_IS_RELEASED', guard: 'local', oneWay: true, xml: { node: 'PUSH_OVHD_ELEC_IDG2' },
    positions: pos(['NORM', 0], ['DISC', 1]), initial: 0, upper: { text: 'FAULT', color: 'amber' },
    description: 'Guarded IDG 2 disconnect; same logic as IDG 1.', doc: 'ovhd/elec', heading: 'IDG 1 + 2 (guarded)', impl: 'fbw-rust', normal: { all: 'NORM (guard closed)' }, source: [`${RS}/electrical/mod.rs`] }),
  { id: 'elec.commercial', label: 'COMMERCIAL', kind: 'pb', simVar: 'OVHD_ELEC_COMMERCIAL_PB_IS_ON', positions: pos(['ON', 1], ['OFF', 0]), xml: { node: 'PUSH_OVHD_ELEC_COMMERCIAL' }, lower: { text: 'OFF', color: 'white' },
    description: 'OFF removes power from all commercial loads (cabin and galley lighting, entertainment, galley).', doc: 'ovhd/elec', heading: 'COMMERCIAL', impl: 'fbw-rust', normal: { all: 'ON' }, source: [`${RS}/electrical/galley.rs`] },
  ...bat(2),
];

// ---------------------------------------------------------------- AIR COND
const tempKnob = (id: string, label: string, v: string, heading: string): Spec => ({
  id, label, kind: 'knob', simVar: v, positions: pos(['COLD 18', 18], ['20', 20], ['22', 22], ['24', 24], ['26', 26], ['28', 28], ['HOT 30', 30]),
  description: `Zone temperature selector: about 18 °C at COLD, 24 °C at 12 o'clock, 30 °C at HOT. FBW reads the selected temperature in °C.`,
  doc: 'ovhd/ac', heading, impl: 'fbw-rust', normal: { all: "12 o'clock" }, source: [`${RS}/air_conditioning.rs`],
});
const aircond: Spec[] = [
  { id: 'cond.packflow', label: 'PACK FLOW', kind: 'rotary', simVar: 'KNOB_OVHD_AIRCOND_PACKFLOW_Position', positions: pos(['LO', 0], ['NORM', 1], ['HI', 2]),
    description: 'Selects pack valve flow: LO 80 %, NORM 100 %, HI 120 %. Flow automatically goes to HI with single pack operation or APU bleed.', doc: 'ovhd/ac', heading: 'PACK FLOW selector', impl: 'fbw-rust', normal: { all: 'NORM (or as per operator)' }, source: [`${RS}/air_conditioning.rs`, `${CS}/air_conditioning/mod.rs`] },
  tempKnob('cond.ckpt', 'COCKPIT', 'OVHD_COND_CKPT_SELECTOR_KNOB', 'COCKPIT, FWD CABIN, AFT CABIN'),
  tempKnob('cond.fwd', 'FWD CABIN', 'OVHD_COND_FWD_SELECTOR_KNOB', 'COCKPIT, FWD CABIN, AFT CABIN'),
  tempKnob('cond.aft', 'AFT CABIN', 'OVHD_COND_AFT_SELECTOR_KNOB', 'COCKPIT, FWD CABIN, AFT CABIN'),
  pb({ id: 'cond.hotair', label: 'HOT AIR', on: 'ON', simVar: 'OVHD_COND_HOT_AIR_PB_IS_ON', xml: { node: 'PUSH_OVHD_AIRCOND_HOTAIR' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Hot air pressure regulating valve for trim air. FAULT: duct overheat (valve and trim valves close automatically).', doc: 'ovhd/ac', heading: 'HOT AIR', impl: 'fbw-rust', failureModes: [21004], normal: { all: 'ON' }, source: [`${CS}/air_conditioning/mod.rs`] }),
  pb({ id: 'cond.eng1bleed', label: 'ENG 1 BLEED', simVar: 'OVHD_PNEU_ENG_1_BLEED_PB_IS_AUTO', on: 'ON', xml: { template: 'A32NX_Interior_Misc.xml:287', id: '1' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Engine 1 bleed valve. ON: the valve opens when upstream pressure is sufficient and no leak or APU bleed is selected. FAULT: overpressure, overheat, wing/pylon leak or valve not closed when commanded.', doc: 'ovhd/ac', heading: 'ENG 1 and ENG 2 BLEED', impl: 'fbw-rust', normal: { all: 'ON' }, source: [`${RS}/pneumatic.rs`] }),
  { id: 'cond.apubleed', label: 'APU BLEED', kind: 'pb', simVar: 'OVHD_PNEU_APU_BLEED_PB_IS_ON', positions: pos(['OFF', 0], ['ON', 1]), xml: { template: 'A32NX_Interior_Misc.xml:296', id: '' },
    upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'ON', color: 'blue' },
    description: 'ON (blue): opens the APU bleed valve when the APU is available (engine bleed valves close automatically). FAULT: APU bleed leak.', doc: 'ovhd/ac', heading: 'APU BLEED', impl: 'fbw-rust', interlocks: 'Needs APU N > 95 % (APU available).', normal: { coldDark: 'OFF', apu: 'ON' }, source: [`${RS}/pneumatic.rs`, `${CS}/apu/mod.rs`] },
  { id: 'cond.xbleed', label: 'X BLEED', kind: 'rotary', simVar: 'KNOB_OVHD_AIRCOND_XBLEED_Position', positions: pos(['SHUT', 0], ['AUTO', 1], ['OPEN', 2]), initial: 1,
    description: 'Crossbleed valve. AUTO: opens when the APU bleed valve is open, closes for a leak (except APU leak). OPEN / SHUT: manual control.', doc: 'ovhd/ac', heading: 'X-BLEED selector', impl: 'fbw-rust', normal: { all: 'AUTO' },
    source: [`${CS}/pneumatic/mod.rs (CrossBleedValveSelectorMode Shut=0 Auto=1 Open=2)`] },
  pb({ id: 'cond.eng2bleed', label: 'ENG 2 BLEED', simVar: 'OVHD_PNEU_ENG_2_BLEED_PB_IS_AUTO', on: 'ON', xml: { template: 'A32NX_Interior_Misc.xml:287', id: '2' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Engine 2 bleed valve; same logic as ENG 1 BLEED.', doc: 'ovhd/ac', heading: 'ENG 1 and ENG 2 BLEED', impl: 'fbw-rust', normal: { all: 'ON' }, source: [`${RS}/pneumatic.rs`] }),
  pb({ id: 'cond.pack1', label: 'PACK 1', on: 'ON', simVar: 'OVHD_COND_PACK_1_PB_IS_ON', xml: { node: 'PUSH_OVHD_AIRCOND_PACK1' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Pack 1 flow control valve. ON: the valve opens automatically when a bleed source is available (closes during engine start and ditching). FAULT: valve position disagrees or pack outlet/compressor overheat.', doc: 'ovhd/ac', heading: 'PACK 1 + 2', impl: 'fbw-rust', normal: { all: 'ON' }, source: [`${RS}/air_conditioning.rs`] }),
  pb({ id: 'cond.pack2', label: 'PACK 2', on: 'ON', simVar: 'OVHD_COND_PACK_2_PB_IS_ON', xml: { node: 'PUSH_OVHD_AIRCOND_PACK2' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OFF', color: 'white' },
    description: 'Pack 2 flow control valve; same logic as PACK 1.', doc: 'ovhd/ac', heading: 'PACK 1 + 2', impl: 'fbw-rust', normal: { all: 'ON' }, source: [`${RS}/air_conditioning.rs`] }),
  { id: 'cond.ramair', label: 'RAM AIR', kind: 'guardedPb', simVar: 'AIRCOND_RAMAIR_TOGGLE', positions: pos(['OFF', 0], ['ON', 1]), guard: 'AIRCOND_RAMAIR_TOGGLE_LOCK', xml: { node: 'PUSH_OVHD_AIRCOND_RAMAIR' },
    upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'ON', color: 'white' },
    description: 'Guarded. Opens the ram air inlet for ventilation after a dual pack failure or for smoke removal; the outflow valve opens partly if cabin differential pressure is low. Ditching overrides it.', doc: 'ovhd/ac', heading: 'RAM AIR (guarded)', impl: 'stored-only', unverified: ['systemEffects'], normal: { all: 'OFF (guard closed)' } },
];

// ---------------------------------------------------------------- ANTI ICE
const antiice: Spec[] = [
  { id: 'aice.wing', label: 'WING', kind: 'pb', simVar: 'BUTTON_OVHD_ANTI_ICE_WING_POSITION', positions: pos(['OFF', 0], ['ON', 1]),
    upper: { text: 'FAULT', color: 'amber', code: '(L:A32NX_PNEU_WING_ANTI_ICE_HAS_FAULT, Bool)', power: '1', source: `${RS}/pneumatic.rs (PNEU_WING_ANTI_ICE_HAS_FAULT)` },
    lower: { text: 'ON', color: 'blue', code: '(L:A32NX_BUTTON_OVHD_ANTI_ICE_WING_POSITION, Bool)', power: '1', source: `${RS}/pneumatic.rs` },
    description: 'Wing anti-ice valves. ON opens both valves in flight; on the ground they open for a 30 s test only. FAULT: valve position disagrees with selection, or low pressure.', doc: 'ovhd/anti-ice', heading: 'WING anti-ice', impl: 'fbw-rust', timing: 'Ground test 30 s (PNEU_WING_ANTI_ICE_GROUND_TIMER).', normal: { all: 'OFF unless icing' }, source: [`${RS}/pneumatic.rs`] },
  ...[1, 2].map((n) => ({
    id: `aice.eng${n}`, label: `ENG ${n}`, kind: 'pb' as const, simVar: `BUTTON_OVHD_ANTI_ICE_ENG_${n}_POSITION`, positions: pos(['OFF', 0], ['ON', 1]), xml: { template: 'A32NX_Interior_Misc.xml:237', id: String(n) },
    upper: { text: 'FAULT', color: 'amber' as const, code: '0', power: '1', source: 'FBW API: "ENG fault light N/A"', unverified: true }, lower: { text: 'ON', color: 'blue' as const },
    description: `Engine ${n} nacelle anti-ice valve. ON opens the valve (engine running); FAULT when the valve position disagrees with selection.`, doc: 'ovhd/anti-ice', heading: 'ENG 1 + 2', impl: 'stored-only' as const,
    systemEffects: 'FBW handles engine anti-ice through the MSFS glue aspect with_engine_anti_ice (not part of a320_systems); effect on bleed to be wired in Phase 3.', unverified: ['systemEffects', 'lights'], normal: { all: 'OFF unless icing' },
  })),
  { id: 'aice.probe', label: 'PROBE/WINDOW HEAT', kind: 'pb', simVar: 'MAN_PITOT_HEAT', positions: pos(['AUTO', 0], ['ON', 1]), lower: { text: 'ON', color: 'blue', code: '(L:A32NX_MAN_PITOT_HEAT, Bool)', power: '1', source: `${API_DOC}#anti-ice-panel` },
    description: 'AUTO: probes and windows are heated automatically in flight, and on the ground once an engine runs (pitot at low power). ON: heating on permanently.', doc: 'ovhd/anti-ice', heading: 'PROBE/WINDOW HEAT', impl: 'stored-only', unverified: ['systemEffects'], normal: { all: 'AUTO' } },
];

// ---------------------------------------------------------------- CAB PRESS
const press: Spec[] = [
  { id: 'press.mansvs', label: 'MAN V/S CTL', kind: 'toggle', simVar: 'OVHD_PRESS_MAN_VS_CTL_SWITCH', positions: pos(['UP', 0], ['NEUTRAL', 1], ['DN', 2]), springReturn: 1, initial: 1,
    description: 'Spring-loaded toggle that drives the outflow valve when MODE SEL is MAN: UP opens it (cabin climbs), DN closes it (cabin descends).', doc: 'ovhd/cab-press', heading: 'MAN V/S CTL', impl: 'fbw-rust', interlocks: 'Only effective with MODE SEL in MAN.', source: [`${CS}/air_conditioning/cabin_pressure_controller.rs (0 open, 1 none, 2 closed)`] },
  pb({ id: 'press.modesel', label: 'MODE SEL', on: 'AUTO', off: 'MAN', simVar: 'OVHD_PRESS_MODE_SEL_PB_IS_AUTO', xml: { node: 'PUSH_OVHD_CABINPRESS_MODESEL' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'MAN', color: 'white' },
    description: 'AUTO: pressurisation fully automatic (one of two controllers active). MAN: the MAN V/S CTL switch drives the outflow valve. FAULT: both automatic systems failed.', doc: 'ovhd/cab-press', heading: 'MODE SEL', impl: 'fbw-rust', failureModes: [21015, 21016], normal: { all: 'AUTO' }, source: [`${CS}/air_conditioning/cabin_pressure_controller.rs`] }),
  { id: 'press.ldgelev', label: 'LDG ELEV', kind: 'knob', simVar: 'OVHD_PRESS_LDG_ELEV_KNOB', positions: pos(['AUTO', -4000], ['-2', -2000], ['0', 0], ['2', 2000], ['4', 4000], ['6', 6000], ['8', 8000], ['10', 10000], ['12', 12000], ['14', 14000]),
    description: 'AUTO: landing elevation comes from the FMGS. Out of AUTO the selected elevation (−2000 to 14 000 ft) is used for cabin pressure scheduling.', doc: 'ovhd/cab-press', heading: 'LDG ELEV sel', impl: 'fbw-rust', normal: { all: 'AUTO' },
    source: [`${RS}/air_conditioning.rs (ldg_elev_is_auto: value < -2100)`] },
  { id: 'press.ditching', label: 'DITCHING', kind: 'guardedPb', simVar: 'OVHD_PRESS_DITCHING_PB_IS_ON', positions: pos(['OFF', 0], ['ON', 1]), guard: 'local', xml: { node: 'PUSH_OVHD_CABINPRESS_DITCHING' },
    lower: { text: 'ON', color: 'white' },
    description: 'Guarded. Closes the outflow valve, ram air inlet, avionics ventilation inlet/extract and pack valves to make the fuselage watertight before ditching.', doc: 'ovhd/cab-press', heading: 'DITCHING guarded', impl: 'fbw-rust', normal: { all: 'OFF (guard closed)' }, source: [`${CS}/air_conditioning/cabin_pressure_controller.rs`] },
];

// ---------------------------------------------------------------- EXT LT
const extlt: Spec[] = [
  { id: 'extlt.strobe', label: 'STROBE', kind: 'toggle', simVar: 'LIGHTING_STROBE_0', positions: pos(['ON', 0], ['AUTO', 1], ['OFF', 2]), initial: 2,
    description: 'Wing tip and tail strobe lights. AUTO: flash automatically when the main gear is not compressed (in flight).', doc: 'ovhd/ext-lt', heading: 'STROBE', impl: 'stored-only', unverified: ['systemEffects'], normal: { coldDark: 'OFF', takeoff: 'ON', all: 'AUTO' }, source: [`${API_DOC}#external-lights-panel (2=OFF, 1=AUTO, 0=ON)`] },
  { id: 'extlt.beacon', label: 'BEACON', kind: 'toggle', simVar: 'LIGHT BEACON', positions: pos(['ON', 1], ['OFF', 0]),
    description: 'Red anti-collision beacons on top and bottom of the fuselage. Switched on before engine start or pushback.', doc: 'ovhd/ext-lt', heading: 'BEACON', impl: 'fbw-rust', normal: { coldDark: 'OFF', beforeStart: 'ON' }, source: [`${API_DOC}#external-lights-panel`, 'a320_systems_wasm provides LIGHT BEACON'] },
  { id: 'extlt.wing', label: 'WING', kind: 'toggle', simVar: 'LIGHT WING', positions: pos(['ON', 1], ['OFF', 0]),
    description: 'Lights the wing leading edge and engine air intakes to check for ice.', doc: 'ovhd/ext-lt', heading: 'WING', impl: 'stored-only', unverified: ['systemEffects'] },
  { id: 'extlt.navlogo', label: 'NAV & LOGO', kind: 'toggle', simVar: 'LIGHTING_NAV_LOGO', positions: pos(['1', 0], ['OFF', 1], ['2', 2]), initial: 1,
    description: 'Navigation lights (system 1 or 2) and logo lights. The logo lights come on with the main gear compressed or flaps extended.', doc: 'ovhd/ext-lt', heading: 'NAV & LOGO', impl: 'stored-only', unverified: ['simWrites', 'systemEffects'] },
  { id: 'extlt.rwyturnoff', label: 'RWY TURN OFF', kind: 'toggle', simVar: 'CIRCUIT SWITCH ON:21', positions: pos(['ON', 1], ['OFF', 0]),
    description: 'Runway turn-off lights in the nose gear leg (go out automatically when the nose gear is retracted).', doc: 'ovhd/ext-lt', heading: 'RWY TURN OFF', impl: 'stored-only', unverified: ['systemEffects'] },
  ...(['L', 'R'] as const).map((s) => ({
    id: `extlt.land${s.toLowerCase()}`, label: `LAND ${s}`, kind: 'toggle' as const, simVar: `LIGHTING_LANDING_${s === 'L' ? 2 : 3}`, positions: pos(['ON', 0], ['OFF', 1], ['RETRACT', 2]), initial: 2,
    description: 'Retractable landing light. RETRACT: stowed and off; OFF: extended but off; ON: extended and on. Retract automatically above a set speed.', doc: 'ovhd/ext-lt', heading: 'LAND L + R', impl: 'stored-only' as const, unverified: ['systemEffects', 'interlocks'],
    source: [`${API_DOC}#external-lights-panel (2=RETRACT, 1=OFF, 0=ON)`],
  })),
  { id: 'extlt.nose', label: 'NOSE', kind: 'toggle', simVar: 'LIGHTING_LANDING_1', positions: pos(['T.O', 0], ['TAXI', 1], ['OFF', 2]), initial: 2,
    description: 'Nose gear lights. TAXI: taxi light; T.O: taxi and take-off lights. Go out automatically when the nose gear retracts.', doc: 'ovhd/ext-lt', heading: 'NOSE', impl: 'stored-only', unverified: ['systemEffects'], source: [`${API_DOC}#external-lights-panel (2=OFF, 1=TAXI, 0=T.O.)`] },
];

// ---------------------------------------------------------------- APU
const apu: Spec[] = [
  pb({ id: 'apu.master', label: 'MASTER SW', on: 'ON', off: 'OFF', simVar: 'OVHD_APU_MASTER_SW_PB_IS_ON', positions: pos(['OFF', 0], ['ON', 1]), initial: 0, xml: { node: 'PUSH_OVHD_APU_MASTERSW' },
    upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'ON', color: 'blue' },
    description: 'ON (blue): powers the APU control electronics, opens the air intake flap and calls the APU page on the ECAM. OFF: normal shutdown; with APU bleed used recently the APU runs on for a cooling period. FAULT: automatic shutdown.',
    doc: 'ovhd/apu', heading: 'MASTER SW', impl: 'fbw-rust', timing: 'Flap travel and cool-down from FBW APS3200 model.', normal: { coldDark: 'OFF' },
    effects: [{ name: 'MASTER ON opens the air intake flap', preset: 'batteries', steps: [{ select: ['apu.master', 'ON'] }, { wait: 25000 }, { expect: ['APU_FLAP_OPEN_PERCENTAGE', '>=', 100] }], source: `${CS}/apu/air_intake_flap.rs` }],
    source: [`${CS}/apu/mod.rs`, `${CS}/apu/aps3200.rs`] }),
  { id: 'apu.start', label: 'START', kind: 'pb', simVar: 'OVHD_APU_START_PB_IS_ON', positions: pos(['OFF', 0], ['ON', 1]), latch: true, initial: 0, xml: { template: 'A32NX_Interior_Misc.xml:305', id: '' },
    upper: { text: 'AVAIL', color: 'green' }, lower: { text: 'ON', color: 'blue' },
    description: 'Starts the APU once the air intake flap is open (MASTER SW ON). ON (blue) during the start; the light goes out and AVAIL (green) comes on when APU speed is above about 95 % (or 2 s after 99.5 %).',
    doc: 'ovhd/apu', heading: 'START', impl: 'fbw-rust', interlocks: 'Needs MASTER SW ON and flap fully open; FBW resets the pb when AVAIL.',
    effects: [{ name: 'Full APU start gives AVAIL', preset: 'batteries', steps: [{ select: ['apu.master', 'ON'] }, { wait: 25000 }, { select: ['apu.start', 'ON'] }, { wait: 60000 }, { expect: ['OVHD_APU_START_PB_IS_AVAILABLE', '==', 1] }, { light: ['apu.start', 'upper', true] }], source: `${CS}/apu/mod.rs` }],
    source: [`${CS}/apu/mod.rs`, `${CS}/apu/aps3200.rs`] },
];

// ---------------------------------------------------------------- SIGNS
const signs: Spec[] = [
  { id: 'signs.seatbelts', label: 'SEAT BELTS', kind: 'toggle', simVar: 'CABIN SEATBELTS ALERT SWITCH', positions: pos(['ON', 1], ['OFF', 0]),
    description: 'Switches the FASTEN SEAT BELT signs and the RETURN TO SEAT signs in the lavatories; a chime sounds in the cabin.', doc: 'ovhd/signs', heading: 'SEAT BELTS', impl: 'stored-only', ecam: 'SEAT BELTS memo (Phase 2 FWC).', unverified: ['systemEffects', 'ecam', 'sounds'] },
  { id: 'signs.nosmoking', label: 'NO SMOKING', kind: 'toggle', simVar: 'XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION', positions: pos(['ON', 0], ['AUTO', 1], ['OFF', 2]), initial: 2,
    description: 'NO SMOKING / NO PORTABLE DEVICES signs. AUTO: signs come on when the landing gear is extended.', doc: 'ovhd/signs', heading: 'NO SMOKING', impl: 'stored-only', ecam: 'NO SMOKING / NO PED memo (Phase 2 FWC).', unverified: ['systemEffects', 'ecam'], source: [`${API_DOC}#signs-panel (0=ON, 1=AUTO, 2=OFF)`] },
  { id: 'signs.emerexit', label: 'EMER EXIT LT', kind: 'toggle', simVar: 'XMLVAR_SWITCH_OVHD_INTLT_EMEREXIT_POSITION', positions: pos(['ON', 0], ['ARM', 1], ['OFF', 2]), initial: 2,
    description: 'Cabin emergency lighting. ARM: comes on automatically when DC SHED ESS bus is lost or normal power fails. ON: on permanently. OFF: off (and EMER EXIT LT OFF memo).', doc: 'ovhd/signs', heading: 'EMER EXIT LT', impl: 'stored-only', unverified: ['systemEffects', 'ecam'], source: [`${API_DOC}#signs-panel (0=ON, 1=AUTO/ARM, 2=OFF)`] },
];

// ---------------------------------------------------------------- INT LT
const intlt: Spec[] = [
  { id: 'intlt.ovhdinteg', label: 'OVHD INTEG LT', kind: 'knob', simVar: 'LIGHT POTENTIOMETER:86', positions: pos(['OFF', 0], ['MID', 50], ['BRT', 100]), initial: 0,
    description: 'Brightness of the overhead panel integral lighting.', doc: 'ovhd/int-lt', heading: 'OVHD INTEG LT', impl: 'stored-only', unverified: ['systemEffects'] },
  { id: 'intlt.icestby', label: 'ICE IND & STBY COMPASS', kind: 'toggle', simVar: 'INTLT_ICE_STBY_COMPASS', positions: pos(['ON', 1], ['OFF', 0]),
    description: 'Lights the standby compass and the ice indicator. Not modelled by FlyByWire.', doc: 'ovhd/int-lt', heading: 'ICE IND & STBY COMPASS', impl: 'stored-only', unverified: ['simWrites', 'systemEffects'] },
  { id: 'intlt.dome', label: 'DOME', kind: 'toggle', simVar: 'INTLT_DOME_POSITION', positions: pos(['BRT', 2], ['DIM', 1], ['OFF', 0]),
    description: 'Cockpit dome lights. With the switch OFF, one dome light comes on automatically if normal power is lost (emergency lighting).', doc: 'ovhd/int-lt', heading: 'DOME', impl: 'stored-only', unverified: ['simWrites', 'systemEffects'], source: [`${API_DOC}#interior-lights-panel (LIGHT POTENTIOMETER:7 via TOGGLE_CABIN_LIGHTS)`] },
  { id: 'intlt.annlt', label: 'ANN LT', kind: 'toggle', simVar: 'OVHD_INTLT_ANN', positions: pos(['TEST', 0], ['BRT', 1], ['DIM', 2]), initial: 1,
    description: 'TEST lights every annunciator in the cockpit (needs DC BUS 2). BRT: normal brightness. DIM: reduced brightness for night operation.',
    doc: 'ovhd/int-lt', heading: 'ANN LT', impl: 'aux-sourced', normal: { all: 'BRT' },
    effects: [{ name: 'TEST lights the annunciators with DC 2 powered', preset: 'extPwr', steps: [{ select: ['intlt.annlt', 'TEST'] }, { wait: 100 }, { light: ['elec.bat1', 'upper', true] }, { light: ['hyd.ptu', 'upper', true] }, { light: ['apu.start', 'upper', true] }], source: 'fbw-a32nx/src/behavior/src/A32NX_Interior_Generics.xml FBW_Push_Toggle' },
      { name: 'TEST does nothing without DC 2', steps: [{ select: ['intlt.annlt', 'TEST'] }, { wait: 100 }, { light: ['hyd.ptu', 'upper', false] }], source: 'fbw-a32nx/src/behavior/src/A32NX_Interior_Generics.xml FBW_Push_Toggle' }],
    source: ['fbw-a32nx/src/behavior/src/A32NX_Interior_Generics.xml', `${API_DOC}#interior-lights-panel (2=DIM, 1=BRT, 0=TEST)`] },
];

// ---------------------------------------------------------------- VENTILATION
const vent: Spec[] = [
  pb({ id: 'vent.blower', label: 'BLOWER', on: 'AUTO', off: 'OVRD', simVar: 'VENTILATION_BLOWER_TOGGLE', initial: 1, xml: { node: 'PUSH_OVHD_VENTILATION_BLOWER' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OVRD', color: 'white' },
    description: 'Avionics ventilation blower fan. AUTO: fully automatic control. OVRD: closed-circuit configuration with air added from the air conditioning. FAULT: low blowing pressure or duct overheat.', doc: 'ovhd/vent', heading: 'BLOWER and EXTRACT', impl: 'stored-only', unverified: ['systemEffects'], normal: { all: 'AUTO' } }),
  pb({ id: 'vent.extract', label: 'EXTRACT', on: 'AUTO', off: 'OVRD', simVar: 'VENTILATION_EXTRACT_TOGGLE', initial: 1, xml: { node: 'PUSH_OVHD_VENTILATION_EXTRACT' }, upper: { text: 'FAULT', color: 'amber' }, lower: { text: 'OVRD', color: 'white' },
    description: 'Avionics ventilation extract fan. AUTO: automatic control. OVRD: closed-circuit configuration with the extract valve partially open. FAULT: low extract pressure.', doc: 'ovhd/vent', heading: 'BLOWER and EXTRACT', impl: 'stored-only', unverified: ['systemEffects'], normal: { all: 'AUTO' } }),
  pb({ id: 'vent.cabfans', label: 'CAB FANS', on: 'ON', simVar: 'OVHD_VENT_CAB_FANS_PB_IS_ON', xml: { node: 'PUSH_OVHD_VENTILATION_CABFANS' }, lower: { text: 'OFF', color: 'white' },
    description: 'Cabin recirculation fans. OFF stops both fans.', doc: 'ovhd/vent', heading: 'CAB FAN pushbutton', impl: 'fbw-rust', normal: { all: 'ON' }, source: [`${RS}/air_conditioning.rs`] }),
];

// ---------------------------------------------------------------- CARGO SMOKE / VENT
const cargo: Spec[] = [
  ...(['FWD', 'AFT'] as const).map((c) => ({
    id: `cargo.smoke${c.toLowerCase()}`, label: `${c} SMOKE`, kind: 'annunciator' as const, positions: [],
    upper: { text: 'SMOKE', color: 'red' as const, code: `(L:A32NX_CARGOSMOKE_${c}_SMOKE, Bool) (L:A32NX_CARGOSMOKE_TEST, Bool) or`, power: '1', source: 'Trainer-authored (smoke detection not modelled by FBW Rust)', unverified: true },
    description: `Red SMOKE light: smoke detected in the ${c.toLowerCase()} cargo compartment.`, doc: 'ovhd/cargo-smoke', heading: 'SMOKE light', impl: 'stored-only' as const, unverified: ['lights', 'systemEffects'],
  })),
  ...(['FWD', 'AFT'] as const).map((c) => ({
    id: `cargo.disch${c.toLowerCase()}`, label: `DISCH ${c}`, kind: 'guardedPb' as const, simVar: `CARGOSMOKE_${c}_DISCHARGED`, positions: pos(['NORM', 0], ['DISCH', 1]), guard: 'local', oneWay: true,
    lower: { text: 'DISCH', color: 'amber' as const, code: `(L:A32NX_CARGOSMOKE_${c}_DISCHARGED, Bool)`, power: '1', source: `${INTERIOR} CARGOSMOKE_${c}_DISCHARGED`, unverified: true },
    description: `Guarded. Discharges the cargo fire extinguisher bottle into the ${c.toLowerCase()} compartment; DISCH shows it has been discharged. One-way.`, doc: 'ovhd/cargo-smoke', heading: 'DISCH', impl: 'stored-only' as const, unverified: ['systemEffects', 'lights'],
  })),
  { id: 'cargo.bottledisch', label: 'BOTTLE DISCH', kind: 'annunciator', positions: [],
    upper: { text: 'DISCH', color: 'amber', code: '(L:A32NX_CARGOSMOKE_FWD_DISCHARGED, Bool) (L:A32NX_CARGOSMOKE_AFT_DISCHARGED, Bool) or', power: '1', source: 'Trainer-authored from FBW docs ovhd/cargo-smoke', unverified: true },
    description: 'Amber DISCH light: the cargo fire bottle has been discharged (its pressure has dropped).', doc: 'ovhd/cargo-smoke', heading: 'DISCH light', impl: 'stored-only', unverified: ['lights', 'systemEffects'] },
  { id: 'cargo.test', label: 'CARGO SMOKE TEST', kind: 'pb', simVar: 'CARGOSMOKE_TEST', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Tests the cargo smoke detectors and the DISCH squibs; smoke warnings are generated twice during the test.', doc: 'ovhd/cargo-smoke', heading: 'TEST', impl: 'stored-only', unverified: ['systemEffects', 'ecam'] },
  { id: 'cargo.aftisol', label: 'AFT ISOL VALVE', kind: 'pb', simVar: 'CARGOVENT_AFT_ISOL_VALVE_IS_ON', positions: pos(['ON', 1], ['OFF', 0]), initial: 1,
    lower: { text: 'OFF', color: 'white', code: '(L:A32NX_CARGOVENT_AFT_ISOL_VALVE_IS_ON, Bool) !', power: '1', source: 'Trainer-authored', unverified: true },
    upper: { text: 'FAULT', color: 'amber', code: '0', power: '1', source: 'Not modelled', unverified: true },
    description: 'Aft cargo ventilation isolation valves and extract fan. OFF closes the valves and stops the fan; FAULT when a valve disagrees.', doc: 'ovhd/cargo-vent', heading: 'AFT ISOL VALVE', impl: 'stored-only', unverified: ['simWrites', 'systemEffects', 'lights'] },
];

// ---------------------------------------------------------------- ENG MAN START / N1 MODE
const engman: Spec[] = [
  ...[1, 2].map((n) => ({
    id: `engman.start${n}`, label: `ENG ${n} MAN START`, kind: 'pb' as const, simVar: `ENGMANSTART${n}_TOGGLE`, positions: pos(['OFF', 0], ['ON', 1]), xml: { node: `PUSH_OVHD_ENGMANSTART_${n}` },
    lower: { text: 'ON', color: 'blue' as const },
    description: `Manual start of engine ${n}: with ENG MODE SEL on CRANK or IGN/START, ON opens the start valve (dry crank, or manual start with the ENG MASTER).`, doc: 'ovhd/eng-man', heading: 'ENG MAN START', impl: 'stored-only' as const,
    systemEffects: 'Engine start logic is in FBW FADEC C++ (fbw-a32nx/src/wasm/fadec_a32nx), wired in Phase 3.', unverified: ['systemEffects'],
  })),
  ...[1, 2].map((n) => ({
    id: `engman.n1mode${n}`, label: `ENG ${n} N1 MODE`, kind: 'pb' as const, simVar: `ENG_N1_MODE_${n}`, positions: pos(['OFF', 0], ['ON', 1]),
    lower: { text: 'ON', color: 'blue' as const, code: `(L:A32NX_ENG_N1_MODE_${n}, Bool)`, power: '1', source: 'Trainer-authored', unverified: true },
    upper: { text: 'FAULT', color: 'amber' as const, code: '0', power: '1', source: 'Not modelled', unverified: true },
    description: `Selects N1 mode as the thrust control parameter for engine ${n} (IAE engines). FBW's A32NX (CFM LEAP) has no N1 MODE logic.`, doc: 'ovhd/eng-man', heading: 'ENG N1 MODE', impl: 'stored-only' as const, unverified: ['simWrites', 'systemEffects', 'lights'],
  })),
];

// ---------------------------------------------------------------- PA / COCKPIT VIDEO
const pa: Spec[] = [
  { id: 'pa.inuse', label: 'PA IN USE', kind: 'annunciator', positions: [], upper: { text: 'PA', color: 'white', code: '(L:A32NX_PA_IN_USE, Bool)', power: '1', source: 'Trainer-authored', unverified: true },
    description: 'Shows that the passenger address system is in use.', doc: 'ovhd/pa-cockpit-video', heading: 'PA in use Light', impl: 'stored-only', unverified: ['lights'] },
  { id: 'pa.doorvideo', label: 'COCKPIT DOOR VIDEO', kind: 'pb', simVar: 'OVHD_COCKPITDOORVIDEO_TOGGLE', positions: pos(['ON', 1], ['OFF', 0]), initial: 1, xml: { node: 'PUSH_OVHD_COCKPITDOORVIDEO' }, lower: { text: 'OFF', color: 'white' },
    description: 'Switches the cockpit door surveillance video on the ECAM/ND display.', doc: 'ovhd/pa-cockpit-video', heading: 'Cockpit Door Video', impl: 'stored-only', unverified: ['systemEffects'] },
];

// ---------------------------------------------------------------- 3rd ACP
const acp3: Spec[] = [
  ...['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'INT', 'CAB', 'PA'].map((k) => ({
    id: `acp3.tx${k.toLowerCase()}`, label: k, kind: 'pb' as const, simVar: `ACP3_TX_${k}`, positions: pos(['OFF', 0], ['ON', 1]),
    lower: { text: 'CALL', color: 'amber' as const, code: '0', power: '1', source: 'Not modelled', unverified: true },
    description: k === 'PA' ? 'Passenger address key: hold and use the handmic/boom to talk to the cabin; the reception knob sets the PA volume in the headset.' : `Transmission key for ${k} on the third audio control panel.`, doc: 'ovhd/3rd-acp', heading: k === 'PA' ? 'PA (Passenger Address)' : 'Transmission Keys', impl: 'stored-only' as const, unverified: ['simWrites', 'systemEffects', 'lights'],
  })),
  ...['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'INT', 'CAB', 'PA'].map((k) => ({
    id: `acp3.rx${k.toLowerCase()}`, label: `${k} VOL`, kind: 'knob' as const, simVar: `ACP3_RX_${k}`, positions: pos(['OUT', 0], ['MID', 50], ['MAX', 100]), initial: 0,
    description: `Reception knob for ${k}: push/pull to listen, turn for volume.`, doc: 'ovhd/3rd-acp', heading: 'Reception Knobs', impl: 'stored-only' as const, unverified: ['simWrites', 'systemEffects'],
  })),
  { id: 'acp3.intrad', label: 'INT/RAD', kind: 'toggle', simVar: 'ACP3_INT_RAD', positions: pos(['INT', 0], ['NEUTRAL', 1], ['RAD', 2]), initial: 1,
    description: 'Boom/mask microphone keying: INT for interphone (latched), RAD for radio (momentary).', doc: 'ovhd/3rd-acp', heading: 'INT/RAD', impl: 'stored-only', unverified: ['simWrites', 'systemEffects'] },
  { id: 'acp3.voice', label: 'VOICE', kind: 'pb', simVar: 'ACP3_VOICE', positions: pos(['OFF', 0], ['ON', 1]), description: 'Filters the navigation idents to hear voice messages.', doc: 'ovhd/3rd-acp', heading: 'VOICE', impl: 'stored-only', unverified: ['simWrites', 'systemEffects'] },
  { id: 'acp3.reset', label: 'RESET', kind: 'pb', simVar: 'ACP3_RESET', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), description: 'Cancels the call lights and buzzers.', doc: 'ovhd/3rd-acp', heading: 'RESET', impl: 'stored-only', unverified: ['simWrites', 'systemEffects'] },
];

// ---------------------------------------------------------------- Panels (layout is schematic, see PROGRESS)
export const OVHD_FWD: PanelSpec[] = [
  { id: 'ovhd.adirs', title: 'ADIRS', area: 'ovhd-fwd', docPage: 'ovhd/adirs', grid: { col: 2, row: 1, colSpan: 3 }, controls: [[...adirs.slice(9), ...adirs.slice(0, 3), ...adirs.slice(6, 9), ...adirs.slice(3, 6)]] },
  { id: 'ovhd.fltctl.l', title: 'FLT CTL', area: 'ovhd-fwd', docPage: 'ovhd/flight-control-computer', grid: { col: 1, row: 2 }, controls: [[fltCtl('ELAC', 1), fltCtl('SEC', 1), fltCtl('FAC', 1)]] },
  { id: 'ovhd.evac', title: 'EVAC', area: 'ovhd-fwd', docPage: 'ovhd/evacuation', grid: { col: 1, row: 3 }, controls: [evac] },
  { id: 'ovhd.emerelec', title: 'EMER ELEC PWR', area: 'ovhd-fwd', docPage: 'ovhd/emergency-electric', grid: { col: 1, row: 4 }, controls: [emerElec.slice(0, 2), emerElec.slice(2)] },
  { id: 'ovhd.gpws', title: 'GPWS', area: 'ovhd-fwd', docPage: 'ovhd/gpws', grid: { col: 1, row: 5 }, controls: [gpws] },
  { id: 'ovhd.rcdr', title: 'RCDR', area: 'ovhd-fwd', docPage: 'ovhd/voice-recorder', grid: { col: 1, row: 6 }, controls: [rcdr] },
  { id: 'ovhd.oxygen', title: 'OXYGEN', area: 'ovhd-fwd', docPage: 'ovhd/oxygen', grid: { col: 1, row: 7 }, controls: [oxygen] },
  { id: 'ovhd.calls', title: 'CALLS', area: 'ovhd-fwd', docPage: 'ovhd/calls', grid: { col: 1, row: 8 }, controls: [calls] },
  { id: 'ovhd.wiper.l', title: 'WIPER (CAPT)', area: 'ovhd-fwd', docPage: 'ovhd/wipers', grid: { col: 1, row: 9 }, controls: [wiper('L', 'CAPT')] },
  { id: 'ovhd.fire', title: 'FIRE', area: 'ovhd-fwd', docPage: 'ovhd/fire', grid: { col: 2, row: 2, colSpan: 3 }, controls: [[...fireGroup('ENG', '1'), ...fireGroup('APU', ''), ...fireGroup('ENG', '2')]] },
  { id: 'ovhd.hyd', title: 'HYD', area: 'ovhd-fwd', docPage: 'ovhd/hyd', grid: { col: 2, row: 3, colSpan: 3 }, controls: [hyd] },
  { id: 'ovhd.fuel', title: 'FUEL', area: 'ovhd-fwd', docPage: 'ovhd/fuel', grid: { col: 2, row: 4, colSpan: 3 }, controls: [fuel] },
  { id: 'ovhd.elec', title: 'ELEC', area: 'ovhd-fwd', docPage: 'ovhd/elec', grid: { col: 2, row: 5, colSpan: 3 }, controls: [elec.slice(0, 6), elec.slice(6)] },
  { id: 'ovhd.aircond', title: 'AIR COND', area: 'ovhd-fwd', docPage: 'ovhd/ac', grid: { col: 2, row: 6, colSpan: 3 }, controls: [aircond.slice(0, 5), aircond.slice(5)] },
  { id: 'ovhd.antiice', title: 'ANTI ICE', area: 'ovhd-fwd', docPage: 'ovhd/anti-ice', grid: { col: 2, row: 7 }, controls: [antiice] },
  { id: 'ovhd.cabpress', title: 'CABIN PRESS', area: 'ovhd-fwd', docPage: 'ovhd/cab-press', grid: { col: 3, row: 7, colSpan: 2 }, controls: [press] },
  { id: 'ovhd.extlt', title: 'EXT LT', area: 'ovhd-fwd', docPage: 'ovhd/ext-lt', grid: { col: 2, row: 8, colSpan: 2 }, controls: [extlt] },
  { id: 'ovhd.apu', title: 'APU', area: 'ovhd-fwd', docPage: 'ovhd/apu', grid: { col: 4, row: 8 }, controls: [apu] },
  { id: 'ovhd.signs', title: 'SIGNS', area: 'ovhd-fwd', docPage: 'ovhd/signs', grid: { col: 2, row: 9 }, controls: [signs] },
  { id: 'ovhd.intlt', title: 'INT LT', area: 'ovhd-fwd', docPage: 'ovhd/int-lt', grid: { col: 3, row: 9, colSpan: 2 }, controls: [intlt] },
  { id: 'ovhd.fltctl.r', title: 'FLT CTL', area: 'ovhd-fwd', docPage: 'ovhd/flight-control-computer', grid: { col: 5, row: 2 }, controls: [[fltCtl('ELAC', 2), fltCtl('SEC', 2), fltCtl('SEC', 3), fltCtl('FAC', 2)]] },
  { id: 'ovhd.vent', title: 'VENTILATION', area: 'ovhd-fwd', docPage: 'ovhd/vent', grid: { col: 5, row: 3 }, controls: [vent] },
  { id: 'ovhd.engman', title: 'ENG MAN START / N1 MODE', area: 'ovhd-fwd', docPage: 'ovhd/eng-man', grid: { col: 5, row: 4 }, controls: [engman] },
  { id: 'ovhd.cargo', title: 'CARGO SMOKE / VENT', area: 'ovhd-fwd', docPage: 'ovhd/cargo-smoke', grid: { col: 5, row: 5 }, controls: [cargo.slice(0, 2), cargo.slice(2, 5), cargo.slice(5)] },
  { id: 'ovhd.pa', title: 'PA / COCKPIT VIDEO', area: 'ovhd-fwd', docPage: 'ovhd/pa-cockpit-video', grid: { col: 5, row: 6 }, controls: [pa] },
  { id: 'ovhd.acp3', title: '3rd AUDIO CONTROL', area: 'ovhd-fwd', docPage: 'ovhd/3rd-acp', grid: { col: 5, row: 7, rowSpan: 2 }, controls: [acp3.slice(0, 8), acp3.slice(8, 16), acp3.slice(16)] },
  { id: 'ovhd.wiper.r', title: 'WIPER (F/O)', area: 'ovhd-fwd', docPage: 'ovhd/wipers', grid: { col: 5, row: 9 }, controls: [wiper('R', 'F/O')] },
];
