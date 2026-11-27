// SPDX-License-Identifier: GPL-3.0-only
// Reusable control primitives (SPEC section 5). Every control writes the sim through
// operate(); every light is computed from sim state with FBW's light rule.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { currentPosition, guardIsOpen, legendState, operate, type ControlDef, type Legend } from '../../../../packages/panel-model/src';
import { io, useSim } from '../sim';
import { useExplore } from './Explore';
import { click } from '../sound';

const LONG_PRESS_MS = 550;

/** Long-press (or right click) opens the Explore card; short press acts. */
function usePressHandlers(c: ControlDef, onDown: () => void, onUp?: () => void) {
  const explore = useExplore();
  const timer = useRef<number | null>(null);
  const longFired = useRef(false);
  const down = (e: PointerEvent) => {
    if (e.button === 2) return;
    longFired.current = false;
    try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic or ended pointer */ }
    if (explore.mode) return;
    timer.current = window.setTimeout(() => { longFired.current = true; explore.open(c.id); }, LONG_PRESS_MS);
    onDown();
  };
  const up = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    if (explore.mode) { explore.open(c.id); return; }
    onUp?.();
  };
  return {
    onPointerDown: down,
    onPointerUp: up,
    onPointerCancel: up,
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); explore.open(c.id); },
  };
}

function legendStyle(state: number, l: Legend): CSSProperties {
  return { opacity: state === 0 ? 1 : state === 1 ? 1 : 0.55, color: state ? `var(--lt-${l.color})` : undefined, textShadow: state === 1 ? `0 0 6px var(--lt-${l.color})` : undefined };
}

function LegendView({ l, slot }: { l?: Legend; slot: 'upper' | 'lower' }) {
  const s = useSim(() => (l ? legendState(l, io.get) : 0));
  if (!l) return <span className={`seg seg-${slot} seg-empty`} />;
  return (
    <span className={`seg seg-${slot} ${s ? 'lit' : ''} ${l.color === 'amber' || l.color === 'red' ? 'boxed' : ''}`} style={legendStyle(s, l)} data-lit={s ? 1 : 0}>
      {l.text}
    </span>
  );
}

function Unverified({ c }: { c: ControlDef }) {
  if (!c.unverified.some((u) => u !== 'ecam')) return null;
  return <span className="unv" title={`Unverified: ${c.unverified.join(', ')}`}>U</span>;
}

function Caption({ c }: { c: ControlDef }) {
  return <div className="caption">{c.label}<Unverified c={c} /></div>;
}

// ------------------------------------------------------------------ Pushbutton family
export function Pushbutton({ c }: { c: ControlDef }) {
  const pressedIn = useSim(() => {
    if (!c.simVar) return false;
    if (c.momentary || c.latch) return io.get(c.simVar) === c.positions[c.momentary ? 0 : c.positions.length - 1].value;
    return currentPosition(c, io)?.label === c.positions[0].label; // first position = pushed in (normal)
  });
  const guarded = !!c.guard;
  const guardOpen = useSim(() => guardIsOpen(c, io));
  const [msg, setMsg] = useState<string | null>(null);
  const closeTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!guarded || !guardOpen) return;
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => operate(c, io, { type: 'guard', open: false }), 5000);
    return () => { if (closeTimer.current) window.clearTimeout(closeTimer.current); };
  }, [guarded, guardOpen, c]);

  const act = () => {
    if (guarded && !guardOpen) { operate(c, io, { type: 'guard', open: true }); click('guard'); return; }
    const r = operate(c, io, { type: 'press' });
    click(r.ok ? 'pb' : 'deny');
    if (!r.ok) { setMsg(r.reason ?? 'no effect'); window.setTimeout(() => setMsg(null), 1500); }
  };
  const handlers = usePressHandlers(c, act, () => { if (c.momentary) operate(c, io, { type: 'release' }); });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) act(); }
    if (e.key === 'g' && guarded) operate(c, io, { type: 'guard', open: !guardOpen });
  };
  const onKeyUp = (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && c.momentary) operate(c, io, { type: 'release' }); };
  const fire = c.kind === 'firePb';
  return (
    <div className={`ctl ctl-pb ${fire ? 'ctl-fire' : ''}`} data-control={c.id}>
      <div className="pb-wrap">
        <button
          className={`pb ${pressedIn ? 'in' : 'out'} ${fire ? 'fire' : ''}`}
          aria-label={`${c.label}${guarded ? (guardOpen ? ' (guard open)' : ' (guarded)') : ''}`}
          aria-pressed={pressedIn}
          onKeyDown={onKey}
          onKeyUp={onKeyUp}
          {...handlers}
        >
          <LegendView l={c.upper} slot="upper" />
          <LegendView l={c.lower} slot="lower" />
        </button>
        {guarded && <div className={`guard ${guardOpen ? 'open' : ''}`} aria-hidden onClick={() => operate(c, io, { type: 'guard', open: !guardOpen })} />}
      </div>
      <Caption c={c} />
      {msg && <div className="toast" role="status">{msg}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ Rotary selector / knob
export function Rotary({ c }: { c: ControlDef }) {
  const cur = useSim(() => currentPosition(c, io)?.label ?? '');
  const idx = c.positions.findIndex((p) => p.label === cur);
  const step = (d: number) => {
    const n = c.positions[Math.max(0, Math.min(c.positions.length - 1, idx + d))];
    if (n && n.label !== cur) { const r = operate(c, io, { type: 'select', label: n.label }); click(r.ok ? 'detent' : 'deny'); }
  };
  const handlers = usePressHandlers(c, () => {});
  const span = c.positions.length > 1 ? 90 / (c.positions.length - 1) : 0;
  const angle = c.positions.length > 1 ? -45 + idx * (c.positions.length > 5 ? 270 / (c.positions.length - 1) : span * 1) : 0;
  return (
    <div className="ctl ctl-rotary" data-control={c.id}>
      <div className="rot-labels">
        {c.positions.map((p) => (
          <button key={p.label} className={`rot-pos ${p.label === cur ? 'sel' : ''}`} onClick={() => { const r = operate(c, io, { type: 'select', label: p.label }); click(r.ok ? 'detent' : 'deny'); }} tabIndex={-1}>{p.label}</button>
        ))}
      </div>
      <div
        className="knob"
        role="slider"
        tabIndex={0}
        aria-label={c.label}
        aria-valuetext={cur}
        aria-valuemin={0}
        aria-valuemax={c.positions.length - 1}
        aria-valuenow={idx}
        onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); step(1); } if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); step(-1); } }}
        onWheel={(e) => step(e.deltaY < 0 ? 1 : -1)}
        onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); step(e.clientX < r.left + r.width / 2 ? -1 : 1); }}
        {...handlers}
      >
        <div className="knob-pointer" style={{ transform: `rotate(${angle}deg)` }} />
      </div>
      <Caption c={c} />
    </div>
  );
}

// ------------------------------------------------------------------ Toggle switch
export function Toggle({ c }: { c: ControlDef }) {
  const cur = useSim(() => currentPosition(c, io)?.label ?? '');
  const lifted = useSim(() => guardIsOpen(c, io));
  const handlers = usePressHandlers(c, () => {});
  const sel = (label: string) => {
    if (c.guard && !lifted) { operate(c, io, { type: 'guard', open: true }); click('guard'); return; }
    const r = operate(c, io, { type: 'select', label });
    click(r.ok ? 'toggle' : 'deny');
    if (r.ok && c.guard) operate(c, io, { type: 'guard', open: false });
  };
  const release = () => { if (c.springReturn !== undefined) { operate(c, io, { type: 'release' }); click('toggle'); } };
  const idx = c.positions.findIndex((p) => p.label === cur);
  return (
    <div className="ctl ctl-toggle" data-control={c.id}>
      {c.guard && <div className={`lift ${lifted ? 'on' : ''}`}>{lifted ? 'LIFTED' : 'LIFT TO MOVE'}</div>}
      <div className="tog" role="radiogroup" aria-label={c.label} {...handlers}>
        {c.positions.map((p, i) => (
          <button key={p.label} role="radio" aria-checked={p.label === cur} className={`tog-pos ${p.label === cur ? 'sel' : ''}`}
            onPointerDown={() => sel(p.label)} onPointerUp={release} onPointerLeave={(e) => { if (e.buttons) release(); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sel(p.label); } }} onKeyUp={release}>
            <span className="tog-label">{p.label}</span>
            {i === idx && <span className="tog-lever" aria-hidden />}
          </button>
        ))}
      </div>
      <Caption c={c} />
    </div>
  );
}

// ------------------------------------------------------------------ Display / annunciator
export function Display({ c }: { c: ControlDef }) {
  const v = useSim(() => {
    const d = c.display!;
    const on = legendState({ text: '', color: 'white', code: '1', power: d.power, source: '', status: 'verified', noAnnTest: true }, io.get) > 0;
    return on ? (d.format === 'psi' ? (Math.round(io.get(d.simVar) / 50) * 50).toFixed(0) : d.format === 'mhz' ? io.get(d.simVar).toFixed(3) : io.get(d.simVar).toFixed(1)) : '';
  });
  return (
    <div className="ctl ctl-display" data-control={c.id} {...usePressHandlers(c, () => {})}>
      <div className="seg7" aria-label={`${c.label} ${v || 'blank'}`}>{v ? <>{v}<span className="unit">{c.display?.format === 'psi' ? 'PSI' : c.display?.format === 'mhz' ? '' : 'V'}</span></> : <>&nbsp;</>}</div>
      <Caption c={c} />
    </div>
  );
}

export function Annunciator({ c }: { c: ControlDef }) {
  return (
    <div className="ctl ctl-ann" data-control={c.id} {...usePressHandlers(c, () => {})}>
      <div className="ann" tabIndex={0} aria-label={c.label}><LegendView l={c.upper} slot="upper" /></div>
      <Caption c={c} />
    </div>
  );
}

export function Control({ c }: { c: ControlDef }) {
  switch (c.kind) {
    case 'pb': case 'guardedPb': case 'firePb': return <Pushbutton c={c} />;
    case 'rotary': case 'knob': return <Rotary c={c} />;
    case 'toggle': return <Toggle c={c} />;
    case 'display': return <Display c={c} />;
    case 'annunciator': return <Annunciator c={c} />;
    case 'lever': return <Lever c={c} />;
    case 'fcuKnob': return <FcuKnob c={c} />;
  }
}

// ------------------------------------------------------------------ Lever (detented travel)
/** Detented lever: moves one detent per action (gates cannot be skipped), drag or arrows. */
export function Lever({ c }: { c: ControlDef }) {
  const cur = useSim(() => currentPosition(c, io)?.label ?? '');
  const idx = c.positions.findIndex((p) => p.label === cur);
  const handlers = usePressHandlers(c, () => {});
  const drag = useRef<{ y: number; idx: number } | null>(null);
  const move = (d: number) => {
    const n = c.positions[idx + d];
    if (!n) { click('deny'); return; }
    const r = operate(c, io, { type: 'select', label: n.label });
    click(r.ok ? 'detent' : 'deny');
  };
  const goTo = (target: number) => { if (target === idx) return; move(target > idx ? 1 : -1); };
  const STEP = 30;
  return (
    <div className="ctl ctl-lever" data-control={c.id}>
      <div
        className="lever-track" role="slider" tabIndex={0} aria-label={c.label} aria-valuetext={cur} aria-valuemin={0} aria-valuemax={c.positions.length - 1} aria-valuenow={idx}
        onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } }}
        onPointerDown={(e) => { drag.current = { y: e.clientY, idx }; handlers.onPointerDown(e); }}
        onPointerMove={(e) => {
          if (!drag.current || !e.buttons) return;
          const steps = Math.round((e.clientY - drag.current.y) / STEP);
          const want = Math.max(0, Math.min(c.positions.length - 1, drag.current.idx + steps));
          if (want !== idx) goTo(want);
        }}
        onPointerUp={() => { drag.current = null; handlers.onPointerUp(); }}
        onContextMenu={handlers.onContextMenu}
      >
        {c.positions.map((p, i) => (
          <button key={p.label} tabIndex={-1} className={`lever-detent ${i === idx ? 'sel' : ''}`} onClick={() => goTo(i)}>
            <span>{p.label}</span>{i === idx && <span className="lever-knob" aria-hidden />}
          </button>
        ))}
      </div>
      <Caption c={c} />
    </div>
  );
}

// ------------------------------------------------------------------ FCU / EFIS knob
export function fcuText(c: ControlDef, get: (n: string) => number): { text: string; dot: boolean } {
  const k = c.knob!;
  const v = get(k.valueVar);
  const managed = k.managedVar ? get(k.managedVar) > 0.5 : false;
  switch (k.format) {
    case 'spd': return { text: managed ? '---' : String(Math.round(v)).padStart(3, '0'), dot: managed };
    case 'hdg': return { text: managed ? '---' : String(Math.round(v) % 360).padStart(3, '0'), dot: managed };
    case 'alt': return { text: String(Math.round(v)).padStart(5, '0'), dot: managed };
    case 'vs': return { text: managed ? '-----' : `${v >= 0 ? '+' : '-'}${String(Math.abs(Math.round(v / 100))).padStart(2, '0')}oo`, dot: false };
    case 'qnh': return { text: managed ? 'Std' : String(Math.round(v)).padStart(4, '0'), dot: false };
    case 'mhz': return { text: v.toFixed(3), dot: false };
    case 'xpdr': return { text: String(Math.round(v)).padStart(4, '0'), dot: false };
  }
}

/** FCU/EFIS knob: tap = push, long press or swipe up = pull, wheel / horizontal drag = turn. */
export function FcuKnob({ c }: { c: ControlDef }) {
  const t = useSim(() => {
    const powered = io.get('ELEC_DC_ESS_BUS_IS_POWERED') > 0.5 || io.get('ELEC_DC_2_BUS_IS_POWERED') > 0.5;
    return powered ? fcuText(c, io.get) : { text: '', dot: false };
  });
  const explore = useExplore();
  const st = useRef<{ x: number; y: number; t: number; acc: number; pulled: boolean } | null>(null);
  const timer = useRef<number | null>(null);
  const act = (a: Parameters<typeof operate>[2]) => { const r = operate(c, io, a); click(r.ok ? (a.type === 'turn' ? 'detent' : 'pb') : 'deny'); };
  return (
    <div className="ctl ctl-fcu" data-control={c.id}>
      <div className="fcu-win" aria-live="polite">{t.text}{t.dot && <span className="fcu-dot">●</span>}</div>
      <div
        className="fcu-knob" role="spinbutton" tabIndex={0} aria-label={`${c.label} ${t.text}`} aria-valuenow={io.get(c.knob!.valueVar)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); act({ type: 'turn', steps: 1 }); }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); act({ type: 'turn', steps: -1 }); }
          if (e.key === 'Enter') act({ type: 'push' });
          if (e.key === 'p') act({ type: 'pull' });
        }}
        onWheel={(e) => act({ type: 'turn', steps: e.deltaY < 0 ? 1 : -1 })}
        onContextMenu={(e) => { e.preventDefault(); explore.open(c.id); }}
        onPointerDown={(e) => {
          if (explore.mode) { explore.open(c.id); return; }
          try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic */ }
          st.current = { x: e.clientX, y: e.clientY, t: Date.now(), acc: 0, pulled: false };
          timer.current = window.setTimeout(() => { if (st.current && st.current.acc === 0) { st.current.pulled = true; act({ type: 'pull' }); } }, 500);
        }}
        onPointerMove={(e) => {
          const s = st.current; if (!s || !e.buttons) return;
          const steps = Math.trunc((e.clientX - s.x) / 12) - s.acc;
          if (steps) { s.acc += steps; act({ type: 'turn', steps }); if (timer.current) window.clearTimeout(timer.current); }
          if (s.y - e.clientY > 25 && !s.pulled && s.acc === 0) { s.pulled = true; act({ type: 'pull' }); if (timer.current) window.clearTimeout(timer.current); }
        }}
        onPointerUp={() => {
          if (timer.current) window.clearTimeout(timer.current);
          const s = st.current; st.current = null;
          if (s && !s.pulled && s.acc === 0) act({ type: 'push' });
        }}
      >
        <div className="fcu-knob-cap" />
      </div>
      <Caption c={c} />
    </div>
  );
}
