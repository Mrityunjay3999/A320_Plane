// SPDX-License-Identifier: GPL-3.0-only
import { useEffect, useState } from 'react';
import { client, coldAndDark, io, useSim } from '../sim';
import { decodeArinc } from '../arinc';
import { fws } from './Ecam';
import { exportAll, importAll, save } from '../store';
import { GroundServices, Loadsheet, TimeSkips, WeatherSection } from './GroundEnv';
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
  const saveSnap = async () => {
    const s = await client.snapshot();
    const name = new Date().toLocaleTimeString();
    const next = { ...snaps, [name]: s };
    save(KEY, JSON.stringify(next));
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
          <button onClick={async () => { await client.reset(); await coldAndDark(); fws.reset(); }}>Reset cold & dark</button>
          <button onClick={saveSnap}>Save snapshot</button>
        </div>
        <ul className="snaps">{Object.entries(snaps).map(([k, s]) => <li key={k}><button onClick={() => client.restore(s)}>Restore {k}</button> <small>{s.simTime.toFixed(0)} s</small></li>)}</ul>
        <p className="hint">Snapshots replay your inputs from cold & dark (FBW internal state cannot be copied directly).</p>
      </section>
      <TimeSkips />
      <GroundServices />
      <Loadsheet />
      <WeatherSection />
      <FlightProfileSection />
      <Failures />
      <section>
        <h3>Saved data</h3>
        <div className="seg-btns">
          <button onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportAll()], { type: 'application/json' })); a.download = 'a320-trainer-data.json'; a.click(); }}>Export all</button>
          <label className="file-btn">Import<input type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { importAll(await f.text()); setSnaps(load()); } catch (err) { alert(String(err)); } }} /></label>
        </div>
        <p className="hint">Snapshots, training progress and settings are stored in this browser (IndexedDB). No account or server.</p>
      </section>
      <section>
        <h3>System readout</h3>
        <Readout />
      </section>
    </aside>
  );
}

const ATA: Record<number, string> = { 21: 'Air conditioning / pressurisation', 22: 'Auto flight', 24: 'Electrical', 26: 'Fire protection', 27: 'Flight controls', 28: 'Fuel', 29: 'Hydraulics', 31: 'Indicating', 32: 'Landing gear', 34: 'Navigation', 36: 'Pneumatic', 70: 'Engines' };

function Failures() {
  const [q, setQ] = useState('');
  const [delay, setDelay] = useState(0);
  const [active, setActive] = useState<Map<number, string>>(new Map());
  const [pending, setPending] = useState<{ id: number; at: number }[]>([]);
  useEffect(() => client.onFrame(() => {
    setPending((p) => {
      const due = p.filter((x) => client.simTime >= x.at);
      if (!due.length) return p;
      due.forEach((x) => client.fail(x.id));
      setActive((a) => { const n = new Map(a); due.forEach((x) => n.set(x.id, FAILURES.find((f) => f.id === x.id)?.name ?? String(x.id))); return n; });
      return p.filter((x) => client.simTime < x.at);
    });
  }), []);
  const inject = (f: { id: number; name: string }) => {
    if (active.has(f.id)) { client.unfail(f.id); setActive((a) => { const n = new Map(a); n.delete(f.id); return n; }); return; }
    if (delay > 0) setPending((p) => [...p, { id: f.id, at: client.simTime + delay }]);
    else { client.fail(f.id); setActive((a) => new Map(a).set(f.id, f.name)); }
  };
  const list = FAILURES.filter((f) => `${f.ata} ${f.id} ${f.name} ${ATA[f.ata] ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const groups = [...new Set(list.map((f) => f.ata))].sort((a, b) => a - b);
  return (
    <section>
      <h3>Failures</h3>
      <input id="fail-search" className="search" placeholder="Search name or ATA (e.g. GEN, HYD, fire, 29)" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="sw" htmlFor="fail-delay">Inject after
        <select id="fail-delay" value={delay} onChange={(e) => setDelay(+e.target.value)}>
          {[0, 10, 30, 60, 120, 300].map((d) => <option key={d} value={d}>{d === 0 ? 'immediately' : `${d} s sim time`}</option>)}
        </select>
      </label>
      {active.size > 0 && <div className="active-fails"><b>Active:</b> {[...active.values()].join(', ')} <button className="fail" onClick={() => { active.forEach((_, id) => client.unfail(id)); setActive(new Map()); setPending([]); }}>Clear all</button></div>}
      {pending.length > 0 && <div className="hint">Armed: {pending.map((p) => `${FAILURES.find((f) => f.id === p.id)?.name} in ${Math.max(0, p.at - client.simTime).toFixed(0)} s`).join(', ')}</div>}
      <div className="fails">
        {groups.map((g) => (
          <div key={g} className="fail-group">
            <div className="fail-ata">ATA {g} · {ATA[g] ?? ''}</div>
            {list.filter((f) => f.ata === g).map((f) => <FailBtn key={f.id} id={f.id} name={f.name} disabled={!f.injectable} on={active.has(f.id)} onClick={() => inject(f)} />)}
          </div>
        ))}
      </div>
      <p className="hint">Greyed items are handled by FBW C++/TS code not yet in the trainer. Fire failures are trainer scenarios (FBW takes fire state from MSFS).</p>
    </section>
  );
}

function FailBtn({ id, name, disabled, on, onClick }: { id: number; name: string; disabled: boolean; on: boolean; onClick(): void }) {
  return <button className={`fail ${on ? 'on' : ''}`} disabled={disabled} aria-pressed={on} title={disabled ? 'Not injectable yet' : `Failure ${id}`} onClick={onClick}>{name}</button>;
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

/** Scripted flight profile (Phase 7): a kinematic world so the FWC sees real flight phases. */
function FlightProfileSection() {
  const st = useSim(() => ({ mode: client.profile?.mode ?? null, phase: fws.out.phase, ias: Math.round(io.get('AIRSPEED INDICATED')), alt: Math.round(io.get('PRESSURE ALTITUDE') / 10) * 10, rh: Math.round(io.get('TRAINER_RADIO_HEIGHT')) }));
  return (
    <section>
      <h3>Flight profile</h3>
      <p className="hint">Not a flight model: the aircraft follows a scripted path (KPHX 1135 ft → KLAX 125 ft) and reacts to your thrust levers, flaps, gear and brakes. Set FLX/MCT or TOGA with the parking brake off to take off; idle on the runway rejects; use Descend for the approach.</p>
      <div className="seg-btns">
        {!st.mode ? <button onClick={() => client.profileCmd('start')}>Start profile</button> : <button onClick={() => client.profileCmd('stop')}>Stop profile</button>}
        <button disabled={!st.mode} onClick={() => client.profileCmd('taxi')}>Taxi</button>
        <button disabled={!st.mode} onClick={() => client.profileCmd('descend')}>Descend</button>
      </div>
      <div className="seg-btns" style={{ marginTop: 6 }}>
        <button disabled={!st.mode} onClick={() => client.profileCmd('place', 'runway')}>Skip to runway</button>
        <button disabled={!st.mode} onClick={() => client.profileCmd('place', 'cruise')}>Skip to cruise</button>
        <button disabled={!st.mode} onClick={() => client.profileCmd('place', 'final')}>Skip to final</button>
      </div>
      <p className="hint" data-profile={st.mode ?? 'off'} data-phase={st.phase}>Profile: {st.mode ?? 'off'} · FWC phase {st.phase} · IAS {st.ias} kt · ALT {st.alt} ft · RA {st.rh} ft</p>
    </section>
  );
}
