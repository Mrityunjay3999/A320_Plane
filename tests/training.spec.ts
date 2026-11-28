// SPDX-License-Identifier: GPL-3.0-only
// Phase 6: training engine. Every flow/checklist/drill must be completable with the real
// controls against the real FBW sim (generic solver), and scoring must follow SPEC 9.4.
import { describe, expect, it } from 'vitest';
import { DEFS, Rig } from './controls/harness';
import { guardVar, notifyOperated, operate, setOperateListener, type ControlDef } from '../packages/panel-model/src';
import { ALL_TRAINING, applySetup, DRILLS, ENGINE_START, evaluate, Session, type Expect, type Flow, type FlowStep } from '../packages/training/src';
import { Fwc } from '../packages/ecam/src/alerts';
import { computeState } from '../packages/ecam/src/fwc';

const byId = (id: string) => DEFS.find((d) => d.id === id)!;
const FM = { fromTo: true, fpln: true, perfTo: true, initB: true };
const leaves = (e: Expect): Extract<Expect, { var: string }>[] => ('var' in e ? [e] : 'all' in e ? e.all.flatMap(leaves) : 'any' in e ? leaves(e.any[0]) : []);

function act(r: Rig, c: ControlDef, a: Parameters<typeof operate>[2]) {
  if (c.guard && r.get(guardVar(c)) < 0.5) operate(c, r, { type: 'guard', open: true });
  const res = operate(c, r, a);
  if (c.momentary || c.springReturn !== undefined) { r.wait(100); operate(c, r, { type: 'release' }); }
  return res;
}

/** Do what the step asks using only its listed controls (or wait for the systems). */
function solve(r: Rig, s: Session, step: FlowStep) {
  if ('manual' in step.expect) { s.confirmManual(); return; }
  const ls = leaves(step.expect);
  const ids = step.controls.length ? step.controls : DEFS.filter((d) => ls.some((l) => l.var === d.simVar)).map((d) => d.id);
  for (const id of ids) {
    if (id.startsWith('walk.')) { notifyOperated(id, id, r); continue; }
    const c = byId(id);
    const leaf = ls.find((l) => l.var === c.simVar);
    if (leaf) {
      if (evaluate(leaf, r.get, s.pressed, FM)) { if (JSON.stringify(step.expect).includes(`"pressed":"${id}"`)) act(r, c, { type: 'select', label: c.positions.find((p) => evaluate({ ...leaf }, () => p.value, s.pressed, FM))!.label }); continue; }
      const p = c.positions.find((x) => evaluate(leaf, () => x.value, s.pressed, FM));
      expect(p, `${step.id}: no position of ${id} satisfies ${JSON.stringify(leaf)}`).toBeTruthy();
      expect(act(r, c, { type: 'select', label: p!.label }).ok, `${step.id}: ${id}`).toBe(true);
    } else if (c.kind === 'fcuKnob') act(r, c, { type: 'turn', steps: 1 });
    else expect(act(r, c, c.positions.length ? { type: 'press' } : { type: 'turn', steps: 1 }).ok, `${step.id}: press ${id}`).toBe(true);
  }
}

function perfectRun(flow: Flow) {
  const r = new Rig();
  applySetup(flow, { set: r.set, step: (ms) => r.wait(ms), fail: (id) => r.sim.fail(id) });
  const s = new Session(flow, 'exam', r.sim.simTime());
  setOperateListener((c) => s.onOperate(c, r.sim.simTime()));
  try {
    let guard = 0;
    while (!s.finished && guard++ < flow.steps.length * 3) {
      const cur = s.current!;
      solve(r, s, cur);
      for (let t = 0; t < 180 && s.current === cur; t++) { r.wait(500); s.tick(r.get, FM, r.sim.simTime()); }
      expect(s.current, `${flow.id}: step "${cur.id}" did not complete`).not.toBe(cur);
    }
  } finally { setOperateListener(null); }
  const sc = s.score(r.sim.simTime());
  r.free();
  return { s, sc };
}

describe('every training item is completable with the real controls (perfect run = 100)', () => {
  for (const f of ALL_TRAINING) {
    it(`${f.kind}: ${f.title}`, () => {
      const { s, sc } = perfectRun(f);
      const bad = s.events.filter((e) => ['critical', 'order-error', 'wrong-control', 'omission'].includes(e.type));
      expect(bad, JSON.stringify(bad)).toEqual([]);
      expect(sc.total).toBe(100);
      expect(sc.passed).toBe(true);
    }, 60_000);
  }
});

describe('drill setups raise the expected ECAM alert', () => {
  const want: Record<string, string> = { 'drill-eng1fire': 'ENG 1 FIRE', 'drill-gen1': 'GEN 1 FAULT', 'drill-hydg': 'HYD G SYS LO PR', 'drill-apufire': 'APU FIRE' };
  for (const d of DRILLS) {
    it(d.title, () => {
      const r = new Rig();
      applySetup(d, { set: r.set, step: (ms) => r.wait(ms), fail: (id) => r.sim.fail(id) });
      const fwc = new Fwc();
      let out = fwc.update(r.get, true, computeState(r.get).flightPhase, 0.1);
      for (let i = 0; i < 3000 && !out.shown.some((a) => a.def.key.startsWith(want[d.id])); i++) { r.wait(100); out = fwc.update(r.get, true, computeState(r.get).flightPhase, 0.1); }
      expect(out.shown.map((a) => a.def.key)).toEqual(expect.arrayContaining([expect.stringContaining(want[d.id])]));
      r.free();
    }, 60_000);
  }
});

describe('scoring and modes (SPEC 9.3/9.4)', () => {
  const flow: Flow = {
    id: 't', kind: 'flow', title: 'T', summary: '', source: 'test',
    steps: [
      { id: 'a', text: 'A on', controls: ['elec.bat1'], expect: { var: 'A', op: '==', value: 1 } },
      { id: 'b', text: 'B on', controls: ['elec.bat2'], expect: { var: 'B', op: '==', value: 1 } },
    ],
    critical: [{ control: 'fire.eng1', reason: 'wrong' }],
  };
  const vars: Record<string, number> = {};
  const get = (n: string) => vars[n] ?? 0;
  const c = (id: string) => byId(id);
  const reset = () => { for (const k of Object.keys(vars)) delete vars[k]; };

  it('perfect run scores 100', () => {
    reset(); const s = new Session(flow, 'exam', 0);
    vars.A = 1; s.onOperate(c('elec.bat1'), 1); s.tick(get, FM, 1);
    vars.B = 1; s.onOperate(c('elec.bat2'), 2); s.tick(get, FM, 2);
    expect(s.finished).toBe(true); expect(s.score(2)).toMatchObject({ total: 100, passed: true, timeS: 2 });
  });
  it('order error: later step control used first (-5)', () => {
    reset(); const s = new Session(flow, 'exam', 0);
    s.onOperate(c('elec.bat2'), 1);
    vars.A = 1; vars.B = 1; s.tick(get, FM, 2);
    expect(s.score(2)).toMatchObject({ orderErrors: 1, total: 95 });
  });
  it('wrong control (-3) and critical error caps the score', () => {
    reset(); const s = new Session(flow, 'practice', 0);
    s.onOperate(c('apu.master'), 1);
    s.onOperate(c('fire.eng1'), 1);
    vars.A = 1; vars.B = 1; s.tick(get, FM, 2);
    const sc = s.score(2);
    expect(sc.wrongControls).toBe(2); expect(sc.critical).toBe(1); expect(sc.total).toBeLessThanOrEqual(40); expect(sc.passed).toBe(false);
    const e = new Session(flow, 'exam', 0); e.onOperate(c('fire.eng1'), 1); vars.A = 1; vars.B = 1; e.tick(get, FM, 1);
    expect(e.score(1).total).toBe(0);
  });
  it('omission (skip) lowers accuracy', () => {
    reset(); const s = new Session(flow, 'exam', 0);
    s.skip(1); vars.B = 1; s.tick(get, FM, 2);
    expect(s.score(2)).toMatchObject({ omissions: 1, accuracy: 50, passed: false });
  });
  it('guided highlights; practice escalates text hint then highlight; exam shows nothing', () => {
    reset();
    expect(new Session(flow, 'guided', 0).highlightControls()).toEqual(['elec.bat1']);
    const p = new Session(flow, 'practice', 0);
    expect(p.hintText()).toBeNull(); expect(p.highlightControls()).toEqual([]);
    p.onOperate(c('apu.master'), 1); expect(p.hintText()).toBe('A on'); expect(p.highlightControls()).toEqual([]);
    p.onOperate(c('apu.master'), 2); expect(p.highlightControls()).toEqual(['elec.bat1']);
    const x = new Session(flow, 'exam', 0); x.onOperate(c('apu.master'), 1); x.onOperate(c('apu.master'), 2);
    expect(x.hintText()).toBeNull(); expect(x.highlightControls()).toEqual([]);
  });
  it('steps in a group can be done in any order', () => {
    reset();
    const g: Flow = { ...flow, steps: flow.steps.map((s) => ({ ...s, group: 'g' })) };
    const s = new Session(g, 'exam', 0);
    s.onOperate(c('elec.bat2'), 1); vars.B = 1; s.tick(get, FM, 1);
    s.onOperate(c('elec.bat1'), 2); vars.A = 1; s.tick(get, FM, 2);
    expect(s.score(2)).toMatchObject({ orderErrors: 0, total: 100 });
  });
  it('time is sim time', () => {
    reset(); const s = new Session(ENGINE_START, 'exam', 100);
    expect(s.score(160).timeS).toBe(60);
  });
});
