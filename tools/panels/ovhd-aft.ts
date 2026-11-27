// SPDX-License-Identifier: GPL-3.0-only
// Overhead panel, aft (SPEC section 4.2). Descriptions in our own words; FBW docs page linked.
// Most of these panels are marked INOP in the FBW A32NX (FBW docs ovhd-aft pages): those are
// stored-only here. BLUE PUMP OVRD and HYD LEAK MEASUREMENT are modelled in FBW Rust.
import { pos, type PanelSpec, type Spec } from './dsl';

const HYD = 'fbw-a32nx/src/wasm/systems/a320_systems/src/hydraulic/mod.rs';
const stored = (s: Omit<Spec, 'impl'>): Spec => ({ impl: 'stored-only', unverified: ['systemEffects', ...(s.unverified ?? [])], ...s });

const cb = (id: string, label: string, v: string, feeds: string, bus?: string): Spec => ({
  ...(bus ? { effects: [{ name: `OUT removes power from ${feeds}, IN restores it`, preset: 'extPwr' as const, steps: [{ select: [`cb.${id}`, 'OUT'] as [string, string] }, { wait: 500 }, { expect: [bus, '==', 0] as [string, '==', number] }, { select: [`cb.${id}`, 'IN'] as [string, string] }, { wait: 500 }, { expect: [bus, '==', 1] as [string, '==', number] }], source: 'packages/sim-core/src/aux_systems.rs CIRCUIT_BREAKERS' }] } : {}),
  id: `cb.${id}`, label, kind: 'pb', simVar: v, positions: pos(['IN', 0], ['OUT', 1]), initial: 0,
  description: `Emergency circuit breaker (${feeds}). Pull (OUT) to remove power from the protected item; push back IN to reset. Green-collared C/Bs out for more than a minute trigger a C/B TRIPPED caution (not modelled).`,
  doc: 'ovhd-aft/circuit', impl: 'aux-unverified',
  systemEffects: `FBW has no C/B model: the trainer fails the FBW element "${feeds}" while the C/B is out (packages/sim-core/src/aux_systems.rs CIRCUIT_BREAKERS).`,
  lower: { text: 'OUT', color: 'white', code: `(L:A32NX_${v}, Bool)`, source: 'Trainer-authored', unverified: true },
  unverified: ['systemEffects', 'lights', 'positions'],
});

export const OVHD_AFT: PanelSpec[] = [
  {
    id: 'aft.cb', title: 'EMER CIRCUIT BREAKERS', area: 'ovhd-aft', docPage: 'ovhd-aft/circuit', grid: { col: 1, row: 1 },
    controls: [[
      cb('esstr', 'ESS TR', 'TRAINER_CB_ESS_TR', 'ESS TR'),
      cb('statinv', 'STAT INV', 'TRAINER_CB_STAT_INV', 'static inverter'),
      cb('acessshed', 'AC ESS SHED', 'TRAINER_CB_AC_ESS_SHED', 'AC ESS SHED bus', 'ELEC_AC_ESS_SHED_BUS_IS_POWERED'),
      cb('dcessshed', 'DC ESS SHED', 'TRAINER_CB_DC_ESS_SHED', 'DC ESS SHED bus', 'ELEC_DC_ESS_SHED_BUS_IS_POWERED'),
      cb('tr1', 'TR 1', 'TRAINER_CB_TR1', 'TR 1'),
      cb('tr2', 'TR 2', 'TRAINER_CB_TR2', 'TR 2'),
    ], [
      cb('ra1', 'RA 1', 'TRAINER_CB_RA1', 'radio altimeter 1'),
      cb('ra2', 'RA 2', 'TRAINER_CB_RA2', 'radio altimeter 2'),
      cb('egpwc', 'EGPWS', 'TRAINER_CB_EGPWC', 'EGPWC'),
    ]],
  },
  {
    id: 'aft.maint', title: 'MAINTENANCE', area: 'ovhd-aft', docPage: 'ovhd-aft/maintenance', grid: { col: 2, row: 1 },
    controls: [[
      { id: 'maint.bluepumpovrd', label: 'BLUE PUMP OVRD', kind: 'pb', simVar: 'OVHD_HYD_EPUMPY_OVRD_IS_PRESSED', momentary: true, guard: 'local', positions: pos(['PRESS', 1], ['REL', 0]),
        lower: { text: 'ON', color: 'blue', code: '(L:A32NX_OVHD_HYD_EPUMPY_OVRD_IS_ON, Bool)', source: `${HYD} (blue_epump_override_push_button)`, unverified: true },
        description: 'Guarded maintenance pb: runs the blue electric pump on the ground (when the BLUE ELEC PUMP pb is AUTO) without an engine running. Press again to stop.',
        doc: 'ovhd-aft/maintenance', impl: 'fbw-rust', source: [`${HYD}:4534`], unverified: ['lights'] },
      ...(['G', 'B', 'Y'] as const).map((c): Spec => ({
        id: `maint.leak${c.toLowerCase()}`, label: `LEAK MEAS ${c}`, kind: 'pb', simVar: `OVHD_HYD_LEAK_MEASUREMENT_${c}_PB_IS_AUTO`, guard: 'local', positions: pos(['ON', 1], ['OFF', 0]), initial: 1,
        lower: { text: 'OFF', color: 'white', code: `(L:A32NX_OVHD_HYD_LEAK_MEASUREMENT_${c}_PB_IS_AUTO, Bool) !`, source: `${HYD}:4538`, unverified: true },
        description: `Guarded HYD leak measurement valve (${c === 'G' ? 'green' : c === 'B' ? 'blue' : 'yellow'}). OFF closes the valve and cuts hydraulic supply to the primary flight controls (used by maintenance to measure leakage).`,
        doc: 'ovhd-aft/maintenance', impl: 'fbw-rust', source: [`${HYD}:4538`], normal: { all: 'ON' }, unverified: ['lights'],
      })),
    ], [
      stored({ id: 'maint.apuauto', label: 'APU AUTO EXTING TEST', kind: 'pb', simVar: 'APU_AUTOEXITING_TEST_ON', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), description: 'Tests the APU fire warning, automatic extinguishing and shutdown circuits (APU MASTER ON). The APU shuts down if running. INOP in FBW.', doc: 'ovhd-aft/maintenance' }),
      stored({ id: 'maint.apureset', label: 'APU AUTO EXTING RESET', kind: 'pb', simVar: 'APU_AUTOEXITING_RESET', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), description: 'Resets the APU auto-extinguishing test circuit. INOP in FBW.', doc: 'ovhd-aft/maintenance' }),
      stored({ id: 'maint.fadec1', label: 'ENG 1 FADEC GND PWR', kind: 'pb', simVar: 'ENG_1_FADEC_GND_PWR', positions: pos(['OFF', 0], ['ON', 1]), initial: 0, description: 'On the ground, supplies FADEC 1 from the aircraft network (when the FADEC alternator does not and the ENG FIRE pb is not pushed).', doc: 'ovhd-aft/maintenance' }),
      stored({ id: 'maint.fadec2', label: 'ENG 2 FADEC GND PWR', kind: 'pb', simVar: 'ENG_2_FADEC_GND_PWR', positions: pos(['OFF', 0], ['ON', 1]), initial: 0, description: 'Same for FADEC 2.', doc: 'ovhd-aft/maintenance' }),
      stored({ id: 'maint.svceint', label: 'SVCE INT OVRD', kind: 'pb', simVar: 'SVCE_INT_OVRD', positions: pos(['AUTO', 0], ['ON', 1]), initial: 0, description: 'Service interphone override: allows ground crew interphone with the gear not compressed. INOP in FBW.', doc: 'ovhd-aft/maintenance' }),
      stored({ id: 'maint.avncomp', label: 'AVIONICS COMPT LT', kind: 'pb', simVar: 'AVIONICS_COMPT_LT', positions: pos(['AUTO', 0], ['ON', 1]), initial: 0, description: 'Avionics compartment lighting: AUTO follows the access door, ON forces it on. INOP in FBW.', doc: 'ovhd-aft/maintenance' }),
      stored({ id: 'maint.oxytmr', label: 'OXY TMR RESET', kind: 'pb', simVar: 'OXY_TMR_RESET', momentary: true, positions: pos(['PRESS', 1], ['REL', 0]), description: 'Resets the passenger oxygen timer circuit (PASSENGER SYS ON light goes off). INOP in FBW.', doc: 'ovhd-aft/maintenance' }),
    ]],
  },
  {
    id: 'aft.misc', title: 'DOOR / ELT / FMS LOAD / READING LT', area: 'ovhd-aft', docPage: 'ovhd-aft/cockpit-door', grid: { col: 3, row: 1 },
    controls: [[
      stored({ id: 'aft.doorpwr', label: 'COCKPIT DOOR CONT', kind: 'toggle', simVar: 'COCKPIT_DOOR_CTL_PWR', positions: pos(['ON', 1], ['OFF', 0]), initial: 1, description: 'Cockpit door control unit power. Status lights show faulty locking latches or pressure sensors. INOP in FBW.', doc: 'ovhd-aft/cockpit-door' }),
      stored({ id: 'aft.elt', label: 'ELT', kind: 'toggle', simVar: 'ELT_SWITCH', positions: pos(['ON', 2], ['ARM', 1], ['TEST/RESET', 0]), initial: 1, description: 'Emergency locator transmitter remote switch: ARM (normal, triggers on impact), ON transmits on 121.5 MHz, TEST/RESET tests or resets the ELT. INOP in FBW.', doc: 'ovhd-aft/elt' }),
      stored({ id: 'aft.fmsload', label: 'FMS LOAD', kind: 'toggle', simVar: 'FMS_LOAD_SEL', positions: pos(['FMS 1', 0], ['OFF', 1], ['FMS 2', 2]), initial: 1, description: 'Maintenance selector used to load FMS software and databases. The trainer database is built in (see Sources).', doc: 'ovhd-aft/fms-load' }),
      stored({ id: 'aft.readcapt', label: 'READING LT JUMP SEAT', kind: 'knob', simVar: 'LIGHT POTENTIOMETER:98', positions: pos(['OFF', 0], ['MID', 50], ['BRT', 100]), initial: 0, description: 'Reading lights for the jump seats.', doc: 'ovhd-aft/reading-light' }),
    ]],
  },
];
