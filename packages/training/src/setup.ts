// SPDX-License-Identifier: GPL-3.0-only
// Setup scripts: a flat list of operations that both the test rig and the web worker can run in order.
import type { Flow } from './engine';

export type SetupOp = { set: [string, number] } | { run: number } | { fail: number };

const s = (n: string, v: number): SetupOp => ({ set: [n, v] });
const run = (sec: number): SetupOp => ({ run: sec * 1000 });

export const PRESETS: Record<'coldDark' | 'extPwr' | 'enginesRunning', SetupOp[]> = {
  coldDark: [],
  extPwr: [s('OVHD_ELEC_BAT_1_PB_IS_AUTO', 1), s('OVHD_ELEC_BAT_2_PB_IS_AUTO', 1), run(1.5), s('EXT_PWR_AVAIL:1', 1), run(0.1), s('OVHD_ELEC_EXT_PWR_PB_IS_ON', 1), run(1)],
  enginesRunning: [],
};
PRESETS.enginesRunning = [
  ...PRESETS.extPwr,
  ...[1, 2, 3].map((n) => s(`OVHD_ADIRS_IR_${n}_MODE_SELECTOR_KNOB`, 1)),
  s('OVHD_APU_MASTER_SW_PB_IS_ON', 1), run(25), s('OVHD_APU_START_PB_IS_ON', 1), run(70),
  s('OVHD_PNEU_APU_BLEED_PB_IS_ON', 1), s('LIGHT BEACON', 1), run(5),
  s('TURB ENG IGNITION SWITCH EX1:1', 2), s('FUELSYSTEM VALVE SWITCH:2', 1), run(60), s('FUELSYSTEM VALVE SWITCH:1', 1), run(60),
  s('TURB ENG IGNITION SWITCH EX1:1', 1), run(2),
];

export function setupOps(flow: Flow): SetupOp[] {
  const st = flow.setup ?? {};
  const ops = [...PRESETS[st.preset ?? 'coldDark']];
  for (const [n, v] of st.set ?? []) ops.push(s(n, v));
  if (st.runSeconds) ops.push(run(st.runSeconds));
  for (const id of st.fail ?? []) ops.push({ fail: id }, run(1));
  ops.push(run(0.5));
  return ops;
}

export interface SetupTarget { set(n: string, v: number): void; step(ms: number): void; fail(id: number): void }
export function applySetup(flow: Flow, t: SetupTarget) {
  for (const op of setupOps(flow)) {
    if ('set' in op) t.set(op.set[0], op.set[1]);
    else if ('run' in op) t.step(op.run);
    else t.fail(op.fail);
  }
}
