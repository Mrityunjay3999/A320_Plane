// Phase 0 acceptance at the WASM boundary (same module the browser worker loads).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, beforeAll } from 'vitest';
import { initSync, Sim } from '../../packages/sim-core/pkg/sim_core.js';

beforeAll(() => {
  const wasm = readFileSync(fileURLToPath(new URL('../../packages/sim-core/pkg/sim_core_bg.wasm', import.meta.url)));
  initSync({ module: wasm });
});

describe('sim-core wasm', () => {
  it('BAT 1 AUTO raises DC BAT bus after the BCL startup delay', () => {
    const sim = new Sim();
    sim.step(1000);
    expect(sim.get('ELEC_DC_BAT_BUS_IS_POWERED')).toBe(0);
    sim.set('OVHD_ELEC_BAT_1_PB_IS_AUTO', 1);
    sim.step(1500);
    expect(sim.get('ELEC_DC_BAT_BUS_IS_POWERED')).toBe(1);
    expect(sim.get('ELEC_BAT_1_POTENTIAL')).toBeGreaterThan(25);
    sim.free();
  });

  it('failure can be injected and read back', () => {
    const sim = new Sim();
    sim.set('OVHD_ELEC_BAT_1_PB_IS_AUTO', 1);
    sim.step(1500);
    expect(Array.from(sim.failureIds())).toContain(24110);
    expect(sim.fail(24110)).toBe(true);
    sim.step(100);
    expect(sim.get('ELEC_DC_BAT_BUS_IS_POWERED')).toBe(0);
    sim.unfail(24110);
    sim.step(100);
    expect(sim.get('ELEC_DC_BAT_BUS_IS_POWERED')).toBe(1);
    sim.free();
  });

  it('exposes the FBW variable registry', () => {
    const sim = new Sim();
    const names = sim.variableNames();
    expect(names.length).toBeGreaterThan(1000);
    expect(names).toContain('OVHD_APU_MASTER_SW_PB_IS_ON');
    sim.free();
  });

  it('ticks fast enough for 20 Hz in a worker', () => {
    const sim = new Sim();
    sim.set('OVHD_ELEC_BAT_1_PB_IS_AUTO', 1);
    sim.set('OVHD_ELEC_BAT_2_PB_IS_AUTO', 1);
    const n = 200;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) sim.step(50);
    const perTick = (performance.now() - t0) / n;
    console.log(`wasm tick: ${perTick.toFixed(3)} ms`);
    expect(perTick).toBeLessThan(10);
    sim.free();
  });
});
