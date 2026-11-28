// SPDX-License-Identifier: GPL-3.0-only
// Synthesised mechanical feedback (Web Audio). No recorded or ripped audio.
let ctx: AudioContext | null = null;
let enabled = true;
export const setSound = (on: boolean) => { enabled = on; };
export const soundEnabled = () => enabled;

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

// ---- ECAM aurals (synthesised; no recorded audio) ----
let crcTimer: number | null = null;
function chime(freqs: number[], dur: number, gain = 0.07) {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime;
    for (const f of freqs) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  } catch { /* audio unavailable */ }
}
/** Single chime (level 2 caution). */
export function singleChime() { chime([1047, 1319], 0.9); }
/** Continuous repetitive chime (level 3 warning) until stopped. */
export function setCrc(on: boolean) {
  if (on && crcTimer === null) {
    const ring = () => chime([1568, 1976], 0.28, 0.08);
    ring();
    crcTimer = window.setInterval(ring, 420);
  } else if (!on && crcTimer !== null) {
    window.clearInterval(crcTimer);
    crcTimer = null;
  }
}
