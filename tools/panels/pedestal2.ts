// SPDX-License-Identifier: GPL-3.0-only
// Remaining pedestal panels (SPEC 4.5): RMP x2, ACP x2, ATC/TCAS, WX radar, switching,
// trims, cockpit door, lighting, printer, DFDR event. Descriptions in our own words.
import { pos, type PanelSpec, type Spec } from './dsl';

const API = 'https://docs.flybywiresim.com/aircraft/a32nx/a32nx-api/a32nx-flightdeck-api/';
const stored = (s: Omit<Spec, 'impl'> & { impl?: Spec['impl'] }): Spec => ({ impl: 'stored-only', unverified: ['systemEffects', ...(s.unverified ?? [])], ...s });
const pbOn = (id: string, label: string, v: string, desc: string, doc: string, heading?: string, legend = '▬'): Spec => stored({
  id, label, kind: 'pb', simVar: v, positions: pos(['OFF', 0], ['ON', 1]), initial: 0, doc, heading, description: desc,
  lower: { text: legend, color: 'green', code: `(L:A32NX_${v}, Bool)`, power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool) (L:A32NX_ELEC_DC_2_BUS_IS_POWERED, Bool) or', source: 'Trainer-authored', unverified: true },
  unverified: ['lights'],
});

const rmp = (n: 1 | 2): Spec[] => [
  { id: `rmp${n}.active`, label: `RMP ${n} ACTIVE`, kind: 'display', positions: [], display: { simVar: `RMP_${n}_ACTIVE_FREQ`, format: 'mhz', power: '(L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool)', source: 'Trainer' },
    description: 'Active frequency of the selected radio.', doc: 'pedestal/rmp', impl: 'stored-only', unverified: ['lightPower'] },
  { id: `rmp${n}.standby`, label: `RMP ${n} STBY/CRS`, kind: 'fcuKnob', simVar: `RMP_${n}_STBY_FREQ`, positions: [], initial: 122.8,
    knob: { valueVar: `RMP_${n}_STBY_FREQ`, min: 118, max: 136.975, step: 0.025, format: 'mhz' },
    description: 'Standby frequency / course knob: turn to set the standby frequency (25 kHz steps here; outer ring 1 MHz on the aircraft).', doc: 'pedestal/rmp', impl: 'stored-only', unverified: ['systemEffects', 'positions'] },
  stored({ id: `rmp${n}.xfer`, label: 'XFER', kind: 'pb', simVar: `RMP_${n}_XFER`, momentary: true, positions: pos(['PRESS', 1], ['REL', 0]),
    description: 'Transfers the standby frequency to active and the active to standby.', doc: 'pedestal/rmp' }),
  ...['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'AM'].map((k) => pbOn(`rmp${n}.${k.toLowerCase()}`, k, `RMP_${n}_SEL_${k}`, `Selects ${k} for tuning on this RMP.`, 'pedestal/rmp')),
  ...['NAV', 'VOR', 'ILS', 'MLS', 'ADF', 'BFO'].map((k) => pbOn(`rmp${n}.${k.toLowerCase()}`, k, `RMP_${n}_${k}`, k === 'NAV' ? 'Guarded NAV key: allows back-up radio navigation tuning from the RMP when both FMGCs have failed.' : `Back-up tuning of the ${k} receiver (with NAV selected).`, 'pedestal/rmp')),
  { id: `rmp${n}.onoff`, label: 'ON/OFF', kind: 'toggle', simVar: `RMP_${n}_ON`, positions: pos(['ON', 1], ['OFF', 0]), initial: 1, description: 'Switches the radio management panel on or off.', doc: 'pedestal/rmp', impl: 'stored-only', unverified: ['systemEffects'] },
  { id: `rmp${n}.sel`, label: 'SEL', kind: 'annunciator', positions: [], upper: { text: 'SEL', color: 'white', code: '0', power: '1', source: 'Trainer-authored', unverified: true },
    description: 'Lights when a radio normally tuned by one RMP is tuned by another.', doc: 'pedestal/rmp', impl: 'stored-only', unverified: ['lights'] },
];

const acp = (n: 1 | 2): Spec[] => [
  ...['VHF1', 'VHF2', 'VHF3', 'HF1', 'HF2', 'INT', 'CAB', 'PA'].map((k) => pbOn(`acp${n}.tx${k.toLowerCase()}`, k, `ACP${n}_TX_${k}`, `Transmission key: selects ${k} for transmission on this audio control panel.`, 'pedestal/console', undefined, 'CALL')),
  { id: `acp${n}.intrad`, label: 'INT/RAD', kind: 'toggle', simVar: `ACP${n}_INT_RAD`, positions: pos(['INT', 0], ['NEUTRAL', 1], ['RAD', 2]), initial: 1, springReturn: undefined,
    description: 'Boom/mask microphone keying: INT for interphone, RAD for radio transmission.', doc: 'pedestal/console', impl: 'stored-only', unverified: ['systemEffects'] },
  pbOn(`acp${n}.voice`, 'VOICE', `ACP${n}_VOICE`, 'Filters navaid identification to hear voice messages.', 'pedestal/console'),
  stored({ id: `acp${n}.reset`, label: 'RESET', kind: 'pb', simVar: `ACP${n}_RESET`, momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), description: 'Cancels call lights and chimes.', doc: 'pedestal/console' }),
];

export const PEDESTAL2: PanelSpec[] = [
  { id: 'ped.rmp1', title: 'RMP 1', area: 'pedestal', docPage: 'pedestal/rmp', grid: { col: 1, row: 3 }, controls: [rmp(1).slice(0, 3), rmp(1).slice(3)] },
  { id: 'ped.rmp2', title: 'RMP 2', area: 'pedestal', docPage: 'pedestal/rmp', grid: { col: 2, row: 3 }, controls: [rmp(2).slice(0, 3), rmp(2).slice(3)] },
  { id: 'ped.acp1', title: 'ACP 1', area: 'pedestal', docPage: 'pedestal/console', grid: { col: 1, row: 4 }, controls: [acp(1)] },
  { id: 'ped.acp2', title: 'ACP 2', area: 'pedestal', docPage: 'pedestal/console', grid: { col: 2, row: 4 }, controls: [acp(2)] },
  {
    id: 'ped.atc', title: 'ATC / TCAS', area: 'pedestal', docPage: 'pedestal/atc-tcas', grid: { col: 1, row: 5 },
    controls: [[
      { id: 'atc.code', label: 'XPDR CODE', kind: 'fcuKnob', simVar: 'XPDR_CODE', positions: [], initial: 2000, knob: { valueVar: 'XPDR_CODE', min: 0, max: 7777, step: 1, format: 'xpdr' },
        description: 'Transponder code (four octal digits, set with the keypad on the aircraft). Turning steps the code here; digits 8 and 9 are skipped.', doc: 'pedestal/atc-tcas', impl: 'stored-only', unverified: ['systemEffects', 'positions'] },
      { id: 'atc.mode', label: 'XPDR', kind: 'rotary', simVar: 'XPDR_MODE', positions: pos(['STBY', 0], ['AUTO', 1], ['ON', 2]), initial: 0,
        description: 'Transponder mode: STBY, AUTO (replies in flight only) or ON.', doc: 'pedestal/atc-tcas', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'atc.altrptg', label: 'ALT RPTG', kind: 'toggle', simVar: 'XPDR_ALT_RPTG', positions: pos(['ON', 1], ['OFF', 0]), initial: 1, description: 'Altitude reporting on or off.', doc: 'pedestal/atc-tcas', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'atc.sys', label: 'ATC SYS', kind: 'toggle', simVar: 'XPDR_SYS', positions: pos(['1', 1], ['2', 2]), initial: 1, description: 'Selects transponder 1 or 2.', doc: 'pedestal/atc-tcas', impl: 'stored-only', unverified: ['systemEffects'] },
      stored({ id: 'atc.ident', label: 'IDENT', kind: 'pb', simVar: 'XPDR_IDENT', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), description: 'Sends the identification pulse to ATC.', doc: 'pedestal/atc-tcas' }),
      { id: 'tcas.mode', label: 'TCAS', kind: 'rotary', simVar: 'TCAS_MODE', positions: pos(['STBY', 0], ['TA', 1], ['TA/RA', 2]), initial: 0, description: 'TCAS mode: standby, traffic advisories only, or traffic and resolution advisories.', doc: 'pedestal/atc-tcas', impl: 'stored-only', ecam: 'TCAS STBY memo (PseudoFWC 0000320) in flight.', unverified: ['systemEffects'] },
      { id: 'tcas.traffic', label: 'TRAFFIC', kind: 'rotary', simVar: 'TCAS_TRAFFIC', positions: pos(['THRT', 0], ['ALL', 1], ['ABV', 2], ['BLW', 3]), initial: 1, description: 'Traffic display range on the ND: threat only, all, above or below.', doc: 'pedestal/atc-tcas', impl: 'stored-only', unverified: ['systemEffects'] },
    ]],
  },
  {
    id: 'ped.wxr', title: 'WEATHER RADAR', area: 'pedestal', docPage: 'pedestal/radar', grid: { col: 2, row: 5 },
    controls: [[
      { id: 'wxr.sys', label: 'WX SYS', kind: 'toggle', simVar: 'WXR_SYS', positions: pos(['1', 1], ['OFF', 0], ['2', 2]), initial: 0, description: 'Weather radar transceiver 1, off or 2.', doc: 'pedestal/radar', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'wxr.pws', label: 'PWS', kind: 'toggle', simVar: 'WXR_PWS', positions: pos(['AUTO', 1], ['OFF', 0]), initial: 0, description: 'Predictive windshear: AUTO scans for windshear below 1500 ft.', doc: 'pedestal/radar', impl: 'stored-only', ecam: 'PRED W/S OFF memo.', unverified: ['systemEffects'] },
      { id: 'wxr.mode', label: 'MODE', kind: 'rotary', simVar: 'WXR_MODE', positions: pos(['WX', 0], ['WX+T', 1], ['TURB', 2], ['MAP', 3]), initial: 0, description: 'Radar mode: weather, weather plus turbulence, turbulence only, or ground mapping.', doc: 'pedestal/radar', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'wxr.gain', label: 'GAIN', kind: 'knob', simVar: 'WXR_GAIN', positions: pos(['CAL', 0], ['MID', 50], ['MAX', 100]), initial: 0, description: 'Receiver gain; CAL is the calibrated setting.', doc: 'pedestal/radar', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'wxr.tilt', label: 'TILT', kind: 'knob', simVar: 'WXR_TILT', positions: pos(['-15', -15], ['-5', -5], ['0', 0], ['+5', 5], ['+15', 15]), initial: 0, description: 'Antenna tilt in degrees (or AUTO tilt with MULTISCAN).', doc: 'pedestal/radar', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'wxr.multiscan', label: 'MULTISCAN', kind: 'toggle', simVar: 'WXR_MULTISCAN', positions: pos(['AUTO', 1], ['MAN', 0]), initial: 1, description: 'Automatic multi-tilt scanning.', doc: 'pedestal/radar', impl: 'stored-only', unverified: ['systemEffects'] },
    ]],
  },
  {
    id: 'ped.trim', title: 'TRIM / DOOR / SWITCHING', area: 'pedestal', docPage: 'pedestal/rudder-trim', grid: { col: 1, row: 6 },
    controls: [[
      { id: 'trim.pitch', label: 'PITCH TRIM', kind: 'knob', simVar: 'THS_1_COMMANDED_POSITION', positions: pos(['DN 4', -4], ['DN 2', -2], ['0', 0], ['UP 2', 2], ['UP 4', 4], ['UP 8', 8], ['UP 13.5', 13.5]), initial: 0,
        description: 'Pitch trim wheels (mechanical THS control) with the take-off trim scale. Turning commands the trimmable horizontal stabiliser; it moves with green or yellow hydraulic pressure.',
        doc: 'pedestal/thrust-pitch-trim', impl: 'fbw-rust', systemEffects: 'Writes the THS position command FBW Rust THS actuator reads (normally from the ELAC, C++, Phase 7). UNVERIFIED routing.', unverified: ['systemEffects', 'positions'],
        source: ['fbw-a32nx/src/wasm/systems/a320_systems/src/hydraulic/mod.rs (THS)'] },
      { id: 'trim.rudder', label: 'RUD TRIM', kind: 'knob', simVar: 'RUDDER_TRIM_1_COMMANDED_POSITION', positions: pos(['L 20', -20], ['L 5', -5], ['L 1', -1], ['0', 0], ['R 1', 1], ['R 5', 5], ['R 20', 20]), initial: 0,
        description: 'Rudder trim rotary switch (and RESET): trims the rudder at 1°/s up to 20° each side; the indicator shows the trim position.', doc: 'pedestal/rudder-trim', impl: 'fbw-rust',
        systemEffects: 'Writes the rudder trim command FBW Rust rudder trim actuator reads (normally from the FAC, C++, Phase 7). UNVERIFIED routing.', unverified: ['systemEffects', 'positions'], source: ['fbw-common/src/wasm/systems/systems/src/hydraulic/rudder_trim.rs'] },
      { id: 'door.switch', label: 'COCKPIT DOOR', kind: 'toggle', simVar: 'COCKPIT_DOOR_LOCKED', positions: pos(['UNLOCK', 0], ['NORM', 1], ['LOCK', 2]), initial: 1, springReturn: 1,
        description: 'Cockpit door lock: spring-loaded to NORM; UNLOCK opens it (for example after an emergency access request); LOCK keeps it locked and stops emergency access for a time.', doc: 'pedestal/cockpit-door', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'sw.atthdg', label: 'ATT HDG', kind: 'rotary', simVar: 'ATT_HDG_SWITCHING_KNOB', positions: pos(['CAPT 3', 0], ['NORM', 1], ['F/O 3', 2]), initial: 1, description: 'Replaces IR 1 (CAPT 3) or IR 2 (F/O 3) by IR 3 for the displays.', doc: 'pedestal/switching', impl: 'stored-only', ecam: 'SWITCHING PNL memo.', unverified: ['systemEffects'] },
      { id: 'sw.airdata', label: 'AIR DATA', kind: 'rotary', simVar: 'AIR_DATA_SWITCHING_KNOB', positions: pos(['CAPT 3', 0], ['NORM', 1], ['F/O 3', 2]), initial: 1, description: 'Replaces ADR 1 or ADR 2 by ADR 3 for the displays.', doc: 'pedestal/switching', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'sw.eisdmc', label: 'EIS DMC', kind: 'rotary', simVar: 'EIS_DMC_SWITCHING_KNOB', positions: pos(['CAPT 3', 0], ['NORM', 1], ['F/O 3', 2]), initial: 1, description: 'Replaces DMC 1 or DMC 2 by DMC 3.', doc: 'pedestal/switching', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'sw.ecamndxfr', label: 'ECAM/ND XFR', kind: 'rotary', simVar: 'ECAM_ND_XFR_SWITCHING_KNOB', positions: pos(['CAPT', 0], ['NORM', 1], ['F/O', 2]), initial: 1, description: 'Transfers the SD page to the captain or F/O ND.', doc: 'pedestal/switching', impl: 'stored-only', unverified: ['systemEffects'] },
    ], [
      { id: 'lt.flood', label: 'PED FLOOD', kind: 'knob', simVar: 'LIGHT POTENTIOMETER:76', positions: pos(['OFF', 0], ['MID', 50], ['BRT', 100]), initial: 0, description: 'Pedestal floodlight brightness.', doc: 'pedestal/lighting-capt', impl: 'stored-only', unverified: ['systemEffects'] },
      { id: 'lt.integ', label: 'PED INTEG LT', kind: 'knob', simVar: 'LIGHT POTENTIOMETER:85', positions: pos(['OFF', 0], ['MID', 50], ['BRT', 100]), initial: 0, description: 'Pedestal panel integral lighting.', doc: 'pedestal/lighting-capt', impl: 'stored-only', unverified: ['systemEffects'] },
      stored({ id: 'dfdr.event', label: 'DFDR EVENT', kind: 'pb', simVar: 'DFDR_EVENT_ON', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), description: 'Marks an event on the flight data recorder.', doc: 'pedestal/lighting-aids-dfdr' }),
      stored({ id: 'printer.feed', label: 'PRINTER FEED', kind: 'pb', simVar: 'PRINTER_FEED', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), description: 'Advances the printer paper.', doc: 'pedestal/printer' }),
      { id: 'gravgear', label: 'GRAVITY GEAR EXTN', kind: 'lever', simVar: 'GRAVITYGEAR_ROTATE_PCT', positions: pos(['NORM', 0], ['1 TURN', 33], ['2 TURNS', 66], ['3 TURNS', 100]), initial: 0,
        description: 'Gravity gear extension handle: three clockwise turns isolate the gear hydraulics and release the uplocks so the gear free-falls.', doc: 'pedestal/gravity-gear-ext', impl: 'fbw-rust', source: ['fbw-common/src/wasm/systems/systems/src/landing_gear/mod.rs'] },
    ]],
  },
];
