// SPDX-License-Identifier: GPL-3.0-only
// Cold & dark: every control whose variable FBW owns starts at its documented initial position.
import { expect, it } from 'vitest';
import { DEFS, Rig } from './harness';
it('FBW-owned control variables match the cold & dark initial positions', () => {
  const r = new Rig();
  const bad = DEFS.filter((d) => d.simVar && d.initial !== undefined && r.isFbw(d.simVar) && Math.abs(r.get(d.simVar) - d.initial) > 1e-6).map((d) => `${d.id}: ${r.get(d.simVar!)} != ${d.initial}`);
  expect(bad).toEqual([]);
  r.free();
});
