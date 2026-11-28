// SPDX-License-Identifier: GPL-3.0-only
// Mechanical behaviour of controls (guards, one-way, momentary, spring, latch).
// Shared by the UI and the automated control tests so both behave identically.
import type { ControlDef } from './types';

export interface Io {
  get(name: string): number;
  set(name: string, value: number): void;
}

export type Action =
  | { type: 'press' } // pb press (alternate toggles; momentary goes to PRESS)
  | { type: 'release' } // end of a momentary press / spring-loaded toggle
  | { type: 'select'; label: string }
  | { type: 'value'; value: number } // continuous knob
  | { type: 'guard'; open: boolean }
  | { type: 'turn'; steps: number } // FCU/EFIS knob detents (+ = clockwise)
  | { type: 'push' } // FCU knob push: managed / STD
  | { type: 'pull' }; // FCU knob pull: selected

export interface Result {
  ok: boolean;
  reason?: string;
}

export const guardVar = (c: ControlDef) => (c.guard === 'local' ? `TRAINER_GUARD_${c.id.replace(/\./g, '_').toUpperCase()}` : c.guard!);
export const initialValue = (c: ControlDef) => c.initial ?? c.positions[0]?.value ?? 0;

export function guardIsOpen(c: ControlDef, io: Io): boolean {
  return !c.guard || io.get(guardVar(c)) > 0.5;
}

export function currentPosition(c: ControlDef, io: Io) {
  if (!c.simVar) return undefined;
  const v = io.get(c.simVar);
  let best = c.positions[0];
  for (const p of c.positions) if (Math.abs(p.value - v) < Math.abs((best?.value ?? 0) - v)) best = p;
  return best;
}

function write(c: ControlDef, io: Io, value: number): Result {
  if (!c.simVar) return { ok: false, reason: 'display only' };
  if (c.oneWay) {
    const cur = io.get(c.simVar);
    if (Math.abs(cur - initialValue(c)) > 1e-6 && Math.abs(value - cur) > 1e-6) return { ok: false, reason: 'one-way control: instructor reset required' };
  }
  io.set(c.simVar, value);
  return { ok: true };
}

/** Global listener for successful operations (training engine: wrong-control and order checks). */
type OperateListener = (c: ControlDef, a: Action, io: Io) => void;
let listener: OperateListener | null = null;
const extra = new Set<OperateListener>();
/** Single slot used by the training engine. */
export function setOperateListener(l: OperateListener | null) { listener = l; }
/** Additional listeners (virtual PM, sounds...). Returns a remove function. */
export function addOperateListener(l: OperateListener) { extra.add(l); return () => { extra.delete(l); }; }

export function operate(c: ControlDef, io: Io, a: Action): Result {
  const r = operateInner(c, io, a);
  if (r.ok && a.type !== 'release' && !(a.type === 'guard' && !a.open)) listener?.(c, a, io);
  if (r.ok) extra.forEach((l) => l(c, a, io));
  return r;
}

function operateInner(c: ControlDef, io: Io, a: Action): Result {
  if (a.type === 'guard') {
    if (!c.guard) return { ok: false, reason: 'no guard' };
    io.set(guardVar(c), a.open ? 1 : 0);
    return { ok: true };
  }
  if (c.kind === 'display' || c.kind === 'annunciator') return { ok: false, reason: 'indicator only' };
  if (c.knob && (a.type === 'turn' || a.type === 'push' || a.type === 'pull')) {
    const k = c.knob;
    if (a.type === 'turn') {
      const big = k.bigStepVar && k.bigStep && io.get(k.bigStepVar) > 0.5 ? k.bigStep : k.step;
      let v = io.get(k.valueVar) + a.steps * big;
      if (k.format === 'xpdr') {
        // octal code: step over values containing 8 or 9
        let cur = io.get(k.valueVar);
        const dir = Math.sign(a.steps);
        for (let i = 0; i < Math.abs(a.steps); i++) { do { cur += dir; } while (cur >= k.min && cur <= k.max && /[89]/.test(String(Math.round(cur)))); }
        io.set(k.valueVar, Math.max(k.min, Math.min(k.max, cur)));
        return { ok: true };
      }
      if (k.wrap) v = ((v % (k.max + k.step)) + (k.max + k.step)) % (k.max + k.step);
      else v = Math.max(k.min, Math.min(k.max, v));
      if (big > k.step) v = Math.round(v / big) * big || (a.steps > 0 ? big : k.min);
      io.set(k.valueVar, Math.round(v * 1000) / 1000);
      // Turning a managed SPD/HDG (dashes) shows the value for selection: still managed until pulled.
      return { ok: true };
    }
    if (!k.managedVar) return { ok: false, reason: 'no push/pull function' };
    if (a.type === 'push') { io.set(k.managedVar, 1); if (k.pushSetsValue !== undefined) io.set(k.valueVar, k.pushSetsValue); return { ok: true }; }
    io.set(k.managedVar, 0);
    return { ok: true };
  }
  if (!guardIsOpen(c, io) && a.type !== 'release') return { ok: false, reason: 'guard closed' };
  if (!c.simVar) return { ok: false, reason: 'no variable' };
  switch (a.type) {
    case 'press': {
      if (c.momentary) return write(c, io, c.positions[0].value);
      if (c.latch) return write(c, io, c.positions[c.positions.length - 1].value);
      const cur = currentPosition(c, io);
      const idx = c.positions.findIndex((p) => p === cur);
      const next = c.positions[(idx + 1) % c.positions.length];
      return write(c, io, next.value);
    }
    case 'release': {
      if (c.momentary) { io.set(c.simVar, c.positions[1]?.value ?? 0); return { ok: true }; }
      if (c.springReturn !== undefined) { io.set(c.simVar, c.springReturn); return { ok: true }; }
      return { ok: true };
    }
    case 'select': {
      const p = c.positions.find((x) => x.label === a.label);
      if (!p) return { ok: false, reason: `no position ${a.label}` };
      return write(c, io, p.value);
    }
    case 'value':
      return write(c, io, a.value);
    default:
      return { ok: false, reason: 'not a knob' };
  }
}

/** Report an interaction that is not a panel control (e.g. a walk-around inspection point) to the listeners. */
export function notifyOperated(id: string, label: string, io: Io) {
  const c = { id, label, kind: 'pb', positions: [] } as unknown as ControlDef;
  listener?.(c, { type: 'press' }, io);
  extra.forEach((l) => l(c, { type: 'press' }, io));
}
