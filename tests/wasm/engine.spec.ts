import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { initSync, Sim } from '../../packages/sim-core/pkg/sim_core.js';
import { SimEngine } from '../../packages/sim-worker/src/engine';

beforeAll(() => {
  initSync({ module: readFileSync(fileURLToPath(new URL('../../packages/sim-core/pkg/sim_core_bg.wasm', import.meta.url))) });
});

describe('SimEngine (worker loop)', () => {
  it('frames carry subscribed values; snapshot/restore round-trips', () => {
    const e = new SimEngine(new Sim(), Sim);
    e.subscribe(['ELEC_DC_BAT_BUS_IS_POWERED', 'ELEC_BAT_1_POTENTIAL']);
    e.sim.set('OVHD_ELEC_BAT_1_PB_IS_AUTO', 1);
    e.advance(1500);
    const f = e.frame();
    expect(f.values[0]).toBe(1);
    const snap = e.snapshot();
    e.reset();
    e.advance(100);
    expect(e.frame().values[0]).toBe(0);
    e.restore(snap);
    expect(e.frame().values[0]).toBe(1);
    expect(e.sim.simTime()).toBeCloseTo(snap.simTime, 6);
  });

  it('speed 0 pauses the sim', () => {
    const e = new SimEngine(new Sim(), Sim);
    e.speed = 0;
    const t = e.sim.simTime();
    e.advance(1000);
    expect(e.sim.simTime()).toBe(t);
  });
});
