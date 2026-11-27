// SPDX-License-Identifier: GPL-3.0-only
// Generic behaviour checks for one control against the real WASM sim (SPEC 5A.5).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { initSync, Sim } from '../../packages/sim-core/pkg/sim_core.js';
import { applyInitialValues, guardVar, initialValue, legendState, operate, type ControlDef, type EffectTest, type Io, type Legend } from '../../packages/panel-model/src';

const data = JSON.parse(readFileSync(fileURLToPath(new URL('../../data/panels.json', import.meta.url)), 'utf8')) as { controls: ControlDef[] };
export const DEFS = data.controls;
const byId = (id: string) => { const d = DEFS.find((c) => c.id === id); if (!d) throw new Error(`no control ${id}`); return d; };

beforeAll(() => {
  initSync({ module: readFileSync(fileURLToPath(new URL('../../packages/sim-core/pkg/sim_core_bg.wasm', import.meta.url))) });
});

export class Rig implements Io {
  sim = new Sim();
  constructor() { applyInitialValues(DEFS, this); }
  get = (n: string) => (n === '@ABSOLUTE TIME' ? this.sim.simTime() : this.sim.get(n));
  set = (n: string, v: number) => { this.sim.set(n, v); };
  isFbw = (n: string) => this.sim.isFbw(n);
  wait(ms: number) { this.sim.step(ms); }
  preset(p?: EffectTest['preset']) {
    if (!p || p === 'coldDark') return this;
    this.set('OVHD_ELEC_BAT_1_PB_IS_AUTO', 1); this.set('OVHD_ELEC_BAT_2_PB_IS_AUTO', 1); this.wait(1500);
    if (p === 'extPwr') { this.set('EXT_PWR_AVAIL:1', 1); this.wait(100); this.set('OVHD_ELEC_EXT_PWR_PB_IS_ON', 1); this.wait(1000); }
    return this;
  }
  /** Operate like a person: lift guard if needed, act, release. */
  act(c: ControlDef, a: Parameters<typeof operate>[2]) {
    if (c.guard && this.get(guardVar(c)) < 0.5) operate(c, this, { type: 'guard', open: true });
    const r = operate(c, this, a);
    if (c.momentary || c.springReturn !== undefined) { this.wait(100); operate(c, this, { type: 'release' }); }
    return r;
  }
  light(c: ControlDef, slot: 'upper' | 'lower') { const l = c[slot]; if (!l) throw new Error(`${c.id} has no ${slot} legend`); return legendState(l, this.get); }
  free() { this.sim.free(); }
}

const legends = (c: ControlDef): Legend[] => [c.upper, c.lower, ...(c.lights ?? [])].filter((l): l is Legend => !!l);

export function runControlSpec(id: string) {
  const c = byId(id);
  describe(`${c.label} [${c.id}] (${c.impl})`, () => {
    if (c.simVar && c.positions.length && !c.momentary && !c.latch) {
      it('every position writes its sim variable and is accepted by the system model', () => {
        for (const p of c.positions) {
          const r = new Rig().preset('extPwr');
          if (c.oneWay && p.value !== initialValue(c)) { /* reached from initial below */ }
          const res = c.kind === 'pb' || c.kind === 'guardedPb' || c.kind === 'firePb'
            ? (r.get(c.simVar!) === p.value ? { ok: true } : r.act(c, { type: 'press' }))
            : r.act(c, { type: 'select', label: p.label });
          expect(res.ok, `${p.label}: ${res.reason}`).toBe(true);
          r.wait(200);
          const expected = c.springReturn !== undefined ? c.springReturn : p.value;
          expect(r.get(c.simVar!), `${c.simVar} after ${p.label}`).toBe(expected);
          r.free();
        }
      });
    }
    if (c.simVar && c.momentary) {
      it('momentary: PRESS while held, back to REL on release', () => {
        const r = new Rig().preset('extPwr');
        if (c.guard) operate(c, r, { type: 'guard', open: true });
        operate(c, r, { type: 'press' });
        expect(r.get(c.simVar!)).toBe(c.positions[0].value);
        operate(c, r, { type: 'release' });
        r.wait(100);
        expect(r.get(c.simVar!)).toBe(c.positions[1]?.value ?? 0);
        r.free();
      });
    }
    if (c.guard) {
      it('guarded: has no effect until the guard is lifted', () => {
        const r = new Rig().preset('extPwr');
        const before = r.get(c.simVar!);
        const res = operate(c, r, c.kind === 'rotary' ? { type: 'select', label: c.positions[1].label } : { type: 'press' });
        expect(res.ok).toBe(false);
        expect(r.get(c.simVar!)).toBe(before);
        r.free();
      });
    }
    if (c.oneWay) {
      it('one-way: cannot be moved back once operated', () => {
        const r = new Rig().preset('extPwr');
        r.act(c, { type: 'press' });
        r.wait(200);
        const after = r.get(c.simVar!);
        expect(after).not.toBe(initialValue(c));
        const back = operate(c, r, { type: 'press' });
        expect(back.ok).toBe(false);
        r.wait(200);
        expect(r.get(c.simVar!)).toBe(after);
        r.free();
      });
    }
    const powered = legends(c).filter((l) => l.power !== '1');
    if (powered.length) {
      it('lights are dark when their supply is unpowered (cold & dark, ANN TEST)', () => {
        const r = new Rig();
        r.set('OVHD_INTLT_ANN', 0);
        r.wait(200);
        for (const l of powered) expect(legendState(l, r.get), `${l.text} power=${l.power}`).toBe(0);
        r.free();
      });
    }
    if (legends(c).some((l) => !l.noAnnTest)) {
      it('ANN LT TEST lights every powered legend; DIM reduces brightness', () => {
        const r = new Rig().preset('extPwr');
        r.set('OVHD_INTLT_ANN', 0);
        r.wait(200);
        for (const l of legends(c)) {
          if (l.noAnnTest) continue;
          const p = legendState({ ...l, code: '1' }, r.get);
          if (p === 0) continue; // supply not powered by EXT PWR alone
          expect(legendState(l, r.get), `${l.text} under TEST`).toBe(1);
        }
        r.set('OVHD_INTLT_ANN', 2);
        for (const l of legends(c)) {
          const s = legendState(l, r.get);
          expect([0, 0.1]).toContain(s);
        }
        r.free();
      });
    }
    if (c.display) {
      it('display shows its variable when its supply is powered', () => {
        const r = new Rig().preset('extPwr');
        expect(legendState({ text: '', color: 'white', code: '1', power: c.display!.power, source: '', status: 'verified', noAnnTest: true }, r.get)).toBe(1);
        expect(Number.isFinite(r.get(c.display!.simVar))).toBe(true);
        r.free();
      });
    }
    if (c.knob) {
      it('knob: turn changes the value in its steps and limits; push/pull set managed/selected', () => {
        const r = new Rig().preset('extPwr');
        const k = c.knob!;
        const before = r.get(k.valueVar);
        operate(c, r, { type: 'turn', steps: 1 });
        r.wait(100);
        const after = r.get(k.valueVar);
        expect(after).not.toBe(before);
        expect(after).toBeGreaterThanOrEqual(k.min);
        expect(after).toBeLessThanOrEqual(k.max);
        for (let i = 0; i < 8000; i++) operate(c, r, { type: 'turn', steps: 1 });
        r.wait(100);
        if (!k.wrap) expect(r.get(k.valueVar)).toBe(k.max);
        if (k.managedVar) {
          operate(c, r, { type: 'pull' }); r.wait(100);
          expect(r.get(k.managedVar)).toBe(0);
          operate(c, r, { type: 'push' }); r.wait(100);
          expect(r.get(k.managedVar)).toBe(1);
          if (k.pushSetsValue !== undefined) expect(r.get(k.valueVar)).toBe(k.pushSetsValue);
        }
        r.free();
      });
    }
    for (const e of c.effects) {
      it(`effect: ${e.name}`, () => {
        const r = new Rig().preset(e.preset);
        for (const s of e.steps) {
          if ('set' in s) r.set(s.set[0], s.set[1]);
          else if ('wait' in s) r.wait(s.wait);
          else if ('press' in s) { const t = byId(s.press); expect(r.act(t, { type: 'press' }).ok, `press ${s.press}`).toBe(true); }
          else if ('select' in s) { const t = byId(s.select[0]); expect(r.act(t, { type: 'select', label: s.select[1] }).ok, `select ${s.select}`).toBe(true); }
          else if ('fail' in s) r.sim.fail(s.fail);
          else if ('unfail' in s) r.sim.unfail(s.unfail);
          else if ('light' in s) { const t = byId(s.light[0]); expect(r.light(t, s.light[1]) > 0, `${s.light[0]} ${s.light[1]} lit`).toBe(s.light[2]); }
          else if ('expect' in s) {
            const [n, op, v] = s.expect; const got = r.get(n);
            const ok = { '==': got === v, '!=': got !== v, '>': got > v, '<': got < v, '>=': got >= v, '<=': got <= v }[op];
            expect(ok, `${n} ${op} ${v} (got ${got})`).toBe(true);
          }
        }
        r.free();
      });
    }
  });
}
