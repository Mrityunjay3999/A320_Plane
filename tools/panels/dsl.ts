// SPDX-License-Identifier: GPL-3.0-only
// Small DSL for authoring control definitions. Light conditions are resolved
// from FBW's own model-behaviour XML where possible (see build-panels.ts).
import type { ControlDef, ControlKind, EffectTest, Legend, LightColor, PanelDef, Position } from '../../packages/panel-model/src';

export const DOCS = 'https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/flight-deck/';
export const API = 'https://docs.flybywiresim.com/aircraft/a32nx/a32nx-api/a32nx-flightdeck-api/';

/** Reference to a light expression in FBW XML, resolved at build time. */
export interface XmlRef {
  /** NODE_ID in A320_NEO_INTERIOR.xml, or `file:line` in fbw-a32nx/src/behavior/src. */
  node?: string;
  template?: string; // e.g. 'A32NX_Interior_Elec.xml:65'
  id?: string; // replaces #ID#
  type?: string; // replaces #TYPE#
}

export interface LegendSpec {
  text: string;
  color: LightColor;
  /** RPN; omit to take SEQ1 (upper) / SEQ2 (lower) from `xml`. */
  code?: string;
  power?: string;
  source?: string;
  unverified?: boolean;
  note?: string;
  noAnnTest?: boolean;
}

export interface Spec {
  id: string;
  label: string;
  kind: ControlKind;
  simVar?: string;
  positions?: Position[];
  initial?: number;
  momentary?: boolean;
  latch?: boolean;
  guard?: string;
  oneWay?: boolean;
  springReturn?: number;
  xml?: XmlRef;
  upper?: LegendSpec;
  lower?: LegendSpec;
  lights?: LegendSpec[];
  display?: ControlDef['display'];
  knob?: ControlDef['knob'];
  description: string;
  doc: string; // page relative to DOCS, e.g. 'ovhd/elec'
  heading?: string;
  impl?: ControlDef['impl'];
  controlPower?: string;
  systemEffects?: string;
  ecam?: string;
  sounds?: string;
  interlocks?: string;
  timing?: string;
  failureModes?: number[];
  normal?: Record<string, string>;
  effects?: EffectTest[];
  source?: string[];
  unverified?: string[];
}

export interface PanelSpec extends Omit<PanelDef, 'rows'> {
  controls: Spec[][];
}

export const pos = (...items: [string, number][]): Position[] => items.map(([label, value]) => ({ label, value }));

/** Standard alternate-action Airbus pushbutton (pushed in = normal). */
export function pb(s: Omit<Spec, 'kind'> & { kind?: ControlKind; on?: string; off?: string }): Spec {
  const { on = 'AUTO', off = 'OFF', ...rest } = s;
  return { kind: 'pb', positions: pos([on, 1], [off, 0]), ...rest };
}

export type { Legend };
