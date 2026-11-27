// SPDX-License-Identifier: GPL-3.0-only
import { useRef } from 'react';
import type { Fmgs, Row } from '../../../../packages/fmgs/src/fmgs';
import { fmgsChanged, mcdu1, mcdu2, useFmgsVersion } from '../fmgs';
import { io, useSim } from '../sim';
import { click } from '../sound';

const PAGE_KEYS = [['DIR', 'PROG', 'PERF', 'INIT', 'DATA', ''], ['F-PLN', 'RAD NAV', 'FUEL PRED', 'SEC F-PLN', 'ATC COMM', 'MCDU MENU'], ['AIRPORT', '', '', '', '', '']];
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').concat(['/', 'SP', 'OVFY', 'CLR']);

function Cell({ x, anchor, cell, y }: { x: number; anchor: 'start' | 'middle' | 'end'; cell?: { text: string; color: string; small?: boolean }; y: number }) {
  if (!cell || !cell.text) return null;
  return <text x={x} y={y} textAnchor={anchor} className={`m-${cell.color} ${cell.small ? 'm-small' : ''}`}>{cell.text}</text>;
}

export function Mcdu({ side }: { side: 1 | 2 }) {
  const f: Fmgs = side === 1 ? mcdu1 : mcdu2;
  useFmgsVersion();
  // MCDU 1 on AC ESS SHED / MCDU 2 on AC 2 (UNVERIFIED supply)
  const powered = useSim(() => io.get(side === 1 ? 'ELEC_AC_ESS_SHED_BUS_IS_POWERED' : 'ELEC_AC_2_BUS_IS_POWERED') > 0.5 || io.get('ELEC_AC_1_BUS_IS_POWERED') > 0.5);
  const clrTimer = useRef<number | null>(null);
  const press = (k: string) => { click('pb'); f.key(k); fmgsChanged(); };
  const scr = f.render();
  const lineY = (i: number) => 64 + i * 32;
  return (
    <div className="mcdu" aria-label={`MCDU ${side}`} data-page={f.page}
      tabIndex={0}
      onKeyDown={(e) => {
        const k = e.key.toUpperCase();
        if (/^[A-Z0-9]$/.test(k) || k === '/' || k === '.') { e.preventDefault(); press(k); }
        else if (e.key === 'Backspace') { e.preventDefault(); press('CLR'); }
        else if (e.key === ' ') { e.preventDefault(); press('SP'); }
      }}>
      <div className="mcdu-screen-row">
        <div className="mcdu-lsk">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} aria-label={`LSK ${n}L`} onClick={() => press(`L${n}`)}>—</button>)}</div>
        <svg viewBox="0 0 480 450" className="mcdu-screen" role="img" aria-label={`MCDU ${side} ${powered ? scr.title.text : 'not powered'}`}>
          <rect width="480" height="450" fill="#000" />
          {powered && <>
            <text x="240" y="30" textAnchor="middle" className={`m-${scr.title.color}`}>{scr.title.text}</text>
            {scr.rows.map((r: Row, i) => (
              <g key={i}>
                <Cell x={12} y={lineY(i)} anchor="start" cell={r.left} />
                <Cell x={240} y={lineY(i)} anchor="middle" cell={r.center} />
                <Cell x={468} y={lineY(i)} anchor="end" cell={r.right} />
              </g>
            ))}
            <text x="12" y="440" className={f.message ? 'm-amber' : 'm-white'}>{scr.scratchpad}</text>
            {scr.arrows?.up && <text x="460" y="440" textAnchor="end" className="m-white">↑↓</text>}
            {scr.arrows?.lr && <text x="440" y="30" textAnchor="end" className="m-white">→</text>}
          </>}
        </svg>
        <div className="mcdu-lsk">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} aria-label={`LSK ${n}R`} onClick={() => press(`R${n}`)}>—</button>)}</div>
      </div>
      <div className="mcdu-keys">
        {PAGE_KEYS.flat().map((k, i) => k ? <button key={k} className="mk-page" onClick={() => press(k)}>{k}</button> : <span key={`e${i}`} />)}
        <button className="mk-page" onClick={() => press('NEXT PAGE')}>NEXT PAGE</button>
        <button className="mk-page" onClick={() => press('UP')}>↑</button>
        <button className="mk-page" onClick={() => press('DOWN')}>↓</button>
      </div>
      <div className="mcdu-keypads">
        <div className="mcdu-num">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '+/-'].map((k) => <button key={k} onClick={() => press(k)}>{k}</button>)}</div>
        <div className="mcdu-alpha">{ALPHA.map((k) => (
          <button key={k} onClick={k === 'CLR' ? undefined : () => press(k === 'OVFY' ? 'Δ' : k)}
            onPointerDown={k === 'CLR' ? () => { clrTimer.current = window.setTimeout(() => { clrTimer.current = null; press('CLR_LONG'); }, 600); } : undefined}
            onPointerUp={k === 'CLR' ? () => { if (clrTimer.current) { window.clearTimeout(clrTimer.current); clrTimer.current = null; press('CLR'); } } : undefined}>{k === 'OVFY' ? 'OVFY' : k}</button>
        ))}</div>
      </div>
    </div>
  );
}
