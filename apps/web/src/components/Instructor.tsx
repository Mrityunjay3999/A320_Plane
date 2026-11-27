// SPDX-License-Identifier: GPL-3.0-only
import { useState } from 'react';
import { client, coldAndDark, io, useSim } from '../sim';
import { decodeArinc } from '../arinc';
import type { SimSnapshot } from '../../../../packages/sim-worker/src/client';
import failuresJson from '../../../../data/failures.json';

const FAILURES = (failuresJson as { failures: { ata: number; id: number; name: string; injectable: boolean }[] }).failures;

const KEY = 'a320pt.snapshots';
const load = (): Record<string, SimSnapshot> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };

export function Instructor({ onClose }: { onClose(): void }) {
  const gpu = useSim(() => io.get('EXT_PWR_AVAIL:1') > 0.5);
  const [speed, setSpeed] = useState(1);
  const [snaps, setSnaps] = useState(load);
  const [failFilter, setFailFilter] = useState('');
  const save = async () => {
    const s = await client.snapshot();
    const name = new Date().toLocaleTimeString();
    const next = { ...snaps, [name]: s };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
    setSnaps(next);
  };
  return (
    <aside className="instructor" aria-label="Instructor station">
      <header><h2>Instructor station</h2><button className="close" onClick={onClose} aria-label="Close">✕</button></header>
      <section>
        <h3>Ground equipment</h3>
        <label className="sw"><input type="checkbox" checked={gpu} onChange={(e) => io.set('EXT_PWR_AVAIL:1', e.target.checked ? 1 : 0)} /> Ground power unit connected</label>
      </section>
      <section>
        <h3>Sim speed</h3>
        <div className="seg-btns">{[0, 1, 2, 4, 8].map((f) => <button key={f} className={speed === f ? 'on' : ''} onClick={() => { setSpeed(f); client.setSpeed(f); }}>{f === 0 ? 'Pause' : `${f}×`}</button>)}</div>
      </section>
      <section>
        <h3>State</h3>
        <div className="seg-btns">
          <button onClick={async () => { await client.reset(); await coldAndDark(); }}>Reset cold & dark</button>
          <button onClick={save}>Save snapshot</button>
        </div>
        <ul className="snaps">{Object.entries(snaps).map(([k, s]) => <li key={k}><button onClick={() => client.restore(s)}>Restore {k}</button> <small>{s.simTime.toFixed(0)} s</small></li>)}</ul>
        <p className="hint">Snapshots replay your inputs from cold & dark (FBW internal state cannot be copied directly).</p>
      </section>
      <section>
        <h3>Failures (FlyByWire list)</h3>
        <input className="search" placeholder="Search name or ATA (e.g. 24, GEN, HYD)" value={failFilter} onChange={(e) => setFailFilter(e.target.value)} />
        <div className="fails">{FAILURES.filter((f) => `${f.ata} ${f.id} ${f.name}`.toLowerCase().includes(failFilter.toLowerCase())).map((f) => <FailBtn key={f.id} id={f.id} name={`ATA ${f.ata} · ${f.name}`} disabled={!f.injectable} />)}</div>
        <p className="hint">Greyed items are handled by FBW C++/TS code not yet compiled into the trainer. Timed, phase and altitude triggers arrive in Phase 4.</p>
      </section>
      <section>
        <h3>System readout</h3>
        <Readout />
      </section>
    </aside>
  );
}

function FailBtn({ id, name, disabled }: { id: number; name: string; disabled: boolean }) {
  const [on, setOn] = useState(false);
  return <button className={`fail ${on ? 'on' : ''}`} disabled={disabled} title={disabled ? 'Not injectable yet' : `FBW failure ${id}`} onClick={() => { on ? client.unfail(id) : client.fail(id); setOn(!on); }}>{name}</button>;
}

const BUSES = ['AC_1', 'AC_2', 'AC_ESS', 'DC_1', 'DC_2', 'DC_ESS', 'DC_BAT', 'DC_HOT_1', 'DC_HOT_2'];
export function Readout() {
  const r = useSim(() => ({
    buses: BUSES.map((b) => [b, io.get(`ELEC_${b}_BUS_IS_POWERED`) > 0.5] as const),
    apuN: decodeArinc(io.get('APU_N')), apuEgt: decodeArinc(io.get('APU_EGT')), flap: io.get('APU_FLAP_OPEN_PERCENTAGE'),
    align: io.get('ADIRS_REMAINING_IR_ALIGNMENT_TIME'),
    hyd: ['GREEN', 'BLUE', 'YELLOW'].map((h) => [h, Math.round(io.get(`HYD_${h}_SYSTEM_1_SECTION_PRESSURE`))] as const),
  }));
  return (
    <div className="readout">
      <div className="buses">{r.buses.map(([b, on]) => <span key={b} className={`bus ${on ? 'on' : ''}`}>{b.replace('_', ' ')}</span>)}</div>
      <div>APU N {r.apuN === null ? 'XX' : r.apuN.toFixed(0)} %  EGT {r.apuEgt === null ? 'XX' : r.apuEgt.toFixed(0)} °C  flap {r.flap.toFixed(0)} %</div>
      <div>IR align remaining {r.align > 0 ? `${Math.ceil(r.align / 60)} min` : '—'}</div>
      <div>{r.hyd.map(([h, p]) => <span key={h} className={`hyd hyd-${h.toLowerCase()}`}>{h[0]} {p} psi </span>)}</div>
      <p className="hint">Temporary readout until the ECAM SD pages (Phase 2–3).</p>
    </div>
  );
}
