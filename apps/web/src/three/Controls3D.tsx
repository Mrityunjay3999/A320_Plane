// SPDX-License-Identifier: GPL-3.0-only
// Modelled 3D controls. Each one is driven by the same panel-model code as the 2D panels:
// operate() for every action, legendState() for every light, fcuText() for FCU windows.
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { currentPosition, guardIsOpen, legendState, operate, type ControlDef, type Legend } from '../../../../packages/panel-model/src';
import { io, useSim } from '../sim';
import { useExplore } from '../components/Explore';
import { fcuText } from '../components/Controls';
import { trainingHighlights } from '../components/Training';
import { click } from '../sound';
import { boardTexture, knobAngle, legendTexture, PX_PER_SLOT, textTexture } from './tex';
import { layoutArea, type AreaLayout } from './layout';
import type { PanelDef } from '../../../../packages/panel-model/src';

/** Hovered control (shown in the 3D view bar). */
export const hover3d: { label: string | null } = { label: null };

const M = {
  body: new THREE.MeshStandardMaterial({ color: '#1b1f23', roughness: 0.55, metalness: 0.2 }),
  bezel: new THREE.MeshStandardMaterial({ color: '#3a4249', roughness: 0.5, metalness: 0.4 }),
  knob: new THREE.MeshStandardMaterial({ color: '#15181b', roughness: 0.35, metalness: 0.3 }),
  knobSkirt: new THREE.MeshStandardMaterial({ color: '#2a2f34', roughness: 0.4, metalness: 0.5 }),
  pointer: new THREE.MeshBasicMaterial({ color: '#f2f2ee' }),
  metal: new THREE.MeshStandardMaterial({ color: '#c3c8cd', roughness: 0.25, metalness: 0.85 }),
  guard: new THREE.MeshStandardMaterial({ color: '#b3261e', roughness: 0.5, transparent: true, opacity: 0.85 }),
  hl: new THREE.MeshBasicMaterial({ color: '#29d3ff', transparent: true, opacity: 0.85 }),
  hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  lcd: new THREE.MeshStandardMaterial({ color: '#0d0f10', roughness: 0.2, metalness: 0.1 }),
};

function seg(l: Legend | undefined) { return l ? { text: l.text, color: l.color, state: legendState(l, io.get) } : undefined; }

/** Common pointer behaviour: right-click / Explore mode opens the control card; hover shows the label. */
function useCommon(c: ControlDef) {
  const explore = useExplore();
  const [hover, setHover] = useState(false);
  return {
    hover,
    explore,
    bind: {
      name: `ctl3d:${c.id}`,
      onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHover(true); hover3d.label = `${c.label}`; document.body.style.cursor = 'pointer'; },
      onPointerOut: () => { setHover(false); hover3d.label = null; document.body.style.cursor = ''; },
      onContextMenu: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); e.nativeEvent.preventDefault(); explore.open(c.id); },
    },
  };
}

/** Pulsing ring for training highlights (guided mode) and a faint hover ring. */
function Ring({ id, r, hover }: { id: string; r: number; hover: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const hl = trainingHighlights.ids.includes(id);
    ref.current.visible = hl || hover;
    (ref.current.material as THREE.MeshBasicMaterial).opacity = hl ? 0.5 + 0.45 * Math.sin(clock.elapsedTime * 6) : 0.35;
  });
  return <mesh ref={ref} position={[0, 0, 0.002]} material={M.hl.clone()}><ringGeometry args={[r * 0.95, r * 1.12, 40]} /></mesh>;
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
  const guardRef = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (guardRef.current) guardRef.current.rotation.x += ((st.guard ? -1.9 : 0) - guardRef.current.rotation.x) * (1 - Math.exp(-dt * 14));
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
  const depth = 0.2 * s, travel = st.pressed ? -0.05 * s : 0;
  return (
    <group>
      <mesh position={[0, 0, 0.01 * s]} material={M.bezel}><boxGeometry args={[size * 1.12, size * 1.12, 0.02 * s]} /></mesh>
      <group position={[0, 0, travel]} {...bind} onPointerDown={act} onPointerUp={release}>
        <mesh position={[0, 0, depth / 2]} material={M.body}><boxGeometry args={[size, size, depth]} /></mesh>
        <mesh position={[0, 0, depth + 0.0005]}><planeGeometry args={[size * 0.94, size * 0.94]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
      </group>
      {c.guard && (
        <group ref={guardRef} position={[0, size * 0.62, depth + 0.012 * s]}>
          <mesh position={[0, -size * 0.62, 0.01 * s]} material={M.guard} onPointerDown={(e) => { e.stopPropagation(); operate(c, io, { type: 'guard', open: !guardIsOpen(c, io) }); click('guard'); }}>
            <boxGeometry args={[size * 1.25, size * 1.25, 0.03 * s]} />
          </mesh>
        </group>
      )}
      <Ring id={c.id} r={size * 0.72} hover={hover} />
    </group>
  );
}

// ------------------------------------------------------------------ rotary selector / knob
function Knob3D({ c, s }: { c: ControlDef; s: number }) {
  const { hover, bind, explore } = useCommon(c);
  const label = useSim(() => currentPosition(c, io)?.label ?? '');
  const idx = Math.max(0, c.positions.findIndex((p) => p.label === label));
  const ref = useRef<THREE.Group>(null);
  const target = -knobAngle(idx, c.positions.length);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.z += (target - ref.current.rotation.z) * (1 - Math.exp(-dt * 14)); });
  const act = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    const local = e.object.worldToLocal(e.point.clone());
    const dir = local.x < 0 ? -1 : 1;
    const next = c.positions[idx + dir];
    if (!next) { click('deny'); return; }
    const r = operate(c, io, { type: 'select', label: next.label });
    click(r.ok ? 'detent' : 'deny');
  };
  const R = 0.24 * s;
  return (
    <group>
      <mesh position={[0, 0, 0.004]} rotation={[Math.PI / 2, 0, 0]} material={M.knobSkirt}><cylinderGeometry args={[R * 1.15, R * 1.2, 0.008, 32]} /></mesh>
      <group ref={ref} position={[0, 0, 0.008]}>
        <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]} material={M.knob}><cylinderGeometry args={[R * 0.82, R, 0.024, 32]} /></mesh>
        <mesh position={[0, R * 0.45, 0.0245]} material={M.pointer}><boxGeometry args={[R * 0.16, R * 0.9, 0.001]} /></mesh>
      </group>
      <mesh {...bind} onPointerDown={act} position={[0, 0, 0.02]} material={M.hit}><circleGeometry args={[R * 1.6, 24]} /></mesh>
      <Ring id={c.id} r={R * 1.3} hover={hover} />
    </group>
  );
}

// ------------------------------------------------------------------ toggle switch (bat handle)
function Toggle3D({ c, s }: { c: ControlDef; s: number }) {
  const { hover, bind, explore } = useCommon(c);
  const label = useSim(() => currentPosition(c, io)?.label ?? '');
  const idx = Math.max(0, c.positions.findIndex((p) => p.label === label));
  const n = c.positions.length;
  const target = n === 1 ? 0 : 0.6 - (idx / (n - 1)) * 1.2; // first position = handle up
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.x += (-target - ref.current.rotation.x) * (1 - Math.exp(-dt * 18)); });
  const act = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    const local = e.object.worldToLocal(e.point.clone());
    const next = c.positions[idx + (local.y > 0 ? -1 : 1)];
    if (!next) { click('deny'); return; }
    const r = operate(c, io, { type: 'select', label: next.label });
    click(r.ok ? 'toggle' : 'deny');
  };
  const release = () => { if (c.springReturn !== undefined) operate(c, io, { type: 'release' }); };
  const L = 0.34 * s;
  return (
    <group position={[-0.12 * s, 0, 0]}>
      <mesh position={[0, 0, 0.003]} rotation={[Math.PI / 2, 0, 0]} material={M.metal}><cylinderGeometry args={[0.1 * s, 0.12 * s, 0.006, 20]} /></mesh>
      <group ref={ref} position={[0, 0, 0.006]}>
        <mesh position={[0, 0, L / 2]} rotation={[Math.PI / 2, 0, 0]} material={M.metal}><cylinderGeometry args={[0.035 * s, 0.05 * s, L, 12]} /></mesh>
        <mesh position={[0, 0, L]} material={M.metal}><sphereGeometry args={[0.06 * s, 12, 10]} /></mesh>
      </group>
      <mesh {...bind} onPointerDown={act} onPointerUp={release} position={[0, 0, 0.02]} material={M.hit}><planeGeometry args={[0.5 * s, 1.0 * s]} /></mesh>
      <Ring id={c.id} r={0.3 * s} hover={hover} />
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
  const tex = textTexture(v, { w: 192, h: 64, color: '#ffb84a', bg: '#140c04', size: 30, glow: true });
  return <mesh {...bind} position={[0, 0, 0.004]}><planeGeometry args={[1.25 * s, 0.42 * s]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>;
}

function Ann3D({ c, s }: { c: ControlDef; s: number }) {
  const { bind } = useCommon(c);
  const u = useSim(() => seg(c.upper));
  const tex = legendTexture(u, undefined);
  return <mesh {...bind} position={[0, 0, 0.006]}><planeGeometry args={[0.7 * s, 0.7 * s]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>;
}

// ------------------------------------------------------------------ FCU / EFIS knob with window
function Fcu3D({ c, s }: { c: ControlDef; s: number }) {
  const { hover, bind, explore } = useCommon(c);
  const t = useSim(() => {
    const powered = io.get('ELEC_DC_ESS_BUS_IS_POWERED') > 0.5 || io.get('ELEC_DC_2_BUS_IS_POWERED') > 0.5;
    return powered ? fcuText(c, io.get) : { text: '', dot: false };
  });
  const tex = textTexture(`${t.text}${t.dot ? ' •' : ''}`, { w: 192, h: 64, color: '#ffb84a', bg: '#0a0806', size: 34, glow: true });
  const knob = useRef<THREE.Group>(null);
  const timer = useRef<number | null>(null);
  const act = (a: Parameters<typeof operate>[2]) => { const r = operate(c, io, a); click(r.ok ? (a.type === 'turn' ? 'detent' : 'pb') : 'deny'); if (r.ok && a.type === 'turn' && knob.current) knob.current.rotation.z -= a.steps * 0.26; };
  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    const local = e.object.worldToLocal(e.point.clone());
    const R = 0.3 * s;
    if (local.x < -R * 0.45) { act({ type: 'turn', steps: -1 }); return; }
    if (local.x > R * 0.45) { act({ type: 'turn', steps: 1 }); return; }
    timer.current = window.setTimeout(() => { timer.current = null; act({ type: 'pull' }); }, 500); // long press = pull
  };
  const up = () => { if (timer.current) { window.clearTimeout(timer.current); timer.current = null; act({ type: 'push' }); } };
  const R = 0.3 * s;
  return (
    <group>
      <mesh position={[0, 0.36 * s, 0.003]} material={M.lcd}><boxGeometry args={[1.4 * s, 0.46 * s, 0.006]} /></mesh>
      <mesh position={[0, 0.36 * s, 0.0065]}><planeGeometry args={[1.3 * s, 0.38 * s]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
      <group position={[0, -0.18 * s, 0]}>
        <mesh position={[0, 0, 0.004]} rotation={[Math.PI / 2, 0, 0]} material={M.knobSkirt}><cylinderGeometry args={[R * 1.1, R * 1.15, 0.008, 36]} /></mesh>
        <group ref={knob} position={[0, 0, 0.008]}>
          <mesh position={[0, 0, 0.014]} rotation={[Math.PI / 2, 0, 0]} material={M.knob}><cylinderGeometry args={[R * 0.9, R, 0.028, 36]} /></mesh>
          <mesh position={[0, R * 0.5, 0.0285]} material={M.pointer}><boxGeometry args={[R * 0.1, R * 0.5, 0.001]} /></mesh>
        </group>
        <mesh {...bind} position={[0, 0, 0.03]} material={M.hit} onPointerDown={down} onPointerUp={up}
          onWheel={(e) => { e.stopPropagation(); act({ type: 'turn', steps: e.deltaY < 0 ? 1 : -1 }); }}>
          <circleGeometry args={[R * 1.3, 24]} />
        </mesh>
        <Ring id={c.id} r={R * 1.2} hover={hover} />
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
  const act = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (explore.mode) { explore.open(c.id); return; }
    const local = e.object.worldToLocal(e.point.clone());
    const next = c.positions[idx + (local.y > y ? -1 : 1)];
    if (!next) { click('deny'); return; }
    const r = operate(c, io, { type: 'select', label: next.label });
    click(r.ok ? 'detent' : 'deny');
  };
  return (
    <group>
      <mesh position={[0, 0, 0.002]} material={M.body}><boxGeometry args={[0.12 * s, travel + 0.2 * s, 0.004]} /></mesh>
      <group ref={ref} position={[0, y, 0]}>
        <mesh position={[0, 0, 0.03]} material={M.metal}><boxGeometry args={[0.5 * s, 0.22 * s, 0.05]} /></mesh>
      </group>
      <mesh {...bind} onPointerDown={act} position={[0, 0, 0.06]} material={M.hit}><planeGeometry args={[0.9 * s, travel + 0.4 * s]} /></mesh>
      <Ring id={c.id} r={0.3 * s} hover={hover} />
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
/** A cockpit area (overhead, glareshield...) built from panels.json at real size. */
export function Board({ panels, widthM, position, rotation, compact, name }: { panels: PanelDef[]; widthM: number; position: [number, number, number]; rotation: [number, number, number]; compact?: boolean; name: string }) {
  const layout: AreaLayout = useMemo(() => layoutArea(panels, { compact }), [panels, compact]);
  const s = widthM / layout.w; // metres per slot
  const tex = useMemo(() => boardTexture(layout), [layout]);
  const W = layout.w * s, H = layout.h * s;
  return (
    <group position={position} rotation={rotation} name={`board:${name}`}>
      <mesh position={[0, 0, -0.012]} receiveShadow><boxGeometry args={[W + 0.02, H + 0.02, 0.02]} /><meshStandardMaterial color="#2a3036" roughness={0.8} /></mesh>
      <mesh><planeGeometry args={[W, H]} /><meshStandardMaterial map={tex} roughness={0.75} metalness={0.05} /></mesh>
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
