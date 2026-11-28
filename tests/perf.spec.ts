// SPDX-License-Identifier: GPL-3.0-only
// 7B.4: FBW take-off performance calculator runs in the trainer (via the SDK shims).
import { describe, expect, it } from 'vitest';
import { A320251NTakeoffPerformanceCalculator, RunwayCondition, TakeoffPerfomanceError } from '../packages/perf/src';
import { LerpLookupTable } from '../packages/perf/src/msfs-sdk-shim';

describe('msfs-sdk shim lookup tables', () => {
  it('1-D and 2-D interpolation with clamping', () => {
    const t = new LerpLookupTable([[10, 0], [20, 10]]);
    expect(t.get(5)).toBe(15); expect(t.get(-5)).toBe(10); expect(t.get(50)).toBe(20);
    const u = new LerpLookupTable([[0, 0, 0], [10, 0, 10], [100, 10, 0], [110, 10, 10]]);
    expect(u.get(5, 5)).toBe(55); expect(u.get(10, 5)).toBe(105);
  });
});

describe('FBW A320-251N take-off performance', () => {
  const calc = new A320251NTakeoffPerformanceCalculator();
  const run = (tow: number, conf = 1, tora = 3000, oat = 15, elev = 0, wind = 0) =>
    calc.calculateTakeoffPerformance(tow, true, conf, tora, 0, 90, wind, elev, 1013, oat, 0, true, false, RunwayCondition.Dry);
  it('gives V1 ≤ VR ≤ V2 and a flex temperature for a light aircraft on a long runway', () => {
    const r = run(60000);
    expect(r.error).toBe(TakeoffPerfomanceError.None);
    expect(r.v1!).toBeGreaterThan(100); expect(r.v1!).toBeLessThanOrEqual(r.vR!); expect(r.vR!).toBeLessThanOrEqual(r.v2!);
    expect(r.v2!).toBeLessThan(170);
    expect(r.flex!).toBeGreaterThan(30);
  });
  it('speeds rise with weight', () => { expect(run(75000).v2!).toBeGreaterThan(run(60000).v2!); });
  it('THS setting is computed when the CG is given', () => {
    const r = calc.calculateTakeoffPerformance(65000, true, 1, 3000, 0, 90, 0, 0, 1013, 15, 0, true, false, RunwayCondition.Dry, 28);
    expect(r.stabTrim).toBeTypeOf('number');
  });
  it('rejects a weight above the structural limit', () => { expect(run(80000).error).not.toBe(TakeoffPerfomanceError.None); });
});
