// SPDX-License-Identifier: GPL-3.0-only
// Worker-independent tick loop so it can be unit tested in Node.
import type { Sim } from '../../sim-core/pkg/sim_core.js';
import { applyWorld, FlightProfile } from '../../flight/src';

export interface SimSnapshot { log: string; simTime: number }

export class SimEngine {
  private subscribed: string[] = [];
  speed = 1;
  constructor(public sim: Sim, private SimCtor: new () => Sim) {}

  subscribe(names: string[]) {
    this.subscribed = Array.from(new Set([...this.subscribed, ...names]));
  }

  /** Scripted flight profile (Phase 7); when active it drives the world inputs every 100 ms. */
  profile: FlightProfile | null = null;

  /** Advance by real elapsed ms, scaled by sim speed. */
  advance(realMs: number) {
    if (this.speed <= 0) return;
    this.run(realMs * this.speed);
  }

  /** Step the sim, moving the flight profile in 100 ms slices. */
  run(ms: number) {
    if (!this.profile) { this.sim.step(ms); return; }
    const get = (n: string) => this.sim.get(n);
    for (let left = ms; left > 0; left -= 100) {
      const d = Math.min(100, left);
      applyWorld(this.sim, this.profile.update(get, d / 1000));
      this.sim.step(d);
    }
  }

  frame() {
    const values = Float64Array.from(this.sim.getMany(this.subscribed));
    return { simTime: this.sim.simTime(), names: this.subscribed, values, profile: this.profile ? { mode: this.profile.mode, active: true } : undefined };
  }

  /** Save = input log + sim time (FBW internal state is restored by replay). */
  snapshot(): SimSnapshot {
    return { log: this.sim.inputLog(), simTime: this.sim.simTime() };
  }

  restore(s: SimSnapshot, untilS = s.simTime) {
    this.sim.free();
    this.sim = (this.SimCtor as unknown as { fromLog(l: string, t: number): Sim }).fromLog(s.log, untilS);
  }

  reset() {
    this.profile = null;
    this.sim.free();
    this.sim = new this.SimCtor();
  }
}
