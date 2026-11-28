// SPDX-License-Identifier: GPL-3.0-only
// Shared FMGC state for both MCDUs (dual FMGC mode: one data set, two page cursors).
import { useSyncExternalStore } from 'react';
import { Fmgs, type NavDb } from '../../../packages/fmgs/src/fmgs';
import navdb from '../../../data/navdb.json';
import { io } from './sim';

const db = navdb as unknown as NavDb;
export const mcdu1 = new Fmgs(db);
export const mcdu2 = new Fmgs(db);
mcdu2.state = mcdu1.state; // same FMGC data

let version = 0;
const listeners = new Set<() => void>();
export function fmgsChanged() {
  version++;
  // FBW FMGC publishes the PERF TAKE OFF flex temperature (L:A32NX_AIRLINER_TO_FLEX_TEMP), read by the FWC.
  io.set('AIRLINER_TO_FLEX_TEMP', mcdu1.state.flex ?? 0);
  // V speeds for the FWC T.O speed checks (FBW reads them from the FMGC words)
  io.set('TRAINER_FM_V1', mcdu1.state.v1 ?? 0); io.set('TRAINER_FM_VR', mcdu1.state.vr ?? 0); io.set('TRAINER_FM_V2', mcdu1.state.v2 ?? 0);
  listeners.forEach((l) => l());
}
export function useFmgsVersion() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => version);
}
