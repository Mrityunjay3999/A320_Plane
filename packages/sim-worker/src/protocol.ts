import type { SimSnapshot } from './engine';
// SPDX-License-Identifier: GPL-3.0-only
// Messages between the UI thread and the sim worker.
export type ToWorker =
  | { t: 'init'; wasmUrl: string; hz?: number }
  | { t: 'set'; name: string; value: number }
  | { t: 'subscribe'; names: string[] }
  | { t: 'fail'; id: number }
  | { t: 'unfail'; id: number }
  | { t: 'speed'; factor: number } // 0 = pause
  | { t: 'step'; ms: number } // manual step while paused
  | { t: 'env'; onGround: boolean; oatC: number; pressureInHg: number; iasKt: number; latDeg: number }
  | { t: 'snapshot'; reqId: number }
  | { t: 'restore'; snapshot: SimSnapshot; untilS?: number; reqId: number }
  | { t: 'reset'; reqId: number }
  | { t: 'profile'; cmd: 'start' | 'stop' | 'taxi' | 'descend' | 'place' | 'pushback'; where?: 'runway' | 'cruise' | 'final'; plan?: Record<string, number> };

export type FromWorker =
  | { t: 'ready'; variableNames: string[]; failureIds: number[] }
  | { t: 'frame'; simTime: number; names: string[]; values: Float64Array; profile?: { mode: string; active: boolean } }
  | { t: 'snapshot'; reqId: number; snapshot: SimSnapshot }
  | { t: 'ack'; reqId: number }
  | { t: 'error'; message: string };
