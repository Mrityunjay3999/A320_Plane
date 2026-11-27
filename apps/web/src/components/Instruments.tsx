// SPDX-License-Identifier: GPL-3.0-only
// PFD, ND, ISIS and clock. Original drawings; data from FlyByWire Rust ADIRS (ARINC 429
// words, red flags when not normal operation). FMGS-dependent symbology (speeds, FMA modes,
// flight plan) arrives with the FMGS port (SPEC 7A).
import { useEffect, useRef, useState } from 'react';
import { arinc } from '../../../../packages/ecam/src';
import { fcuText } from './Controls';
import { CONTROLS, io, useSim } from '../sim';
import { mcdu1, useFmgsVersion } from '../fmgs';
import { bearing, distanceNm } from '../../../../packages/fmgs/src/fmgs';

const word = (n: string) => { const a = arinc(io.get(n)); return a.ssm === 3 ? a.value : null; };
/** Airspeed: NCD below 30 kt is shown as the bottom of the tape, not as a flag. */
const casWord = (n: string) => { const a = arinc(io.get(n)); return a.ssm === 3 ? a.value : a.ssm === 1 ? 0 : null; };
const pwr = (bus: string) => io.get(`ELEC_${bus}_BUS_IS_POWERED`) > 0.5;

function Flag({ x, y, t }: { x: number; y: number; t: string }) {
  return <text x={x} y={y} textAnchor="middle" className="e-red big">{t}</text>;
}

// ---------------------------------------------------------------- PFD
export function Pfd({ side }: { side: 1 | 2 }) {
  const ir = side, adr = side;
  const d = useSim(() => ({
    // CAPT PFD on AC ESS, F/O PFD on AC 2 (UNVERIFIED display unit supply)
    powered: side === 1 ? pwr('AC_ESS') : pwr('AC_2'),
    pitch: word(`ADIRS_IR_${ir}_PITCH`), roll: word(`ADIRS_IR_${ir}_ROLL`), hdg: word(`ADIRS_IR_${ir}_HEADING`),
    cas: casWord(`ADIRS_ADR_${adr}_COMPUTED_AIRSPEED`), alt: word(`ADIRS_ADR_${adr}_BARO_CORRECTED_ALTITUDE_${side}`), altStd: word(`ADIRS_ADR_${adr}_ALTITUDE`),
    vs: word(`ADIRS_ADR_${adr}_BAROMETRIC_VERTICAL_SPEED`) ?? word(`ADIRS_IR_${ir}_VERTICAL_SPEED`),
    std: io.get(`EFIS_${side === 1 ? 'L' : 'R'}_BARO_STD`) > 0.5, qnh: io.get(`EFIS_${side === 1 ? 'L' : 'R'}_BARO_HPA`),
    fd: io.get(`FD_${side}_ON`) > 0.5, ap1: io.get('FCU_AP_1_LIGHT_ON') > 0.5, ap2: io.get('FCU_AP_2_LIGHT_ON') > 0.5, athr: io.get('FCU_ATHR_LIGHT_ON') > 0.5,
    selAlt: CONTROLS.get('fcu.alt') ? fcuText(CONTROLS.get('fcu.alt')!, io.get).text : '',
    ls: io.get(`EFIS_LS_${side}`) > 0.5,
  }));
  const att = d.pitch !== null && d.roll !== null;
  const alt = d.std ? d.altStd : d.alt;
  return (
    <figure className="du" aria-label={`${side === 1 ? 'Captain' : 'First officer'} PFD`}>
      <svg viewBox="0 0 768 768" className="du-screen" role="img" aria-label={d.powered ? `PFD ${att ? 'attitude valid' : 'ATT flag'}` : 'PFD not powered'} data-att={att ? 1 : 0}>
        <rect width="768" height="768" fill="#000" />
        {d.powered && <>
          {/* FMA: 5 columns (modes from FBW autoflight in Phase 7) */}
          {[0, 1, 2, 3, 4].map((i) => <line key={i} x1={150 + i * 120} y1="10" x2={150 + i * 120} y2="100" className="sep" />)}
          <text x="700" y="40" textAnchor="middle" className="e-white sm">{d.ap1 || d.ap2 ? `AP${d.ap1 ? '1' : ''}${d.ap1 && d.ap2 ? '+' : ''}${d.ap2 ? '2' : ''}` : ''}</text>
          <text x="700" y="68" textAnchor="middle" className="e-white sm">{d.fd ? '1 FD 2' : ''}</text>
          <text x="700" y="94" textAnchor="middle" className="e-cyan sm">{d.athr ? 'A/THR' : ''}</text>
          {/* Attitude */}
          <clipPath id={`att${side}`}><rect x="200" y="160" width="360" height="400" rx="20" /></clipPath>
          {att ? (
            <g clipPath={`url(#att${side})`}>
              <g transform={`rotate(${-(d.roll ?? 0)} 380 360) translate(0 ${(d.pitch ?? 0) * 8})`}>
                <rect x="-200" y="-800" width="1200" height="1160" fill="#1a9ce6" />
                <rect x="-200" y="360" width="1200" height="1160" fill="#7a4a1f" />
                <line x1="-200" y1="360" x2="1000" y2="360" stroke="#fff" strokeWidth="3" />
                {[-30, -20, -10, 10, 20, 30].map((p) => <g key={p}><line x1={340} x2={420} y1={360 - p * 8} y2={360 - p * 8} stroke="#fff" strokeWidth="2" /><text x={330} y={366 - p * 8} textAnchor="end" className="e-white sm">{Math.abs(p)}</text></g>)}
                {[-5, 5, -15, 15, -25, 25].map((p) => <line key={p} x1={365} x2={395} y1={360 - p * 8} y2={360 - p * 8} stroke="#fff" strokeWidth="2" />)}
              </g>
              <path d="M290 360 H340 V372 M420 372 V360 H470" stroke="#ffd700" strokeWidth="6" fill="none" />
              <rect x="374" y="354" width="12" height="12" fill="#000" stroke="#ffd700" strokeWidth="3" />
              {d.fd && <><line x1="300" x2="460" y1="360" y2="360" stroke="#13e25a" strokeWidth="4" /><line x1="380" x2="380" y1="280" y2="440" stroke="#13e25a" strokeWidth="4" /></>}
            </g>
          ) : <Flag x={380} y={370} t="ATT" />}
          {/* Speed tape */}
          <rect x="40" y="160" width="110" height="400" className="tape" />
          {d.cas !== null ? <>
            {Array.from({ length: 9 }, (_, i) => Math.round((Math.max(30, d.cas!) - 40) / 10) * 10 + i * 10).filter((v) => v >= 30).map((v) => {
              const y = 360 - (v - Math.max(30, d.cas!)) * 4;
              return y > 165 && y < 555 ? <g key={v}><line x1="130" x2="150" y1={y} y2={y} stroke="#fff" strokeWidth="2" />{v % 20 === 0 && <text x="122" y={y + 7} textAnchor="end" className="e-white sm">{v}</text>}</g> : null;
            })}
            <line x1="20" x2="160" y1="360" y2="360" stroke="#ffd700" strokeWidth="4" />
            {d.cas < 30 && <text x="95" y="345" textAnchor="middle" className="e-dim">&lt; 30</text>}
          </> : <Flag x={95} y={370} t="SPD" />}
          {/* Altitude tape */}
          <rect x="600" y="160" width="110" height="400" className="tape" />
          <text x="655" y="150" textAnchor="middle" className="e-cyan sm">{d.selAlt}</text>
          {alt !== null ? <>
            {Array.from({ length: 9 }, (_, i) => Math.round((alt - 400) / 100) * 100 + i * 100).map((v) => {
              const y = 360 - (v - alt) * 0.45;
              return y > 165 && y < 555 ? <g key={v}><line x1="600" x2="615" y1={y} y2={y} stroke="#fff" strokeWidth="2" />{v % 500 === 0 && <text x="690" y={y + 7} textAnchor="end" className="e-white sm">{String(Math.round(v / 100)).padStart(3, '0')}</text>}</g> : null;
            })}
            <rect x="610" y="338" width="100" height="44" fill="#000" stroke="#ffd700" strokeWidth="3" />
            <text x="700" y="370" textAnchor="end" className="e-green big">{Math.round(alt / 20) * 20}</text>
          </> : <Flag x={655} y={370} t="ALT" />}
          <text x="655" y="600" textAnchor="middle" className={d.std ? 'e-cyan' : 'e-cyan'}>{d.std ? 'STD' : `QNH ${Math.round(d.qnh)}`}</text>
          {/* V/S */}
          {d.vs !== null ? <><line x1="730" x2="760" y1="360" y2={360 - Math.max(-180, Math.min(180, d.vs / 20))} stroke="#13e25a" strokeWidth="4" />{Math.abs(d.vs) > 200 && <text x="745" y={d.vs > 0 ? 170 : 560} textAnchor="middle" className="e-green sm">{Math.round(Math.abs(d.vs) / 100)}</text>}</> : <Flag x={745} y={370} t="V/S" />}
          {/* Heading */}
          <rect x="200" y="640" width="360" height="70" className="tape" />
          {d.hdg !== null ? <>
            {Array.from({ length: 9 }, (_, i) => Math.round(d.hdg! / 5) * 5 + (i - 4) * 5).map((h) => {
              const x = 380 + (h - d.hdg!) * 9;
              const hh = ((h % 360) + 360) % 360;
              return <g key={h}><line x1={x} x2={x} y1="640" y2={h % 10 === 0 ? 660 : 652} stroke="#fff" strokeWidth="2" />{hh % 10 === 0 && <text x={x} y="690" textAnchor="middle" className="e-white sm">{hh / 10}</text>}</g>;
            })}
            <line x1="380" x2="380" y1="630" y2="660" stroke="#ffd700" strokeWidth="4" />
          </> : <Flag x={380} y={690} t="HDG" />}
          {d.ls && <text x="60" y="740" className="e-magenta sm">ILS: radio receivers Phase 5</text>}
        </>}
      </svg>
      <figcaption>PFD {side === 1 ? 'CAPT · AC ESS' : 'F/O · AC 2'}</figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------- ND
export function Nd({ side }: { side: 1 | 2 }) {
  const d = useSim(() => ({
    powered: side === 1 ? pwr('AC_1') : pwr('AC_2'),
    hdg: word(`ADIRS_IR_${side}_HEADING`), gs: word(`ADIRS_IR_${side}_GROUND_SPEED`), tas: word(`ADIRS_ADR_${side}_TRUE_AIRSPEED`),
    mode: io.get(`EFIS_${side === 1 ? 'L' : 'R'}_ND_MODE`), range: [10, 20, 40, 80, 160, 320][io.get(`EFIS_${side === 1 ? 'L' : 'R'}_ND_RANGE`)] ?? 10,
    terr: io.get(`EGPWC_ND_${side === 1 ? 'L' : 'R'}_TERRAIN_ACTIVE`) > 0.5,
  }));
  const arc = d.mode === 3;
  const plan = d.mode === 4;
  const cx = 384, cy = arc ? 620 : 384, r = arc ? 480 : 260;
  return (
    <figure className="du" aria-label={`${side === 1 ? 'Captain' : 'First officer'} ND`}>
      <svg viewBox="0 0 768 768" className="du-screen" role="img" aria-label={d.powered ? `ND ${['ROSE LS', 'ROSE VOR', 'ROSE NAV', 'ARC', 'PLAN'][d.mode]}` : 'ND not powered'}>
        <rect width="768" height="768" fill="#000" />
        {d.powered && <>
          <text x="20" y="34" className="e-white sm">GS</text><text x="70" y="34" className="e-green sm">{d.gs === null ? '---' : Math.round(d.gs)}</text>
          <text x="130" y="34" className="e-white sm">TAS</text><text x="190" y="34" className="e-green sm">{d.tas === null ? '---' : Math.round(d.tas)}</text>
          {d.hdg === null ? <Flag x={384} y={384} t="HDG" /> : plan ? (
            <g><circle cx={384} cy={400} r={260} className="line-white" fill="none" /><text x="384" y="140" textAnchor="middle" className="e-white">N</text><text x="384" y="420" textAnchor="middle" className="e-dim">PLAN mode: flight plan from the FMGS (SPEC 7A)</text></g>
          ) : (
            <g>
              <clipPath id={`nd${side}`}><rect x="0" y="60" width="768" height="700" /></clipPath>
              <g clipPath={`url(#nd${side})`}>
                <circle cx={cx} cy={cy} r={r} className="line-white" fill="none" />
                <circle cx={cx} cy={cy} r={r / 2} className="line-dash" fill="none" />
                {Array.from({ length: 72 }, (_, i) => i * 5).map((h) => {
                  const a = ((h - d.hdg!) * Math.PI) / 180;
                  const x1 = cx + r * Math.sin(a), y1 = cy - r * Math.cos(a);
                  const len = h % 10 === 0 ? 18 : 9;
                  const x2 = cx + (r - len) * Math.sin(a), y2 = cy - (r - len) * Math.cos(a);
                  const tx = cx + (r - 40) * Math.sin(a), ty = cy - (r - 40) * Math.cos(a) + 8;
                  return <g key={h}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeWidth="2" />{h % 30 === 0 && <text x={tx} y={ty} textAnchor="middle" className="e-white sm">{h / 10}</text>}</g>;
                })}
              </g>
              <RouteOverlay cx={cx} cy={cy} r={r} hdg={d.hdg} rangeNm={arc ? d.range : d.range / 2} side={side} />
              <path d={`M${cx} ${cy - r - 12} L${cx - 10} ${cy - r - 32} H${cx + 10} Z`} fill="#ffd700" />
              <text x="384" y="34" textAnchor="middle" className="e-green">{String(Math.round(d.hdg) % 360).padStart(3, '0')}</text>
              <path d={`M${cx} ${cy - 30} V${cy + 40} M${cx - 30} ${cy} H${cx + 30} M${cx - 12} ${cy + 30} H${cx + 12}`} stroke="#ffd700" strokeWidth="5" />
              <text x={cx + r / 2 * 0.7 + 10} y={cy - r / 2 * 0.7} className="e-cyan sm">{d.range / (arc ? 2 : 4)}</text>
              <text x="384" y="740" textAnchor="middle" className="e-dim">Flight plan and navaids: FMGS and radio receivers (SPEC 7A)</text>
            </g>
          )}
          {d.hdg === null && <text x="384" y="440" textAnchor="middle" className="e-red">MAP NOT AVAIL</text>}
          {d.terr && <text x="700" y="740" textAnchor="end" className="e-cyan sm">TERR</text>}
          <text x="740" y="34" textAnchor="end" className="e-cyan sm">{d.range} NM</text>
        </>}
      </svg>
      <figcaption>ND {side === 1 ? 'CAPT · AC 1' : 'F/O · AC 2'}</figcaption>
    </figure>
  );
}

/** Flight plan from the FMGS drawn relative to the aircraft (position: IR lat/lon, else origin airport). */
function RouteOverlay({ cx, cy, r, hdg, rangeNm, side }: { cx: number; cy: number; r: number; hdg: number; rangeNm: number; side: 1 | 2 }) {
  useFmgsVersion();
  const pos = useSim(() => {
    const lat = word(`ADIRS_IR_${side}_LATITUDE`), lon = word(`ADIRS_IR_${side}_LONGITUDE`);
    return lat !== null && lon !== null && (lat !== 0 || lon !== 0) ? { lat, lon } : null;
  });
  const s = mcdu1.state;
  const here = pos ?? (s.from ? { lat: s.from.lat, lon: s.from.lon } : null);
  const legs = mcdu1.legs();
  if (!here || legs.length < 2) return null;
  const pts = legs.map((w) => {
    const brg = ((bearing(here, w) - hdg) * Math.PI) / 180;
    const d = (distanceNm(here, w) / rangeNm) * r;
    return { x: cx + d * Math.sin(brg), y: cy - d * Math.cos(brg), w };
  });
  return (
    <g>
      <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} className="route-line" />
      <line x1={pts[0].x} y1={pts[0].y} x2={pts[1].x} y2={pts[1].y} className="route-active" />
      {pts.map((p, i) => <g key={i}><path d={`M${p.x} ${p.y - 8} L${p.x + 8} ${p.y} L${p.x} ${p.y + 8} L${p.x - 8} ${p.y} Z`} className={i === 1 ? 'wpt-active' : 'wpt'} /><text x={p.x + 12} y={p.y - 8} className={i === 1 ? 'e-magenta sm' : 'e-green sm'}>{p.w.ident}</text></g>)}
    </g>
  );
}

// ---------------------------------------------------------------- ISIS (standby)
export function Isis() {
  const d = useSim(() => ({
    // ISIS powered by DC ESS / HOT bus (UNVERIFIED); own sensors approximated by ADIRU 3 data.
    powered: pwr('DC_ESS') || pwr('DC_HOT_1'),
    pitch: word('ADIRS_IR_3_PITCH'), roll: word('ADIRS_IR_3_ROLL'), cas: casWord('ADIRS_ADR_3_COMPUTED_AIRSPEED'), alt: word('ADIRS_ADR_3_ALTITUDE'),
  }));
  return (
    <figure className="du du-small" aria-label="Standby instrument">
      <svg viewBox="0 0 300 300" className="du-screen" role="img" aria-label={d.powered ? 'ISIS' : 'ISIS not powered'}>
        <rect width="300" height="300" fill="#000" />
        {d.powered && <>
          <clipPath id="isisclip"><rect x="70" y="40" width="160" height="220" /></clipPath>
          {d.pitch !== null && d.roll !== null ? (
            <g clipPath="url(#isisclip)"><g transform={`rotate(${-d.roll} 150 150) translate(0 ${d.pitch * 4})`}><rect x="-100" y="-300" width="500" height="450" fill="#1a9ce6" /><rect x="-100" y="150" width="500" height="450" fill="#7a4a1f" /><line x1="-100" x2="400" y1="150" y2="150" stroke="#fff" strokeWidth="2" /></g>
              <path d="M110 150 H140 M160 150 H190" stroke="#ffd700" strokeWidth="5" /></g>
          ) : <text x="150" y="160" textAnchor="middle" className="e-red">ATT</text>}
          <text x="35" y="160" textAnchor="middle" className="e-white">{d.cas === null ? 'SPD' : Math.round(d.cas)}</text>
          <text x="265" y="160" textAnchor="middle" className="e-white">{d.alt === null ? 'ALT' : Math.round(d.alt / 20) * 20}</text>
        </>}
      </svg>
      <figcaption>ISIS</figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------- Clock
export function Clock() {
  const powered = useSim(() => pwr('DC_ESS') || pwr('DC_HOT_1'));
  const [now, setNow] = useState(new Date());
  const [chr, setChr] = useState<{ running: boolean; start: number; acc: number }>({ running: false, start: 0, acc: 0 });
  const [et, setEt] = useState<{ mode: 'RUN' | 'STP' | 'RST'; start: number; acc: number }>({ mode: 'RST', start: 0, acc: 0 });
  const tick = useRef<number | null>(null);
  useEffect(() => { tick.current = window.setInterval(() => setNow(new Date()), 500); return () => { if (tick.current) window.clearInterval(tick.current); }; }, []);
  const chrS = chr.running ? chr.acc + (now.getTime() - chr.start) / 1000 : chr.acc;
  const etS = et.mode === 'RUN' ? et.acc + (now.getTime() - et.start) / 1000 : et.mode === 'STP' ? et.acc : 0;
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return (
    <div className="clock" aria-label="Clock">
      <div className="clock-chr">{powered && (chr.running || chr.acc > 0) ? mmss(chrS) : ''}</div>
      <div className="clock-utc">{powered ? `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}:${String(now.getUTCSeconds()).padStart(2, '0')}` : ''}</div>
      <div className="clock-et">{powered && et.mode !== 'RST' ? `${String(Math.floor(etS / 3600)).padStart(2, '0')}:${String(Math.floor((etS % 3600) / 60)).padStart(2, '0')}` : ''}</div>
      <div className="clock-btns">
        <button onClick={() => setChr((c) => (c.running ? { ...c, running: false, acc: chrS } : c.acc > 0 ? { running: false, start: 0, acc: 0 } : { running: true, start: Date.now(), acc: 0 }))}>CHR</button>
        {(['RUN', 'STP', 'RST'] as const).map((m) => <button key={m} className={et.mode === m ? 'on' : ''} onClick={() => setEt((e) => (m === 'RUN' ? { mode: 'RUN', start: Date.now(), acc: e.mode === 'STP' ? e.acc : 0 } : m === 'STP' ? { mode: 'STP', start: 0, acc: etS } : { mode: 'RST', start: 0, acc: 0 }))}>ET {m}</button>)}
      </div>
    </div>
  );
}
