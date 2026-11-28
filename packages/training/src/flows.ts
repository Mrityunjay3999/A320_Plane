// SPDX-License-Identifier: GPL-3.0-only
// Normal flows, checklists and failure drills (SPEC 9.2). Wording is the trainer's own,
// following the general Airbus SOP structure (preparation, before start, start, after
// start, taxi, before take-off, after landing, parking, securing). Operator-dependent
// steps are flagged. This is not an operator procedure: always use your FCOM/SOP.
import type { Flow, FlowStep } from './engine';

const SRC = 'Trainer wording; structure after Airbus SOP philosophy (public FOBN material) and the FBW beginner guide (https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-beginner-guide/)';
const v = (name: string, op: '==' | '!=' | '>' | '<' | '>=' | '<=', value: number) => ({ var: name, op, value });
const step = (id: string, text: string, controls: string[], expect: FlowStep['expect'], extra: Partial<FlowStep> = {}): FlowStep => ({ id, text, controls, expect, ...extra });

/** Exterior walk-around points (SPEC 10A.8), clockwise from the left forward fuselage, as in the usual Airbus exterior inspection. */
export const WALK_POINTS: { id: string; label: string; check: string }[] = [
  { id: 'walk.lfus', label: 'Left forward fuselage', check: 'Probes and static ports clear, AOA sensor free, passenger door and avionics hatch closed.' },
  { id: 'walk.nose', label: 'Nose', check: 'Radome undamaged and latched, windshield, pitot probes covers removed.' },
  { id: 'walk.nlg', label: 'Nose gear', check: 'Tyres, steering, gear pin removed, taxi/turn-off lights, doors.' },
  { id: 'walk.rfus', label: 'Right forward fuselage', check: 'Probes and static ports, forward cargo door closed and latched.' },
  { id: 'walk.eng2', label: 'Engine 2', check: 'Inlet and fan blades clear, cowls latched, reverser stowed, no leaks.' },
  { id: 'walk.rwing', label: 'Right wing', check: 'Slats, flaps and ailerons, fuel vent, navigation and strobe lights, static dischargers.' },
  { id: 'walk.rmlg', label: 'Right main gear', check: 'Tyres, brake wear pins, gear struts, doors, no hydraulic leaks.' },
  { id: 'walk.tail', label: 'Tail and APU', check: 'APU inlet and exhaust, stabilisers, rudder and elevators, aft cargo and bulk doors closed.' },
  { id: 'walk.lmlg', label: 'Left main gear', check: 'Tyres, brake wear pins, struts, doors.' },
  { id: 'walk.lwing', label: 'Left wing', check: 'Flaps, ailerons, slats, lights, fuel vent.' },
  { id: 'walk.eng1', label: 'Engine 1', check: 'Inlet and fan blades clear, cowls latched, reverser stowed, no leaks.' },
];
export const EXTERIOR: Flow = {
  id: 'exterior', kind: 'flow', title: 'Exterior walk-around', summary: 'Walk around the aircraft (Walk-around view) and inspect each point.', source: SRC,
  steps: WALK_POINTS.map((p) => step(p.id.slice(5), `${p.label}: ${p.check}`, [p.id], { pressed: p.id })),
};

export const PRELIM: Flow = {
  id: 'prelim', kind: 'flow', title: 'Preliminary cockpit preparation', summary: 'Batteries, external power, ADIRS, recorder, oxygen and fire tests from cold and dark.', source: SRC,
  setup: { preset: 'coldDark', set: [['EXT_PWR_AVAIL:1', 1]] },
  steps: [
    step('batv', 'Check both battery voltages (above 25.5 V) with the BAT pbs OFF, then confirm.', ['elec.bat1v', 'elec.bat2v'], { manual: true }),
    step('bat1', 'BAT 1 and BAT 2: AUTO.', ['elec.bat1', 'elec.bat2'], { all: [v('OVHD_ELEC_BAT_1_PB_IS_AUTO', '==', 1), v('OVHD_ELEC_BAT_2_PB_IS_AUTO', '==', 1)] }),
    step('extpwr', 'EXT PWR: ON (AVAIL lit).', ['elec.extpwr'], v('OVHD_ELEC_EXT_PWR_PB_IS_ON', '==', 1)),
    step('adirs', 'ADIRS mode selectors 1, 2, 3: NAV.', ['adirs.mode1', 'adirs.mode2', 'adirs.mode3'], { all: [1, 2, 3].map((n) => v(`OVHD_ADIRS_IR_${n}_MODE_SELECTOR_KNOB`, '==', 1)) }),
    step('annlt', 'ANN LT: TEST, check all lights, then BRT.', ['intlt.annlt'], { all: [{ pressed: 'intlt.annlt' }, v('OVHD_INTLT_ANN', '==', 1)] }, { operatorVariable: true }),
    step('crew', 'Crew oxygen SUPPLY: ON.', ['oxy.crew'], v('PUSH_OVHD_OXYGEN_CREW', '==', 1)),
    step('eng1test', 'ENG 1 fire TEST: press and check FIRE, SQUIB and DISCH lights.', ['fire.eng1test'], { pressed: 'fire.eng1test' }, { group: 'firetest' }),
    step('aputest', 'APU fire TEST: press and check.', ['fire.aputest'], { pressed: 'fire.aputest' }, { group: 'firetest' }),
    step('eng2test', 'ENG 2 fire TEST: press and check.', ['fire.eng2test'], { pressed: 'fire.eng2test' }, { group: 'firetest' }),
    step('apu', 'APU MASTER SW: ON, then APU START (as required).', ['apu.master', 'apu.start'], { all: [v('OVHD_APU_MASTER_SW_PB_IS_ON', '==', 1), { pressed: 'apu.start' }] }, { operatorVariable: true }),
  ],
  critical: [
    { control: 'emerelec.manon', reason: 'RAT deployed on the ground' }, { control: 'hyd.ratmanon', reason: 'RAT deployed on the ground' },
    { control: 'fire.eng1', reason: 'Engine fire pb released without fire' }, { control: 'fire.eng2', reason: 'Engine fire pb released without fire' }, { control: 'fire.apu', reason: 'APU fire pb released without fire' },
    { control: 'elec.idg1', reason: 'IDG disconnected without need' }, { control: 'elec.idg2', reason: 'IDG disconnected without need' },
    { control: 'press.ditching', reason: 'DITCHING selected on the ground' },
  ],
};

export const COCKPIT_PREP: Flow = {
  id: 'cockpitprep', kind: 'flow', title: 'Cockpit preparation (overhead scan + FMGS)', summary: 'Overhead left to right and top to bottom, then FMGS preparation and glareshield.', source: SRC,
  setup: { preset: 'extPwr' },
  steps: [
    step('fltctl', 'ELAC, SEC and FAC pbs: ON (no FAULT).', ['fltctl.elac1', 'fltctl.sec1', 'fltctl.fac1'], { all: [v('ELAC_1_PUSHBUTTON_PRESSED', '==', 1), v('SEC_1_PUSHBUTTON_PRESSED', '==', 1)] }),
    step('emerexit', 'EMER EXIT LT: ARM.', ['signs.emerexit'], v('XMLVAR_SWITCH_OVHD_INTLT_EMEREXIT_POSITION', '==', 1), { group: 'signs' }),
    step('nosmoking', 'NO SMOKING: AUTO (or ON per operator).', ['signs.nosmoking'], v('XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION', '<=', 1), { group: 'signs', operatorVariable: true }),
    step('navlogo', 'NAV & LOGO: ON (1 or 2).', ['extlt.navlogo'], v('LIGHTING_NAV_LOGO', '!=', 1)),
    step('fuelpumps', 'Fuel pumps: all ON, MODE SEL AUTO, X FEED OFF (check).', ['fuel.l1', 'fuel.l2', 'fuel.r1', 'fuel.r2'], { all: [2, 3, 5, 6].map((n) => v(`FUELSYSTEM PUMP SWITCH:${n}`, '==', 1)) }),
    step('hyd', 'HYD: pumps AUTO, PTU AUTO, yellow elec pump as required.', ['hyd.eng1pump', 'hyd.eng2pump', 'hyd.ptu'], { all: [v('OVHD_HYD_ENG_1_PUMP_PB_IS_AUTO', '==', 1), v('OVHD_HYD_PTU_PB_IS_AUTO', '==', 1)] }),
    step('packs', 'PACK 1 and 2: ON; X BLEED AUTO.', ['cond.pack1', 'cond.pack2', 'cond.xbleed'], { all: [v('OVHD_COND_PACK_1_PB_IS_ON', '==', 1), v('OVHD_COND_PACK_2_PB_IS_ON', '==', 1), v('KNOB_OVHD_AIRCOND_XBLEED_Position', '==', 1)] }),
    step('press', 'Cabin pressure: MODE SEL AUTO, LDG ELEV AUTO.', ['press.modesel', 'press.ldgelev'], { all: [v('OVHD_PRESS_MODE_SEL_PB_IS_AUTO', '==', 1), v('OVHD_PRESS_LDG_ELEV_KNOB', '<', -2100)] }),
    step('fminit', 'MCDU INIT A: enter FROM/TO.', [], { fmgs: 'fromTo' }),
    step('fmfpln', 'MCDU F-PLN: departure runway and route.', [], { fmgs: 'fpln' }),
    step('fminitb', 'MCDU INIT B: ZFW/ZFWCG and BLOCK fuel.', [], { fmgs: 'initB' }),
    step('fmperf', 'MCDU PERF TAKE OFF: V1/VR/V2, FLAPS/THS, FLEX.', [], { fmgs: 'perfTo' }),
    step('baro', 'EFIS: set QNH (both sides).', ['efis.qnh1', 'efis.qnh2'], { all: [{ pressed: 'efis.qnh1' }, { pressed: 'efis.qnh2' }] }, { operatorVariable: true }),
    step('fd', 'FD: ON both sides.', ['efis.fd1', 'efis.fd2'], { all: [v('FD_1_ON', '==', 1), v('FD_2_ON', '==', 1)] }),
    step('fcualt', 'FCU: set the initial cleared altitude.', ['fcu.alt'], { pressed: 'fcu.alt' }),
  ],
  critical: PRELIM.critical,
};

export const BEFORE_START: Flow = {
  id: 'beforestart', kind: 'flow', title: 'Before pushback / start', summary: 'Beacon, APU bleed, park brake, thrust levers, transponder.', source: SRC,
  setup: { preset: 'extPwr', set: [['OVHD_APU_MASTER_SW_PB_IS_ON', 1]], runSeconds: 25 },
  steps: [
    step('apustart', 'APU: START (wait for AVAIL).', ['apu.start'], v('OVHD_APU_START_PB_IS_AVAILABLE', '==', 1)),
    step('beacon', 'BEACON: ON.', ['extlt.beacon'], v('LIGHT BEACON', '==', 1)),
    step('apubleed', 'APU BLEED: ON.', ['cond.apubleed'], v('OVHD_PNEU_APU_BLEED_PB_IS_ON', '==', 1)),
    step('extoff', 'EXT PWR: OFF (APU GEN takes over).', ['elec.extpwr'], v('OVHD_ELEC_EXT_PWR_PB_IS_ON', '==', 0), { operatorVariable: true }),
    step('park', 'PARK BRK: ON (check brake pressure).', ['parkbrk'], v('PARK_BRAKE_LEVER_POS', '==', 1)),
    step('thr', 'Thrust levers: IDLE.', ['thr.lever1', 'thr.lever2'], { all: [v('AUTOTHRUST_TLA:1', '==', 0), v('AUTOTHRUST_TLA:2', '==', 0)] }),
    step('xpdr', 'Transponder: set code; mode AUTO (or per ATC).', ['atc.mode', 'atc.code'], v('XPDR_MODE', '>=', 1), { operatorVariable: true }),
    step('seatbelts', 'SEAT BELTS: ON.', ['signs.seatbelts'], v('CABIN SEATBELTS ALERT SWITCH', '==', 1)),
  ],
};

export const ENGINE_START: Flow = {
  id: 'enginestart', kind: 'flow', title: 'Engine start (automatic)', summary: 'IGN/START, engine 2 then engine 1, back to NORM.', source: SRC,
  setup: { preset: 'extPwr', set: [['OVHD_APU_MASTER_SW_PB_IS_ON', 1], ['OVHD_APU_START_PB_IS_ON', 1], ['OVHD_PNEU_APU_BLEED_PB_IS_ON', 1], ['LIGHT BEACON', 1]], runSeconds: 100 },
  steps: [
    step('ign', 'ENG MODE SEL: IGN/START.', ['eng.modesel'], v('TURB ENG IGNITION SWITCH EX1:1', '==', 2)),
    step('m2', 'ENG 2 MASTER: ON.', ['eng.master2'], v('FUELSYSTEM VALVE SWITCH:2', '==', 1)),
    step('avail2', 'Monitor the start: wait for engine 2 stabilised at idle.', [], v('ENGINE_STATE:2', '==', 1)),
    step('m1', 'ENG 1 MASTER: ON.', ['eng.master1'], v('FUELSYSTEM VALVE SWITCH:1', '==', 1)),
    step('avail1', 'Monitor the start: wait for engine 1 stabilised at idle.', [], v('ENGINE_STATE:1', '==', 1)),
    step('norm', 'ENG MODE SEL: NORM.', ['eng.modesel'], v('TURB ENG IGNITION SWITCH EX1:1', '==', 1)),
  ],
  critical: [{ control: 'fire.eng1', reason: 'Engine fire pb released without fire' }, { control: 'fire.eng2', reason: 'Engine fire pb released without fire' }],
};

export const AFTER_START: Flow = {
  id: 'afterstart', kind: 'flow', title: 'After start', summary: 'APU bleed and APU off, spoilers, flaps, trim.', source: SRC,
  setup: { preset: 'enginesRunning' },
  steps: [
    step('apubleed', 'APU BLEED: OFF.', ['cond.apubleed'], v('OVHD_PNEU_APU_BLEED_PB_IS_ON', '==', 0)),
    step('apumaster', 'APU MASTER SW: OFF (as required).', ['apu.master'], v('OVHD_APU_MASTER_SW_PB_IS_ON', '==', 0), { operatorVariable: true }),
    step('splrs', 'Ground spoilers: ARM.', ['spdbrk.lever'], v('SPOILERS_HANDLE_POSITION', '<', -0.05)),
    step('flaps', 'Flaps: set for take-off.', ['flaps.lever'], v('FLAPS_HANDLE_INDEX', '>=', 1)),
    step('trim', 'Pitch trim: set for take-off.', ['trim.pitch'], { pressed: 'trim.pitch' }),
    step('rudtrim', 'Rudder trim: zero (check).', ['trim.rudder'], v('RUDDER_TRIM_1_COMMANDED_POSITION', '==', 0)),
  ],
};

export const TAXI_BEFORE_TO: Flow = {
  id: 'beforeto', kind: 'flow', title: 'Taxi and before take-off', summary: 'Lights, brakes, autobrake, TCAS, take-off configuration.', source: SRC,
  setup: { preset: 'enginesRunning', set: [['PARK_BRAKE_LEVER_POS', 1]] },
  steps: [
    step('nose', 'NOSE light: TAXI.', ['extlt.nose'], v('LIGHTING_LANDING_1', '==', 1)),
    step('park', 'PARK BRK: OFF.', ['parkbrk'], v('PARK_BRAKE_LEVER_POS', '==', 0)),
    step('abrk', 'AUTO BRK: MAX.', ['abrk.max'], { pressed: 'abrk.max' }),
    step('tcas', 'TCAS: TA/RA.', ['tcas.mode'], v('TCAS_MODE', '==', 2)),
    step('strobe', 'STROBE: ON.', ['extlt.strobe'], v('LIGHTING_STROBE_0', '==', 0), { group: 'lights' }),
    step('land', 'LAND lights: ON.', ['extlt.landl', 'extlt.landr'], { all: [v('LIGHTING_LANDING_2', '==', 0), v('LIGHTING_LANDING_3', '==', 0)] }, { group: 'lights' }),
    step('noseto', 'NOSE light: T.O.', ['extlt.nose'], v('LIGHTING_LANDING_1', '==', 0), { group: 'lights' }),
    step('packs', 'PACKS: as required (OFF for some take-offs).', ['cond.pack1', 'cond.pack2'], { manual: true }, { operatorVariable: true }),
  ],
};

export const AFTER_LANDING: Flow = {
  id: 'afterlanding', kind: 'flow', title: 'After landing, parking and securing', summary: 'Clean up, APU, engines off, secure the aircraft.', source: SRC,
  setup: { preset: 'enginesRunning', set: [['FLAPS_HANDLE_INDEX', 3], ['SPOILERS_HANDLE_POSITION', -0.1], ['LIGHTING_STROBE_0', 0], ['LIGHTING_LANDING_2', 0], ['LIGHTING_LANDING_3', 0], ['LIGHTING_LANDING_1', 0], ['CABIN SEATBELTS ALERT SWITCH', 1], ['LIGHT BEACON', 1]] },
  steps: [
    step('splrs', 'Ground spoilers: RET (disarm).', ['spdbrk.lever'], v('SPOILERS_HANDLE_POSITION', '>=', 0)),
    step('flaps', 'Flaps: retract (0).', ['flaps.lever'], v('FLAPS_HANDLE_INDEX', '==', 0)),
    step('lights', 'STROBE AUTO, LAND lights RETRACT, NOSE TAXI.', ['extlt.strobe', 'extlt.landl', 'extlt.landr', 'extlt.nose'], { all: [v('LIGHTING_STROBE_0', '==', 1), v('LIGHTING_LANDING_2', '==', 2), v('LIGHTING_LANDING_3', '==', 2), v('LIGHTING_LANDING_1', '==', 1)] }),
    step('apu', 'APU: START (as required).', ['apu.master', 'apu.start'], v('OVHD_APU_MASTER_SW_PB_IS_ON', '==', 1), { operatorVariable: true }),
    step('park', 'At the stand: PARK BRK ON.', ['parkbrk'], v('PARK_BRAKE_LEVER_POS', '==', 1)),
    step('engs', 'ENG MASTER 1 and 2: OFF.', ['eng.master1', 'eng.master2'], { all: [v('FUELSYSTEM VALVE SWITCH:1', '==', 0), v('FUELSYSTEM VALVE SWITCH:2', '==', 0)] }),
    step('belts', 'SEAT BELTS: OFF.', ['signs.seatbelts'], v('CABIN SEATBELTS ALERT SWITCH', '==', 0)),
    step('beacon', 'BEACON: OFF (engines spooled down).', ['extlt.beacon'], v('LIGHT BEACON', '==', 0)),
    step('fuel', 'Fuel pumps: OFF.', ['fuel.l1', 'fuel.l2', 'fuel.r1', 'fuel.r2'], { all: [2, 3, 5, 6].map((n) => v(`FUELSYSTEM PUMP SWITCH:${n}`, '==', 0)) }),
    step('adirs', 'Securing: ADIRS OFF.', ['adirs.mode1', 'adirs.mode2', 'adirs.mode3'], { all: [1, 2, 3].map((n) => v(`OVHD_ADIRS_IR_${n}_MODE_SELECTOR_KNOB`, '==', 0)) }),
    step('crew', 'Crew oxygen SUPPLY: OFF.', ['oxy.crew'], v('PUSH_OVHD_OXYGEN_CREW', '==', 0)),
    step('bat', 'APU and EXT PWR off, then BAT 1 and BAT 2: OFF.', ['elec.bat1', 'elec.bat2'], { all: [v('OVHD_ELEC_BAT_1_PB_IS_AUTO', '==', 0), v('OVHD_ELEC_BAT_2_PB_IS_AUTO', '==', 0)] }),
  ],
  critical: [{ control: 'gear.lever', reason: 'Gear lever moved up on the ground' }],
};

// ---------------------------------------------------------------- checklists (challenge / response)
const cl = (id: string, title: string, items: [string, string, FlowStep['expect']][], setup?: Flow['setup']): Flow => ({
  id: `cl-${id}`, kind: 'checklist', title: `${title} checklist`, summary: 'Challenge and response; each response is checked against the aircraft.', source: SRC, setup,
  steps: items.map(([ch, resp, expect], i) => ({ id: `i${i}`, text: `${ch} ... ${resp}`, controls: [], expect })),
});
export const CHECKLISTS: Flow[] = [
  cl('beforestart', 'BEFORE START', [
    ['COCKPIT PREP', 'COMPLETED', { manual: true }],
    ['SIGNS', 'ON/AUTO', { all: [v('CABIN SEATBELTS ALERT SWITCH', '==', 1), v('XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION', '<=', 1)] }],
    ['ADIRS', 'NAV', { all: [1, 2, 3].map((n) => v(`OVHD_ADIRS_IR_${n}_MODE_SELECTOR_KNOB`, '==', 1)) }],
    ['FUEL QUANTITY', 'CHECKED', { manual: true }],
    ['TO DATA', 'SET', { fmgs: 'perfTo' }],
    ['BARO REF', 'SET', { manual: true }],
    ['WINDOWS/DOORS', 'CLOSED', { manual: true }],
    ['BEACON', 'ON', v('LIGHT BEACON', '==', 1)],
    ['THR LEVERS', 'IDLE', { all: [v('AUTOTHRUST_TLA:1', '==', 0), v('AUTOTHRUST_TLA:2', '==', 0)] }],
    ['PARKING BRAKE', 'AS RQRD', { manual: true }],
  ]),
  cl('afterstart', 'AFTER START', [
    ['ANTI ICE', 'AS RQRD', { manual: true }],
    ['ECAM STATUS', 'CHECKED', { manual: true }],
    ['PITCH TRIM', 'SET', { manual: true }],
    ['RUDDER TRIM', 'NEUTRAL', v('RUDDER_TRIM_1_COMMANDED_POSITION', '==', 0)],
  ]),
  cl('beforeto', 'BEFORE TAKEOFF', [
    ['FLIGHT CONTROLS', 'CHECKED', { manual: true }],
    ['FLT INST', 'CHECKED', { manual: true }],
    ['BRIEFING', 'CONFIRMED', { manual: true }],
    ['FLAP SETTING', 'CONF __', v('FLAPS_HANDLE_INDEX', '>=', 1)],
    ['V1, VR, V2 / FLX TEMP', 'SET', { fmgs: 'perfTo' }],
    ['ATC', 'SET', v('XPDR_MODE', '>=', 1)],
    ['ECAM MEMO', 'TO NO BLUE', { manual: true }],
    ['CABIN', 'READY', { manual: true }],
    ['TCAS', 'TA OR TA/RA', v('TCAS_MODE', '>=', 1)],
    ['ENG MODE SEL', 'AS RQRD', { manual: true }],
    ['PACKS', 'AS RQRD', { manual: true }],
  ]),
  cl('afterto', 'AFTER TAKEOFF / CLIMB', [
    ['LDG GEAR', 'UP', v('GEAR_LEVER_POSITION_REQUEST', '==', 0)],
    ['FLAPS', 'RETRACTED', v('FLAPS_HANDLE_INDEX', '==', 0)],
    ['PACKS', 'ON', { all: [v('OVHD_COND_PACK_1_PB_IS_ON', '==', 1), v('OVHD_COND_PACK_2_PB_IS_ON', '==', 1)] }],
    ['BARO REF', 'SET', { manual: true }],
  ]),
  cl('approach', 'APPROACH', [
    ['BRIEFING', 'CONFIRMED', { manual: true }],
    ['ECAM STATUS', 'CHECKED', { manual: true }],
    ['SEAT BELTS', 'ON', v('CABIN SEATBELTS ALERT SWITCH', '==', 1)],
    ['BARO REF', 'SET', { manual: true }],
    ['MINIMUM', '___ SET', { manual: true }],
    ['ENG MODE SEL', 'AS RQRD', { manual: true }],
  ]),
  cl('landing', 'LANDING', [
    ['CABIN', 'READY', { manual: true }],
    ['A/THR', 'SPEED / OFF', { manual: true }],
    ['AUTO BRAKE', 'AS RQRD', { manual: true }],
    ['ECAM MEMO', 'LDG NO BLUE', { manual: true }],
  ]),
  cl('afterlanding', 'AFTER LANDING', [
    ['FLAPS', 'RETRACTED', v('FLAPS_HANDLE_INDEX', '==', 0)],
    ['SPOILERS', 'DISARMED', v('SPOILERS_HANDLE_POSITION', '>=', 0)],
    ['APU', 'START', v('OVHD_APU_MASTER_SW_PB_IS_ON', '==', 1)],
    ['RADAR', 'OFF', v('WXR_SYS', '==', 0)],
    ['PREDICTIVE WINDSHEAR', 'OFF', v('WXR_PWS', '==', 0)],
  ]),
  cl('parking', 'PARKING', [
    ['APU BLEED', 'ON', v('OVHD_PNEU_APU_BLEED_PB_IS_ON', '==', 1)],
    ['ENGINES', 'OFF', { all: [v('FUELSYSTEM VALVE SWITCH:1', '==', 0), v('FUELSYSTEM VALVE SWITCH:2', '==', 0)] }],
    ['SEAT BELTS', 'OFF', v('CABIN SEATBELTS ALERT SWITCH', '==', 0)],
    ['EXT LT', 'AS RQRD', { manual: true }],
    ['FUEL PUMPS', 'OFF', { all: [2, 3, 5, 6].map((n) => v(`FUELSYSTEM PUMP SWITCH:${n}`, '==', 0)) }],
    ['PARK BRK AND CHOCKS', 'AS RQRD', { manual: true }],
  ]),
  cl('securing', 'SECURING THE AIRCRAFT', [
    ['OXYGEN', 'OFF', v('PUSH_OVHD_OXYGEN_CREW', '==', 0)],
    ['EMER EXIT LT', 'OFF', v('XMLVAR_SWITCH_OVHD_INTLT_EMEREXIT_POSITION', '==', 2)],
    ['SIGNS', 'OFF', v('XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION', '==', 2)],
    ['APU AND APU BLEED', 'OFF', v('OVHD_APU_MASTER_SW_PB_IS_ON', '==', 0)],
    ['BATTERIES', 'OFF', { all: [v('OVHD_ELEC_BAT_1_PB_IS_AUTO', '==', 0), v('OVHD_ELEC_BAT_2_PB_IS_AUTO', '==', 0)] }],
  ]),
];

// ---------------------------------------------------------------- failure drills (ECAM handling)
export const DRILLS: Flow[] = [
  {
    id: 'drill-eng1fire', kind: 'drill', title: 'ENG 1 FIRE on the ground', summary: 'Engines running at the gate; fire warning on engine 1.', source: SRC,
    setup: { preset: 'enginesRunning', fail: [90001] },
    steps: [
      step('mw', 'Silence the warning: MASTER WARN.', [], { manual: true }),
      step('thr', 'Thrust levers: IDLE (check).', ['thr.lever1', 'thr.lever2'], { all: [v('AUTOTHRUST_TLA:1', '==', 0), v('AUTOTHRUST_TLA:2', '==', 0)] }),
      step('park', 'PARK BRK: ON.', ['parkbrk'], v('PARK_BRAKE_LEVER_POS', '==', 1)),
      step('atc', 'ATC: notify, then confirm.', [], { manual: true }),
      step('cabin', 'Cabin crew: alert (PA), then confirm.', [], { manual: true }),
      step('master', 'ENG MASTER 1: OFF (confirm the engine).', ['eng.master1'], v('FUELSYSTEM VALVE SWITCH:1', '==', 0), { dangerous: true }),
      step('firepb', 'ENG 1 FIRE pb: PUSH (confirm).', ['fire.eng1'], v('FIRE_BUTTON_ENG1', '==', 1), { dangerous: true }),
      step('agent1', 'AGENT 1: DISCH.', ['fire.eng1agent1'], v('FIRE_ENG1_AGENT1_Discharge', '==', 1)),
      step('agent2', 'AGENT 2: DISCH.', ['fire.eng1agent2'], v('FIRE_ENG1_AGENT2_Discharge', '==', 1)),
      step('evac', 'Emergency evacuation procedure: apply as required, then confirm.', [], { manual: true }),
    ],
    critical: [
      { control: 'eng.master2', reason: 'Wrong engine: ENG MASTER 2 moved' }, { control: 'fire.eng2', reason: 'Wrong engine: ENG 2 FIRE pb released' },
      { control: 'fire.eng2agent1', reason: 'Agent discharged on the wrong engine' }, { control: 'fire.eng2agent2', reason: 'Agent discharged on the wrong engine' },
    ],
  },
  {
    id: 'drill-gen1', kind: 'drill', title: 'ELEC GEN 1 FAULT', summary: 'Generator 1 trips with engines running.', source: SRC,
    setup: { preset: 'enginesRunning', fail: [24020] },
    steps: [
      step('cycle', 'GEN 1: OFF then ON (reset attempt).', ['elec.gen1'], { pressed: 'elec.gen1' }),
      step('off', 'If unsuccessful: GEN 1 OFF.', ['elec.gen1'], v('OVHD_ELEC_ENG_GEN_1_PB_IS_ON', '==', 0)),
      step('apu', 'APU: START and APU GEN available (as required).', ['apu.master', 'apu.start'], v('OVHD_APU_MASTER_SW_PB_IS_ON', '==', 1), { operatorVariable: true }),
    ],
    critical: [{ control: 'elec.gen2', reason: 'Wrong generator switched' }, { control: 'elec.idg1', reason: 'IDG disconnected: not part of this procedure' }, { control: 'elec.idg2', reason: 'Wrong IDG disconnected' }],
  },
  {
    id: 'drill-hydg', kind: 'drill', title: 'HYD G SYS LO PR (reservoir leak)', summary: 'Green hydraulic reservoir leak with engines running.', source: SRC,
    setup: { preset: 'enginesRunning', fail: [29000] },
    steps: [
      step('pump', 'ENG 1 PUMP: OFF (once reservoir level low).', ['hyd.eng1pump'], v('OVHD_HYD_ENG_1_PUMP_PB_IS_AUTO', '==', 0)),
      step('ptu', 'PTU: OFF.', ['hyd.ptu'], v('OVHD_HYD_PTU_PB_IS_AUTO', '==', 0)),
      step('sts', 'Review STATUS (ECP STS), then confirm.', [], { manual: true }),
    ],
    critical: [{ control: 'hyd.eng2pump', reason: 'Wrong pump: yellow system switched off' }],
  },
  {
    id: 'drill-apufire', kind: 'drill', title: 'APU FIRE on the ground', summary: 'APU running, fire warning.', source: SRC,
    setup: { preset: 'extPwr', set: [['OVHD_APU_MASTER_SW_PB_IS_ON', 1], ['OVHD_APU_START_PB_IS_ON', 1]], runSeconds: 100, fail: [90003] },
    steps: [
      step('firepb', 'APU FIRE pb: PUSH.', ['fire.apu'], v('FIRE_BUTTON_APU', '==', 1), { dangerous: true }),
      step('agent', 'APU AGENT: DISCH (after 10 s if fire persists).', ['fire.apuagent1'], v('FIRE_APU_AGENT1_Discharge', '==', 1)),
      step('master', 'APU MASTER SW: OFF.', ['apu.master'], v('OVHD_APU_MASTER_SW_PB_IS_ON', '==', 0)),
    ],
    critical: [{ control: 'fire.eng1', reason: 'Wrong fire pb' }, { control: 'fire.eng2', reason: 'Wrong fire pb' }],
  },
];

export const FLOWS: Flow[] = [EXTERIOR, PRELIM, COCKPIT_PREP, BEFORE_START, ENGINE_START, AFTER_START, TAXI_BEFORE_TO, AFTER_LANDING];
export const ALL_TRAINING: Flow[] = [...FLOWS, ...CHECKLISTS, ...DRILLS];
