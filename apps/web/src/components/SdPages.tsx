// SPDX-License-Identifier: GPL-3.0-only
// SD pages added in Phase 3. Original drawings laid out after the real pages;
// every value is a FlyByWire system variable (or the trainer FADEC port for ENG).
import { arinc } from '../../../../packages/ecam/src';
import { io, useSim } from '../sim';

/** Plain value, or decoded ARINC 429 word (null when not normal operation). */
export function val(name: string): number | null {
  const raw = io.get(name);
  if (!Number.isFinite(raw)) return null;
  if (Math.abs(raw) >= 2 ** 32) { const a = arinc(raw); return a.ssm === 3 ? a.value : null; }
  return raw;
}
const f0 = (v: number | null, d = 0) => (v === null ? 'XX' : v.toFixed(d));
const on = (n: string) => io.get(n) > 0.5;

function Title({ t }: { t: string }) { return <text x="384" y="34" textAnchor="middle" className="e-white e-ul title">{t}</text>; }

/** Valve symbol: circle with a bar, in line (open) or across (closed). Amber when abnormal. */
function Valve({ x, y, open, vertical = true, amber = false }: { x: number; y: number; open: boolean; vertical?: boolean; amber?: boolean }) {
  const cls = amber ? 'valve-amber' : 'valve';
  const inLine = vertical ? open : !open;
  return <g><circle cx={x} cy={y} r="16" className={cls} />{inLine ? <line x1={x} y1={y - 16} x2={x} y2={y + 16} className={cls} /> : <line x1={x - 16} y1={y} x2={x + 16} y2={y} className={cls} />}</g>;
}
function Num({ x, y, v, unit, cls = 'e-green' }: { x: number; y: number; v: string; unit?: string; cls?: string }) {
  return <g><text x={x} y={y} textAnchor="end" className={v === 'XX' ? 'e-amber' : cls}>{v}</text>{unit && <text x={x + 6} y={y} className="e-cyan sm">{unit}</text>}</g>;
}

// ---------------------------------------------------------------- ENG
export function EngPage() {
  const s = useSim(() => [1, 2].map((n) => ({
    state: io.get(`ENGINE_STATE:${n}`), n2: io.get(`ENGINE_N2:${n}`), oilT: io.get(`ENGINE_OIL_TEMPERATURE:${n}`),
    valve: on(`PNEU_ENG_${n}_STARTER_VALVE_OPEN`), duct: io.get(`PNEU_ENG_${n}_STARTER_CONTAINER_PRESSURE`),
    used: io.get(`ENGINE_FUEL_USED:${n}`), starting: [2, 3].includes(io.get(`ENGINE_STATE:${n}`)), ign: io.get('TURB ENG IGNITION SWITCH EX1:1') === 2,
  })));
  return (
    <g>
      <Title t="ENG" />
      {['F.USED', 'OIL', 'TEMP', 'START', 'IGN'].map((l, i) => <text key={l} x="384" y={110 + i * 110} textAnchor="middle" className="e-white">{l}</text>)}
      {s.map((e, i) => {
        const x = i ? 560 : 210;
        const oilP = e.n2 > 10 ? Math.min(90, 15 + e.n2 * 1.0) : 0; // UNVERIFIED stand-in (FBW updateOil is disabled)
        return (
          <g key={i}>
            <Num x={x + 30} y={140} v={f0(e.used)} unit="KG" />
            <Num x={x + 30} y={250} v={f0(oilP)} unit="PSI" cls={oilP < 13 && e.state === 1 ? 'e-red' : 'e-green'} />
            <Num x={x + 30} y={360} v={f0(e.oilT)} unit="°C" />
            {(e.starting || e.valve) && <Valve x={x} y={460} open={e.valve} />}
            {(e.starting || e.valve) && <Num x={x + 30} y={510} v={f0(e.duct)} unit="PSI" />}
            {e.starting && e.ign && e.n2 > 16 && <text x={x} y={580} textAnchor="middle" className="e-green">{i ? 'B' : 'A'}</text>}
          </g>
        );
      })}
      <text x="384" y="680" textAnchor="middle" className="e-dim">Oil pressure: trainer stand-in (FBW oil model disabled)</text>
    </g>
  );
}

// ---------------------------------------------------------------- BLEED
export function BleedPage() {
  const s = useSim(() => ({
    eng: [1, 2].map((n) => ({ pr: on(`PNEU_ENG_${n}_PR_VALVE_OPEN`), hp: on(`PNEU_ENG_${n}_HP_VALVE_OPEN`), ip: on(`PNEU_ENG_${n}_IP_VALVE_OPEN`), press: io.get(`PNEU_ENG_${n}_REGULATED_TRANSDUCER_PRESSURE`), temp: io.get(`PNEU_ENG_${n}_TRANSFER_TEMPERATURE`), pack: on(`COND_PACK_FLOW_VALVE_${n}_IS_OPEN`), packOut: io.get(`COND_PACK_${n}_OUTLET_TEMPERATURE`), flow: io.get(`COND_PACK_FLOW_${n}`), running: io.get(`ENGINE_STATE:${n}`) === 1 })),
    xbleed: on('PNEU_XBLEED_VALVE_FULLY_OPEN'), xbleedClosed: on('PNEU_XBLEED_VALVE_FULLY_CLOSED'),
    apuValve: on('APU_BLEED_AIR_VALVE_OPEN'), apuMaster: on('OVHD_APU_MASTER_SW_PB_IS_ON'), ram: on('AIRCOND_RAMAIR_TOGGLE'),
  }));
  return (
    <g>
      <Title t="BLEED" />
      <path d="M120 300 H648" className={s.xbleed ? 'flow' : 'line-white'} />
      <Valve x={384} y={300} open={s.xbleed} vertical={false} amber={!s.xbleed && !s.xbleedClosed} />
      <text x="384" y="270" textAnchor="middle" className="e-white sm">X BLEED</text>
      {s.apuMaster && <><Valve x={300} y={380} open={s.apuValve} /><text x="300" y="440" textAnchor="middle" className="e-white">APU</text><path d="M300 364 V300" className={s.apuValve ? 'flow' : 'line-white'} /></>}
      {s.eng.map((e, i) => {
        const x = i ? 648 : 120;
        return (
          <g key={i}>
            <path d={`M${x} 140 V560`} className="line-white" />
            <Valve x={x} y={140} open={e.pack} />
            <text x={x} y={110} textAnchor="middle" className="e-white sm">PACK {i + 1}</text>
            <Num x={x + 70} y={100} v={f0(e.packOut)} unit="°C" />
            <Num x={x + 70} y={190} v={f0(e.flow, 2)} />
            <Num x={x + 40} y={360} v={f0(e.press)} unit="PSI" />
            <Num x={x + 40} y={395} v={f0(e.temp)} unit="°C" />
            <Valve x={x} y={460} open={e.pr} />
            <Valve x={x + (i ? -70 : 70)} y={540} open={e.hp} vertical={false} />
            <text x={x + (i ? -70 : 70)} y={585} textAnchor="middle" className="e-white sm">HP</text>
            <text x={x} y={620} textAnchor="middle" className={e.running ? 'e-white' : 'e-amber'}>{i + 1}</text>
            <text x={x} y={600} textAnchor="middle" className="e-white sm">IP</text>
          </g>
        );
      })}
      <text x="384" y="560" textAnchor="middle" className="e-white sm">RAM AIR</text>
      <Valve x={384} y={600} open={s.ram} vertical={false} />
    </g>
  );
}

// ---------------------------------------------------------------- HYD
export function HydPage() {
  const sys = useSim(() => (['GREEN', 'BLUE', 'YELLOW'] as const).map((c) => ({
    c, p: io.get(`HYD_${c}_SYSTEM_1_SECTION_PRESSURE`), level: io.get(`HYD_${c}_RESERVOIR_LEVEL`), low: on(`HYD_${c}_RESERVOIR_LEVEL_IS_LOW`), ovht: on(`HYD_${c}_RESERVOIR_OVHT`),
    fire: c === 'BLUE' ? true : on(`HYD_${c}_PUMP_1_FIRE_VALVE_OPENED`),
    pump: c === 'BLUE' ? on('HYD_BLUE_EPUMP_ACTIVE') && !on('HYD_BLUE_EPUMP_LOW_PRESS') : !on(`HYD_${c}_EDPUMP_LOW_PRESS`),
  })));
  const ptu = useSim(() => ({ on: on('HYD_PTU_ON_ECAM_MEMO'), valve: on('HYD_PTU_VALVE_OPENED'), yE: on('HYD_YELLOW_EPUMP_ACTIVE'), rat: io.get('RAT_STOW_POSITION') }));
  return (
    <g>
      <Title t="HYD" />
      {sys.map((s, i) => {
        const x = 150 + i * 234;
        const ok = s.p > 1450;
        return (
          <g key={s.c}>
            <text x={x} y={90} textAnchor="middle" className={ok ? 'e-white big' : 'e-amber big'}>{s.c}</text>
            <Num x={x + 34} y={130} v={f0(s.p)} cls={ok ? 'e-green' : 'e-amber'} />
            <path d={`M${x} 150 V560`} className={ok ? 'flow' : 'line-amber'} />
            <rect x={x - 24} y={300} width="48" height="40" className={s.pump ? 'srcbox-green' : 'srcbox-amber'} />
            <text x={x} y={327} textAnchor="middle" className={s.pump ? 'e-green sm' : 'e-amber sm'}>{s.c === 'BLUE' ? 'ELEC' : s.pump ? '|' : 'LO'}</text>
            {s.c !== 'BLUE' && <Valve x={x} y={420} open={s.fire} amber={!s.fire} />}
            <rect x={x - 10} y={480} width="20" height="80" className="line-white" fill="none" />
            <rect x={x - 10} y={560 - Math.min(80, s.level * 4)} width="20" height={Math.min(80, s.level * 4)} className={s.low ? 'fill-amber' : 'fill-green'} />
            {s.ovht && <text x={x} y={600} textAnchor="middle" className="e-amber sm">OVHT</text>}
            <text x={x} y={630} textAnchor="middle" className="e-white">{s.c === 'BLUE' ? '' : s.c === 'GREEN' ? '1' : '2'}</text>
          </g>
        );
      })}
      <text x="267" y="220" textAnchor="middle" className={ptu.on ? 'e-green' : 'e-white'}>PTU</text>
      <path d="M150 230 H618" className={ptu.on ? 'flow' : 'line-dash'} />
      {ptu.yE && <text x="618" y="260" className="e-green sm">ELEC</text>}
      <text x="384" y="200" textAnchor="middle" className={ptu.rat > 0.1 ? 'e-green sm' : 'e-white sm'}>RAT</text>
    </g>
  );
}

// ---------------------------------------------------------------- FUEL
export function FuelPage() {
  const k = 6.7 * 0.45359237; // kg per US gallon (FBW/MSFS default fuel density)
  const s = useSim(() => ({
    lo: io.get('FUEL TANK LEFT AUX QUANTITY') * k, li: io.get('FUEL TANK LEFT MAIN QUANTITY') * k, c: io.get('FUEL TANK CENTER QUANTITY') * k,
    ri: io.get('FUEL TANK RIGHT MAIN QUANTITY') * k, ro: io.get('FUEL TANK RIGHT AUX QUANTITY') * k,
    pumps: [2, 5, 3, 6].map((n) => on(`FUELSYSTEM PUMP ACTIVE:${n}`)), xfeed: on('FUELSYSTEM VALVE OPEN:3'),
    lp: [1, 2].map((n) => on(`FUELSYSTEM VALVE OPEN:${n}`)), used: [1, 2].map((n) => io.get(`ENGINE_FUEL_USED:${n}`)), apu: on('OVHD_APU_MASTER_SW_PB_IS_ON'),
    ff: io.get('ENGINE_FF:1') + io.get('ENGINE_FF:2'),
  }));
  const tank = (x: number, w: number, kg: number, label: string) => (
    <g><rect x={x} y={420} width={w} height="110" className="line-white" fill="none" /><Num x={x + w - 14} y={480} v={(Math.round(kg / 10) * 10).toFixed(0)} /><text x={x + w / 2} y={515} textAnchor="middle" className="e-dim">{label}</text></g>
  );
  const fob = s.lo + s.li + s.c + s.ri + s.ro;
  return (
    <g>
      <Title t="FUEL" />
      <text x="384" y="80" textAnchor="middle" className="e-white">F.USED 1+2</text>
      <Num x={420} y={112} v={f0(s.used[0] + s.used[1])} unit="KG" />
      <text x="384" y="150" textAnchor="middle" className="e-white sm">FF {f0(s.ff)} KG/H</text>
      {[0, 1].map((i) => <g key={i}><text x={i ? 600 : 168} y={110} textAnchor="middle" className="e-white big">{i + 1}</text><Valve x={i ? 600 : 168} y={220} open={s.lp[i]} /><path d={`M${i ? 600 : 168} 236 V380`} className={s.lp[i] ? 'flow' : 'line-white'} /></g>)}
      <path d="M168 300 H600" className={s.xfeed ? 'flow' : 'line-white'} /><Valve x={384} y={300} open={s.xfeed} vertical={false} />
      {s.apu && <text x="270" y="345" className="e-green sm">APU</text>}
      {tank(20, 90, s.lo, 'L OUTER')}{tank(110, 190, s.li, 'L INNER')}{tank(300, 168, s.c, 'CTR')}{tank(468, 190, s.ri, 'R INNER')}{tank(658, 90, s.ro, 'R OUTER')}
      {s.pumps.map((p, i) => <rect key={i} x={[150, 230, 498, 578][i]} y={380} width="40" height="30" className={p ? 'srcbox-green' : 'srcbox-amber'} />)}
      <text x="384" y="600" textAnchor="middle" className="e-white">FOB</text><Num x={460} y={640} v={(Math.round(fob / 10) * 10).toFixed(0)} unit="KG" />
    </g>
  );
}

// ---------------------------------------------------------------- COND
export function CondPage() {
  const s = useSim(() => ({
    zones: (['CKPT', 'FWD', 'AFT'] as const).map((z) => ({ z, t: io.get(`COND_${z}_TEMP`), duct: io.get(`COND_${z}_DUCT_TEMP`), trim: io.get(`COND_${z}_TRIM_AIR_VALVE_POSITION`) })),
    hot: on('OVHD_COND_HOT_AIR_PB_IS_ON'), fans: on('OVHD_VENT_CAB_FANS_PB_IS_ON'),
  }));
  return (
    <g>
      <Title t="COND" />
      <text x="680" y="60" className={s.fans ? 'e-white sm' : 'e-amber sm'}>{s.fans ? '' : 'FAN'}</text>
      <path d="M120 120 C120 80 200 70 260 70 H700 V380 H120 Z" className="fuselage" />
      {s.zones.map((z, i) => {
        const x = 200 + i * 200;
        return (
          <g key={z.z}>
            <text x={x} y={120} textAnchor="middle" className="e-white">{z.z === 'CKPT' ? 'CKPT' : z.z}</text>
            <Num x={x + 20} y={170} v={f0(z.t)} unit="°C" />
            <Num x={x + 20} y={300} v={f0(z.duct)} unit="°C" />
            <line x1={x - 20} y1={340} x2={x - 20 + z.trim * 0.4} y2={325} className="needle" />
          </g>
        );
      })}
      <text x="160" y="460" className="e-white">HOT AIR</text><Valve x={330} y={452} open={s.hot} vertical={false} />
    </g>
  );
}

// ---------------------------------------------------------------- PRESS
export function PressPage() {
  const s = useSim(() => {
    const cpc1 = val('PRESS_CPC_1_CABIN_ALTITUDE');
    const sys = cpc1 !== null ? 1 : 2;
    return {
      alt: val(`PRESS_CPC_${sys}_CABIN_ALTITUDE`), vs: val(`PRESS_CPC_${sys}_CABIN_VS`), dp: val(`PRESS_CPC_${sys}_CABIN_DELTA_PRESSURE`),
      ofv: val(`PRESS_CPC_${sys}_OUTFLOW_VALVE_OPEN_PERCENTAGE`), ldg: val(`PRESS_CPC_${sys}_LANDING_ELEVATION`), sys,
      man: io.get('OVHD_PRESS_MODE_SEL_PB_IS_AUTO') < 0.5, safety: io.get('PRESS_SAFETY_VALVE_OPEN_PERCENTAGE'),
      packs: [1, 2].map((n) => on(`COND_PACK_FLOW_VALVE_${n}_IS_OPEN`)),
    };
  });
  return (
    <g>
      <Title t="CAB PRESS" />
      <text x="420" y="80" className="e-white sm">LDG ELEV</text><Num x={640} y={80} v={f0(s.ldg)} unit="FT" />
      <text x="90" y="160" textAnchor="middle" className="e-white">ΔP</text><Num x={130} y={220} v={f0(s.dp, 1)} unit="PSI" />
      <text x="330" y="160" textAnchor="middle" className="e-white">V/S</text><Num x={370} y={220} v={f0(s.vs)} unit="FT/MIN" />
      <text x="600" y="160" textAnchor="middle" className="e-white">CAB ALT</text><Num x={640} y={220} v={f0(s.alt)} unit="FT" />
      <text x="384" y="300" textAnchor="middle" className="e-green">{s.man ? 'MAN' : `SYS ${s.sys}`}</text>
      <text x="200" y="400" className="e-white">OUTFLOW</text><Num x={420} y={400} v={f0(s.ofv)} unit="%" />
      <text x="200" y="450" className="e-white">SAFETY</text><text x="420" y="450" textAnchor="end" className={s.safety > 0 ? 'e-amber' : 'e-green'}>{s.safety > 0 ? 'OPEN' : 'CLOSED'}</text>
      {s.packs.map((p, i) => <text key={i} x={i ? 600 : 120} y={600} className={p ? 'e-green' : 'e-amber'}>PACK {i + 1}</text>)}
    </g>
  );
}

// ---------------------------------------------------------------- WHEEL
export function WheelPage() {
  const s = useSim(() => ({
    gear: (['LEFT', 'NOSE', 'RIGHT'] as const).map((g) => ({ down: on(`LGCIU_1_${g}_GEAR_DOWNLOCKED`), unlk: on(`LGCIU_1_${g}_GEAR_UNLOCKED`) })),
    // FBW writes the reported brake temperatures as ARINC 429 words (NCD/FW → XX)
    temps: [1, 2, 3, 4].map((n) => { const a = arinc(io.get(`REPORTED_BRAKE_TEMPERATURE_${n}`)); return a.ssm === 3 ? a.value : null; }),
    hot: on('BRAKES_HOT'), park: on('PARK_BRAKE_LEVER_POS'), askid: on('ANTISKID BRAKES ACTIVE'), abrk: io.get('AUTOBRAKES_ARMED_MODE'),
    nw: on('HYD_NW_STRG_DISC_ECAM_MEMO'),
    spl: [1, 2, 3, 4, 5].map((n) => [io.get(`HYD_SPOILER_${n}_LEFT_DEFLECTION`), io.get(`HYD_SPOILER_${n}_RIGHT_DEFLECTION`)]),
  }));
  const gx = [180, 384, 588];
  return (
    <g>
      <Title t="WHEEL" />
      {s.gear.map((g, i) => (
        <g key={i}>
          <rect x={gx[i] - 40} y={200} width="80" height="60" className={g.down ? 'srcbox-green' : g.unlk ? 'srcbox-red' : 'line-white'} fill="none" />
          <text x={gx[i]} y={240} textAnchor="middle" className={g.down ? 'e-green' : g.unlk ? 'e-red' : 'e-white'}>{g.down ? 'DN' : g.unlk ? 'UNLK' : 'UP'}</text>
        </g>
      ))}
      {s.temps.map((t, i) => (
        <g key={i}>
          <text x={[110, 250, 518, 658][i]} y={380} textAnchor="middle" className={t === null ? 'e-amber' : t > 300 ? 'e-amber' : 'e-green'}>{t === null ? 'XX' : (Math.round(t / 5) * 5).toFixed(0)}</text>
          <text x={[110, 250, 518, 658][i]} y={410} textAnchor="middle" className="e-dim">{i + 1}</text>
        </g>
      ))}
      <text x="384" y="380" textAnchor="middle" className="e-cyan sm">°C</text>
      {s.hot && <text x="384" y="440" textAnchor="middle" className="e-amber">HOT</text>}
      {!s.askid && <text x="384" y="480" textAnchor="middle" className="e-amber">ANTI SKID</text>}
      {s.park && <text x="384" y="520" textAnchor="middle" className="e-green">PARK BRK</text>}
      {s.abrk > 0 && <text x="384" y="560" textAnchor="middle" className="e-green">AUTO BRK {['', 'LO', 'MED', 'MAX'][s.abrk]}</text>}
      {s.nw && <text x="384" y="600" textAnchor="middle" className="e-green">N/W STEERING DISC</text>}
      <text x="384" y="130" textAnchor="middle" className="e-white sm">SPLRS</text>
      {s.spl.map(([l, r], i) => <g key={i}><text x={300 - i * 40} y={160} textAnchor="middle" className={l > 5 ? 'e-green' : 'e-white sm'}>{l > 5 ? '▲' : '—'}</text><text x={468 + i * 40} y={160} textAnchor="middle" className={r > 5 ? 'e-green' : 'e-white sm'}>{r > 5 ? '▲' : '—'}</text></g>)}
    </g>
  );
}

// ---------------------------------------------------------------- F/CTL
export function FctlPage() {
  const s = useSim(() => ({
    hyd: (['GREEN', 'BLUE', 'YELLOW'] as const).map((c) => io.get(`HYD_${c}_SYSTEM_1_SECTION_PRESSURE`) > 1450),
    ail: [io.get('HYD_AIL_LEFT_DEFLECTION'), io.get('HYD_AIL_RIGHT_DEFLECTION')],
    elev: [io.get('HYD_ELEV_LEFT_DEFLECTION'), io.get('HYD_ELEV_RIGHT_DEFLECTION')],
    rudTrim: io.get('HYD_RUDDER_TRIM_FEEDBACK_ANGLE'),
    comps: ['ELAC_1_DIGITAL_OP_VALIDATED', 'ELAC_2_DIGITAL_OP_VALIDATED'].map((v) => on(v)).concat([1, 2, 3].map((n) => !on(`SEC_${n}_FAULT_LIGHT_ON`) && on(`SEC_${n}_PUSHBUTTON_PRESSED`))),
    spl: [1, 2, 3, 4, 5].map((n) => [io.get(`HYD_SPOILER_${n}_LEFT_DEFLECTION`), io.get(`HYD_SPOILER_${n}_RIGHT_DEFLECTION`)]),
  }));
  const hydTxt = (i: number) => s.hyd.map((ok, k) => <tspan key={k} className={ok ? 'e-green' : 'e-amber'}>{'GBY'[k]}</tspan>).filter((_, k) => k === i || i < 0);
  return (
    <g>
      <Title t="F/CTL" />
      <text x="384" y="90" textAnchor="middle" className="e-white sm">SPD BRK</text>
      {s.spl.map(([l, r], i) => <g key={i}><text x={330 - i * 40} y={120} textAnchor="middle" className={l > 5 ? 'e-green' : 'e-white sm'}>{l > 5 ? '▲' : '—'}</text><text x={438 + i * 40} y={120} textAnchor="middle" className={r > 5 ? 'e-green' : 'e-white sm'}>{r > 5 ? '▲' : '—'}</text></g>)}
      <text x="120" y="220" textAnchor="middle" className="e-white">L AIL</text><Num x={150} y={260} v={f0(s.ail[0], 1)} unit="°" />
      <text x="648" y="220" textAnchor="middle" className="e-white">R AIL</text><Num x={678} y={260} v={f0(s.ail[1], 1)} unit="°" />
      <text x="384" y="240" textAnchor="middle" className="e-white">ELAC</text>
      {[0, 1].map((i) => <text key={i} x={350 + i * 70} y={275} textAnchor="middle" className={s.comps[i] ? 'e-green' : 'e-amber'}>{i + 1}</text>)}
      <text x="384" y="330" textAnchor="middle" className="e-white">SEC</text>
      {[0, 1, 2].map((i) => <text key={i} x={330 + i * 54} y={365} textAnchor="middle" className={s.comps[2 + i] ? 'e-green' : 'e-amber'}>{i + 1}</text>)}
      <text x="150" y="470" textAnchor="middle" className="e-white">L ELEV</text><Num x={180} y={510} v={f0(s.elev[0], 1)} unit="°" />
      <text x="618" y="470" textAnchor="middle" className="e-white">R ELEV</text><Num x={648} y={510} v={f0(s.elev[1], 1)} unit="°" />
      <text x="384" y="580" textAnchor="middle" className="e-white">RUD</text><Num x={410} y={620} v={f0(s.rudTrim, 1)} unit="°" />
      <text x="384" y="660" textAnchor="middle">{hydTxt(-1)}</text>
    </g>
  );
}

// ---------------------------------------------------------------- CRUISE
/** Cruise page (shown automatically in flight phase 6): engine fuel used and cabin air data. */
export function CruisePage() {
  const s = useSim(() => {
    const sys = val('PRESS_CPC_1_CABIN_ALTITUDE') !== null ? 1 : 2;
    return {
      used: [1, 2].map((n) => io.get(`ENGINE_FUEL_USED:${n}`)),
      alt: val(`PRESS_CPC_${sys}_CABIN_ALTITUDE`), vs: val(`PRESS_CPC_${sys}_CABIN_VS`), dp: val(`PRESS_CPC_${sys}_CABIN_DELTA_PRESSURE`),
      ldg: val(`PRESS_CPC_${sys}_LANDING_ELEVATION`), auto: io.get('OVHD_PRESS_LDG_ELEV_KNOB') < -2000,
      temps: ['CKPT', 'FWD', 'AFT'].map((z) => val(`COND_${z}_TEMP`)),
    };
  });
  return (
    <g>
      <Title t="CRUISE" />
      <text x="70" y="90" className="e-green e-ul">ENG</text>
      <text x="384" y="140" textAnchor="middle" className="e-white">F.USED</text>
      <text x="384" y="168" textAnchor="middle" className="e-cyan sm">KG</text>
      {s.used.map((u, i) => <Num key={i} x={i ? 560 : 260} y={150} v={(Math.round(u / 10) * 10).toFixed(0)} />)}
      <text x="384" y="215" textAnchor="middle" className="e-white sm">OIL / VIB: not modelled</text>
      <line x1="40" y1="250" x2="728" y2="250" className="line-white" />
      <text x="70" y="290" className="e-green e-ul">AIR</text>
      <text x="420" y="300" className="e-white sm">LDG ELEV</text><text x="520" y="300" className="e-green sm">{s.auto ? 'AUTO' : 'MAN'}</text><Num x={680} y={300} v={f0(s.ldg)} unit="FT" />
      <text x="90" y="380" className="e-white">ΔP</text><Num x={250} y={380} v={f0(s.dp, 1)} unit="PSI" />
      <text x="420" y="380" className="e-white">CAB V/S</text><Num x={680} y={380} v={f0(s.vs)} unit="FT/MIN" />
      <text x="420" y="440" className="e-white">CAB ALT</text><Num x={680} y={440} v={f0(s.alt)} unit="FT" />
      <path d="M80 560 C80 500 140 480 384 480 C628 480 688 500 688 560 Z" className="fuselage" />
      {['CKPT', 'FWD', 'AFT'].map((z, i) => (
        <g key={z}><text x={180 + i * 210} y={530} textAnchor="middle" className="e-white sm">{z}</text><Num x={210 + i * 210} y={565} v={f0(s.temps[i])} unit="°C" /></g>
      ))}
    </g>
  );
}
