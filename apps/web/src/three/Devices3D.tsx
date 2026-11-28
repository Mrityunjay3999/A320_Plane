// SPDX-License-Identifier: GPL-3.0-only
// Display units and key-operated devices in 3D. The real 2D components run hidden (the "display
// farm"); their SVG screens are copied into textures, and their buttons are rebuilt as 3D keys at
// the same relative positions. A 3D key press clicks the hidden button, so behaviour is identical.
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { geo } from './geo';
import { Ewd, Ecp, Sd, WarningPanel } from '../components/Ecam';
import { Clock, Isis, Nd, Pfd } from '../components/Instruments';
import { Mcdu } from '../components/Mcdu';
import { canvasTexture, FONT, svgScreen, textTexture } from './tex';
import { Hl, hover3d } from './Controls3D';

/** Hidden, laid-out copies of the instruments and keyboards (kept in the React tree for context). */
export function DisplayFarm() {
  return (
    <div className="du-farm" aria-hidden ref={(el) => el?.setAttribute('inert', '')}>
      <div data-dev="pfd1"><Pfd side={1} /></div><div data-dev="nd1"><Nd side={1} /></div>
      <div data-dev="ewd"><Ewd /></div><div data-dev="sd"><Sd /></div>
      <div data-dev="nd2"><Nd side={2} /></div><div data-dev="pfd2"><Pfd side={2} /></div>
      <div data-dev="isis"><Isis /></div><div data-dev="clock"><Clock /></div>
      <div data-dev="mcdu1"><Mcdu side={1} /></div><div data-dev="mcdu2"><Mcdu side={2} /></div>
      <div data-dev="ecp"><Ecp /></div><div data-dev="warn"><WarningPanel /></div>
    </div>
  );
}

const glassMat = new THREE.MeshPhysicalMaterial({ color: '#0b0f14', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, clearcoat: 1 });
const bezelMat = new THREE.MeshStandardMaterial({ color: '#23292e', roughness: 0.6, metalness: 0.2 });

/** A display unit: bezel, screen texture from the farm SVG, cover glass. */
export function Screen3D({ dev, size, position, rotation = [0, 0, 0], selector = 'svg' }: { dev: string; size: number; position: [number, number, number]; rotation?: [number, number, number]; selector?: string }) {
  const screen = useMemo(() => svgScreen(512), []);
  useEffect(() => {
    const t = window.setInterval(() => screen.update(document.querySelector<SVGSVGElement>(`[data-dev="${dev}"] ${selector}`)), 150);
    return () => window.clearInterval(t);
  }, [dev, selector, screen]);
  return (
    <group position={position} rotation={rotation} name={`du3d:${dev}`}>
      <mesh geometry={geo.box(size * 1.18, size * 1.18, 0.024)} dispose={null} position={[0, 0, -0.012]} material={bezelMat}></mesh>
      <mesh geometry={geo.plane(size, size)} dispose={null} position={[0, 0, 0.0005]}><meshBasicMaterial map={screen.tex} toneMapped={false} /></mesh>
      <mesh geometry={geo.plane(size, size)} dispose={null} position={[0, 0, 0.002]} material={glassMat}></mesh>
    </group>
  );
}

interface KeyInfo { el: HTMLElement; x: number; y: number; w: number; h: number; label: string; lit: string | null }
interface SvgInfo { el: SVGSVGElement; x: number; y: number; w: number; h: number }
interface LcdInfo { el: HTMLElement; x: number; y: number; w: number; h: number }

function measure(root: HTMLElement) {
  const r = root.getBoundingClientRect();
  const rel = (e: Element) => { const b = e.getBoundingClientRect(); return { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2, w: b.width, h: b.height }; };
  const keys: KeyInfo[] = Array.from(root.querySelectorAll('button')).filter((b) => b.getBoundingClientRect().width > 0).map((b) => ({
    el: b, ...rel(b), label: b.innerHTML.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/—/g, '').trim() || (b.getAttribute('aria-label') ?? ''), lit: null,
  }));
  const svgs: SvgInfo[] = Array.from(root.querySelectorAll('svg')).map((s) => ({ el: s as SVGSVGElement, ...rel(s) }));
  const lcds: LcdInfo[] = Array.from(root.querySelectorAll<HTMLElement>('[class^="clock-"]:not(.clock-btns)')).map((e) => ({ el: e, ...rel(e) }));
  return { w: r.width, h: r.height, keys, svgs, lcds };
}
const litOf = (b: HTMLElement) => (b.classList.contains('on') ? (b.classList.contains('mw') ? '#ff3b30' : b.classList.contains('mc') ? '#ffb000' : '#2fe06f') : b.classList.contains('lit') || b.classList.contains('lit-clr') ? '#f4f4f4' : null);

const keyMat = new THREE.MeshStandardMaterial({ color: '#2c3238', roughness: 0.55, metalness: 0.1 });
const faceMat = new THREE.MeshStandardMaterial({ color: '#3b434b', roughness: 0.8 });

/** Rebuilds a DOM keyboard device (MCDU, ECP, clock, warning panel) as a 3D unit, widthM wide. */
export function Device3D({ dev, widthM, position, rotation = [0, 0, 0], keyColor }: { dev: string; widthM: number; position: [number, number, number]; rotation?: [number, number, number]; keyColor?: string }) {
  const [m, setM] = useState<ReturnType<typeof measure> | null>(null);
  const [, force] = useState(0);
  useEffect(() => {
    let alive = true;
    const go = () => {
      const root = document.querySelector<HTMLElement>(`[data-dev="${dev}"] > *`);
      if (root && root.getBoundingClientRect().width > 0) setM(measure(root)); else if (alive) window.setTimeout(go, 200);
    };
    document.fonts.ready.then(go);
    const t = window.setInterval(() => force((x) => x + 1), 200); // refresh key lights and LCD text
    return () => { alive = false; window.clearInterval(t); };
  }, [dev]);
  if (!m) return null;
  const k = widthM / m.w;
  const X = (x: number) => (x - m.w / 2) * k, Y = (y: number) => -(y - m.h / 2) * k;
  return (
    <group position={position} rotation={rotation} name={`dev3d:${dev}`}>
      <mesh geometry={geo.box(m.w * k + 0.01, m.h * k + 0.01, 0.02)} dispose={null} position={[0, 0, -0.01]} material={faceMat}></mesh>
      {m.svgs.map((s, i) => <SvgPlane key={i} el={s.el} position={[X(s.x), Y(s.y), 0.001]} w={s.w * k} h={s.h * k} />)}
      {m.lcds.map((l, i) => {
        const txt = l.el.textContent ?? '';
        const tex = textTexture(txt, { w: 192, h: 48, color: '#ffb84a', bg: '#0a0806', size: 26, glow: true });
        return <mesh geometry={geo.plane(l.w * k, l.h * k)} dispose={null} key={i} position={[X(l.x), Y(l.y), 0.002]}><meshBasicMaterial map={tex} toneMapped={false} /></mesh>;
      })}
      {m.keys.map((key, i) => <Key3D key={i} info={key} k={k} pos={[X(key.x), Y(key.y)]} color={keyColor} name={`key3d:${dev}:${key.label.replace(/\s+/g, ' ')}`} />)}
    </group>
  );
}

function SvgPlane({ el, position, w, h }: { el: SVGSVGElement; position: [number, number, number]; w: number; h: number }) {
  const screen = useMemo(() => svgScreen(512), []);
  useEffect(() => { const t = window.setInterval(() => screen.update(el), 150); return () => window.clearInterval(t); }, [el, screen]);
  return <mesh geometry={geo.plane(w, h)} dispose={null} position={position}><meshBasicMaterial map={screen.tex} toneMapped={false} /></mesh>;
}

function Key3D({ info, k, pos, color, name }: { info: KeyInfo; k: number; pos: [number, number]; color?: string; name: string }) {
  const [down, setDown] = useState(false);
  const [hover, setHover] = useState(false);
  const lit = litOf(info.el);
  const tex = textTexture(info.label || ' ', { w: Math.max(48, Math.round((info.w / info.h) * 48)), h: 48, color: lit ?? color ?? '#e8e8e8', bg: '#1c2125', size: info.label.length > 6 || info.label.includes('\n') ? 14 : 18, glow: !!lit });
  const d = Math.min(info.w, info.h) * k * 0.35;
  const w = info.w * k * 0.9, h = info.h * k * 0.86;
  return (
    <group position={[pos[0], pos[1], down ? d * 0.25 : d * 0.6]}>
      <Hl id={name} hover={hover} r={0.0001}>
        <mesh geometry={geo.rbox(w, h, d, Math.min(w, h, d) * 0.3)} dispose={null} material={keyMat} />
      </Hl>
      <mesh position={[0, 0, d / 2 + 0.0003]} name={name} geometry={geo.plane(w * 0.95, h * 0.92)} dispose={null}
        onPointerDown={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); if (e.button !== 0) return; setDown(true); info.el.click(); }}
        onPointerUp={() => setDown(false)}
        onPointerOut={() => { setDown(false); setHover(false); hover3d.label = null; hover3d.hint = null; document.body.style.cursor = ''; }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); hover3d.label = info.label.replace(/\n/g, ' ') || 'key'; hover3d.id = null; hover3d.hint = 'Click to press'; document.body.style.cursor = 'pointer'; }}>
        <meshBasicMaterial map={tex} toneMapped={false} color={lit ? [2.2, 2.2, 2.2] : [1, 1, 1]} />
      </mesh>
    </group>
  );
}

/** Night/day independent self-lit text label (placards). */
export function Placard({ text, position, rotation = [0, 0, 0], w = 0.12, h = 0.03 }: { text: string; position: [number, number, number]; rotation?: [number, number, number]; w?: number; h?: number }) {
  const tex = useMemo(() => { const { ctx, tex } = canvasTexture(256, 64); ctx.fillStyle = '#56616b'; ctx.fillRect(0, 0, 256, 64); ctx.fillStyle = '#f2f2ee'; ctx.font = `bold 26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 32); tex.needsUpdate = true; return tex; }, [text]);
  return <mesh geometry={geo.plane(w, h)} dispose={null} position={position} rotation={rotation}><meshStandardMaterial map={tex} roughness={0.8} /></mesh>;
}

/** Keeps a ref-able frame counter alive (forces texture uploads to be picked up). */
export function useTick() { const r = useRef(0); useFrame(() => { r.current++; }); return r; }
