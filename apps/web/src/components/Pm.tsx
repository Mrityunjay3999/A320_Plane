// SPDX-License-Identifier: GPL-3.0-only
// Virtual pilot monitoring (SPEC 7B.8): announces new ECAM alerts and the first action, asks the
// PF to confirm before guarded critical controls are operated, and makes the take-off callouts.
// Wording is the trainer's own (standard callout style); timing rules are trainer choices.
import { useEffect, useRef, useState } from 'react';
import { addOperateListener } from '../../../../packages/panel-model/src';
import { parseEcamText } from '../../../../packages/ecam/src';
import { client, io } from '../sim';
import { lineText, titleText, useFwc } from './Ecam';
import { mcdu1 } from '../fmgs';
import { soundEnabled } from '../sound';

const plain = (t: string) => parseEcamText(t).map((s) => s.text).join('').replace(/\.{2,}/g, ' ').replace(/\s+/g, ' ').trim();
const CRITICAL = /^(fire\.(eng[12]|apu)$|eng\.master[12]$|elec\.idg[12]$|emerelec\.manon$|hyd\.ratmanon$|press\.ditching$)/;

export function useVirtualPm(enabled: boolean) {
  const [lines, setLines] = useState<{ t: number; text: string; kind: 'callout' | 'ecam' | 'confirm' }[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const say = (text: string, kind: 'callout' | 'ecam' | 'confirm' = 'callout') => {
    setLines((l) => [...l.slice(-4), { t: Date.now(), text, kind }]);
    if (soundEnabled() && 'speechSynthesis' in window) { try { const u = new SpeechSynthesisUtterance(text); u.rate = 1.1; speechSynthesis.speak(u); } catch { /* no voice */ } }
  };
  // ECAM: announce each new alert and its first action
  const out = useFwc();
  const known = useRef(new Set<string>());
  useEffect(() => {
    if (!enabled || !out) return;
    const now = new Set(out.shown.map((a) => a.def.key));
    for (const a of out.shown) if (!known.current.has(a.def.key)) {
      const first = a.lines[0] ? plain(lineText(a.lines[0])) : '';
      say(`${plain(titleText(a.def.title))}.${first ? ` ECAM action: ${first}.` : ''}`, 'ecam');
    }
    known.current = now;
  }, [enabled, out]); // eslint-disable-line react-hooks/exhaustive-deps
  // Confirm guarded critical controls
  useEffect(() => {
    if (!enabled) return;
    return addOperateListener((c, a) => {
      if (!CRITICAL.test(c.id)) return;
      if (a.type === 'guard' && a.open) { setConfirm(c.id); say(`${c.label}: confirm?`, 'confirm'); }
      else if (c.id.startsWith('eng.master') && a.type === 'select' && a.label === 'OFF') say(`${c.label} off: confirmed?`, 'confirm');
    });
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  // Take-off callouts from the sim (IAS, V1, VR, positive climb)
  useEffect(() => {
    if (!enabled) return;
    let prev = { ias: 0, vs: 0, ground: true };
    const done = new Set<string>();
    return client.onFrame(() => {
      const ias = io.get('AIRSPEED INDICATED'), ground = io.get('SIM ON GROUND') > 0.5, vs = io.get('VELOCITY WORLD Y');
      const toPower = Math.max(io.get('AUTOTHRUST_TLA:1'), io.get('AUTOTHRUST_TLA:2')) >= 33;
      if (ground && ias < 30) done.clear();
      const cross = (v?: number) => v !== undefined && prev.ias < v && ias >= v;
      if (ground && toPower && cross(100) && !done.has('100')) { done.add('100'); say('One hundred knots.'); }
      if (ground && toPower && cross(mcdu1.state.v1) && !done.has('v1')) { done.add('v1'); say('V one.'); }
      if (ground && toPower && cross(mcdu1.state.vr) && !done.has('vr')) { done.add('vr'); say('Rotate.'); }
      if (!ground && vs > 300 && !done.has('pos')) { done.add('pos'); say('Positive climb.'); }
      if (!ground && prev.ground) done.delete('land');
      if (ground && !prev.ground && !done.has('land')) { done.add('land'); say(io.get('SPOILERS_HANDLE_POSITION') < -0.05 ? 'Spoilers. Reverse green.' : 'No spoilers.'); }
      prev = { ias, vs, ground };
    });
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return { lines, confirm, clearConfirm: () => setConfirm(null) };
}

export function PmPanel({ pm, onClose }: { pm: ReturnType<typeof useVirtualPm>; onClose(): void }) {
  return (
    <aside className="pm-panel" aria-label="Virtual pilot monitoring" aria-live="polite">
      <header><strong>PM</strong><button className="close" onClick={onClose} aria-label="Turn virtual PM off">✕</button></header>
      {pm.lines.length === 0 && <p className="hint">Listening: ECAM, guarded controls and take-off callouts.</p>}
      <ol>{pm.lines.map((l) => <li key={l.t} className={`pm-${l.kind}`}>{l.text}</li>)}</ol>
      {pm.confirm && <button className="primary" onClick={pm.clearConfirm}>PF: Confirmed</button>}
    </aside>
  );
}
