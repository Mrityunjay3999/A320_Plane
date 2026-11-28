// SPDX-License-Identifier: GPL-3.0-only
/// <reference lib="webworker" />
import init, { Sim } from '../../sim-core/pkg/sim_core.js';
import { SimEngine } from './engine';
import { FlightProfile } from '../../flight/src';
import type { FromWorker, ToWorker } from './protocol';

let engine: SimEngine | null = null;
let last = 0;
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, transfer);

self.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  try {
    if (m.t === 'init') {
      await init({ module_or_path: m.wasmUrl });
      engine = new SimEngine(new Sim(), Sim);
      post({ t: 'ready', variableNames: engine.sim.variableNames(), failureIds: Array.from(engine.sim.failureIds()) });
      last = performance.now();
      const period = 1000 / (m.hz ?? 20);
      setInterval(() => {
        if (!engine) return;
        const now = performance.now();
        engine.advance(Math.min(now - last, 250));
        last = now;
        const f = engine.frame();
        post({ t: 'frame', ...f }, [f.values.buffer]);
      }, period);
      return;
    }
    if (!engine) return;
    switch (m.t) {
      case 'set': engine.sim.set(m.name, m.value); break;
      case 'subscribe': engine.subscribe(m.names); break;
      case 'fail': engine.sim.fail(m.id); break;
      case 'unfail': engine.sim.unfail(m.id); break;
      case 'speed': engine.speed = m.factor; break;
      case 'step': engine.run(m.ms); break;
      case 'profile': {
        if (m.cmd === 'start') { if (!engine.profile) engine.profile = new FlightProfile(m.plan); }
        else if (m.cmd === 'stop') engine.profile = null;
        else if (engine.profile) {
          if (m.cmd === 'taxi') engine.profile.taxi();
          if (m.cmd === 'pushback') engine.profile.pushback();
          if (m.cmd === 'descend') engine.profile.descend();
          if (m.cmd === 'place' && m.where) engine.profile.placeAt(m.where);
        }
        break;
      }
      case 'env': engine.sim.setEnvironment(m.onGround, m.oatC, m.pressureInHg, m.iasKt, m.latDeg); break;
      case 'snapshot': post({ t: 'snapshot', reqId: m.reqId, snapshot: engine.snapshot() }); break;
      case 'restore': engine.restore(m.snapshot, m.untilS); post({ t: 'ack', reqId: m.reqId }); break;
      case 'reset': engine.reset(); post({ t: 'ack', reqId: m.reqId }); break;
    }
  } catch (e) {
    post({ t: 'error', message: String(e) });
  }
};
