// SPDX-License-Identifier: GPL-3.0-only
// Canvas-based textures for the 3D flight deck: pushbutton legends, panel boards (titles,
// captions, scale markings), LCD windows and live SVG display screens.
import * as THREE from 'three';
import type { ControlDef, PanelDef } from '../../../../packages/panel-model/src';
import type { AreaLayout } from './layout';

export const LT: Record<string, string> = { amber: '#ffb000', white: '#f4f4f4', blue: '#31a8ff', green: '#2fe06f', red: '#ff3b30', cyan: '#2de0e0' };
export const FONT = 'B612, "Segoe UI", Arial, sans-serif';

export function canvasTexture(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { canvas, ctx: canvas.getContext('2d')!, tex };
}

// ------------------------------------------------------------------ pushbutton legends
const legendCache = new Map<string, THREE.CanvasTexture>();
export interface LegendSeg { text: string; color: string; state: number }
/** state: 0 off, 1 lit, 2 dim (FBW light rule via legendState). */
export function legendTexture(upper?: LegendSeg, lower?: LegendSeg, fire = false): THREE.CanvasTexture {
  const key = `${upper?.text}|${upper?.color}|${upper?.state}|${lower?.text}|${lower?.color}|${lower?.state}|${fire}`;
  const hit = legendCache.get(key);
  if (hit) return hit;
  const S = 128;
  const { ctx, tex } = canvasTexture(S, S);
  ctx.fillStyle = fire ? '#1a0505' : '#0c0e10';
  ctx.fillRect(0, 0, S, S);
  const seg = (s: LegendSeg | undefined, y: number) => {
    if (!s || !s.text) return;
    const col = LT[s.color] ?? '#fff';
    ctx.font = `bold ${s.text.length > 6 ? 20 : 26}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (s.state) {
      ctx.globalAlpha = s.state === 2 ? 0.5 : 1;
      ctx.shadowColor = col; ctx.shadowBlur = 10;
      ctx.fillStyle = col;
      if (s.color === 'amber' || s.color === 'red') {
        const w = Math.min(S - 14, ctx.measureText(s.text).width + 14);
        ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.strokeRect((S - w) / 2, y - 17, w, 34);
      }
      ctx.fillText(s.text, S / 2, y + 1);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#3b4147';
      ctx.fillText(s.text, S / 2, y + 1);
    }
  };
  seg(upper, S * 0.3);
  seg(lower, S * 0.72);
  ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.strokeRect(0, 0, S, S);
  tex.needsUpdate = true;
  legendCache.set(key, tex);
  return tex;
}

/** Small text texture (key caps, LCDs). Cached by content. */
const textCache = new Map<string, THREE.CanvasTexture>();
export function textTexture(text: string, opts: { w?: number; h?: number; color?: string; bg?: string; size?: number; glow?: boolean } = {}): THREE.CanvasTexture {
  const { w = 128, h = 64, color = '#e8e8e8', bg = '#202428', size = 22, glow = false } = opts;
  const key = `${text}|${w}|${h}|${color}|${bg}|${size}|${glow}`;
  const hit = textCache.get(key);
  if (hit) return hit;
  const { ctx, tex } = canvasTexture(w, h);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `bold ${size}px ${FONT}`;
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = 8; }
  const lines = text.split('\n');
  lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.05, w - 6));
  tex.needsUpdate = true;
  if (textCache.size > 2000) textCache.clear();
  textCache.set(key, tex);
  return tex;
}

// ------------------------------------------------------------------ panel boards
export const PX_PER_SLOT = 72;
const PANEL = '#56616b', PANEL_EDGE = '#3d464e', INK = '#f2f2ee';

function caption(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number) {
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  let size = 12;
  ctx.font = `bold ${size}px ${FONT}`;
  while (ctx.measureText(text).width > maxW && size > 8) { size--; ctx.font = `bold ${size}px ${FONT}`; }
  ctx.fillText(text, x, y, maxW);
}

/** Subtle paint grain so panels do not look flat. */
function grain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, amount = 10) {
  const img = ctx.getImageData(x, y, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, x, y);
}

/**
 * Panel faces for one area: `map` = painted light plates (outlines, screws, grain) with the
 * engraved captions; `glow` = only the captions/titles, used as the emissive map so they light up
 * with the integral lighting knob (like the real backlit light plates).
 */
export function boardTexture(layout: AreaLayout): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const P = PX_PER_SLOT;
  const W = Math.ceil(layout.w * P), H = Math.ceil(layout.h * P);
  const base = canvasTexture(W, H), glow = canvasTexture(W, H);
  const { ctx } = base;
  ctx.fillStyle = '#262c31'; ctx.fillRect(0, 0, W, H);
  glow.ctx.fillStyle = '#000'; glow.ctx.fillRect(0, 0, W, H);
  for (const b of layout.boxes) {
    const x = b.x * P, y = b.y * P, w = b.w * P, h = b.h * P;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#5c6872'); g.addColorStop(1, '#515c66');
    ctx.fillStyle = g; ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
    grain(ctx, Math.round(x + 4), Math.round(y + 4), Math.max(1, Math.round(w - 8)), Math.max(1, Math.round(h - 8)), 8);
    ctx.strokeStyle = '#2f363d'; ctx.lineWidth = 4; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
    ctx.strokeStyle = '#78838d'; ctx.lineWidth = 1; ctx.strokeRect(x + 7, y + 7, w - 14, h - 14);
    for (const [sx, sy] of [[x + 13, y + 13], [x + w - 13, y + 13], [x + 13, y + h - 13], [x + w - 13, y + h - 13]]) {
      const rg = ctx.createRadialGradient(sx - 1, sy - 1, 0, sx, sy, 4.5);
      rg.addColorStop(0, '#d5dadf'); rg.addColorStop(1, '#5d666e');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(sx, sy, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3a4249'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(sx - 3, sy); ctx.lineTo(sx + 3, sy); ctx.stroke();
    }
    for (const c of [ctx, glow.ctx]) {
      title(c, b.p, x, y, w);
      for (const pc of b.controls) {
        const cx = (b.x + pc.x) * P, cy = (b.y + pc.y) * P;
        caption(c, pc.c.label, cx, cy + pc.size.h * P * 0.5 + 2, pc.size.w * P - 4);
        marks(c, pc.c, cx, cy, pc.size.w * P);
      }
    }
  }
  base.tex.needsUpdate = true; glow.tex.needsUpdate = true;
  return { map: base.tex, glow: glow.tex };
}

function title(ctx: CanvasRenderingContext2D, p: PanelDef, x: number, y: number, w: number) {
  ctx.font = `bold 15px ${FONT}`; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const t = p.title; const tw = ctx.measureText(t).width;
  ctx.fillText(t, x + w / 2, y + 18, w - 30);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x + 16, y + 18); ctx.lineTo(x + w / 2 - tw / 2 - 8, y + 18); ctx.moveTo(x + w / 2 + tw / 2 + 8, y + 18); ctx.lineTo(x + w - 16, y + 18); ctx.stroke();
}

/** Position markings around selectors and beside toggles. */
function marks(ctx: CanvasRenderingContext2D, c: ControlDef, cx: number, cy: number, w: number) {
  ctx.fillStyle = INK; ctx.font = `bold 10px ${FONT}`; ctx.textBaseline = 'middle';
  const n = c.positions.length;
  if ((c.kind === 'rotary' || c.kind === 'knob') && n > 1) {
    const r = PX_PER_SLOT * 0.42;
    c.positions.forEach((p, i) => {
      const a = knobAngle(i, n);
      const lx = cx + Math.sin(a) * r, ly = cy - Math.cos(a) * r;
      ctx.textAlign = Math.abs(Math.sin(a)) < 0.2 ? 'center' : Math.sin(a) > 0 ? 'left' : 'right';
      ctx.fillText(p.label, lx, ly - 4, w * 0.6);
    });
  }
  if (c.kind === 'toggle' && n > 1) {
    ctx.textAlign = 'left';
    c.positions.forEach((p, i) => ctx.fillText(p.label, cx + PX_PER_SLOT * 0.2, cy + (i - (n - 1) / 2) * 14, w * 0.5));
  }
}

/** Knob pointer angle (radians from 12 o'clock) for position i of n. */
export function knobAngle(i: number, n: number) {
  const span = n <= 2 ? Math.PI / 2 : Math.min(Math.PI * 1.4, (n - 1) * (Math.PI / 4));
  return -span / 2 + (n === 1 ? 0 : (i / (n - 1)) * span);
}

// ------------------------------------------------------------------ live SVG screens
let cssCache: Promise<string> | null = null;
/** Collect the app's CSS rules (with the B612 font inlined) once, for self-contained SVG images. */
function appCss(): Promise<string> {
  if (cssCache) return cssCache;
  cssCache = (async () => {
    let css = '';
    for (const sheet of Array.from(document.styleSheets)) {
      try { for (const r of Array.from(sheet.cssRules)) css += r.cssText + '\n'; } catch { /* cross-origin sheet */ }
    }
    // inline the first woff2 font file referenced so text renders with B612 inside the image
    const urls = [...new Set([...css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)].map((m) => m[1]))];
    for (const u of urls) {
      try {
        const b = await (await fetch(new URL(u, document.baseURI))).blob();
        const data = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b); });
        css = css.split(u).join(data);
      } catch { /* keep the url */ }
    }
    return css.replace(/url\(["']?[^"')]+\.woff["']?\)\s*format\(["']woff["']\),?/g, '');
  })();
  return cssCache;
}

/** Keeps a canvas texture in sync with an SVG element of the hidden display farm. */
export function svgScreen(size = 512) {
  const { canvas, ctx, tex } = canvasTexture(size, size);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size); tex.needsUpdate = true;
  let last = '';
  let busy = false;
  const update = async (svg: SVGSVGElement | null) => {
    if (!svg || busy) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(size)); clone.setAttribute('height', String(size));
    const markup = new XMLSerializer().serializeToString(clone);
    if (markup === last) return;
    last = markup;
    busy = true;
    try {
      const css = await appCss();
      const style = `<style>${css.replace(/]]>/g, '')}</style>`;
      const withStyle = markup.replace(/^<svg([^>]*)>/, `<svg$1>${style}`);
      const url = URL.createObjectURL(new Blob([withStyle], { type: 'image/svg+xml' }));
      const img = new Image();
      img.src = url;
      await img.decode();
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
      URL.revokeObjectURL(url);
      tex.needsUpdate = true;
    } catch { /* keep the previous frame */ } finally { busy = false; }
  };
  return { tex, canvas, update };
}
