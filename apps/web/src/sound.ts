// SPDX-License-Identifier: GPL-3.0-only
// Synthesised mechanical feedback (Web Audio). No recorded or ripped audio.
let ctx: AudioContext | null = null;
let enabled = true;
export const setSound = (on: boolean) => { enabled = on; };

export function click(kind: 'pb' | 'guard' | 'detent' | 'toggle' | 'deny') {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = { pb: 1800, guard: 900, detent: 2400, toggle: 1400, deny: 220 }[kind];
    o.type = kind === 'deny' ? 'sine' : 'square';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f / 3, t + 0.03);
    g.gain.setValueAtTime(kind === 'deny' ? 0.05 : 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'deny' ? 0.12 : 0.04));
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.15);
  } catch { /* audio unavailable */ }
}
