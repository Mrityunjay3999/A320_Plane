// SPDX-License-Identifier: GPL-3.0-only
import { createContext, useContext, useState, type ReactNode } from 'react';
import { currentPosition } from '../../../../packages/panel-model/src';
import { CONTROLS, DATA, io, useSim } from '../sim';

interface ExploreCtx { mode: boolean; setMode(m: boolean): void; open(id: string): void; close(): void; openId: string | null }
export const ExploreContext = createContext<ExploreCtx>({ mode: false, setMode: () => {}, open: () => {}, close: () => {}, openId: null });
export const useExplore = () => useContext(ExploreContext);

export function ExploreProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  return <ExploreContext.Provider value={{ mode, setMode, open: setOpenId, close: () => setOpenId(null), openId }}>{children}{openId && <ExploreCard id={openId} onClose={() => setOpenId(null)} />}</ExploreContext.Provider>;
}

const IMPL: Record<string, string> = {
  'fbw-rust': 'Simulated by FlyByWire Rust systems',
  'aux-sourced': 'Trainer logic ported from FlyByWire code',
  'aux-unverified': 'Trainer stand-in logic (unverified)',
  'stored-only': 'Position stored; system effect not yet simulated',
};

function ExploreCard({ id, onClose }: { id: string; onClose(): void }) {
  const c = CONTROLS.get(id)!;
  const pos = useSim(() => (c.simVar ? currentPosition(c, io)?.label ?? '' : ''));
  const panel = DATA.panels.find((p) => p.id === c.panel);
  return (
    <div className="explore-backdrop" onClick={onClose}>
      <div className="explore" role="dialog" aria-modal="true" aria-label={`${c.label} explained`} onClick={(e) => e.stopPropagation()}>
        <header>
          <div><div className="explore-panel">{panel?.title}</div><h2>{c.label}</h2></div>
          <button className="close" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <p>{c.description}</p>
        <dl>
          {c.positions.length > 0 && <><dt>Positions</dt><dd>{c.positions.map((p) => <span key={p.label} className={`chip ${p.label === pos ? 'chip-on' : ''}`}>{p.label}</span>)}</dd></>}
          {Object.keys(c.normalPosition).length > 0 && <><dt>Normal</dt><dd>{Object.entries(c.normalPosition).map(([k, v]) => <div key={k}><b>{k}</b>: {v}</div>)}</dd></>}
          {(c.upper || c.lower) && <><dt>Lights</dt><dd>{[c.upper, c.lower].filter(Boolean).map((l) => <div key={l!.text}><span className={`swatch sw-${l!.color}`} /> {l!.text} {l!.status === 'unverified' && <span className="badge">unverified</span>}{l!.note && <small> — {l!.note}</small>}</div>)}</dd></>}
          {c.interlocks !== 'none known' && <><dt>Interlocks</dt><dd>{c.interlocks}</dd></>}
          <dt>Simulation</dt><dd>{IMPL[c.impl]}{c.simVar && <code> {c.simVar}</code>}</dd>
          {c.unverified.length > 0 && <><dt>Unverified</dt><dd>{c.unverified.map((u) => <span key={u} className="badge">{u}</span>)}</dd></>}
          <dt>Sources</dt>
          <dd className="sources">
            <a href={c.docPage} target="_blank" rel="noreferrer">FlyByWire docs{c.docHeading ? ` — ${c.docHeading}` : ''}</a>
            {c.source.map((s) => <div key={s}><code>{s}</code></div>)}
          </dd>
        </dl>
        <p className="disclaimer">Unofficial training aid. Always follow your operator's FCOM, QRH and SOP.</p>
      </div>
    </div>
  );
}
