// SPDX-License-Identifier: GPL-3.0-only
// Modelled 3D controls. Each one is driven by the same panel-model code as the 2D panels:
// operate() for every action, legendState() for every light, fcuText() for FCU windows.
// Interaction is game-like: hover outline + tooltip, click, drag to turn knobs / move levers.
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Select } from '@react-three/postprocessing';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { geo } from './geo';
import { currentPosition, guardIsOpen, legendState, operate, type ControlDef, type Legend } from '../../../../packages/panel-model/src';
import { io, useSim } from '../sim';
import { useExplore } from '../components/Explore';
import { fcuText } from '../components/Controls';
import { trainingHighlights } from '../components/Training';
import { click } from '../sound';
import { boardTexture, knobAngle, legendTexture, PX_PER_SLOT, textTexture } from './tex';
import { layoutArea, type AreaLayout } from './layout';
import type { PanelDef } from '../../../../packages/panel-model/src';

/** Hovered control or key (tooltip), and whether a control is capturing the mouse (drag). */
export const hover3d: { label: string | null; id: string | null; hint: string | null; captured: boolean } = { label: null, id: null, hint: null, captured: false };
/** Graphics settings shared with the scene. */
export const gfx: { outline: boolean } = { outline: true };

const M = {
  body: new THREE.MeshStandardMaterial({ color: '#1a1e22', roughness: 0.45, metalness: 0.15 }),
  bezel: new THREE.MeshStandardMaterial({ color: '#39424a', roughness: 0.4, metalness: 0.55 }),
  knob: new THREE.MeshStandardMaterial({ color: '#16191c', roughness: 0.32, metalness: 0.25 }),
  knurl: new THREE.MeshStandardMaterial({ color: '#23282d', roughness: 0.55, metalness: 0.4, flatShading: true }),
  skirt: new THREE.MeshStandardMaterial({ color: '#c8ccd0', roughness: 0.25, metalness: 0.9 }),
  pointer: new THREE.MeshBasicMaterial({ color: '#f2f2ee' }),
  metal: new THREE.MeshStandardMaterial({ color: '#d6dade', roughness: 0.18, metalness: 0.95 }),
  guard: new THREE.MeshPhysicalMaterial({ color: '#b3261e', roughness: 0.35, transparent: true, opacity: 0.8, clearcoat: 0.6 }),
  hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  lcd: new THREE.MeshStandardMaterial({ color: '#0b0d0e', roughness: 0.15, metalness: 0.1 }),
  track: new THREE.MeshStandardMaterial({ color: '#101214', roughness: 0.8 }),
};

const KIND_HINT: Record<string, string> = {
  pb: 'Click to press', guardedPb: 'Click to lift the guard, click again to press', firePb: 'Click to lift the guard, click again to push',
  rotary: 'Click left / right side (or drag) to turn', knob: 'Click left / right side (or drag) to turn', toggle: 'Click upper / lower half (or drag) to move · guarded levers: first click lifts',
  display: 'Indicator', annunciator: 'Indicator', fcuKnob: 'Sides or drag: turn · centre: push · hold centre: pull · wheel: turn', lever: 'Click above / below or drag',
};

function seg(l: Legend | undefined) { return l ? { text: l.text, color: l.color, state: legendState(l, io.get) } : undefined; }

/** Common pointer behaviour: hover outline + tooltip, right-click / Explore mode opens the control card. */
function useCommon(c: ControlDef) {
  const explore = useExplore();
  const [hover, setHover] = useState(false);
  return {
    hover,
    explore,
    bind: {
      name: `ctl3d:${c.id}`,
      onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHover(true); hover3d.label = c.label; hover3d.id = c.id; hover3d.hint = KIND_HINT[c.kind] ?? null; document.body.style.cursor = 'pointer'; },
      onPointerOut: () => { setHover(false); hover3d.label = null; hover3d.id = null; hover3d.hint = null; document.body.style.cursor = ''; },
      onContextMenu: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); e.nativeEvent.preventDefault(); explore.open(c.id); },
    },
  };
}

/** Outline on hover (post-processing) and a pulsing ring for training highlights. */
export function Hl({ id, hover, r, children }: { id: string; hover: boolean; r: number; children: ReactNode }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const hl = trainingHighlights.ids.includes(id);
    ref.current.visible = hl || (hover && !gfx.outline);
    (ref.current.material as THREE.MeshBasicMaterial).opacity = hl ? 0.55 + 0.4 * Math.sin(clock.elapsedTime * 6) : 0.4;
  });
  const ring = useMemo(() => new THREE.MeshBasicMaterial({ color: '#29d3ff', transparent: true, opacity: 0.8, toneMapped: false }), []);
  return (
    <>
      <Select enabled={hover}>{children}</Select>
      <mesh geometry={geo.ring(r * 0.95, r * 1.12, 40)} dispose={null} ref={ref} position={[0, 0, 0.003]} material={ring}></mesh>
    </>
  );
}

/** Drag helper: calls onStep(+1/-1) every `px` pixels along an axis; returns true if it dragged. */
export function startDrag(e: ThreeEvent<PointerEvent>, axis: 'x' | 'y', px: number, onStep: (d: number) => void, onEnd: (dragged: boolean) => void) {
  const start = axis === 'x' ? e.nativeEvent.clientX : e.nativeEvent.clientY;
  let done = 0, dragged = false;
  hover3d.captured = true;
  const move = (ev: PointerEvent) => {
    const d = Math.trunc(((axis === 'x' ? ev.clientX : ev.clientY) - start) / px);
    while (d !== done) { const s = Math.sign(d - done); done += s; dragged = true; onStep(axis === 'y' ? -s : s); }
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); hover3d.captured = false; onEnd(dragged); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// ------------------------------------------------------------------ pushbutton (incl. guarded, fire)
function Pb3D({ c, s }: { c: ControlDef; s: number }) {
  const { hover, bind, explore } = useCommon(c);
  const st = useSim(() => {
    let pressed = false;
    if (c.simVar) {
      if (c.momentary || c.latch) pressed = io.get(c.simVar) === c.positions[c.momentary ? 0 : c.positions.length - 1].value;
      else pressed = currentPosition(c, io)?.label === c.positions[0].label;
    }
    return { pressed, u: seg(c.upper), l: seg(c.lower), guard: guardIsOpen(c, io) };
  });
  const fire = c.kind === 'firePb';
  const size = (fire ? 1.0 : 0.74) * s;
  const tex = legendTexture(st.u, st.l, fire);
  const lit = !!(st.u?.state || st.l?.state);
  const guardRef = useRef<THREE.Group>(null);
  const capRef = useRef<THREE.Group>(null);
  const depth = 0.2 * s, travel = st.pressed ? -0.06 * s : 0;
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 16);
    if (guardRef.current) guardRef.current.rotation.x += ((st.guard ? -1.9 : 0) - guardRef.current.rotation.x) * k;
    if (capRef.current) capRef.current.position.z += (travel - capRef.current.position.z) * k;
  });
  const act = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    if (c.guard && !guardIsOpen(c, io)) { operate(c, io, { type: 'guard', open: true }); click('guard'); return; }
    const r = operate(c, io, { type: 'press' });
    click(r.ok ? 'pb' : 'deny');
  };
  const release = () => { if (c.momentary) operate(c, io, { type: 'release' }); };
  const faceMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  faceMat.map = tex;
  faceMat.color.setScalar(lit ? 2.4 : 1); // lit legends exceed 1.0 so the bloom pass makes them glow
  return (
    <group>
      <mesh geometry={geo.rbox(size * 1.16, size * 1.16, 0.02 * s, 0.04 * s)} dispose={null} position={[0, 0, 0.01 * s]} material={M.bezel} />
      <Hl id={c.id} hover={hover} r={size * 0.74}>
        <group ref={capRef} {...bind} onPointerDown={act} onPointerUp={release}>
          <mesh geometry={geo.rbox(size, size, depth, 0.06 * s)} dispose={null} position={[0, 0, depth / 2]} material={M.body} />
          <mesh geometry={geo.plane(size * 0.9, size * 0.9)} dispose={null} position={[0, 0, depth + 0.0004]} material={faceMat}></mesh>
        </group>
      </Hl>
      {c.guard && (
        <group ref={guardRef} position={[0, size * 0.64, depth + 0.012 * s]}>
          <mesh position={[0, -size * 0.64, 0.01 * s]} material={M.guard} geometry={geo.box(size * 1.28, size * 1.28, 0.035 * s)} dispose={null} onPointerDown={(e) => { e.stopPropagation(); operate(c, io, { type: 'guard', open: !guardIsOpen(c, io) }); click('guard'); }} />
          <mesh geometry={geo.cylinder(0.02 * s, 0.02 * s, size * 1.3, 10)} dispose={null} position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={M.metal}></mesh>
        </group>
      )}
    </group>
  );
}

// ------------------------------------------------------------------ rotary selector / knob
function KnobBody({ R }: { R: number }) {
  return (
    <>
      <mesh geometry={geo.cylinder(R, R * 1.04, 0.02, 28)} dispose={null} position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]} material={M.knurl} castShadow></mesh>
      <mesh geometry={geo.cylinder(R * 0.78, R * 0.95, 0.008, 32)} dispose={null} position={[0, 0, 0.024]} rotation={[Math.PI / 2, 0, 0]} material={M.knob}></mesh>
    </>
  );
}

function Knob3D({ c, s }: { c: ControlDef; s: number }) {
  const { hover, bind, explore } = useCommon(c);
  const label = useSim(() => currentPosition(c, io)?.label ?? '');
  const idx = Math.max(0, c.positions.findIndex((p) => p.label === label));
  const ref = useRef<THREE.Group>(null);
  const target = -knobAngle(idx, c.positions.length);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.z += (target - ref.current.rotation.z) * (1 - Math.exp(-dt * 14)); });
  const turn = (dir: number) => {
    const cur = Math.max(0, c.positions.findIndex((p) => p.label === currentPosition(c, io)?.label));
    const next = c.positions[cur + dir];
    if (!next) { click('deny'); return; }
    const r = operate(c, io, { type: 'select', label: next.label });
    click(r.ok ? 'detent' : 'deny');
  };
  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    const local = e.object.worldToLocal(e.point.clone());
    startDrag(e, 'x', 28, turn, (dragged) => { if (!dragged) turn(local.x < 0 ? -1 : 1); });
  };
  const R = 0.24 * s;
  return (
    <group>
      <mesh geometry={geo.cylinder(R * 1.18, R * 1.24, 0.006, 32)} dispose={null} position={[0, 0, 0.003]} rotation={[Math.PI / 2, 0, 0]} material={M.skirt}></mesh>
      <Hl id={c.id} hover={hover} r={R * 1.3}>
        <group ref={ref} position={[0, 0, 0.004]}>
          <KnobBody R={R} />
          <mesh geometry={geo.box(R * 0.16, R * 0.85, 0.001)} dispose={null} position={[0, R * 0.42, 0.0285]} material={M.pointer}></mesh>
        </group>
      </Hl>
      <mesh {...bind} onPointerDown={down} onWheel={(e) => { e.stopPropagation(); turn(e.deltaY < 0 ? 1 : -1); }} position={[0, 0, 0.032]} material={M.hit} geometry={geo.circle(R * 1.6, 24)} dispose={null} />
    </group>
  );
}

// ------------------------------------------------------------------ toggle switch (bat handle)
function Toggle3D({ c, s }: { c: ControlDef; s: number }) {
  const { hover, bind, explore } = useCommon(c);
  const label = useSim(() => currentPosition(c, io)?.label ?? '');
  const lifted = useSim(() => !!c.guard && guardIsOpen(c, io));
  const idx = Math.max(0, c.positions.findIndex((p) => p.label === label));
  const n = c.positions.length;
  const target = n === 1 ? 0 : 0.6 - (idx / (n - 1)) * 1.2; // first position = handle up
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!ref.current) return;
    const k = 1 - Math.exp(-dt * 20);
    ref.current.rotation.x += (-target - ref.current.rotation.x) * k;
    ref.current.position.z += ((lifted ? 0.012 : 0.006) - ref.current.position.z) * k; // lift-to-move levers (ENG MASTER)
  });
  const move = (dir: number) => {
    // Guarded levers (ENG MASTER): the first action lifts the lever out of its detent, the next one moves it.
    if (c.guard && !guardIsOpen(c, io)) { operate(c, io, { type: 'guard', open: true }); click('guard'); return; }
    const cur = Math.max(0, c.positions.findIndex((p) => p.label === currentPosition(c, io)?.label));
    const next = c.positions[cur + dir];
    if (!next) { click('deny'); return; }
    const r = operate(c, io, { type: 'select', label: next.label });
    click(r.ok ? 'toggle' : 'deny');
    if (r.ok && c.guard) operate(c, io, { type: 'guard', open: false }); // drops back into the detent
  };
  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    const local = e.object.worldToLocal(e.point.clone());
    startDrag(e, 'y', 24, (d) => move(-d), (dragged) => {
      if (!dragged) move(local.y > 0 ? -1 : 1);
      if (c.springReturn !== undefined) window.setTimeout(() => operate(c, io, { type: 'release' }), 150);
    });
  };
  const L = 0.34 * s;
  return (
    <group position={[-0.12 * s, 0, 0]}>
      <mesh geometry={geo.cylinder(0.1 * s, 0.13 * s, 0.006, 24)} dispose={null} position={[0, 0, 0.003]} rotation={[Math.PI / 2, 0, 0]} material={M.metal}></mesh>
      <Hl id={c.id} hover={hover} r={0.3 * s}>
        <group ref={ref} position={[0, 0, 0.006]}>
          <mesh geometry={geo.cylinder(0.035 * s, 0.055 * s, L, 14)} dispose={null} position={[0, 0, L / 2]} rotation={[Math.PI / 2, 0, 0]} material={M.metal} castShadow></mesh>
          <mesh geometry={geo.sphere(0.065 * s, 14, 12)} dispose={null} position={[0, 0, L]} material={M.metal}></mesh>
        </group>
      </Hl>
      <mesh geometry={geo.plane(0.5 * s, 1.0 * s)} dispose={null} {...bind} onPointerDown={down} position={[0, 0, 0.025]} material={M.hit}></mesh>
    </group>
  );
}

// ------------------------------------------------------------------ LCD display, annunciator
function Display3D({ c, s }: { c: ControlDef; s: number }) {
  const { bind } = useCommon(c);
  const v = useSim(() => {
    const d = c.display!;
    const on = legendState({ text: '', color: 'white', code: '1', power: d.power, source: '', status: 'verified', noAnnTest: true }, io.get) > 0;
    if (!on) return '';
    const raw = io.get(d.simVar);
    return d.format === 'psi' ? `${(Math.round(raw / 50) * 50).toFixed(0)} PSI` : d.format === 'mhz' ? raw.toFixed(3) : `${raw.toFixed(1)} V`;
  });
  const tex = textTexture(v, { w: 192, h: 64, color: '#ffb84a', bg: '#100a03', size: 30, glow: true });
  return (
    <group>
      <mesh geometry={geo.rbox(1.34 * s, 0.5 * s, 0.012, 0.004)} dispose={null} position={[0, 0, 0.003]} material={M.lcd} />
      <mesh geometry={geo.plane(1.25 * s, 0.42 * s)} dispose={null} {...bind} position={[0, 0, 0.0095]}><meshBasicMaterial map={tex} toneMapped={false} color={v ? [1.6, 1.6, 1.6] : [1, 1, 1]} /></mesh>
    </group>
  );
}

function Ann3D({ c, s }: { c: ControlDef; s: number }) {
  const { bind } = useCommon(c);
  const u = useSim(() => seg(c.upper));
  const tex = legendTexture(u, undefined);
  return <mesh geometry={geo.plane(0.7 * s, 0.7 * s)} dispose={null} {...bind} position={[0, 0, 0.006]}><meshBasicMaterial map={tex} toneMapped={false} color={u?.state ? [2.4, 2.4, 2.4] : [1, 1, 1]} /></mesh>;
}

// ------------------------------------------------------------------ FCU / EFIS knob with window
function Fcu3D({ c, s }: { c: ControlDef; s: number }) {
  const { hover, bind, explore } = useCommon(c);
  const t = useSim(() => {
    const powered = io.get('ELEC_DC_ESS_BUS_IS_POWERED') > 0.5 || io.get('ELEC_DC_2_BUS_IS_POWERED') > 0.5;
    return powered ? fcuText(c, io.get) : { text: '', dot: false };
  });
  const tex = textTexture(`${t.text}${t.dot ? ' •' : ''}`, { w: 192, h: 64, color: '#ffb84a', bg: '#080604', size: 34, glow: true });
  const knob = useRef<THREE.Group>(null);
  const timer = useRef<number | null>(null);
  const act = (a: Parameters<typeof operate>[2]) => { const r = operate(c, io, a); click(r.ok ? (a.type === 'turn' ? 'detent' : 'pb') : 'deny'); if (r.ok && a.type === 'turn' && knob.current) knob.current.rotation.z -= a.steps * 0.26; };
  const R = 0.3 * s;
  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    const local = e.object.worldToLocal(e.point.clone());
    const side = local.x < -R * 0.45 ? -1 : local.x > R * 0.45 ? 1 : 0;
    if (side === 0) timer.current = window.setTimeout(() => { timer.current = null; act({ type: 'pull' }); }, 500); // hold = pull
    startDrag(e, 'x', 14, (d) => { if (timer.current) { window.clearTimeout(timer.current); timer.current = null; } act({ type: 'turn', steps: d }); }, (dragged) => {
      if (dragged) return;
      if (side !== 0) { act({ type: 'turn', steps: side }); return; }
      if (timer.current) { window.clearTimeout(timer.current); timer.current = null; act({ type: 'push' }); }
    });
  };
  return (
    <group>
      <mesh geometry={geo.rbox(1.44 * s, 0.5 * s, 0.012, 0.004)} dispose={null} position={[0, 0.36 * s, 0.003]} material={M.lcd} />
      <mesh geometry={geo.plane(1.3 * s, 0.38 * s)} dispose={null} position={[0, 0.36 * s, 0.0095]}><meshBasicMaterial map={tex} toneMapped={false} color={t.text ? [1.6, 1.6, 1.6] : [1, 1, 1]} /></mesh>
      <group position={[0, -0.18 * s, 0]}>
        <mesh geometry={geo.cylinder(R * 1.12, R * 1.18, 0.006, 36)} dispose={null} position={[0, 0, 0.003]} rotation={[Math.PI / 2, 0, 0]} material={M.skirt}></mesh>
        <Hl id={c.id} hover={hover} r={R * 1.2}>
          <group ref={knob} position={[0, 0, 0.004]}>
            <KnobBody R={R} />
            <mesh geometry={geo.box(R * 0.1, R * 0.4, 0.001)} dispose={null} position={[0, R * 0.55, 0.0285]} material={M.pointer}></mesh>
          </group>
        </Hl>
        <mesh {...bind} position={[0, 0, 0.032]} material={M.hit} geometry={geo.circle(R * 1.3, 24)} dispose={null} onPointerDown={down}
          onWheel={(e) => { e.stopPropagation(); act({ type: 'turn', steps: e.deltaY < 0 ? 1 : -1 }); }}>
        </mesh>
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ generic detented lever (slot)
function Lever3D({ c, s, h }: { c: ControlDef; s: number; h: number }) {
  const { hover, bind, explore } = useCommon(c);
  const label = useSim(() => currentPosition(c, io)?.label ?? '');
  const idx = Math.max(0, c.positions.findIndex((p) => p.label === label));
  const n = c.positions.length;
  const travel = (h - 0.4) * s;
  const y = travel / 2 - (n === 1 ? 0 : (idx / (n - 1)) * travel);
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (ref.current) ref.current.position.y += (y - ref.current.position.y) * (1 - Math.exp(-dt * 12)); });
  const move = (dir: number) => {
    const cur = Math.max(0, c.positions.findIndex((p) => p.label === currentPosition(c, io)?.label));
    const next = c.positions[cur + dir];
    if (!next) { click('deny'); return; }
    const r = operate(c, io, { type: 'select', label: next.label });
    click(r.ok ? 'detent' : 'deny');
  };
  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    const local = e.object.worldToLocal(e.point.clone());
    startDrag(e, 'y', 26, (d) => move(-d), (dragged) => { if (!dragged) move(local.y > y ? -1 : 1); });
  };
  return (
    <group>
      <mesh geometry={geo.box(0.12 * s, travel + 0.2 * s, 0.004)} dispose={null} position={[0, 0, 0.002]} material={M.track}></mesh>
      <Hl id={c.id} hover={hover} r={0.3 * s}>
        <group ref={ref} position={[0, y, 0]}>
          <mesh geometry={geo.rbox(0.55 * s, 0.24 * s, 0.05, 0.008)} dispose={null} position={[0, 0, 0.03]} material={M.metal} castShadow />
        </group>
      </Hl>
      <mesh geometry={geo.plane(0.9 * s, travel + 0.4 * s)} dispose={null} {...bind} onPointerDown={down} position={[0, 0, 0.06]} material={M.hit}></mesh>
    </group>
  );
}

export function Control3D({ c, s, h }: { c: ControlDef; s: number; h: number }) {
  switch (c.kind) {
    case 'pb': case 'guardedPb': case 'firePb': return <Pb3D c={c} s={s} />;
    case 'rotary': case 'knob': return <Knob3D c={c} s={s} />;
    case 'toggle': return <Toggle3D c={c} s={s} />;
    case 'display': return <Display3D c={c} s={s} />;
    case 'annunciator': return <Ann3D c={c} s={s} />;
    case 'fcuKnob': return <Fcu3D c={c} s={s} />;
    case 'lever': return <Lever3D c={c} s={s} h={h} />;
  }
}

// ------------------------------------------------------------------ board: panel faces + controls
/**
 * A cockpit area (overhead, glareshield...) built from panels.json at real size. The light plate
 * captions glow with the area's integral lighting knob (`glowVar`, 0–100) or in night mode.
 */
export function Board({ panels, widthM, position, rotation, compact, name, glowVar }: { panels: PanelDef[]; widthM: number; position: [number, number, number]; rotation: [number, number, number]; compact?: boolean; name: string; glowVar?: string }) {
  const layout: AreaLayout = useMemo(() => layoutArea(panels, { compact }), [panels, compact]);
  const s = widthM / layout.w; // metres per slot
  const tex = useMemo(() => boardTexture(layout), [layout]);
  const glow = useSim(() => {
    const pot = glowVar ? io.get(glowVar) / 100 : 0;
    const night = io.get('TRAINER_3D_NIGHT') > 0.5;
    const powered = io.get('ELEC_AC_1_BUS_IS_POWERED') > 0.5 || io.get('ELEC_DC_ESS_BUS_IS_POWERED') > 0.5;
    return powered ? Math.max(pot, night ? 0.6 : 0) : 0;
  });
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex.map, emissiveMap: tex.glow, emissive: new THREE.Color('#fff1d0'), roughness: 0.72, metalness: 0.06 }), [tex]);
  useEffect(() => { mat.emissiveIntensity = glow * 1.6; }, [glow, mat]);
  const W = layout.w * s, H = layout.h * s;
  return (
    <group position={position} rotation={rotation} name={`board:${name}`}>
      <mesh geometry={geo.rbox(W + 0.024, H + 0.024, 0.024, 0.008)} dispose={null} position={[0, 0, -0.013]} receiveShadow>
        <meshStandardMaterial color="#2c3238" roughness={0.6} metalness={0.3} />
      </mesh>
      <mesh geometry={geo.plane(W, H)} dispose={null} material={mat} receiveShadow></mesh>
      {layout.boxes.flatMap((b) => b.controls.map((pc) => (
        <group key={pc.c.id} position={[(b.x + pc.x - layout.w / 2) * s, -(b.y + pc.y - layout.h / 2) * s, 0]}>
          <Control3D c={pc.c} s={s} h={pc.size.h} />
        </group>
      )))}
    </group>
  );
}

/** Real height in metres of a board for a given width (for placing neighbours). */
export function boardHeight(panels: PanelDef[], widthM: number, compact?: boolean) {
  const l = layoutArea(panels, { compact });
  return (l.h / l.w) * widthM;
}
export { PX_PER_SLOT };
