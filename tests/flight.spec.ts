// SPDX-License-Identifier: GPL-3.0-only
// Phase 7: scripted flight profile through all 10 FWC flight phases, with T.O / LDG memos,
// T.O / LDG INHIBIT, CONFIG warnings and flight-phase inhibition of cautions.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Rig } from './controls/harness';
import { computeMemos, computeState, Fws, Fwc, parseEcamText, type FwcOutput } from '../packages/ecam/src';
import { applyWorld, FlightProfile } from '../packages/flight/src';
import { PRESETS } from '../packages/training/src';

const MSG = JSON.parse(readFileSync(fileURLToPath(new URL('../data/ecam-messages.json', import.meta.url)), 'utf8')).messages as Record<string, { text: string }>;
const txt = (code: string) => parseEcamText(MSG[code]?.text ?? '').map((s) => s.text).join('').trim();

class Flight {
  r = new Rig();
  fws = new Fws();
  fwc = new Fwc();
  prof = new FlightProfile({ cruiseAlt: 8000 });
  out!: FwcOutput;
  phases: number[] = [];
  constructor() {
    for (const op of PRESETS.enginesRunning) {
      if ('set' in op) this.r.set(op.set[0], op.set[1]); else if ('run' in op) this.tick(op.run / 1000); else this.r.sim.fail(op.fail);
    }
  }
  tick(sec: number) {
    for (let t = 0; t < sec - 1e-9; t += 0.1) {
      applyWorld(this.r.sim, this.prof.update(this.r.get, 0.1));
      this.r.wait(100);
      const f = this.fws.update(this.r.get, 0.1);
      if (this.phases.at(-1) !== f.phase) this.phases.push(f.phase);
      this.out = this.fwc.update(this.fws.withVars(this.r.get), this.r.get('SIM ON GROUND') > 0.5, f.phase, 0.1);
    }
    return this;
  }
  until(cond: () => boolean, maxSec = 600) { for (let t = 0; t < maxSec && !cond(); t += 1) this.tick(1); expect(cond(), `condition not met in ${maxSec}s (phase ${this.phase})`).toBe(true); return this; }
  get phase() { return this.fws.out.phase; }
  memos() { return computeMemos(this.r.get, computeState(this.r.get, this.fws.out), this.fws.out).map((m) => txt(m.code)); }
  alerts() { return this.out.shown.map((a) => a.def.key); }
  set(n: string, v: number) { this.r.set(n, v); return this; }
}

describe('FWC flight phases through a full scripted flight (FwsLegacyFlightPhases port)', () => {
  it('phases 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 1 with memos and inhibits', () => {
    const f = new Flight();
    f.tick(31); f.phases = [f.phase];
    expect(f.phase).toBe(2);

    // --- T.O memo: shown 2 min after the first engine start (phase 2), or by T.O CONFIG
    f.fws.toConfigPressed(); f.tick(1);
    expect(f.fws.out.toMemo).toBe(true);
    expect(f.memos()).toEqual(expect.arrayContaining(['T.O AUTO BRK.....MAX', 'SIGNS ON'.replace('SIGNS ON', 'SEAT BELTS....ON'), 'SPLRS........ARM', 'FLAPS........T.O']));
    // T.O CONFIG with flaps 0: CONFIG FLAPS warning (red, CRC) in phase 2 on the test
    expect(f.alerts()).toContain('CONFIG FLAPS');
    expect(f.out.masterWarning).toBe(true);

    // Configure: flaps 1, spoilers armed, autobrake MAX, belts, then T.O CONFIG again: T.O CONFIG NORMAL
    f.set('FLAPS_HANDLE_INDEX', 1).set('SPOILERS_HANDLE_POSITION', -0.1).set('CABIN SEATBELTS ALERT SWITCH', 1).set('XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION', 0);
    f.set('OVHD_AUTOBRK_MAX_ON_IS_PRESSED', 1); f.tick(0.2); f.set('OVHD_AUTOBRK_MAX_ON_IS_PRESSED', 0);
    f.set('PARK_BRAKE_LEVER_POS', 0).tick(40);
    expect(f.alerts()).not.toContain('CONFIG FLAPS');
    f.fws.toConfigPressed(); f.tick(1);
    const m = f.memos();
    expect(m).toEqual(expect.arrayContaining(['T.O AUTO BRK MAX', 'SEAT BELTS ON', 'SPLRS ARM', 'FLAPS T.O', 'T.O CONFIG NORMAL']));
    // left memos are inhibited while the T.O memo shows
    expect(m).not.toContain('GND SPLRS ARMED');

    // --- take-off: FLX/MCT with a flex temperature → phase 3, then 4 above 80 kt
    f.set('AIRLINER_TO_FLEX_TEMP', 45).set('AUTOTHRUST_TLA:1', 35).set('AUTOTHRUST_TLA:2', 35);
    f.tick(2);
    expect(f.phase).toBe(3);
    expect(f.fws.out.toMemo).toBe(false); // reset in phase 3
    f.tick(3);
    expect(f.memos()).toContain('T.O INHIBIT');
    // a caution during the take-off roll is inhibited (GEN 1 FAULT: phases 3,4,5,7,8 inhibited)
    f.r.sim.fail(24020);
    f.until(() => f.phase === 4, 60);
    expect(f.alerts()).not.toContain('ELEC GEN 1 FAULT');
    expect(f.r.get('AIRSPEED INDICATED')).toBeGreaterThan(80);

    // --- lift-off: phase 5 until 1500 ft RA (or 2 min)
    f.until(() => f.phase === 5, 120);
    f.set('GEAR_LEVER_POSITION_REQUEST', 0);
    expect(f.alerts().some((k) => k.startsWith('ELEC GEN 1'))).toBe(false);
    // thrust reduction: CL
    f.until(() => f.r.get('TRAINER_RADIO_HEIGHT') > 1100, 120);
    f.set('AUTOTHRUST_TLA:1', 25).set('AUTOTHRUST_TLA:2', 25);
    f.until(() => f.phase === 6, 120);
    // the inhibited caution appears once the inhibit ends
    f.tick(2);
    expect(f.alerts().some((k) => k.startsWith('ELEC GEN 1'))).toBe(true);
    f.r.sim.unfail(24020);
    f.set('FLAPS_HANDLE_INDEX', 0).set('SPOILERS_HANDLE_POSITION', 0);

    // --- cruise then descent: LDG memo below 2000 ft RA
    f.until(() => f.prof.mode === 'cruise', 600);
    f.prof.descend();
    f.set('AUTOTHRUST_TLA:1', 0).set('AUTOTHRUST_TLA:2', 0).set('AIRLINER_TO_FLEX_TEMP', 0);
    f.until(() => f.r.get('TRAINER_RADIO_HEIGHT') < 2600, 600);
    expect(f.fws.out.ldgMemo).toBe(false);
    f.set('GEAR_LEVER_POSITION_REQUEST', 1).set('FLAPS_HANDLE_INDEX', 4).set('SPOILERS_HANDLE_POSITION', -0.1);
    f.until(() => f.r.get('TRAINER_RADIO_HEIGHT') < 1900, 300);
    f.tick(1);
    expect(f.fws.out.ldgMemo).toBe(true);
    f.until(() => ['LGCIU_1_LEFT_GEAR_DOWNLOCKED', 'LGCIU_1_RIGHT_GEAR_DOWNLOCKED', 'LGCIU_1_NOSE_GEAR_DOWNLOCKED'].every((n) => f.r.get(n) > 0.5), 60);
    expect(f.memos()).toEqual(expect.arrayContaining(['LDG LDG GEAR DN', 'SEAT BELTS ON', 'SPLRS ARM', 'FLAPS FULL']));

    // --- phase 7 below 800 ft (after the 180 s confirmation memory) with LDG INHIBIT
    f.until(() => f.phase === 7, 400);
    f.tick(4);
    expect(f.memos()).toContain('LDG INHIBIT');
    // --- touchdown: phase 8, then phase 9 below 80 kt with idle thrust
    f.until(() => f.r.get('SIM ON GROUND') > 0.5, 300);
    f.until(() => f.phase === 8, 10);
    f.until(() => f.phase === 9, 120);
    // --- engines shut down: phase 10, then 1 after 5 minutes
    f.prof.stop();
    f.set('PARK_BRAKE_LEVER_POS', 1).set('FUELSYSTEM VALVE SWITCH:1', 0).set('FUELSYSTEM VALVE SWITCH:2', 0);
    f.until(() => f.phase === 10, 120);
    f.until(() => f.phase === 1, 400);
    expect(f.phases).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 1]);
    f.r.free();
  }, 600_000);

  it('rejected take-off: phase 4 → 8 → 9 (no phase 5)', () => {
    const f = new Flight();
    f.tick(31); f.phases = [f.phase];
    f.set('FLAPS_HANDLE_INDEX', 1).set('PARK_BRAKE_LEVER_POS', 0).set('AUTOTHRUST_TLA:1', 45).set('AUTOTHRUST_TLA:2', 45);
    f.until(() => f.phase === 4 && f.r.get('AIRSPEED INDICATED') > 100, 60);
    f.set('AUTOTHRUST_TLA:1', 0).set('AUTOTHRUST_TLA:2', 0);
    f.until(() => f.phase === 8, 10);
    f.until(() => f.phase === 9, 120);
    expect(f.phases).toEqual([2, 3, 4, 8, 9]);
    f.r.free();
  }, 120_000);

  it('CONFIG PARK BRK ON when take-off power is set with the parking brake on (phase 3)', () => {
    const f = new Flight();
    f.tick(31); f.phases = [f.phase];
    f.set('FLAPS_HANDLE_INDEX', 1).set('PARK_BRAKE_LEVER_POS', 1).set('AUTOTHRUST_TLA:1', 45).set('AUTOTHRUST_TLA:2', 45);
    f.tick(2);
    expect(f.phase).toBe(3);
    expect(f.alerts()).toContain('CONFIG PARK BRK');
    expect(f.out.aural).toBe('crc');
    f.set('PARK_BRAKE_LEVER_POS', 0).tick(1);
    expect(f.alerts()).not.toContain('CONFIG PARK BRK');
    f.r.free();
  }, 120_000);

  it('CONFIG PITCH TRIM / RUD TRIM / SPD BRK on T.O CONFIG test', () => {
    const f = new Flight();
    f.tick(31); f.phases = [f.phase];
    f.set('FLAPS_HANDLE_INDEX', 1).set('THS_1_COMMANDED_POSITION', 8).set('RUDDER_TRIM_1_COMMANDED_POSITION', 5).set('SPOILERS_HANDLE_POSITION', 0.5).tick(30);
    f.fws.toConfigPressed(); f.tick(0.5);
    expect(f.alerts()).toEqual(expect.arrayContaining(['CONFIG PITCH TRIM', 'CONFIG RUD TRIM', 'CONFIG SPD BRK']));
    expect(f.memos()).toContain('T.O CONFIG..TEST');
    f.r.free();
  }, 120_000);
});
