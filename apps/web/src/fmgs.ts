// SPDX-License-Identifier: GPL-3.0-only
// Shared FMGC state for both MCDUs (dual FMGC mode: one data set, two page cursors).
import { useSyncExternalStore } from 'react';
import { Fmgs, type NavDb } from '../../../packages/fmgs/src/fmgs';
import navdb from '../../../data/navdb.json';

const db = navdb as unknown as NavDb;
export const mcdu1 = new Fmgs(db);
export const mcdu2 = new Fmgs(db);
mcdu2.state = mcdu1.state; // same FMGC data

let version = 0;
const listeners = new Set<() => void>();
export function fmgsChanged() { version++; listeners.forEach((l) => l()); }
export function useFmgsVersion() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => version);
}
