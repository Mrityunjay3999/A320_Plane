// Golden scenario tests (SPEC 8.3 / 11): inject a failure, check the ECAM, do the actions,
// check the procedure lines clear. Uses the real WASM sim and the trainer FWC.
import { describe, expect, it } from 'vitest';
import { Fwc, computeState, parseEcamText, type FwcOutput } from '../packages/ecam/src';
import { Rig, DEFS } from './controls/harness';
import { operate, guardVar } from '../packages/panel-model/src';
import messages from '../data/ecam-messages.json';

const M = (messages as any).messages as Record<string, { text: string; group?: string }>;
const G = (messages as any).groups as Record<string, string>;
const txt = (s: string) => parseEcamText(s).map((x) => x.text).join('').trim();
const lineText = (l: { code?: string; text?: string }) => txt(l.text ?? M[l.code!]?.text ?? '');

class Scenario {
  r: Rig;
  fwc = new Fwc();
  out!: FwcOutput;
  constructor(preset: 'batteries' | 'extPwr' = 'extPwr') { this.r = new Rig().preset(preset); this.tick(0.1); }
  tick(sec: number) {
    for (let t = 0; t < sec; t += 0.1) {
      this.r.wait(100);
      const s = computeState(this.r.get);
      this.out = this.fwc.update(this.r.get, this.r.get('SIM ON GROUND') > 0.5, s.flightPhase, 0.1);
    }
    return this;
  }
  act(id: string, label?: string) {
    const c = DEFS.find((d) => d.id === id)!;
    if (c.guard && this.r.get(guardVar(c)) < 0.5) operate(c, this.r, { type: 'guard', open: true });
    const res = label ? operate(c, this.r, { type: 'select', label }) : operate(c, this.r, { type: 'press' });
    if (c.momentary) { this.tick(0.2); operate(c, this.r, { type: 'release' }); }
    expect(res.ok, `${id} ${label ?? 'press'}: ${res.reason}`).toBe(true);
    return this.tick(0.5);
  }
  alert(key: string) { return this.out.shown.find((s) => s.def.key === key); }
  lines(key: string) { return (this.alert(key)?.lines ?? []).map(lineText); }
  startApuAndEngines(engines: (1 | 2)[] = [1, 2]) {
    this.act('apu.master').tick(25);
    this.act('apu.start').tick(70);
    this.act('cond.apubleed').tick(5);
    this.act('eng.modesel', 'IGN/START');
    for (const n of engines) { this.act(`eng.master${n}`, 'ON').tick(60); expect(this.r.get(`ENGINE_STATE:${n}`)).toBe(1); }
    this.act('eng.modesel', 'NORM').tick(2);
    return this;
  }
  done() { this.r.free(); }
}

describe('ENG FIRE (ground, engine running)', () => {
  it('warning, actions clear the procedure, agent extinguishes the fire', () => {
    const s = new Scenario().startApuAndEngines([1]);
    s.r.sim.fail(90001);
    s.tick(1);
    const a = s.alert('ENG 1 FIRE')!;
    expect(a.def.level).toBe(3);
    expect(txt(G['ENG 1 FIRE$1'])).toBe('ENG 1 FIRE');
    expect(s.out.masterWarning).toBe(true);
    expect(s.out.aural).toBe('crc');
    expect(s.out.sysPage).toBe('ENG');
    expect(s.lines('ENG 1 FIRE')).toEqual(expect.arrayContaining(['-ENG MASTER 1.......OFF', '-ENG 1 FIRE P/B....PUSH', '-AGENT 1..........DISCH']));
    s.fwc.masterWarnPressed(); s.tick(0.2);
    expect(s.out.aural).toBeNull();
    s.act('eng.master1', 'OFF');
    expect(s.lines('ENG 1 FIRE')).not.toContain('-ENG MASTER 1.......OFF');
    s.act('fire.eng1');
    expect(s.lines('ENG 1 FIRE')).not.toContain('-ENG 1 FIRE P/B....PUSH');
    s.act('fire.eng1agent1');
    expect(s.lines('ENG 1 FIRE')).not.toContain('-AGENT 1..........DISCH');
    expect(s.r.get('ENG ON FIRE:1')).toBe(0);
    s.done();
  });
});

describe('ENG FIRE in flight, persists after agent 1', () => {
  it('AGENT 1 after 10 s, then AGENT 2 if fire persists', () => {
    const s = new Scenario().startApuAndEngines([1, 2]);
    s.r.sim.setEnvironment(false, -20, 22, 250, 45);
    s.r.sim.fail(90011);
    s.tick(1);
    s.fwc.masterWarnPressed();
    s.act('eng.master1', 'OFF').act('fire.eng1');
    expect(s.lines('ENG 1 FIRE')).toContain('-AGENT1 AFTER 10S.DISCH');
    s.tick(10);
    expect(s.lines('ENG 1 FIRE')).toContain('-AGENT 1..........DISCH');
    s.act('fire.eng1agent1');
    expect(s.r.get('ENG ON FIRE:1')).toBe(1);
    expect(s.lines('ENG 1 FIRE')).toEqual(expect.arrayContaining(['.IF FIRE AFTER 30S:', '-AGENT 2..........DISCH']));
    s.act('fire.eng1agent2');
    expect(s.r.get('ENG ON FIRE:1')).toBe(0);
    expect(s.lines('ENG 1 FIRE')).not.toContain('-AGENT 2..........DISCH');
    s.done();
  });
});

describe('APU FIRE (ground)', () => {
  it('APU page, FIRE pb, agent after 10 s, MASTER SW off', () => {
    const s = new Scenario();
    s.act('apu.master').tick(25).act('apu.start').tick(70);
    s.r.sim.fail(90003);
    s.tick(1);
    expect(s.alert('APU FIRE')?.def.level).toBe(3);
    expect(s.out.sysPage).toBe('APU');
    expect(s.lines('APU FIRE')).toEqual(['-APU FIRE P/B......PUSH', '-MASTER SW..........OFF']);
    s.act('fire.apu');
    expect(s.lines('APU FIRE')[0]).toBe('-AGENT AFTER 10S..DISCH');
    s.tick(10);
    expect(s.lines('APU FIRE')[0]).toBe('-AGENT............DISCH');
    s.act('fire.apuagent1').act('apu.master');
    expect(s.lines('APU FIRE')).toEqual([]);
    s.done();
  });
});

describe('ELEC GEN 1 FAULT', () => {
  it('caution with single chime; OFF THEN ON, IF UNSUCCESSFUL: OFF', () => {
    const s = new Scenario().startApuAndEngines([1]);
    s.r.sim.fail(24020);
    s.tick(2);
    const a = s.alert('ELEC GEN 1 FAULT')!;
    expect(a.def.level).toBe(2);
    expect(s.out.masterCaution).toBe(true);
    expect(s.out.sysPage).toBe('ELEC');
    expect(s.lines('ELEC GEN 1 FAULT')).toEqual(['-GEN 1......OFF THEN ON']);
    s.act('elec.gen1').act('elec.gen1').tick(1);
    expect(s.lines('ELEC GEN 1 FAULT')).toEqual(['.IF UNSUCCESSFUL:', '-GEN 1..............OFF']);
    s.act('elec.gen1').tick(1);
    expect(s.alert('ELEC GEN 1 FAULT')).toBeUndefined();
    expect(s.alert('ELEC GEN 1 OFF')).toBeDefined();
    expect(s.out.status.inop).not.toContain('GEN 1'); // fault reset by OFF; GEN 1 OFF remains
    s.done();
  });
});

describe('HYD G SYS LO PR (reservoir leak)', () => {
  it('green pressure lost with engine 1 running; pump OFF and PTU OFF once reservoir low', () => {
    const s = new Scenario().startApuAndEngines([1, 2]);
    s.r.sim.fail(29000);
    let found = false;
    for (let i = 0; i < 120 && !found; i++) { s.tick(1); found = !!s.alert('HYD G SYS LO PR'); }
    expect(found).toBe(true);
    expect(s.out.sysPage).toBe('HYD');
    expect(s.lines('HYD G SYS LO PR')).toEqual(expect.arrayContaining(['-ENG 1 PUMP.........OFF']));
    s.act('hyd.eng1pump').act('hyd.ptu');
    expect(s.lines('HYD G SYS LO PR')).toEqual([]);
    expect(s.out.status.inop).toContain('G HYD');
    s.done();
  });
});

describe('CAB PR SYS 1+2 FAULT', () => {
  it('MODE SEL MAN clears the first line', () => {
    const s = new Scenario().startApuAndEngines([1]);
    s.r.sim.fail(21015); s.r.sim.fail(21016);
    s.tick(5);
    expect(s.alert('CAB PR SYS 1+2 FAULT')).toBeDefined();
    expect(s.lines('CAB PR SYS 1+2 FAULT')[0]).toBe('-MODE SEL...........MAN');
    s.act('press.modesel').tick(1);
    expect(s.lines('CAB PR SYS 1+2 FAULT')).toEqual(['-MAN V/S CTL....AS RQRD']);
    s.done();
  });
});

describe('ELEC EMER CONFIG', () => {
  it('AC BUS 1+2 lost with engines running gives the level 3 warning', () => {
    const s = new Scenario().startApuAndEngines([1, 2]);
    s.r.sim.fail(24100); s.r.sim.fail(24101);
    s.tick(2);
    expect(s.alert('ELEC EMER CONFIG')?.def.level).toBe(3);
    expect(s.lines('ELEC EMER CONFIG')).toEqual(expect.arrayContaining(['-GEN 1+2....OFF THEN ON', '-EMER ELEC PWR...MAN ON']));
    s.done();
  });
});

describe('ECP semantics', () => {
  it('CLR removes a caution from the E/WD, RCL recalls it, EMER CANC cancels it', () => {
    const s = new Scenario().startApuAndEngines([1]);
    s.r.sim.fail(24020);
    s.tick(2);
    expect(s.out.clrAvailable).toBe(true);
    s.fwc.clr(); s.tick(0.2);
    expect(s.alert('ELEC GEN 1 FAULT')).toBeUndefined();
    expect(s.out.cleared.map((d) => d.key)).toContain('ELEC GEN 1 FAULT');
    s.fwc.rcl(); s.tick(0.2);
    expect(s.alert('ELEC GEN 1 FAULT')).toBeDefined();
    s.fwc.emerCanc(); s.tick(0.2);
    expect(s.alert('ELEC GEN 1 FAULT')).toBeUndefined();
    expect(s.out.status.cancelled).toContain('ELEC GEN 1 FAULT');
    s.done();
  });
});

describe('AIR PACK 1 FAULT (ACSC 1 lost)', () => {
  it('caution from the pack controller, not from the pb light during APU start', () => {
    const s = new Scenario();
    s.act('apu.master').tick(30);
    expect(s.out.shown.map((a) => a.def.key)).not.toContain('AIR PACK 1+2 FAULT');
    s.act('apu.start').tick(70).act('cond.apubleed').tick(5).act('eng.modesel', 'IGN/START').act('eng.master1', 'ON').tick(60).act('eng.modesel', 'NORM').tick(2);
    expect(s.r.get('ENGINE_STATE:1')).toBe(1);
    s.r.sim.fail(21000); s.r.sim.fail(21001);
    s.tick(5);
    expect(s.alert('AIR PACK 1 FAULT')?.def.level).toBe(2);
    expect(s.lines('AIR PACK 1 FAULT')).toEqual(['-PACK 1.............OFF']);
    s.act('cond.pack1');
    expect(s.lines('AIR PACK 1 FAULT')).toEqual([]);
    s.done();
  });
});
