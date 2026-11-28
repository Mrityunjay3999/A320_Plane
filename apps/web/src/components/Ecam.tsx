// SPDX-License-Identifier: GPL-3.0-only
// ECAM: E/WD (upper), SD (lower) and ECAM control panel. Memo logic and SD page
// selection are ports of FlyByWire PseudoFWC.ts / DmcSdPageLogic.ts (packages/ecam).
// Display drawings are original, laid out after the real displays.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { arinc, computeMemos, parseEcamText, SdLogic, computeState, Fwc, Fws, type FwcOutput, type SdPage } from '../../../../packages/ecam/src';

/** FWS logic (flight phases, T.O/LDG memo, CONFIG): one instance for the whole cockpit. */
export const fws = new Fws();
const fwsGet = (n: string) => fws.withVars(io.get)(n);
import messagesJson from '../../../../data/ecam-messages.json';
import { client, io, useSim } from '../sim';
import { BleedPage, CondPage, EngPage, FctlPage, FuelPage, HydPage, PressPage, WheelPage, CruisePage } from './SdPages';
import { click, setCrc, singleChime } from '../sound';

const MESSAGES = (messagesJson as { messages: Record<string, { text: string }> }).messages;
const GROUPS = (messagesJson as { groups: Record<string, string> }).groups;
export const lineText = (l: { code?: string; text?: string }) => l.text ?? MESSAGES[l.code ?? '']?.text ?? l.code ?? '';
/** E/WD title: FBW group text (system, underlined) followed by the title message. */
export function titleText(t: { code?: string; group?: string; text?: string }): string {
  if (t.text) return t.text;
  const g = t.group ? GROUPS[t.group] ?? '' : '';
  const m = t.code ? MESSAGES[t.code]?.text ?? '' : '';
  return g && m ? `${g}${m.startsWith(' ') ? '' : ' '}${m}` : g || m;
}

// ----------------------------------------------------------------- shared SD state
interface EcamCtx { sd: SdLogic; fwc: Fwc; out: FwcOutput | null; page: SdPage; manual: boolean; status: boolean; setStatus(v: boolean): void; refresh(): void }
export const EcamContext = createContext<EcamCtx | null>(null);
const useEcam = () => useContext(EcamContext)!;

export function EcamProvider({ children }: { children: ReactNode }) {
  const sd = useMemo(() => new SdLogic(), []);
  const fwc = useMemo(() => new Fwc(), []);
  const [out, setOut] = useState<FwcOutput | null>(null);
  const [, force] = useState(0);
  const [status, setStatus] = useState(false);
  const last = useRef(client.simTime);
  const [pg, setPg] = useState<{ page: SdPage; manual: boolean }>({ page: 'DOOR', manual: false });
  useEffect(() => client.onFrame(() => {
    const dt = Math.max(0, client.simTime - last.current);
    last.current = client.simTime;
    fws.update(io.get, dt);
    const fp = fws.out.phase;
    const powered = io.get('ELEC_AC_ESS_BUS_IS_POWERED') > 0.5 || io.get('ELEC_DC_ESS_BUS_IS_POWERED') > 0.5;
    const o = fwc.update(fwsGet, io.get('SIM ON GROUND') > 0.5, fp, dt);
    const fo = powered ? o : { ...o, shown: [], masterWarning: false, masterCaution: false, aural: null, sysPage: null, clrAvailable: false, landAsap: null, secondary: [] };
    setCrc(fo.aural === 'crc');
    if (fo.aural === 'single') singleChime();
    setOut((prev) => (JSON.stringify(prev && summary(prev)) === JSON.stringify(summary(fo)) ? prev : fo));
    const p = sd.page(io.get, fp, dt);
    // Failure page overrides the flight-phase page (DmcSdPageLogic: FWC requested page), not a manual selection.
    const page = !p.manual && fo.sysPage ? (fo.sysPage as SdPage) : p.page;
    setPg((prev) => (prev.page === page && prev.manual === p.manual ? prev : { page, manual: p.manual }));
  }), [sd, fwc]);
  const page = status ? 'STS' : pg.page;
  return <EcamContext.Provider value={{ sd, fwc, out, page, manual: pg.manual || status, status, setStatus, refresh: () => force((x) => x + 1) }}>{children}</EcamContext.Provider>;
}

function summary(o: FwcOutput) {
  return { s: o.shown.map((a) => [a.def.key, a.lines.map((l) => l.code ?? l.text)]), w: o.masterWarning, c: o.masterCaution, p: o.sysPage, clr: o.clrAvailable, st: o.status, cl: o.cleared.map((d) => d.key) };
}
export const useFwc = () => useEcam().out;

const dec = (name: string) => { const a = arinc(io.get(name)); return a.ssm === 3 ? a.value : null; };
const fmt = (v: number | null, d = 0) => (v === null ? 'XX' : v.toFixed(d));

function EcamText({ text }: { text: string }) {
  return <>{parseEcamText(text).map((s, i) => <tspan key={i} className={`e-${s.color} ${s.underline ? 'e-ul' : ''} ${s.flash ? 'e-flash' : ''}`}>{s.text}</tspan>)}</>;
}

// ----------------------------------------------------------------- E/WD
interface EngInd { fadec: boolean; n1: number; egt: number; n2: number; ff: number; starting: boolean }
function Dial({ cx, cy, r, frac, value, warn }: { cx: number; cy: number; r: number; frac: number; value: string; warn: boolean }) {
  const a0 = Math.PI * 1.25, sweep = Math.PI * 1.5;
  const pt = (f: number, rr: number) => [cx + rr * Math.cos(a0 - f * sweep), cy - rr * Math.sin(a0 - f * sweep)];
  const [x0, y0] = pt(0, r), [x1, y1] = pt(1, r), [nx, ny] = pt(Math.max(0, Math.min(1, frac)), r - 4);
  return (
    <g>
      <path d={`M${x0} ${y0} A${r} ${r} 0 1 1 ${x1} ${y1}`} className="gauge-arc" />
      <line x1={cx} y1={cy} x2={nx} y2={ny} className={warn ? 'needle-red' : 'needle'} />
      <rect x={cx + 4} y={cy + r * 0.25} width={r * 0.95} height="30" className="srcbox" />
      <text x={cx + r * 0.95} y={cy + r * 0.25 + 24} textAnchor="end" className={warn ? 'e-red' : 'e-green'}>{value}</text>
    </g>
  );
}
function EngineBlock({ e, x }: { e: EngInd; x: number }) {
  if (!e.fadec) return (
    <g transform={`translate(${x},70)`}>
      <circle r="62" cx="70" cy="70" className="gauge-off" /><text x="70" y="78" className="e-amber big" textAnchor="middle">XX</text>
      <circle r="55" cx="70" cy="190" className="gauge-off" /><text x="70" y="198" className="e-amber big" textAnchor="middle">XX</text>
      <text x="120" y="292" className="e-amber" textAnchor="middle">XX</text><text x="120" y="342" className="e-amber" textAnchor="middle">XX</text>
    </g>
  );
  return (
    <g transform={`translate(${x},70)`} data-n2={e.n2.toFixed(1)} data-n1={e.n1.toFixed(1)} data-egt={e.egt.toFixed(0)}>
      <Dial cx={70} cy={70} r={62} frac={e.n1 / 110} value={e.n1.toFixed(1)} warn={e.n1 > 104} />
      <Dial cx={70} cy={190} r={55} frac={e.egt / 1100} value={e.egt.toFixed(0)} warn={e.egt > 1060} />
      {e.starting ? <rect x="70" y="268" width="100" height="32" className="n2-start" /> : null}
      <text x="160" y="292" className="e-green" textAnchor="end">{e.n2.toFixed(1)}</text>
      <text x="160" y="342" className="e-green" textAnchor="end">{(Math.round(e.ff / 20) * 20).toFixed(0)}</text>
    </g>
  );
}

export function Ewd() {
  const d = useSim(() => ({
    powered: io.get('ELEC_AC_ESS_BUS_IS_POWERED') > 0.5,
    memos: computeMemos(fwsGet, computeState(fwsGet, fws.out), fws.out).map((m) => ({ ...m, text: MESSAGES[m.code]?.text ?? m.code })),
    eng: [1, 2].map((n) => {
      const st = io.get(`ENGINE_STATE:${n}`);
      // FADEC powered: engine master ON or engine not OFF (FBW FADEC_POWERED_ENGn also has a 5 min power-up period; UNVERIFIED simplification)
      const fadec = io.get(`FUELSYSTEM VALVE SWITCH:${n}`) > 0.5 || st !== 0;
      return { fadec, n1: io.get(`ENGINE_N1:${n}`), egt: io.get(`ENGINE_EGT:${n}`), n2: io.get(`ENGINE_N2:${n}`), ff: io.get(`ENGINE_FF:${n}`), starting: st === 2 || st === 3 };
    }),
    // FBW FLAPS_CONF_INDEX: 0 CONF 0, 1 CONF 1, 2 CONF 1+F, 3 CONF 2, 4 CONF 3, 5 FULL
    conf: { index: io.get('FLAPS_CONF_INDEX'), moving: io.get('IS_FLAPS_MOVING') > 0.5 || io.get('IS_SLATS_MOVING') > 0.5 },
    fobKg: ['FUEL TANK LEFT MAIN QUANTITY', 'FUEL TANK RIGHT MAIN QUANTITY', 'FUEL TANK LEFT AUX QUANTITY', 'FUEL TANK RIGHT AUX QUANTITY', 'FUEL TANK CENTER QUANTITY'].reduce((a, n) => a + io.get(n), 0) * 6.7 * 0.45359237,
  }));
  const left = d.memos.filter((m) => m.side === 'LEFT');
  const out = useFwc();
  const alertLines = (d.powered && out ? out.shown : []).flatMap((a) => [titleText(a.def.title), ...a.lines.map(lineText)]);
  const stsReminder = !!out && out.shown.length === 0 && (out.status.inop.length > 0 || out.cleared.length > 0);
  const landAsap = d.powered && out?.landAsap ? [{ key: 'LAND ASAP', code: out.landAsap === 'red' ? '000035001' : '000036001', side: 'RIGHT' as const, source: 'PseudoFWC.ts:7336', status: 'verified' as const, text: MESSAGES[out.landAsap === 'red' ? '000035001' : '000036001']?.text ?? 'LAND ASAP' }] : [];
  const secondary = d.powered && out ? out.secondary.map((t) => ({ key: t, code: t, side: 'RIGHT' as const, source: 'trainer', status: 'unverified' as const, text: `\x1b<4m${t}` })) : [];
  const right = [...landAsap, ...secondary, ...d.memos.filter((m) => m.side === 'RIGHT')];
  return (
    <figure className="du" aria-label="Engine and warning display">
      <svg viewBox="0 0 768 768" className={`du-screen ${d.powered ? '' : 'du-off'}`} role="img" aria-label={d.powered ? `E/WD memos: ${d.memos.map((m) => m.key).join(', ') || 'none'}; alerts: ${(out?.shown ?? []).map((a) => a.def.key).join(', ') || 'none'}` : 'E/WD not powered'}
        data-memos={d.memos.map((m) => parseEcamText(m.text).map((x) => x.text).join('').trim()).join('|')}
        data-lines={alertLines.map((t) => parseEcamText(t).map((x) => x.text).join('').trim()).join('|')}>
        <rect width="768" height="768" fill="#000" />
        {d.powered && <>
          {d.eng.map((e, i) => <EngineBlock key={i} e={e} x={i ? 470 : 90} />)}
          {['N1', 'EGT', 'N2', 'FF'].map((l, i) => <text key={l} x="384" y={[120, 260, 340, 390][i]} className="e-white" textAnchor="middle">{l}</text>)}
          {['%', '°C', '%', 'KG/H'].map((u, i) => <text key={i} x="384" y={[145, 285, 362, 412][i]} className="e-cyan sm" textAnchor="middle">{u}</text>)}
          <text x="40" y="460" className="e-white">FOB :</text>
          <text x="250" y="460" className="e-green big" textAnchor="end">{Math.round(d.fobKg / 10) * 10}</text>
          <text x="262" y="460" className="e-cyan">KG</text>
          <text x="530" y="460" className="e-white" textAnchor="middle">S</text><text x="720" y="460" className="e-white" textAnchor="middle">F</text>
          {d.conf.moving || d.conf.index > 0 ? <text x="625" y="462" className={d.conf.moving ? 'e-cyan' : 'e-green'} textAnchor="middle">{['', '1', '1+F', '2', '3', 'FULL'][d.conf.index] ?? ''}</text> : null}
          <line x1="0" y1="490" x2="768" y2="490" className="sep" />
          <line x1="460" y1="500" x2="460" y2="760" className="sep" />
          {alertLines.length > 0
            ? alertLines.slice(0, 7).map((t, i) => <text key={i} x="20" y={530 + i * 30} className="sm-ewd"><EcamText text={t} /></text>)
            : left.map((m, i) => <text key={m.key} x="20" y={530 + i * 34}><EcamText text={m.text} /></text>)}
          {alertLines.length > 7 && <text x="440" y="750" className="e-green" textAnchor="end">↓</text>}
          {stsReminder && <text x="384" y="745" className="e-white" textAnchor="middle">STS</text>}
          {right.map((m, i) => <text key={m.key} x="480" y={530 + i * 34}><EcamText text={m.text} /></text>)}
          <text x="380" y="755" className="e-dim" textAnchor="middle">Thrust limit / FLX / TOGA marks: Phase 5 (thrust levers)</text>
        </>}
      </svg>
      <figcaption>E/WD · AC ESS</figcaption>
    </figure>
  );
}

// ----------------------------------------------------------------- SD pages
function Bus({ x, y, w, label, on }: { x: number; y: number; w: number; label: string; on: boolean }) {
  return <g><rect x={x} y={y} width={w} height="30" className={on ? 'bus-on' : 'bus-off'} /><text x={x + w / 2} y={y + 21} textAnchor="middle" className={on ? 'e-green' : 'e-amber'}>{label}</text></g>;
}
function SrcBox({ x, y, title, rows, on }: { x: number; y: number; title: string; rows: [string, string, string][]; on: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width="118" height={30 + rows.length * 26} className="srcbox" />
      <text x={x + 59} y={y + 22} textAnchor="middle" className={on ? 'e-white' : 'e-amber'}>{title}</text>
      {rows.map(([v, u, cls], i) => <g key={u}><text x={x + 70} y={y + 50 + i * 26} textAnchor="end" className={cls}>{v}</text><text x={x + 78} y={y + 50 + i * 26} className="e-cyan sm">{u}</text></g>)}
    </g>
  );
}
function Flow({ d, on }: { d: string; on: boolean }) { return on ? <path d={d} className="flow" /> : null; }

function ElecPage() {
  const g = (n: string) => io.get(n);
  const s = useSim(() => {
    const bus = (b: string) => g(`ELEC_${b}_BUS_IS_POWERED`) > 0.5;
    const c = (id: string) => g(`ELEC_CONTACTOR_${id}_IS_CLOSED`) > 0.5;
    const src = (p: string) => ({ v: g(`ELEC_${p}_POTENTIAL`), a: g(`ELEC_${p}_CURRENT`), f: g(`ELEC_${p}_FREQUENCY`), l: g(`ELEC_${p}_LOAD`), vOk: g(`ELEC_${p}_POTENTIAL_NORMAL`) > 0.5 });
    return {
      buses: { AC1: bus('AC_1'), AC2: bus('AC_2'), ACESS: bus('AC_ESS'), DC1: bus('DC_1'), DC2: bus('DC_2'), DCESS: bus('DC_ESS'), DCBAT: bus('DC_BAT') },
      c: { g1: c('9XU1'), g2: c('9XU2'), apu: c('3XS'), ext: c('3XG'), bt1: c('11XU1'), bt2: c('11XU2'), b1: c('6PB1'), b2: c('6PB2'), tr1: c('5PU1'), tr2: c('5PU2'), esstr: c('3PE'), dc1bat: c('1PC1'), dc2bat: c('1PC2'), dcess: c('4PC') },
      bat1: src('BAT_1'), bat2: src('BAT_2'), tr1: src('TR_1'), tr2: src('TR_2'), tr3: src('TR_3'), gen1: src('ENG_GEN_1'), gen2: src('ENG_GEN_2'), apu: src('APU_GEN_1'), ext: src('EXT_PWR'),
      apuAvail: g('OVHD_APU_MASTER_SW_PB_IS_ON') > 0.5, extAvail: g('EXT_PWR_AVAIL:1') > 0.5, galley: g('ELEC_GALLEY_IS_SHED') > 0.5,
      idg1: g('ELEC_ENG_GEN_1_IDG_OIL_OUTLET_TEMPERATURE'), idg2: g('ELEC_ENG_GEN_2_IDG_OIL_OUTLET_TEMPERATURE'),
    };
  });
  const n = (x: number) => (Number.isFinite(x) ? Math.abs(x).toFixed(0) : 'XX');
  const v = (x: number, ok = true) => [n(x), 'V', ok && Number.isFinite(x) ? 'e-green' : 'e-amber'] as [string, string, string];
  const a = (x: number) => [n(x), 'A', Number.isFinite(x) ? 'e-green' : 'e-amber'] as [string, string, string];
  const hz = (x: number) => [n(x), 'HZ', 'e-green'] as [string, string, string];
  const load = (x: number) => [n(x), '%', 'e-green'] as [string, string, string];
  const B = s.buses;
  return (
    <g>
      <text x="384" y="34" textAnchor="middle" className="e-white e-ul title">ELEC</text>
      <SrcBox x={40} y={50} title="BAT 1" rows={[v(s.bat1.v, s.bat1.vOk), a(s.bat1.a)]} on={s.c.b1} />
      <SrcBox x={610} y={50} title="BAT 2" rows={[v(s.bat2.v, s.bat2.vOk), a(s.bat2.a)]} on={s.c.b2} />
      <Bus x={300} y={70} w={168} label="DC BAT" on={B.DCBAT} />
      <Flow d="M158 85 H300" on={s.c.b1} /><Flow d="M468 85 H610" on={s.c.b2} />
      <Bus x={30} y={170} w={160} label="DC 1" on={B.DC1} />
      <Bus x={304} y={170} w={160} label="DC ESS" on={B.DCESS} />
      <Bus x={578} y={170} w={160} label="DC 2" on={B.DC2} />
      <Flow d="M110 170 V120 H330 V100" on={s.c.dc1bat} /><Flow d="M658 170 V120 H438 V100" on={s.c.dc2bat} /><Flow d="M384 170 V100" on={s.c.dcess} />
      <SrcBox x={51} y={240} title="TR 1" rows={[v(s.tr1.v, s.tr1.vOk), a(s.tr1.a)]} on={s.c.tr1} />
      <SrcBox x={325} y={240} title="ESS TR" rows={[v(s.tr3.v, s.tr3.vOk), a(s.tr3.a)]} on={s.c.esstr} />
      <SrcBox x={599} y={240} title="TR 2" rows={[v(s.tr2.v, s.tr2.vOk), a(s.tr2.a)]} on={s.c.tr2} />
      <Flow d="M110 240 V200" on={s.c.tr1} /><Flow d="M384 240 V200" on={s.c.esstr} /><Flow d="M658 240 V200" on={s.c.tr2} />
      <Bus x={30} y={360} w={160} label="AC 1" on={B.AC1} />
      <Bus x={304} y={360} w={160} label="AC ESS" on={B.ACESS} />
      <Bus x={578} y={360} w={160} label="AC 2" on={B.AC2} />
      <Flow d="M110 360 V322" on={s.c.tr1 && B.AC1} /><Flow d="M658 360 V322" on={s.c.tr2 && B.AC2} />
      <Flow d="M190 375 H304" on={B.ACESS && B.AC1} />
      <Flow d="M110 390 V430 H658 V390" on={s.c.bt1 && s.c.bt2} />
      <SrcBox x={20} y={450} title="GEN 1" rows={[load(s.gen1.l), v(s.gen1.v, s.gen1.vOk), hz(s.gen1.f)]} on={s.c.g1} />
      {s.apuAvail ? <SrcBox x={210} y={450} title="APU GEN" rows={[load(s.apu.l), v(s.apu.v, s.apu.vOk), hz(s.apu.f)]} on={s.c.apu} /> : <text x="269" y="480" className="e-white" textAnchor="middle">APU GEN</text>}
      {s.extAvail ? <SrcBox x={440} y={450} title="EXT PWR" rows={[v(s.ext.v, s.ext.vOk), hz(s.ext.f)]} on={s.c.ext} /> : null}
      <SrcBox x={630} y={450} title="GEN 2" rows={[load(s.gen2.l), v(s.gen2.v, s.gen2.vOk), hz(s.gen2.f)]} on={s.c.g2} />
      <Flow d="M79 450 V390" on={s.c.g1} /><Flow d="M689 450 V390" on={s.c.g2} /><Flow d="M269 450 V430" on={s.c.apu} /><Flow d="M499 450 V430" on={s.c.ext} />
      <text x="40" y="600" className="e-white sm">IDG 1</text><text x="110" y="600" className="e-green sm">{s.idg1.toFixed(0)}</text><text x="150" y="600" className="e-cyan sm">°C</text>
      <text x="640" y="600" className="e-white sm">IDG 2</text><text x="710" y="600" className="e-green sm">{s.idg2.toFixed(0)}</text>
      {s.galley && <text x="384" y="600" textAnchor="middle" className="e-white">GALLEY SHED</text>}
    </g>
  );
}

function ApuPage() {
  const s = useSim(() => ({
    n: dec('APU_N'), egt: dec('APU_EGT'), master: io.get('OVHD_APU_MASTER_SW_PB_IS_ON') > 0.5, avail: io.get('OVHD_APU_START_PB_IS_AVAILABLE') > 0.5,
    flap: io.get('APU_FLAP_OPEN_PERCENTAGE'), bleed: io.get('APU_BLEED_AIR_PRESSURE'), bleedOpen: io.get('APU_BLEED_AIR_VALVE_OPEN') > 0.5,
    lowFuel: arinc(io.get('APU_LOW_FUEL_PRESSURE_FAULT')).ssm === 3 && arinc(io.get('APU_LOW_FUEL_PRESSURE_FAULT')).value > 0.5,
    gen: { v: io.get('ELEC_APU_GEN_1_POTENTIAL'), f: io.get('ELEC_APU_GEN_1_FREQUENCY'), l: io.get('ELEC_APU_GEN_1_LOAD') },
  }));
  const arc = (value: number | null, max: number, cx: number, cy: number, label: string, unit: string, warn: number) => {
    const frac = value === null ? 0 : Math.max(0, Math.min(1, value / max));
    const a0 = Math.PI * 1.2, a1 = a0 - frac * Math.PI * 1.4;
    const p = (ang: number, r: number) => `${cx + r * Math.cos(ang)} ${cy - r * Math.sin(ang)}`;
    return (
      <g>
        <path d={`M${p(a0, 70)} A70 70 0 1 1 ${p(Math.PI * -0.2, 70)}`} className="gauge-arc" />
        {value !== null && <line x1={cx} y1={cy} x2={p(a1, 66).split(' ')[0]} y2={p(a1, 66).split(' ')[1]} className={value > warn ? 'needle-red' : 'needle'} />}
        <text x={cx} y={cy + 52} textAnchor="middle" className="e-white">{label}</text>
        <text x={cx + 45} y={cy + 20} textAnchor="end" className={value === null ? 'e-amber big' : 'e-green big'}>{fmt(value)}</text>
        <text x={cx + 50} y={cy + 20} className="e-cyan sm">{unit}</text>
      </g>
    );
  };
  return (
    <g>
      <text x="384" y="34" textAnchor="middle" className="e-white e-ul title">APU</text>
      {s.avail && <text x="384" y="80" textAnchor="middle" className="e-green big">AVAIL</text>}
      <g transform="translate(60,60)"><SrcBox x={0} y={0} title="APU GEN" rows={[[s.gen.l.toFixed(0), '%', 'e-green'], [s.gen.v.toFixed(0), 'V', 'e-green'], [s.gen.f.toFixed(0), 'HZ', 'e-green']]} on={s.avail} /></g>
      <g transform="translate(560,60)"><rect width="140" height="70" className="srcbox" /><text x="70" y="24" textAnchor="middle" className="e-white">BLEED</text><text x="80" y="54" textAnchor="end" className="e-green">{s.master ? s.bleed.toFixed(0) : 'XX'}</text><text x="86" y="54" className="e-cyan sm">PSI</text></g>
      {s.bleedOpen && <path d="M630 130 V170" className="flow" />}
      {arc(s.n, 110, 200, 330, 'N', '%', 107)}
      {arc(s.egt, 1100, 200, 520, 'EGT', '°C', 900)}
      {s.flap >= 100 && <text x="560" y="420" className="e-green">FLAP OPEN</text>}
      {s.lowFuel && <text x="560" y="460" className="e-amber">LOW FUEL PRESS</text>}
    </g>
  );
}

function DoorPage() {
  // Door states: FBW cargo door actuators (FWD/AFT_DOOR_CARGO_LOCKED) and the passenger/catering doors
  // (INTERACTIVE POINT OPEN:0/3, set by the instructor ground services). Layout simplified.
  const d = useSim(() => ({
    cabinL: io.get('INTERACTIVE POINT OPEN:0') > 0.5, catering: io.get('INTERACTIVE POINT OPEN:3') > 0.5,
    fwdCargo: io.get('FWD_DOOR_CARGO_LOCKED') < 0.5, aftCargo: io.get('AFT_DOOR_CARGO_LOCKED') < 0.5,
  }));
  const doors: { x: number; y: number; open: boolean; label: string; side: 'L' | 'R' }[] = [
    { x: 316, y: 150, open: d.cabinL, label: 'CABIN', side: 'L' }, { x: 432, y: 260, open: d.fwdCargo, label: 'CARGO', side: 'R' },
    { x: 432, y: 470, open: d.aftCargo, label: 'CARGO', side: 'R' }, { x: 432, y: 560, open: d.catering, label: 'CABIN', side: 'R' },
  ];
  return (
    <g data-doors={doors.map((x) => +x.open).join('')}>
      <text x="384" y="34" textAnchor="middle" className="e-white e-ul title">DOOR/OXY</text>
      <path d="M384 70 C340 90 330 140 330 180 V560 C330 600 360 620 384 640 C408 620 438 600 438 560 V180 C438 140 428 90 384 70 Z" className="fuselage" />
      {doors.map((x, i) => (
        <g key={i}>
          <rect x={x.x} y={x.y} width="20" height="30" className={x.open ? 'door-open' : 'door-closed'} />
          {x.open && <text x={x.side === 'L' ? x.x - 12 : x.x + 32} y={x.y + 22} textAnchor={x.side === 'L' ? 'end' : 'start'} className="e-amber">{x.label} ———</text>}
        </g>
      ))}
      <text x="560" y="110" className="e-white sm">CKPT OXY</text><text x="560" y="140" className="e-green">1850 <tspan className="e-cyan sm">PSI</tspan></text>
      <text x="120" y="684" className="e-white sm">Oxygen pressure is a fixed trainer value (no FBW oxygen model).</text>
    </g>
  );
}

function StatusPage() {
  const out = useFwc();
  const st = out?.status;
  const empty = !st || (st.inop.length === 0 && st.limitations.length === 0 && st.appr.length === 0 && st.info.length === 0 && st.cancelled.length === 0 && (out?.cleared.length ?? 0) === 0 && (out?.secondary.length ?? 0) === 0);
  const left = st ? [...st.limitations.map((t) => ({ t, c: 'e-cyan' })), ...(st.appr.length ? [{ t: 'APPR PROC:', c: 'e-white e-ul' }, ...st.appr.map((t) => ({ t, c: 'e-cyan' }))] : []), ...(st.info.length ? [{ t: 'INFO:', c: 'e-white e-ul' }, ...st.info.map((t) => ({ t, c: 'e-green' }))] : [])] : [];
  return (
    <g>
      <text x="384" y="34" textAnchor="middle" className="e-white e-ul title">STATUS</text>
      {empty && <text x="384" y="200" textAnchor="middle" className="e-green big">NORMAL</text>}
      {!empty && st && <>
        {left.map((l, i) => <text key={`${l.t}${i}`} x="30" y={90 + i * 30} className={l.c}>{l.t}</text>)}
        <text x="560" y="90" className="e-white e-ul">INOP SYS</text>
        {st.inop.map((l, i) => <text key={l} x="560" y={125 + i * 30} className="e-amber">{l}</text>)}
        {(out?.secondary.length ?? 0) > 0 && out!.secondary.map((l, i) => <text key={l} x="560" y={125 + (st.inop.length + 1 + i) * 30} className="e-amber">{l}</text>)}
        {(out?.cleared.length ?? 0) > 0 && <><text x="30" y="420" className="e-white e-ul">CLEARED</text>{out!.cleared.map((d, i) => <text key={d.key} x="30" y={455 + i * 28} className="e-amber sm">{d.key}</text>)}</>}
        {st.cancelled.length > 0 && <><text x="30" y="600" className="e-white e-ul">CANCELLED CAUTION</text>{st.cancelled.map((k, i) => <text key={k} x="30" y={632 + i * 26} className="e-white sm">{k}</text>)}</>}
      </>}
    </g>
  );
}

function PendingPage({ page }: { page: SdPage }) {
  return <g><text x="384" y="34" textAnchor="middle" className="e-white e-ul title">{page === 'FCTL' ? 'F/CTL' : page}</text><text x="384" y="300" textAnchor="middle" className="e-dim">This SD page (CRZ) is built in Phase 7.</text></g>;
}

export function Sd() {
  const { page } = useEcam();
  const s = useSim(() => ({ powered: io.get('ELEC_AC_2_BUS_IS_POWERED') > 0.5, sat: io.get('AMBIENT TEMPERATURE') }));
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return (
    <figure className="du" aria-label="System display">
      <svg viewBox="0 0 768 768" className={`du-screen ${s.powered ? '' : 'du-off'}`} role="img" aria-label={s.powered ? `SD ${page} page` : 'SD not powered'}>
        <rect width="768" height="768" fill="#000" />
        {s.powered && <>
          {page === 'ELEC' ? <ElecPage /> : page === 'APU' ? <ApuPage /> : page === 'DOOR' ? <DoorPage /> : page === 'STS' ? <StatusPage /> : page === 'ENG' ? <EngPage /> : page === 'BLEED' ? <BleedPage /> : page === 'HYD' ? <HydPage /> : page === 'FUEL' ? <FuelPage /> : page === 'COND' ? <CondPage /> : page === 'PRESS' ? <PressPage /> : page === 'WHEEL' ? <WheelPage /> : page === 'FCTL' ? <FctlPage /> : page === 'CRZ' ? <CruisePage /> : <PendingPage page={page} />}
          <line x1="0" y1="700" x2="768" y2="700" className="sep" />
          <text x="20" y="730" className="e-white sm">TAT</text><text x="110" y="730" className="e-green sm" textAnchor="end">{s.sat >= 0 ? '+' : ''}{s.sat.toFixed(0)}</text><text x="116" y="730" className="e-cyan sm">°C</text>
          <text x="20" y="756" className="e-white sm">SAT</text><text x="110" y="756" className="e-green sm" textAnchor="end">{s.sat >= 0 ? '+' : ''}{s.sat.toFixed(0)}</text><text x="116" y="756" className="e-cyan sm">°C</text>
          <text x="384" y="745" className="e-green" textAnchor="middle">{String(now.getUTCHours()).padStart(2, '0')} H {String(now.getUTCMinutes()).padStart(2, '0')}</text>
          <text x="560" y="745" className="e-white sm">GW</text><text x="700" y="745" className="e-amber sm" textAnchor="end">XX</text><text x="706" y="745" className="e-cyan sm">KG</text>
        </>}
      </svg>
      <figcaption>SD · AC 2</figcaption>
    </figure>
  );
}

// ----------------------------------------------------------------- ECAM control panel
const KEYS: { k: SdPage | 'ALL'; label: string }[] = [
  { k: 'ENG', label: 'ENG' }, { k: 'BLEED', label: 'BLEED' }, { k: 'PRESS', label: 'PRESS' }, { k: 'ELEC', label: 'ELEC' }, { k: 'HYD', label: 'HYD' }, { k: 'FUEL', label: 'FUEL' },
  { k: 'APU', label: 'APU' }, { k: 'COND', label: 'COND' }, { k: 'DOOR', label: 'DOOR' }, { k: 'WHEEL', label: 'WHEEL' }, { k: 'FCTL', label: 'F/CTL' }, { k: 'ALL', label: 'ALL' },
];
const ALL_ORDER: SdPage[] = ['ENG', 'BLEED', 'PRESS', 'ELEC', 'HYD', 'FUEL', 'APU', 'COND', 'DOOR', 'WHEEL', 'FCTL', 'CRZ'];

export function Ecp() {
  const e = useEcam();
  const [note, setNote] = useState<string | null>(null);
  const say = (t: string) => { setNote(t); window.setTimeout(() => setNote(null), 2500); };
  const press = (k: SdPage | 'ALL') => {
    click('pb');
    e.setStatus(false);
    if (k === 'ALL') {
      const i = ALL_ORDER.indexOf(e.sd.manual ?? 'CRZ');
      e.sd.manual = ALL_ORDER[(i + 1) % ALL_ORDER.length];
    } else e.sd.press(k);
    e.refresh();
  };
  const lit = (k: string) => !e.status && e.sd.manual === k;
  const clrLit = !!e.out?.clrAvailable || e.status;
  const clr = () => { click('pb'); if (e.status) { e.setStatus(false); return; } e.fwc.clr(); };
  return (
    <div className="ecp" aria-label="ECAM control panel">
      <div className="ecp-row">
        <button className="ecp-key" onClick={() => { click('pb'); fws.toConfigPressed(); }}>T.O<br />CONFIG</button>
        <button className="ecp-key" onClick={() => { click('pb'); if (!e.out?.shown.length) say('EMER CANC: no aural or caution active.'); e.fwc.emerCanc(); }}>EMER<br />CANC</button>
        <button className={`ecp-key ecp-clr ${clrLit ? 'lit-clr' : ''}`} aria-label={clrLit ? 'CLR (lit)' : 'CLR (not lit: nothing to clear)'} onClick={clr}>CLR</button>
      </div>
      <div className="ecp-grid">
        {KEYS.map((k) => <button key={k.k} className={`ecp-key ${lit(k.k) ? 'lit' : ''}`} aria-pressed={lit(k.k)} onClick={() => press(k.k)}>{k.label}</button>)}
      </div>
      <div className="ecp-row">
        <button className={`ecp-key ${e.status ? 'lit' : ''}`} aria-pressed={e.status} onClick={() => { click('pb'); e.setStatus(!e.status); }}>STS</button>
        <button className="ecp-key" onClick={() => { click('pb'); if (!e.out?.cleared.length) say('RCL: no cleared alerts to recall (NORMAL).'); e.fwc.rcl(); }}>RCL</button>
        <button className={`ecp-key ecp-clr ${clrLit ? 'lit-clr' : ''}`} aria-label={clrLit ? 'CLR (lit)' : 'CLR (not lit: nothing to clear)'} onClick={clr}>CLR</button>
      </div>
      {note && <div className="ecp-note" role="status">{note}</div>}
      <div className="ecp-mode">SD: {e.manual ? 'manual selection (press the lit key to return to automatic)' : 'automatic (flight phase)'}</div>
    </div>
  );
}

export function EcamView({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`ecam ${compact ? 'compact' : ''}`}>
      <WarningPanel />
      <Ewd />
      <Sd />
      <Ecp />
    </div>
  );
}

/** Glareshield warning lights (both sides behave the same). */
export function WarningPanel() {
  const e = useEcam();
  const w = !!e.out?.masterWarning, c = !!e.out?.masterCaution;
  return (
    <div className="warnpanel" aria-label="Glareshield warning panel">
      <button className={`mw ${w ? 'on' : ''}`} aria-label={`MASTER WARN${w ? ' (lit)' : ''}`} onClick={() => { click('pb'); e.fwc.masterWarnPressed(); }}>MASTER<br />WARN</button>
      <button className={`mc ${c ? 'on' : ''}`} aria-label={`MASTER CAUT${c ? ' (lit)' : ''}`} onClick={() => { click('pb'); e.fwc.masterCautPressed(); }}>MASTER<br />CAUT</button>
    </div>
  );
}
