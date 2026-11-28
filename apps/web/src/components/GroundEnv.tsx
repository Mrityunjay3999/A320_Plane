// SPDX-License-Identifier: GPL-3.0-only
// Instructor sections for SPEC 7B: ground services, loadsheet + EFB take-off performance (FBW
// calculator), weather (METAR), time skips.
import { useState } from 'react';
import { A320251NTakeoffPerformanceCalculator, RunwayCondition, TakeoffPerfomanceError, cargoSplit, fuelToTanks, icingConditions, KG_PER_GAL, loadsheet, MAX_FUEL_KG, MAX_PAX, parseMetar, paxBits, stationPressureInHg, type Weather } from '../../../../packages/perf/src';
import { client, io, useSim } from '../sim';
import { fmgsChanged, mcdu1 } from '../fmgs';
import { save } from '../store';

const perf = new A320251NTakeoffPerformanceCalculator();
const setMany = (o: Record<string, number>) => Object.entries(o).forEach(([k, v]) => io.set(k, v));

export function GroundServices() {
  const [call, setCall] = useState<string | null>(null);
  const st = useSim(() => ({
    chocks: io.get('TRAINER_CHOCKS') > 0.5, cabin: io.get('INTERACTIVE POINT OPEN:0') > 0.5, catering: io.get('INTERACTIVE POINT OPEN:3') > 0.5,
    fwd: io.get('FWD_DOOR_CARGO_OPEN_REQ') > 0.5, aft: io.get('AFT_DOOR_CARGO_OPEN_REQ') > 0.5, ac: io.get('TRAINER_GND_AIR') > 0.5,
  }));
  const sw = (label: string, on: boolean, set: (v: boolean) => void) => <label className="sw"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> {label}</label>;
  return (
    <section>
      <h3>Ground services</h3>
      {sw('Wheel chocks in place', st.chocks, (v) => io.set('TRAINER_CHOCKS', +v))}
      {sw('Ground air (LP conditioned air)', st.ac, (v) => io.set('TRAINER_GND_AIR', +v))}
      {sw('Passenger door 1L open', st.cabin, (v) => io.set('INTERACTIVE POINT OPEN:0', v ? 100 : 0))}
      {sw('Catering door open', st.catering, (v) => io.set('INTERACTIVE POINT OPEN:3', v ? 100 : 0))}
      {sw('Forward cargo door open', st.fwd, (v) => io.set('FWD_DOOR_CARGO_OPEN_REQ', +v))}
      {sw('Aft cargo door open', st.aft, (v) => io.set('AFT_DOOR_CARGO_OPEN_REQ', +v))}
      <div className="seg-btns">
        <button onClick={() => { client.profileCmd('start'); client.profileCmd('pushback'); }}>Pushback (tug)</button>
        <button onClick={() => setCall('Ground: "Cockpit from ground, chocks in, ready for pushback when you are." (answer on the interphone, ACP INT)')}>Ground crew calls cockpit</button>
      </div>
      {call && <p className="hint" role="status">{call}</p>}
      <p className="hint">Chocks and ground air are trainer flags (no FBW model). Doors drive FBW's cargo door actuators and the DOOR page.</p>
    </section>
  );
}

export function Loadsheet() {
  const [pax, setPax] = useState(150), [cargo, setCargo] = useState(2500), [fuel, setFuel] = useState(9000);
  const [conf, setConf] = useState(1);
  const [result, setResult] = useState<string | null>(null);
  const w = useSim(() => ({ zfw: io.get('AIRFRAME_ZFW'), cg: io.get('AIRFRAME_ZFW_CG_PERCENT_MAC'), gw: io.get('AIRFRAME_GW'), tocg: io.get('AIRFRAME_TO_CG_PERCENT_MAC'), oat: io.get('AMBIENT TEMPERATURE') }));
  const ls = loadsheet(pax, cargo, fuel);
  const board = () => {
    setMany({ ...paxBits(pax), ...cargoSplit(cargo), BOARDING_RATE: 0, BOARDING_STARTED_BY_USR: 1 });
    setMany(fuelToTanks(fuel));
  };
  const send = () => {
    const s = mcdu1.state;
    s.zfw = +(w.zfw / 1000).toFixed(1); s.zfwcg = +w.cg.toFixed(1); s.block = +(fuel / 1000).toFixed(1);
    fmgsChanged();
    setResult(`INIT B: ZFW ${s.zfw} t / ZFWCG ${s.zfwcg} %, BLOCK ${s.block} t sent to the MCDU.`);
  };
  const toPerf = () => {
    const s = mcdu1.state;
    const rwy = s.depRwy;
    const elev = s.from?.elev ?? 0;
    const qnh = +(localStorage.getItem('a320pt.qnh') ?? 1013);
    const tow = w.gw - 200;
    const r = perf.calculateTakeoffPerformance(tow, true, conf, rwy ? rwy.length * 0.3048 : 3000, 0, 90, 0, elev, qnh, Math.round(w.oat), 0, true, false, RunwayCondition.Dry, w.tocg);
    if (r.error !== TakeoffPerfomanceError.None) { setResult(`Not possible: ${r.error}`); return; }
    s.v1 = r.v1; s.vr = r.vR; s.v2 = r.v2; s.flaps = conf; s.flex = r.flex !== undefined ? Math.round(r.flex) : undefined;
    if (r.stabTrim !== undefined) s.ths = `${r.stabTrim >= 0 ? 'UP' : 'DN'}${Math.abs(r.stabTrim).toFixed(1)}`;
    fmgsChanged();
    setResult(`FBW T.O performance (${rwy ? `${s.from?.ident} ${rwy.ident}, ${Math.round(rwy.length * 0.3048)} m` : 'no runway in F-PLN: 3000 m assumed'}, CONF ${conf}, TOW ${(tow / 1000).toFixed(1)} t, OAT ${Math.round(w.oat)} °C): V1 ${r.v1} VR ${r.vR} V2 ${r.v2}, FLEX ${r.flex !== undefined ? Math.round(r.flex) : '—'}, THS ${s.ths ?? '—'}. Sent to PERF TAKE OFF.`);
  };
  const num = (label: string, v: number, set: (n: number) => void, max: number, step = 1) => <label className="num">{label} <input type="number" min={0} max={max} step={step} value={v} onChange={(e) => set(Math.max(0, Math.min(max, +e.target.value)))} /></label>;
  return (
    <section>
      <h3>Loadsheet and T.O performance (EFB)</h3>
      <div className="nums">{num('Passengers', pax, setPax, MAX_PAX)}{num('Cargo kg', cargo, setCargo, 9435, 100)}{num('Block fuel kg', fuel, setFuel, Math.floor(MAX_FUEL_KG), 100)}</div>
      <p className="hint">Planned ZFW {(ls.zfw / 1000).toFixed(1)} t, TOW {(ls.tow / 1000).toFixed(1)} t. Aircraft now: ZFW {(w.zfw / 1000).toFixed(1)} t / CG {w.cg.toFixed(1)} %MAC, GW {(w.gw / 1000).toFixed(1)} t.</p>
      <div className="seg-btns">
        <button onClick={board}>Board and refuel</button>
        <button onClick={send}>Send to INIT B</button>
        <label className="num">CONF <select value={conf} onChange={(e) => setConf(+e.target.value)}>{[1, 2, 3].map((c) => <option key={c}>{c}</option>)}</select></label>
        <button onClick={toPerf}>Compute T.O perf → MCDU</button>
      </div>
      {result && <p className="hint" role="status" data-perf-result>{result}</p>}
      <p className="hint">Boarding and CG: FBW payload model. T.O speeds, FLEX and THS: FBW A320-251N take-off performance calculator (forward CG tables, dry runway, packs on). Fuel density 6.7 lb/gal ({KG_PER_GAL.toFixed(3)} kg/gal).</p>
    </section>
  );
}

export function WeatherSection() {
  const [metar, setMetar] = useState(() => { try { return localStorage.getItem('a320pt.metar') ?? 'KPHX 271051Z 09005KT 10SM CLR 31/02 A2992'; } catch { return ''; } });
  const [parsed, setParsed] = useState<Weather | null>(null);
  const apply = () => {
    const w = parseMetar(metar);
    setParsed(w);
    save('a320pt.metar', metar); if (w.qnhHpa) save('a320pt.qnh', String(w.qnhHpa));
    const elev = mcdu1.state.from?.elev ?? 0;
    const oat = w.tempC ?? 15 - (1.98 * elev) / 1000;
    const isaDev = oat - (15 - (1.98 * elev) / 1000);
    io.set('TRAINER_ISA_DEV', isaDev);
    const onGround = io.get('SIM ON GROUND') > 0.5;
    if (onGround && !client.profile) client.env(true, oat, stationPressureInHg(w.qnhHpa ?? 1013.25, elev), io.get('AIRSPEED INDICATED'), mcdu1.state.from?.lat ?? 33.4);
    if (w.wind) { const r = (w.wind.dir * Math.PI) / 180; io.set('AMBIENT WIND X', -Math.sin(r) * w.wind.kt * 1.68781); io.set('AMBIENT WIND Z', -Math.cos(r) * w.wind.kt * 1.68781); }
    io.set('AMBIENT PRECIP RATE', w.precip === 'none' ? 0 : w.precip === 'drizzle' ? 1 : 5);
    io.set('AMBIENT IN CLOUD', w.cloud === 'ovc' ? 1 : 0);
    io.set('TRAINER_ICING', +icingConditions(w));
  };
  return (
    <section>
      <h3>Weather (METAR)</h3>
      <input className="search" aria-label="METAR" value={metar} onChange={(e) => setMetar(e.target.value)} />
      <div className="seg-btns" style={{ marginTop: 6 }}><button onClick={apply}>Apply weather</button></div>
      {parsed && <p className="hint" data-weather>OAT {parsed.tempC ?? '—'} °C, QNH {parsed.qnhHpa ?? '—'} hPa, wind {parsed.wind ? `${parsed.wind.dir}°/${parsed.wind.kt} kt` : '—'}, vis {parsed.visM ?? '—'} m, {parsed.precip}, cloud {parsed.cloud}{parsed.ceilingFt ? ` ceiling ${parsed.ceilingFt} ft` : ''}. Icing conditions: {icingConditions(parsed) ? 'YES (use anti-ice)' : 'no'}.</p>}
      <p className="hint">Temperature, pressure, wind, precipitation and cloud drive FBW's systems (packs, engines, ADIRS); set the EFIS QNH yourself. Icing is a trainer flag for the anti-ice procedures (no ice accretion model).</p>
    </section>
  );
}

export function TimeSkips() {
  const align = useSim(() => Math.round(io.get('ADIRS_REMAINING_IR_ALIGNMENT_TIME')));
  return (
    <section>
      <h3>Time skips</h3>
      <div className="seg-btns">
        <button onClick={() => { io.set('CONFIG_ADIRS_IR_ALIGN_TIME', 1); setTimeout(() => io.set('CONFIG_ADIRS_IR_ALIGN_TIME', 0), 1500); }}>Instant IRS alignment{align > 0 ? ` (${align} s left)` : ''}</button>
        <button onClick={() => client.step(60_000)}>Skip 1 min</button>
        <button onClick={() => client.step(120_000)}>Skip APU start (2 min)</button>
        <button onClick={() => client.step(300_000)}>Skip 5 min</button>
      </div>
      <p className="hint">Skips run the simulation faster than real time (every system keeps working). Training scores use sim time, so skips do not change a score.</p>
    </section>
  );
}
