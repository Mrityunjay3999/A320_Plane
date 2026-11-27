// SPDX-License-Identifier: GPL-3.0-only
// Progress store (SPEC 9.5): best score per flow and mode, attempt history. Storage-agnostic.
import type { Mode, Score } from './engine';

export interface Attempt { flowId: string; mode: Mode; at: string; score: Score }
export interface Progress { version: 1; attempts: Attempt[] }

export const emptyProgress = (): Progress => ({ version: 1, attempts: [] });
export function record(p: Progress, a: Attempt): Progress { return { ...p, attempts: [...p.attempts, a].slice(-500) }; }
export function best(p: Progress, flowId: string, mode?: Mode): Score | undefined {
  return p.attempts.filter((a) => a.flowId === flowId && (!mode || a.mode === mode)).map((a) => a.score).sort((x, y) => y.total - x.total)[0];
}
export function exportProgress(p: Progress): string { return JSON.stringify(p, null, 1); }
export function importProgress(text: string): Progress {
  const j = JSON.parse(text) as Progress;
  if (j?.version !== 1 || !Array.isArray(j.attempts)) throw new Error('Not a trainer progress file');
  return { version: 1, attempts: j.attempts.filter((a) => typeof a.flowId === 'string' && a.score && typeof a.score.total === 'number') };
}
