// SPDX-License-Identifier: GPL-3.0-only
// Training engine (SPEC 9): flows, checklists and drills validated against live sim state.
import type { ControlDef } from '../../panel-model/src';

export type Get = (name: string) => number;
export type Op = '==' | '!=' | '>' | '<' | '>=' | '<=';
export type Expect =
  | { var: string; op: Op; value: number }
  | { all: Expect[] }
  | { any: Expect[] }
  | { pressed: string } // control operated at least once during this step
  | { fmgs: 'fromTo' | 'fpln' | 'perfTo' | 'initB' }
  | { manual: true }; // trainee confirms (e.g. reminders, external items)

export interface FlowStep {
  id: string;
  text: string; // instruction, own words
  controls: string[]; // control ids to highlight / accepted for this step
  expect: Expect;
  group?: string; // steps sharing a group may be done in any order
  dangerous?: boolean;
  operatorVariable?: boolean;
  note?: string;
}

export interface Flow {
  id: string;
  kind: 'flow' | 'checklist' | 'drill';
  title: string;
  summary: string;
  /** Setup script run before the flow starts (sim variables + sim seconds to run). */
  setup?: { set?: [string, number][]; runSeconds?: number; fail?: number[]; preset?: 'coldDark' | 'extPwr' | 'enginesRunning' };
  steps: FlowStep[];
  /** Controls whose use is a critical error in this flow (wrong engine etc.). */
  critical?: { control: string; reason: string }[];
  source: string;
}

export type Mode = 'guided' | 'practice' | 'exam';

export interface Event { t: number; type: 'start' | 'step-done' | 'wrong-control' | 'order-error' | 'hint' | 'critical' | 'omission' | 'finish'; stepId?: string; control?: string; detail?: string }

export interface Score {
  total: number;
  accuracy: number;
  orderErrors: number;
  wrongControls: number;
  hints: number;
  critical: number;
  omissions: number;
  timeS: number;
  passed: boolean;
}

export interface FmgsProbe { fromTo: boolean; fpln: boolean; perfTo: boolean; initB: boolean }

export function evaluate(e: Expect, get: Get, pressed: Set<string>, fmgs: FmgsProbe): boolean {
  if ('var' in e) {
    const v = get(e.var);
    switch (e.op) { case '==': return Math.abs(v - e.value) < 1e-6; case '!=': return Math.abs(v - e.value) >= 1e-6; case '>': return v > e.value; case '<': return v < e.value; case '>=': return v >= e.value; case '<=': return v <= e.value; }
  }
  if ('all' in e) return e.all.every((x) => evaluate(x, get, pressed, fmgs));
  if ('any' in e) return e.any.some((x) => evaluate(x, get, pressed, fmgs));
  if ('pressed' in e) return pressed.has(e.pressed);
  if ('fmgs' in e) return fmgs[e.fmgs];
  return false;
}

/**
 * One run of a flow/checklist/drill. Call `tick` every frame and `onOperate` for each
 * successful control operation. Time is sim time (time compression does not affect scoring).
 */
export class Session {
  index = 0;
  done = new Set<string>();
  pressed = new Set<string>();
  events: Event[] = [];
  deviationsOnStep = 0;
  hintLevel: 0 | 1 | 2 = 0; // practice: 1 = text hint, 2 = highlight
  finished = false;
  private t0: number;
  private manualConfirmed = new Set<string>();

  constructor(public flow: Flow, public mode: Mode, public now: number) {
    this.t0 = now;
    this.events.push({ t: 0, type: 'start', detail: `${flow.title} (${mode})` });
  }

  get current(): FlowStep | undefined { return this.flow.steps[this.index]; }
  /** Steps that may be completed now (the current one plus the rest of its group). */
  private openSteps(): FlowStep[] {
    const cur = this.current;
    if (!cur) return [];
    if (!cur.group) return [cur];
    return this.flow.steps.slice(this.index).filter((s) => s.group === cur.group && !this.done.has(s.id));
  }
  highlightControls(): string[] {
    if (this.finished) return [];
    if (this.mode === 'guided' || (this.mode === 'practice' && this.hintLevel >= 2)) return this.openSteps().flatMap((s) => s.controls);
    return [];
  }
  hintText(): string | null {
    const cur = this.current;
    if (!cur || this.finished) return null;
    if (this.mode === 'guided') return cur.text;
    if (this.mode === 'practice') return this.hintLevel >= 1 ? cur.text : null;
    return null;
  }
  confirmManual() { const cur = this.current; if (cur && 'manual' in cur.expect) this.manualConfirmed.add(cur.id); }

  onOperate(c: ControlDef, now: number) {
    if (this.finished) return;
    const t = now - this.t0;
    this.pressed.add(c.id);
    const crit = this.flow.critical?.find((x) => x.control === c.id);
    if (crit) { this.events.push({ t, type: 'critical', control: c.id, detail: crit.reason }); }
    if (this.flow.kind === 'checklist') return; // checklists only verify the resulting state
    const open = this.openSteps();
    if (open.some((s) => s.controls.includes(c.id))) return;
    // a later step's control used early = order error; anything else = wrong control
    const later = this.flow.steps.slice(this.index).find((s) => s.controls.includes(c.id) && !this.done.has(s.id));
    if (later) this.events.push({ t, type: 'order-error', control: c.id, stepId: later.id, detail: `before "${this.current?.text}"` });
    else if (!this.flow.steps.some((s) => s.controls.includes(c.id))) this.events.push({ t, type: 'wrong-control', control: c.id });
    else return; // re-operating an already completed control
    this.deviationsOnStep++;
    if (this.mode === 'practice' && this.hintLevel < 2) {
      this.hintLevel = this.deviationsOnStep >= 2 ? 2 : 1;
      this.events.push({ t, type: 'hint', stepId: this.current?.id, detail: this.hintLevel === 2 ? 'highlight' : 'text' });
    }
  }

  tick(get: Get, fmgs: FmgsProbe, now: number) {
    if (this.finished) return;
    const t = now - this.t0;
    for (const s of this.openSteps()) {
      const ok = 'manual' in s.expect ? this.manualConfirmed.has(s.id) : evaluate(s.expect, get, this.pressed, fmgs);
      if (ok && !this.done.has(s.id)) { this.done.add(s.id); this.events.push({ t, type: 'step-done', stepId: s.id }); }
    }
    while (this.current && this.done.has(this.current.id)) { this.index++; this.deviationsOnStep = 0; this.hintLevel = 0; }
    if (!this.current) { this.finished = true; this.events.push({ t, type: 'finish' }); }
  }

  /** Skip the current step (counts as an omission). */
  skip(now: number) {
    const cur = this.current;
    if (!cur) return;
    this.events.push({ t: now - this.t0, type: 'omission', stepId: cur.id });
    this.done.add(cur.id);
    this.index++;
    this.deviationsOnStep = 0; this.hintLevel = 0;
    if (!this.current) { this.finished = true; this.events.push({ t: now - this.t0, type: 'finish' }); }
  }

  score(now: number): Score {
    const n = (type: Event['type']) => this.events.filter((e) => e.type === type).length;
    const steps = this.flow.steps.length;
    const omissions = n('omission');
    const orderErrors = n('order-error'), wrong = n('wrong-control'), hints = n('hint'), critical = n('critical');
    const accuracy = Math.round((100 * (steps - omissions)) / steps);
    let total = accuracy - orderErrors * 5 - wrong * 3 - (this.mode === 'exam' ? 0 : hints * 2);
    if (critical > 0) total = Math.min(total, this.mode === 'exam' ? 0 : 40);
    total = Math.max(0, Math.min(100, total));
    return { total, accuracy, orderErrors, wrongControls: wrong, hints, critical, omissions, timeS: Math.round(now - this.t0), passed: this.finished && critical === 0 && total >= 80 };
  }
}
