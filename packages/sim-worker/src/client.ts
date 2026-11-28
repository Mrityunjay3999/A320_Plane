// SPDX-License-Identifier: GPL-3.0-only
// UI-side handle to the sim worker. The UI never holds switch logic (SPEC 3.3):
// controls call set(); lights and displays read values from frames.
import type { FromWorker, ToWorker } from './protocol';
import type { SimSnapshot } from './engine';
export type { SimSnapshot };

export class SimClient {
  private worker: Worker;
  private values = new Map<string, number>();
  private listeners = new Set<() => void>();
  private pending = new Map<number, (m: FromWorker) => void>();
  private reqId = 0;
  variableNames: string[] = [];
  failureIds: number[] = [];
  simTime = 0;
  profile: { mode: string; active: boolean } | undefined;
  readonly ready: Promise<void>;

  constructor(worker: Worker, wasmUrl: string) {
    this.worker = worker;
    this.ready = new Promise((resolve) => {
      worker.onmessage = (ev: MessageEvent<FromWorker>) => {
        const m = ev.data;
        if (m.t === 'ready') {
          this.variableNames = m.variableNames;
          this.failureIds = m.failureIds;
          resolve();
        } else if (m.t === 'frame') {
          this.simTime = m.simTime;
          this.profile = m.profile;
          m.names.forEach((n, i) => this.values.set(n, m.values[i]));
          this.listeners.forEach((l) => l());
        } else if (m.t === 'snapshot' || m.t === 'ack') {
          this.pending.get(m.reqId)?.(m);
          this.pending.delete(m.reqId);
        } else if (m.t === 'error') {
          console.error('[sim-worker]', m.message);
        }
      };
    });
    this.send({ t: 'init', wasmUrl });
  }

  private send(m: ToWorker) { this.worker.postMessage(m); }
  private request(m: ToWorker & { reqId: number }) {
    return new Promise<FromWorker>((res) => { this.pending.set(m.reqId, res); this.send(m); });
  }

  get(name: string): number { return this.values.get(name) ?? 0; }
  set(name: string, value: number) { this.values.set(name, value); this.send({ t: 'set', name, value }); this.listeners.forEach((l) => l()); }
  subscribe(names: string[]) { this.send({ t: 'subscribe', names }); }
  onFrame(l: () => void) { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
  fail(id: number) { this.send({ t: 'fail', id }); }
  unfail(id: number) { this.send({ t: 'unfail', id }); }
  setSpeed(factor: number) { this.send({ t: 'speed', factor }); }
  step(ms: number) { this.send({ t: 'step', ms }); }
  async snapshot(): Promise<SimSnapshot> { const m = await this.request({ t: 'snapshot', reqId: ++this.reqId }); if (m.t !== 'snapshot') throw new Error('bad reply'); return m.snapshot; }
  async restore(snapshot: SimSnapshot, untilS?: number) { await this.request({ t: 'restore', snapshot, untilS, reqId: ++this.reqId }); }
  profileCmd(cmd: 'start' | 'stop' | 'taxi' | 'descend' | 'place' | 'pushback', where?: 'runway' | 'cruise' | 'final') { this.send({ t: 'profile', cmd, where }); }
  env(onGround: boolean, oatC: number, pressureInHg: number, iasKt: number, latDeg: number) { this.send({ t: 'env', onGround, oatC, pressureInHg, iasKt, latDeg }); }
  async reset() { await this.request({ t: 'reset', reqId: ++this.reqId }); }
}
