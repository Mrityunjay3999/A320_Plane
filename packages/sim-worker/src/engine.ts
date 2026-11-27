// SPDX-License-Identifier: GPL-3.0-only
// Worker-independent tick loop so it can be unit tested in Node.
import type { Sim } from '../../sim-core/pkg/sim_core.js';

export interface SimSnapshot { log: string; simTime: number }

export class SimEngine {
  private subscribed: string[] = [];
  speed = 1;
  constructor(public sim: Sim, private SimCtor: new () => Sim) {}

  subscribe(names: string[]) {
    this.subscribed = Array.from(new Set([...this.subscribed, ...names]));
  }

  /** Advance by real elapsed ms, scaled by sim speed. */
  advance(realMs: number) {
    if (this.speed > 0) this.sim.step(realMs * this.speed);
  }

  frame() {
    const values = Float64Array.from(this.sim.getMany(this.subscribed));
    return { simTime: this.sim.simTime(), names: this.subscribed, values };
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
    this.sim.free();
    this.sim = new this.SimCtor();
  }
}
