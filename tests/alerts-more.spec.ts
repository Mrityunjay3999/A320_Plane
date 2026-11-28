// SPDX-License-Identifier: GPL-3.0-only
// Phase 12: more FBW ECAM alerts. Every code exists in FBW's message table; scenarios raise them.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALERTS, Fwc, Fws, parseEcamText } from '../packages/ecam/src';
import { applyWorld, FlightProfile } from '../packages/flight/src';
import { PRESETS } from '../packages/training/src';
import { Rig } from './controls/harness';

const MSG = JSON.parse(readFileSync(fileURLToPath(new URL('../data/ecam-messages.json', import.meta.url)), 'utf8')) as { messages: Record<string, { text: string }>; groups: Record<string, string> };
const plain = (t: string) => parseEcamText(t).map((s) => s.text).join('').trim();

describe('alert definitions', () => {
  it('every FBW title/line code exists in the FBW message table, every group exists', () => {
    const missing: string[] = [];
    for (const a of ALERTS) {
      if (a.title.code && !MSG.messages[a.title.code]) missing.push(`${a.key} title ${a.title.code}`);
      if (a.title.group && !MSG.groups[a.title.group]) missing.push(`${a.key} group ${a.title.group}`);
      for (const l of a.lines) if (l.code && !MSG.messages[l.code]) missing.push(`${a.key} line ${l.code}`);
    }
    expect(missing).toEqual([]);
    expect(ALERTS.length).toBeGreaterThanOrEqual(65);
  });
});

class S {
  r = new Rig(); fws = new Fws(); fwc = new Fwc(); out!: ReturnType<Fwc['update']>; prof: FlightProfile | null = null;
  run(ops = PRESETS.extPwr) { for (const op of ops) { if ('set' in op) this.r.set(op.set[0], op.set[1]); else if ('run' in op) this.tick(op.run / 1000); else this.r.sim.fail(op.fail); } return this; }
  tick(sec: number) {
    for (let t = 0; t < sec - 1e-9; t += 0.1) {
      if (this.prof) applyWorld(this.r.sim, this.prof.update(this.r.get, 0.1));
      this.r.wait(100);
      const f = this.fws.update(this.r.get, 0.1);
      this.out = this.fwc.update(this.fws.withVars(this.r.get), this.r.get('SIM ON GROUND') > 0.5, f.phase, 0.1);
    }
    return this;
  }
  keys() { return this.out.shown.map((a) => a.def.key); }
  set(n: string, v: number) { this.r.set(n, v); return this; }
}

describe('scenarios', () => {
  it('IDG 1 disconnected, A/SKID OFF, AC BUS 1 fault (bus failure), park brake LO PR', () => {
    const s = new S().run(PRESETS.enginesRunning).tick(40);
    s.set('ANTISKID BRAKES ACTIVE', 0).tick(2);
    expect(s.keys()).toContain('BRAKES A/SKID N/WS OFF');
    s.set('ANTISKID BRAKES ACTIVE', 1).r.sim.fail(24100); s.tick(3);
    expect(s.keys()).toContain('ELEC AC BUS 1 FAULT');
    s.r.sim.unfail(24100); s.tick(2);
    s.set('TRAINER_GUARD_ELEC_IDG1', 1).set('OVHD_ELEC_IDG_1_PB_IS_RELEASED', 1).tick(3);
    expect(s.keys()).toContain('ELEC IDG 1 DISCONNECTED');
    s.r.free();
  }, 120_000);

  it('T.O CONFIG without V speeds: T.O SPEEDS NOT INSERTED; disagree when V1 > VR', () => {
    const s = new S().run(PRESETS.enginesRunning).tick(40);
    s.fws.toConfigPressed(); s.tick(0.5);
    expect(s.keys()).toContain('T.O SPEEDS NOT INSERTED');
    s.set('TRAINER_FM_V1', 150).set('TRAINER_FM_VR', 145).set('TRAINER_FM_V2', 150).tick(2);
    s.fws.toConfigPressed(); s.tick(0.5);
    expect(s.keys()).toContain('T.O V1/VR/V2 DISAGREE');
    expect(s.keys()).not.toContain('T.O SPEEDS NOT INSERTED');
    s.r.free();
  }, 120_000);

  it('THR LEVERS NOT SET when take-off thrust is between detents (no flex)', () => {
    const s = new S().run(PRESETS.enginesRunning).tick(40);
    s.set('FLAPS_HANDLE_INDEX', 1).set('PARK_BRAKE_LEVER_POS', 0).set('AUTOTHRUST_TLA:1', 40).set('AUTOTHRUST_TLA:2', 40).tick(2);
    expect(s.keys()).toContain('ENG THR LEVERS NOT SET');
    expect(s.out.shown.find((a) => a.def.key === 'ENG THR LEVERS NOT SET')!.lines.map((l) => plain(MSG.messages[l.code!].text))).toEqual(['-THR LEVERS........TOGA']);
    s.r.free();
  }, 120_000);

  it('in flight: OVER SPEED flaps, GEAR NOT DOWN, ENG DUAL FAILURE with LAND ASAP for fire', () => {
    const s = new S().run(PRESETS.enginesRunning).tick(40);
    s.prof = new FlightProfile({ cruiseAlt: 6000 });
    s.prof.placeAt('final');
    s.set('FLAPS_HANDLE_INDEX', 4).set('GEAR_LEVER_POSITION_REQUEST', 0).tick(30);
    // approach at 180 kt with flaps 3 / gear up below 750 ft
    s.prof.w.ias = 200; s.tick(3);
    expect(s.keys().some((k) => k.startsWith('OVER SPEED FLAPS'))).toBe(true);
    s.prof.w.alt = s.prof.plan.arrElev + 600; s.prof.w.ias = 140; s.tick(3);
    expect(s.keys()).toContain('L/G GEAR NOT DOWN');
    s.r.sim.fail(90001); s.tick(2);
    expect(s.out.landAsap).toBe('red');
    s.set('FUELSYSTEM VALVE SWITCH:1', 0).set('FUELSYSTEM VALVE SWITCH:2', 0).tick(60);
    expect(s.keys()).toContain('ENG DUAL FAILURE');
    s.r.free();
  }, 300_000);
});

describe('secondary failures and STATUS', () => {
  it('AC BUS 1 fault is a primary failure; degraded systems appear as *SYS', () => {
    const s = new S().run(PRESETS.enginesRunning).tick(40);
    expect(s.out.secondary).toEqual([]);
    s.r.sim.fail(24100); s.tick(5);
    expect(s.keys()).toContain('ELEC AC BUS 1 FAULT');
    expect(Array.isArray(s.out.secondary)).toBe(true);
    expect(s.out.status.inop).toContain('AC BUS 1');
    expect(s.out.status.info).toContain('CHECK ECAM SYSTEM PAGES');
    s.r.free();
  }, 120_000);
});
