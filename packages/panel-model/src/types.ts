// SPDX-License-Identifier: GPL-3.0-only
export type LightColor = 'amber' | 'white' | 'blue' | 'green' | 'red' | 'cyan';
export type ControlKind = 'pb' | 'guardedPb' | 'firePb' | 'rotary' | 'toggle' | 'knob' | 'display' | 'annunciator' | 'lever' | 'fcuKnob';
export type Status = 'verified' | 'unverified';

export interface Legend {
  text: string;
  color: LightColor;
  /** RPN condition (FBW XML syntax). */
  code: string;
  /** RPN power condition; '1' = FBW models no power dependency. */
  power: string;
  /** When true, ANN LT TEST does not light this legend (FBW SEQ*_CODE already includes it, or not an annunciator). */
  noAnnTest?: boolean;
  source: string;
  status: Status;
  note?: string;
}

export interface Position {
  label: string;
  value: number;
}

export type Step =
  | { set: [string, number] }
  | { press: string } // operate a control by id (toggle/momentary)
  | { select: [string, string] } // control id, position label
  | { wait: number } // ms of sim time
  | { expect: [string, '==' | '>' | '<' | '>=' | '<=' | '!=', number] }
  | { light: [string, 'upper' | 'lower', boolean] }
  | { fail: number }
  | { unfail: number };

export interface EffectTest {
  name: string;
  /** Preset applied first. */
  preset?: 'coldDark' | 'batteries' | 'extPwr';
  steps: Step[];
  source: string;
}

export interface ControlDef {
  id: string;
  panel: string;
  label: string;
  kind: ControlKind;
  /** Variable the control writes. */
  simVar?: string;
  positions: Position[];
  /** Initial value in cold & dark (only applied to trainer-owned variables). */
  initial?: number;
  momentary?: boolean;
  /** Press only ever writes the ON value (system resets it), e.g. APU START. */
  latch?: boolean;
  /** Guard variable (for guarded controls), or 'local' for a UI-only guard. */
  guard?: string;
  /** One-way: once moved from initial it cannot be moved back (instructor reset only). */
  oneWay?: boolean;
  springReturn?: number;
  upper?: Legend;
  lower?: Legend;
  /** Additional standalone lights (FAULT light, ON BAT ...). */
  lights?: Legend[];
  display?: { simVar: string; format: string; power: string; source: string };
  /** FCU/EFIS knob: turn changes valueVar; push/pull set managedVar (1 = managed/STD, 0 = selected). */
  knob?: { valueVar: string; managedVar?: string; min: number; max: number; step: number; bigStepVar?: string; bigStep?: number; wrap?: boolean; format: 'spd' | 'hdg' | 'alt' | 'vs' | 'qnh' | 'mhz' | 'xpdr'; pushSetsValue?: number };
  description: string;
  docPage: string;
  docHeading?: string;
  /** Where the controlled logic lives. */
  impl: 'fbw-rust' | 'aux-sourced' | 'aux-unverified' | 'stored-only';
  controlPower: string;
  systemEffects: string;
  ecam: string;
  sounds: string;
  interlocks: string;
  timing: string;
  failureModes: number[];
  normalPosition: Record<string, string>;
  effects: EffectTest[];
  source: string[];
  unverified: string[];
}

export interface PanelDef {
  id: string;
  title: string;
  area: 'ovhd-fwd' | 'ovhd-aft' | 'glareshield' | 'main' | 'pedestal' | 'lateral';
  docPage: string;
  grid: { col: number; row: number; colSpan?: number; rowSpan?: number };
  rows: string[][]; // control ids laid out in rows
}
