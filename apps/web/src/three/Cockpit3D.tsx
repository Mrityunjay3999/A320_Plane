// SPDX-License-Identifier: GPL-3.0-only
// 3D flight deck (SPEC 10A), seen from the captain's seat. Everything is modelled in WebGL:
// - cockpit shell, windshield, glareshield, consoles, seats, sidesticks, tiller, rudder pedals
//   (original procedural geometry, approximate A320 proportions; no MSFS or Airbus assets)
// - every panel control as a 3D pushbutton / selector / toggle / knob / lever (Controls3D.tsx),
//   driven by the same operate() and FBW light logic as the 2D panels
// - PFD, ND, E/WD, SD, ISIS and MCDU screens as live textures of the real displays (Devices3D.tsx)
import { Stars, useContextBridge } from '@react-three/drei';
import { Bloom, EffectComposer, N8AO, Outline, Selection, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { geo } from './geo';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { operate } from '../../../../packages/panel-model/src';
import { CONTROLS, DATA, io, useSim } from '../sim';
import { EcamContext } from '../components/Ecam';
import { ExploreContext } from '../components/Explore';
import { click } from '../sound';
import { Board, boardHeight, gfx, Hl, hover3d, startDrag } from './Controls3D';
import { canvasTexture } from './tex';
import { currentPosition } from '../../../../packages/panel-model/src';
import { Device3D, DisplayFarm, Screen3D } from './Devices3D';

// ------------------------------------------------------------------ eye points and quick views
export interface View3D { name: string; key: string; pos: [number, number, number]; yaw: number; pitch: number; fov: number }
const CAPT_EYE: [number, number, number] = [-0.53, 1.18, 0.08];
export const VIEWS_3D: View3D[] = [
  { name: 'Captain seat', key: 'c', pos: CAPT_EYE, yaw: 0, pitch: -0.2, fov: 70 },
  { name: 'First officer seat', key: 'f', pos: [0.53, 1.18, 0.08], yaw: 0, pitch: -0.2, fov: 70 },
  { name: 'Overhead (forward)', key: 'o', pos: [-0.3, 1.18, 0.12], yaw: -0.3, pitch: 1.0, fov: 70 },
  { name: 'Overhead (aft)', key: 'a', pos: [-0.2, 1.25, 0.0], yaw: Math.PI + 0.3, pitch: 1.0, fov: 66 },
  { name: 'Glareshield / FCU', key: 'g', pos: [-0.15, 1.2, -0.15], yaw: -0.1, pitch: -0.3, fov: 58 },
  { name: 'Main panel / ECAM', key: 'm', pos: [-0.25, 1.12, -0.05], yaw: -0.3, pitch: -0.42, fov: 60 },
  { name: 'Pedestal', key: 'd', pos: [-0.3, 1.2, 0.15], yaw: -0.4, pitch: -0.9, fov: 66 },
  { name: 'Outside (windshield)', key: 'x', pos: CAPT_EYE, yaw: 0, pitch: 0.08, fov: 75 },
];

export type Quality = 'high' | 'medium' | 'low';
function loadQuality(): Quality { try { const q = localStorage.getItem('a320pt.gfx'); return q === 'medium' || q === 'low' ? q : 'high'; } catch { return 'high'; } }

const cam = { yaw: 0, pitch: -0.2, fov: 70, pos: new THREE.Vector3(...CAPT_EYE), target: { ...VIEWS_3D[0] }, view: 'Captain seat', fps: 0, frames: 0 };
declare global { interface Window { __a320_3d?: { view: string; fps: number; pos: number[]; yaw: number; pitch: number; tla: number[]; get(n: string): number; setView(k: string): void } } }

export function setView3D(key: string) {
  const v = VIEWS_3D.find((x) => x.key === key);
  if (!v) return false;
  cam.target = { ...v };
  cam.view = v.name;
  return true;
}

/** Fly the camera to face a panel/screen (double-click), keeping it readable. Space returns to the seat. */
export function focusOn(obj: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const q = obj.getWorldQuaternion(new THREE.Quaternion());
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize();
  const extent = Math.max(0.12, Math.min(0.9, Math.max(size.x, size.y, size.z)));
  const fov = 50;
  const dist = Math.max(0.22, (extent * 0.62) / Math.tan(((fov / 2) * Math.PI) / 180));
  const pos = center.clone().addScaledVector(normal, dist);
  const d = center.clone().sub(pos);
  cam.target = { name: 'Zoom', key: '', pos: pos.toArray() as [number, number, number], yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), fov };
  cam.view = `Zoom: ${obj.name.split(':')[1] ?? 'panel'}`;
}

/** Head movement: drag to look around (seated, the eye stays put), wheel to zoom. */
function CameraRig() {
  const { camera, gl } = useThree();
  const last = useRef(performance.now());
  useEffect(() => {
    const el = gl.domElement;
    let drag: { x: number; y: number; moved: boolean } | null = null;
    const down = (e: PointerEvent) => { if (e.button === 0 && !hover3d.label && !hover3d.captured) drag = { x: e.clientX, y: e.clientY, moved: false }; };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      cam.target.yaw -= dx * 0.004;
      cam.target.pitch = Math.max(-1.45, Math.min(1.45, cam.target.pitch - dy * 0.004));
      drag.x = e.clientX; drag.y = e.clientY;
      cam.view = 'Free look';
    };
    const up = () => { drag = null; };
    const wheel = (e: WheelEvent) => { if (hover3d.id) return; cam.target.fov = Math.max(25, Math.min(95, cam.target.fov + Math.sign(e.deltaY) * 4)); e.preventDefault(); };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); el.removeEventListener('wheel', wheel); };
  }, [gl]);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 6);
    const t = cam.target;
    cam.yaw += (t.yaw - cam.yaw) * k;
    cam.pitch += (t.pitch - cam.pitch) * k;
    cam.fov += (t.fov - cam.fov) * k;
    cam.pos.lerp(new THREE.Vector3(...t.pos), k);
    camera.position.copy(cam.pos);
    camera.rotation.set(cam.pitch, cam.yaw, 0, 'YXZ');
    const pc = camera as unknown as THREE.PerspectiveCamera;
    if (Math.abs(pc.fov - cam.fov) > 0.01) { pc.fov = cam.fov; pc.updateProjectionMatrix(); }
    cam.frames++;
    const now = performance.now();
    if (now - last.current > 1000) { cam.fps = Math.round((cam.frames * 1000) / (now - last.current)); cam.frames = 0; last.current = now; }
  });
  return null;
}

// ------------------------------------------------------------------ materials and shell
const mat = {
  panel: new THREE.MeshStandardMaterial({ color: '#56616b', roughness: 0.8 }),
  lining: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, side: THREE.DoubleSide }),
  dark: new THREE.MeshStandardMaterial({ color: '#2a3036', roughness: 0.85 }),
  hood: new THREE.MeshStandardMaterial({ color: '#30363c', roughness: 0.95, side: THREE.DoubleSide }),
  frame: new THREE.MeshStandardMaterial({ color: '#69737c', roughness: 0.6, metalness: 0.2 }),
  floor: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }),
  seat: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }),
  seatFrame: new THREE.MeshStandardMaterial({ color: '#4d555c', roughness: 0.5, metalness: 0.5 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#cfe4f5', transparent: true, opacity: 0.08, roughness: 0, metalness: 0, side: THREE.DoubleSide, depthWrite: false }),
  lever: new THREE.MeshStandardMaterial({ color: '#b9bfc5', metalness: 0.6, roughness: 0.38, envMapIntensity: 0.6 }),
  knob: new THREE.MeshStandardMaterial({ color: '#1c1f22', roughness: 0.4, metalness: 0.2 }),
  flapHandle: new THREE.MeshStandardMaterial({ color: '#cfd3d6', roughness: 0.5, metalness: 0.2, envMapIntensity: 0.6 }),
  rubber: new THREE.MeshStandardMaterial({ color: '#141618', roughness: 0.9 }),
  red: new THREE.MeshStandardMaterial({ color: '#b3261e' }),
  hl: new THREE.MeshStandardMaterial({ color: '#29d3ff', emissive: '#29d3ff', emissiveIntensity: 0.6 }),
  hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
};

/** Rounded box (every shell part has softened edges, like moulded cockpit trim). */
function Box({ p, s, r = [0, 0, 0], m = mat.panel, round = 0.012 }: { p: [number, number, number]; s: [number, number, number]; r?: [number, number, number]; m?: THREE.Material; round?: number }) {
  const rad = Math.min(round, Math.min(...s) / 2.2);
  return <mesh geometry={geo.rbox(s[0], s[1], s[2], rad, 3)} dispose={null} position={p} rotation={r} material={m} castShadow receiveShadow />;
}

/** Procedural noise texture (carpet, lining, seat fabric). */
function noiseTex(base: string, amount: number, size = 256, repeat = 4) {
  const { ctx, tex } = canvasTexture(size, size);
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * amount; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat, repeat); tex.needsUpdate = true;
  return tex;
}

/** Quad from 4 corner points. */
function Quad({ pts, m }: { pts: [number, number, number][]; m: THREE.Material }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const [a, b, c, d] = pts;
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.computeVertexNormals();
    return g;
  }, [pts]);
  return <mesh geometry={geo} material={m} />;
}

function Seat({ x }: { x: number }) {
  return (
    <group position={[x, 0, 0.42]}>
      <Box p={[0, 0.22, 0]} s={[0.12, 0.44, 0.12]} m={mat.seatFrame} />
      <Box p={[0, 0.47, 0]} s={[0.5, 0.11, 0.5]} m={mat.seat} />
      <Box p={[0, 0.9, 0.26]} s={[0.5, 0.78, 0.13]} r={[-0.12, 0, 0]} m={mat.seat} />
      <Box p={[0, 1.36, 0.33]} s={[0.3, 0.2, 0.12]} r={[-0.12, 0, 0]} m={mat.seat} />
      {[-1, 1].map((s) => <Box key={s} p={[s * 0.27, 0.66, 0.02]} s={[0.06, 0.06, 0.38]} m={mat.seatFrame} />)}
    </group>
  );
}

function Sidestick({ x }: { x: number }) {
  const s = Math.sign(x);
  return (
    <group position={[x, 0.7, -0.08]}>
      <mesh geometry={geo.cylinder(0.045, 0.05, 0.02, 20)} dispose={null} material={mat.rubber}></mesh>
      <mesh geometry={geo.sphere(0.035, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)} dispose={null} position={[0, 0.01, 0]} material={mat.rubber}></mesh>
      <group rotation={[0.2, 0, -s * 0.12]}>
        <mesh geometry={geo.cylinder(0.018, 0.024, 0.16, 16)} dispose={null} position={[0, 0.1, 0]} material={mat.knob}></mesh>
        <mesh geometry={geo.sphere(0.026, 16, 12)} dispose={null} position={[0, 0.19, -0.01]} scale={[1, 1.4, 1.1]} material={mat.knob}></mesh>
        <mesh geometry={geo.cylinder(0.007, 0.007, 0.006, 12)} dispose={null} position={[-s * 0.012, 0.225, 0.004]} material={mat.red}></mesh>
      </group>
    </group>
  );
}

function Tiller({ x }: { x: number }) {
  return (
    <group position={[x, 0.705, -0.34]} rotation={[-0.2, 0, 0]}>
      <mesh geometry={geo.torus(0.05, 0.008, 8, 28)} dispose={null} rotation={[Math.PI / 2, 0, 0]} material={mat.knob}></mesh>
      <mesh geometry={geo.cylinder(0.008, 0.008, 0.03, 8)} dispose={null} position={[0.03, 0.015, 0]} material={mat.knob}></mesh>
    </group>
  );
}

function Pedals({ x }: { x: number }) {
  return (
    <group position={[x, 0.17, -0.62]}>
      {[-0.11, 0.11].map((dx) => <Box key={dx} p={[dx, 0, 0]} s={[0.09, 0.2, 0.02]} r={[-0.5, 0, 0]} m={mat.rubber} />)}
    </group>
  );
}

/** Glareshield hood: a moulded profile (rounded lip) extruded across the cockpit. */
function Hood() {
  const geo = useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.9, 1.12); sh.lineTo(-0.74, 1.125);
    sh.quadraticCurveTo(-0.695, 1.128, -0.695, 1.1); sh.quadraticCurveTo(-0.695, 1.08, -0.72, 1.078);
    sh.lineTo(-0.9, 1.07); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: 1.9, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.006, bevelSegments: 3, curveSegments: 12 });
  }, []);
  return <mesh geometry={geo} rotation={[0, -Math.PI / 2, 0]} position={[0.95, 0, 0]} material={mat.hood} castShadow receiveShadow />;
}

function Shell() {
  useMemo(() => {
    mat.floor.map = noiseTex('#33383c', 26, 256, 8);
    mat.seat.map = noiseTex('#2f3a48', 30, 128, 3);
    mat.lining.map = noiseTex('#6c767f', 8, 256, 3);
  }, []);
  // Cabin lining: ceiling, rear bulkhead and side walls with openings for the side windows.
  const yb = 1.12, yt = 1.55, zb = -0.86, zt = -0.66; // windshield bottom/top edge
  return (
    <group>
      <Box p={[0, 1.98, 0.2]} s={[2.3, 0.04, 2.2]} m={mat.lining} />
      <Box p={[0, 1.0, 1.0]} s={[2.3, 2.0, 0.04]} m={mat.lining} />
      {[-1, 1].map((s) => (
        <group key={`w${s}`}>
          <Box p={[s * 1.15, 0.54, 0.15]} s={[0.04, 1.08, 1.9]} m={mat.lining} />
          <Box p={[s * 1.15, 1.76, 0.15]} s={[0.04, 0.44, 1.9]} m={mat.lining} />
          <Box p={[s * 1.15, 1.3, 0.75]} s={[0.04, 0.5, 0.5]} m={mat.lining} />
          <Box p={[s * 0.9, 1.75, -0.7]} s={[0.5, 0.4, 0.04]} r={[0.3, 0, 0]} m={mat.lining} />
        </group>
      ))}
      <Box p={[0, 0, 0]} s={[2.4, 0.04, 2.4]} m={mat.floor} />
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* front windshield pane, side window, sliding window and frames */}
          <Quad pts={[[s * 0.8, yb, zb], [s * 0.02, yb, zb - 0.1], [s * 0.02, yt, zt - 0.08], [s * 0.8, yt, zt]]} m={mat.glass} />
          <Box p={[s * 0.85, 1.33, -0.62]} s={[0.07, 0.48, 0.07]} r={[0.35, s * 0.6, 0]} m={mat.frame} />
          <mesh geometry={geo.plane(0.5, 0.42)} dispose={null} position={[s * 1.0, 1.3, -0.34]} rotation={[0, -s * 1.25, 0]} material={mat.glass}></mesh>
          <Box p={[s * 1.08, 1.3, -0.08]} s={[0.07, 0.48, 0.07]} m={mat.frame} />
          <mesh geometry={geo.plane(0.46, 0.4)} dispose={null} position={[s * 1.12, 1.28, 0.2]} rotation={[0, -s * Math.PI / 2, 0]} material={mat.glass}></mesh>
          {/* lateral console with sidestick and tiller */}
          <Box p={[s * 0.93, 0.6, -0.05]} s={[0.3, 0.16, 0.85]} m={mat.dark} />
          <Box p={[s * 0.93, 0.685, -0.05]} s={[0.3, 0.01, 0.85]} m={mat.panel} />
          <Sidestick x={s * 0.9} />
          <Tiller x={s * 0.9} />
          <Pedals x={s * 0.53} />
          <Seat x={s * 0.53} />
        </group>
      ))}
      <Box p={[0, 1.33, -0.92]} s={[0.07, 0.5, 0.07]} r={[0.38, 0, 0]} m={mat.frame} />
      <Box p={[0, 1.57, -0.66]} s={[1.7, 0.06, 0.08]} m={mat.frame} />
      {/* glareshield hood: from the windshield bottom to above the FCU */}
      <Hood />
      <Box p={[0, 1.035, -0.735]} s={[1.9, 0.11, 0.05]} r={[-0.3, 0, 0]} m={mat.panel} />
      {/* main instrument panel body and knee panels */}
      <Box p={[0, 0.78, -0.79]} s={[1.95, 0.56, 0.06]} r={[-0.15, 0, 0]} m={mat.panel} />
      <Box p={[0, 0.3, -0.75]} s={[1.95, 0.42, 0.1]} m={mat.dark} />
      {/* pedestal body */}
      <Box p={[0, 0.27, 0.05]} s={[0.5, 0.54, 1.5]} m={mat.dark} />
      <Box p={[0, 0.5, -0.62]} s={[0.5, 0.24, 0.14]} r={[-0.5, 0, 0]} m={mat.dark} />
      {/* overhead housing */}
      <Box p={[0, 1.88, 0.05]} s={[1.2, 0.08, 1.5]} r={[-0.18, 0, 0]} m={mat.dark} />
    </group>
  );
}

// ------------------------------------------------------------------ pedestal lever quadrant (3D levers)
function useLever(id: string) {
  const c = CONTROLS.get(id)!;
  const value = useSim(() => (c.simVar ? io.get(c.simVar) : 0));
  const idx = c.positions.reduce((b, p, i) => (Math.abs(p.value - value) < Math.abs(c.positions[b].value - value) ? i : b), 0);
  /** Move one detent toward the front (+1) or back (−1). Detent order: first = forward-most. */
  const step = (dir: 1 | -1) => {
    const v = c.simVar ? io.get(c.simVar) : 0;
    const cur = c.positions.reduce((b, p, i) => (Math.abs(p.value - v) < Math.abs(c.positions[b].value - v) ? i : b), 0);
    const next = c.positions[Math.max(0, Math.min(c.positions.length - 1, cur - dir))];
    if (next && operate(c, io, { type: 'select', label: next.label }).ok) click('detent');
  };
  return { c, value, idx, step };
}

function Lever({ id, position, angleOf, length = 0.13, handle = 'bar' }: { id: string; position: [number, number, number]; angleOf: (v: number, l: ReturnType<typeof useLever>) => number; length?: number; handle?: 'bar' | 'knob' | 'flap' }) {
  const l = useLever(id);
  const ref = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const target = angleOf(l.value, l);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.x += (target - ref.current.rotation.x) * (1 - Math.exp(-dt * 12)); });
  const over = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHover(true); hover3d.label = l.c.label; hover3d.id = id; hover3d.hint = 'Drag the handle, or click ahead of / behind it, to move one detent'; document.body.style.cursor = 'grab'; };
  const out = () => { setHover(false); hover3d.label = null; hover3d.id = null; hover3d.hint = null; document.body.style.cursor = ''; };
  const grab = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); if (e.button !== 0) return; document.body.style.cursor = 'grabbing'; startDrag(e, 'y', 30, (d) => l.step(d > 0 ? 1 : -1), () => { document.body.style.cursor = 'grab'; }); };
  return (
    <group position={position} name={`lever3d:${id}`} userData={{ control: id, angle: target }}>
      <group ref={ref} rotation={[target, 0, 0]}>
        <mesh geometry={geo.box(0.012, length, 0.018)} dispose={null} position={[0, length / 2, 0]} material={mat.lever}></mesh>
        <Hl id={id} hover={hover} r={0.0001}>
          {handle === 'knob' ? <mesh geometry={geo.sphere(0.022, 20, 14)} dispose={null} position={[0, length, 0]} material={mat.knob} name={`lever3d-handle:${id}`} castShadow onPointerDown={grab} onPointerOver={over} onPointerOut={out}></mesh>
            : <mesh geometry={geo.rbox(...(handle === 'flap' ? [0.05, 0.03, 0.04] : [0.09, 0.03, 0.045]) as [number, number, number], 0.008)} dispose={null} position={[0, length, 0]} material={handle === 'flap' ? mat.flapHandle : mat.lever} name={`lever3d-handle:${id}`} castShadow onPointerDown={grab} onPointerOver={over} onPointerOut={out} />}
        </Hl>
      </group>
      <mesh position={[0, length * 0.7, -0.035]} material={mat.hit} userData={{ xrStep: () => l.step(1) }} onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) l.step(1); }} onPointerOver={over} onPointerOut={out} name={`lever3d-fwd:${id}`} geometry={geo.box(0.045, length * 0.6, 0.035)} dispose={null} />
      <mesh position={[0, length * 0.7, 0.035]} material={mat.hit} userData={{ xrStep: () => l.step(-1) }} onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) l.step(-1); }} onPointerOver={over} onPointerOut={out} name={`lever3d-aft:${id}`} geometry={geo.box(0.045, length * 0.6, 0.035)} dispose={null} />
    </group>
  );
}

function Quadrant() {
  const thr = (v: number) => -(v / 45) * 0.9 + 0.25;
  const idxAngle = (_v: number, l: ReturnType<typeof useLever>) => -0.6 + (l.idx / Math.max(1, l.c.positions.length - 1)) * 1.2;
  return (
    <group position={[0, 0.555, -0.25]} rotation={[-0.06, 0, 0]}>
      <Box p={[0, -0.01, 0.03]} s={[0.48, 0.02, 0.32]} m={mat.panel} />
      {[-0.06, 0.06].map((x) => <Box key={x} p={[x, 0, 0.0]} s={[0.02, 0.012, 0.24]} m={mat.dark} />)}
      <Lever id="thr.lever1" position={[-0.06, 0, 0]} angleOf={thr} />
      <Lever id="thr.lever2" position={[0.06, 0, 0]} angleOf={thr} />
      <Lever id="spdbrk.lever" position={[-0.19, 0, 0.02]} angleOf={idxAngle} length={0.09} handle="knob" />
      <Lever id="flaps.lever" position={[0.19, 0, 0.02]} angleOf={(v, l) => -idxAngle(v, l)} length={0.09} handle="flap" />
      <Lever id="parkbrk" position={[0, 0, 0.1]} angleOf={(v) => (v > 0.5 ? -0.5 : 0.4)} length={0.045} handle="knob" />
    </group>
  );
}

// ------------------------------------------------------------------ lights, outside
function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    (scene as unknown as { environmentIntensity: number }).environmentIntensity = 0.55;
    return () => { env.dispose(); pm.dispose(); };
  }, [gl, scene]);
  return null;
}

function Lights() {
  const dome = useSim(() => io.get('INTLT_DOME_POSITION'));
  const night = useSim(() => io.get('TRAINER_3D_NIGHT') > 0.5);
  return (
    <>
      <hemisphereLight args={[night ? '#203048' : '#dfeeff', '#3a3a3a', night ? 0.12 : 0.5]} />
      <directionalLight position={[2.2, 4.5, -3.5]} intensity={night ? 0.03 : 1.5} color="#fff3e0" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.02}
        shadow-camera-left={-1.6} shadow-camera-right={1.6} shadow-camera-top={1.6} shadow-camera-bottom={-1.6} shadow-camera-near={0.5} shadow-camera-far={9} />
      <pointLight position={[0, 1.75, 0.15]} intensity={dome === 2 ? 2.5 : dome === 1 ? 1 : 0} distance={3} color="#fff2dd" />
      <pointLight position={[0, 1.5, 0.1]} intensity={night ? 0.5 : 0} distance={2.5} color="#ffe6c4" />
    </>
  );
}

function runwayTexture() {
  const { ctx, tex } = canvasTexture(256, 2048);
  ctx.fillStyle = '#34373a'; ctx.fillRect(0, 0, 256, 2048);
  const img = ctx.getImageData(0, 0, 256, 2048);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 18; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = '#e9e9e4';
  ctx.fillRect(8, 0, 4, 2048); ctx.fillRect(244, 0, 4, 2048); // edge lines
  for (let y = 0; y < 2048; y += 96) ctx.fillRect(124, y, 8, 52); // centre line
  for (let i = 0; i < 12; i++) ctx.fillRect(24 + i * 18 + (i >= 6 ? 12 : 0), 1960, 10, 80); // threshold piano keys
  ctx.fillRect(60, 1700, 26, 120); ctx.fillRect(170, 1700, 26, 120); // aiming points
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.RepeatWrapping; tex.needsUpdate = true;
  return tex;
}

/** Clean gradient sky with a sun disc (zenith blue → pale horizon). */
function SkyDome() {
  const m = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: { sun: { value: new THREE.Vector3(0.35, 0.55, -0.76).normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 sun;
      void main(){ float h = clamp(vDir.y, -0.05, 1.0);
        vec3 zenith = vec3(0.16,0.40,0.78), horizon = vec3(0.74,0.84,0.93);
        vec3 c = mix(horizon, zenith, pow(max(h,0.0), 0.55));
        float d = max(dot(normalize(vDir), sun), 0.0);
        c += vec3(1.0,0.92,0.75) * (pow(d, 900.0) * 6.0 + pow(d, 12.0) * 0.18);
        gl_FragColor = vec4(c, 1.0); }`,
  }), []);
  return <mesh geometry={geo.sphere(4200, 32, 16)} dispose={null} material={m}></mesh>;
}

function Outside() {
  const w = useSim(() => ({ alt: io.get('PLANE ALT ABOVE GROUND'), gs: io.get('GPS GROUND SPEED') }));
  const night = useSim(() => io.get('TRAINER_3D_NIGHT') > 0.5);
  const ground = useRef<THREE.Group>(null);
  const runway = useMemo(runwayTexture, []);
  const grass = useMemo(() => noiseTex('#4f6b3b', 30, 256, 400), []);
  const scroll = useRef(0);
  useFrame((_, dt) => {
    scroll.current += (w.gs * 0.5144 * dt);
    runway.offset.y = (scroll.current / 3000) % 1;
    if (ground.current) ground.current.position.y = -Math.min(3000, w.alt * 0.3048) - 3.2;
  });
  const buildings = useMemo(() => Array.from({ length: 14 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (160 + (i * 37) % 140), z: -200 - i * 140, w: 40 + (i * 13) % 50, h: 8 + (i * 7) % 18, d: 30 + (i * 11) % 40 })), []);
  const edgeLights = useMemo(() => Array.from({ length: 60 }, (_, i) => -40 - i * 50), []);
  return (
    <group>
      {night ? (<><mesh geometry={geo.sphere(4000, 32, 16)} dispose={null}><meshBasicMaterial color="#04070d" side={THREE.BackSide} /></mesh><Stars radius={1500} depth={300} count={3000} factor={6} fade /></>)
        : <SkyDome />}
      <group ref={ground}>
        <mesh geometry={geo.plane(9000, 9000)} dispose={null} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><meshStandardMaterial map={grass} color={night ? '#1a221a' : '#ffffff'} roughness={1} /></mesh>
        <mesh geometry={geo.plane(45, 3000)} dispose={null} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -1500]}><meshStandardMaterial map={runway} roughness={0.9} /></mesh>
        <mesh geometry={geo.plane(23, 1800)} dispose={null} rotation={[-Math.PI / 2, 0, 0]} position={[110, 0.02, -900]}><meshStandardMaterial color="#3d4043" roughness={0.95} /></mesh>
        {buildings.map((b, i) => <mesh geometry={geo.box(b.w, b.h, b.d)} dispose={null} key={i} position={[b.x, b.h / 2, b.z]}><meshStandardMaterial color={i % 3 ? '#b9b4a8' : '#8f9aa3'} roughness={0.9} /></mesh>)}
        {[-1, 1].map((sx) => <mesh key={sx} position={[sx * 2400, 120, -3200]}><coneGeometry args={[900, 380, 6]} /><meshStandardMaterial color="#5d6e5a" roughness={1} flatShading /></mesh>)}
        {night && edgeLights.flatMap((z) => [-24, 24].map((x) => <mesh geometry={geo.sphere(0.35, 6, 6)} dispose={null} key={`${x}${z}`} position={[x, 0.4, z]}><meshBasicMaterial color={[4, 3.6, 2.6]} toneMapped={false} /></mesh>))}
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ VR (WebXR, SPEC 10A.7)
export const xr: { enter: (() => Promise<void>) | null } = { enter: null };
function XrSupport() {
  const { gl, scene } = useThree();
  useEffect(() => {
    xr.enter = async () => {
      const nav = navigator as Navigator & { xr?: { requestSession(m: string, o?: object): Promise<XRSession> } };
      if (!nav.xr) return;
      const session = await nav.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      gl.xr.enabled = true;
      gl.xr.setReferenceSpaceType('local');
      await gl.xr.setSession(session);
      const base = gl.xr.getReferenceSpace();
      if (base) gl.xr.setReferenceSpace(base.getOffsetReferenceSpace(new XRRigidTransform({ x: -CAPT_EYE[0], y: -CAPT_EYE[1], z: -CAPT_EYE[2] })));
      const ray = new THREE.Raycaster();
      for (const i of [0, 1]) {
        const c = gl.xr.getController(i);
        c.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: '#29d3ff' })));
        c.addEventListener('select', () => {
          const m = new THREE.Matrix4().extractRotation(c.matrixWorld);
          ray.ray.origin.setFromMatrixPosition(c.matrixWorld);
          ray.ray.direction.set(0, 0, -1).applyMatrix4(m);
          const hit = ray.intersectObjects(scene.children, true).find((h) => typeof h.object.userData.xrStep === 'function');
          hit?.object.userData.xrStep();
        });
        scene.add(c);
      }
      session.addEventListener('end', () => { gl.xr.enabled = false; });
    };
    return () => { xr.enter = null; };
  }, [gl, scene]);
  return null;
}

function VrButton() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const nav = navigator as Navigator & { xr?: { isSessionSupported(m: string): Promise<boolean> } };
    nav.xr?.isSessionSupported('immersive-vr').then(setOk).catch(() => setOk(false));
  }, []);
  if (!ok) return <span className="hint" data-vr="unsupported">VR: no WebXR headset detected</span>;
  return <button data-vr="supported" onClick={() => xr.enter?.()}>Enter VR</button>;
}

// ------------------------------------------------------------------ test/debug hooks
function Debug() {
  const { scene, camera, size } = useThree();
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__a320_3d_project = (name: string) => {
      const o = scene.getObjectByName(name);
      if (!o) return null;
      const v = new THREE.Vector3(); o.getWorldPosition(v); v.project(camera);
      return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height];
    };
    w.__a320_3d_hits = (x: number, y: number) => {
      const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2((x / size.width) * 2 - 1, -(y / size.height) * 2 + 1), camera);
      return r.intersectObjects(scene.children, true).slice(0, 6).map((h) => `${h.object.name || h.object.type}@${h.distance.toFixed(3)}`);
    };
    w.__a320_3d_angle = (id: string) => { const g = scene.getObjectByName(`lever3d:${id}`); return g ? (g.children[0] as THREE.Object3D).rotation.x : null; };
    w.__a320_3d_keys = () => { const out: string[] = []; scene.traverse((o) => { if (o.name.startsWith('key3d:')) out.push(o.name.slice(6)); }); return out; };
    w.__a320_3d_meshes = () => { const out = new Set<string>(); scene.traverse((o) => { const m = o.name.match(/^(?:lever3d|ctl3d):(.+)$/); if (m) out.add(m[1]); }); return [...out]; };
    w.__a320_3d_look = (name: string, fov = 40) => {
      const o = scene.getObjectByName(name); if (!o) return false;
      const v = new THREE.Vector3(); o.getWorldPosition(v); const d = v.sub(cam.target.pos ? new THREE.Vector3(...cam.target.pos) : cam.pos);
      cam.target.yaw = Math.atan2(-d.x, -d.z); cam.target.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); cam.target.fov = fov; cam.view = 'Free look';
      return true;
    };
  }, [scene, camera, size]);
  useFrame(() => {
    window.__a320_3d = { view: cam.view, fps: cam.fps, pos: cam.pos.toArray(), yaw: cam.yaw, pitch: cam.pitch, tla: [io.get('AUTOTHRUST_TLA:1'), io.get('AUTOTHRUST_TLA:2')], get: io.get, setView: setView3D };
  });
  return null;
}

// ------------------------------------------------------------------ post-processing (game-quality look)
function Post({ quality }: { quality: Quality }) {
  if (quality === 'low') return null;
  return (
    <EffectComposer multisampling={0} autoClear={false} enableNormalPass={false}>
      {quality === 'high' ? <N8AO aoRadius={0.12} distanceFalloff={0.6} intensity={2.2} quality="medium" halfRes /> : <></>}
      <Bloom mipmapBlur luminanceThreshold={1.0} luminanceSmoothing={0.2} intensity={quality === 'high' ? 1.1 : 0.8} radius={0.6} />
      <Outline visibleEdgeColor={0x29d3ff} hiddenEdgeColor={0x0e4a5a} edgeStrength={8} blur width={1200} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      {quality === 'high' ? <Vignette eskil={false} offset={0.25} darkness={0.55} /> : <></>}
      <SMAA />
    </EffectComposer>
  );
}

/** Tooltip that follows the mouse: control name, current position, how to operate it. */
function Tooltip() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0, x = 0, y = 0;
    const move = (e: PointerEvent) => { x = e.clientX; y = e.clientY; };
    const tick = () => {
      const el = ref.current;
      if (el) {
        if (!hover3d.label || hover3d.captured) el.style.display = 'none';
        else {
          const c = hover3d.id ? CONTROLS.get(hover3d.id) : undefined;
          const pos = c && c.positions.length ? currentPosition(c, io)?.label : null;
          el.innerHTML = `<strong>${hover3d.label}</strong>${pos ? `<span class="tt-pos">${pos}</span>` : ''}${hover3d.hint ? `<small>${hover3d.hint} · right-click: explain · double-click panel: zoom</small>` : ''}`;
          el.style.display = 'block';
          el.style.transform = `translate(${x + 16}px, ${y + 14}px)`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener('pointermove', move);
    raf = requestAnimationFrame(tick);
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
  }, []);
  return <div ref={ref} className="v3d-tip" role="tooltip" />;
}

// ------------------------------------------------------------------ the flight deck
const panelsOf = (area: string, exclude: string[] = []) => DATA.panels.filter((p) => p.area === area && !exclude.includes(p.id));

function FlightDeck() {
  return (
    <group onDoubleClick={(e) => {
      e.stopPropagation();
      let o: THREE.Object3D | null = e.object;
      while (o && !/^(board|dev3d|du3d):/.test(o.name)) o = o.parent;
      if (o) focusOn(o);
    }}>
      <Deck />
    </group>
  );
}

function Deck() {
  const ovhd = panelsOf('ovhd-fwd'), aft = panelsOf('ovhd-aft'), glare = panelsOf('glareshield'), main = panelsOf('main'), ped = panelsOf('pedestal', ['ped.levers']);
  const pedW = 0.46, pedH = boardHeight(ped, pedW, true);
  (window as unknown as { __pedH?: number }).__pedH = pedH;
  return (
    <group>
      <Shell />
      {/* overhead: diagram top (ADIRS) is towards the rear, as seen from the seats */}
      <Board name="ovhd" glowVar="LIGHT POTENTIOMETER:86" panels={ovhd} widthM={0.92} position={[0, 1.67, -0.27]} rotation={[1.32, 0, 0]} />
      <Board name="ovhd-aft" glowVar="LIGHT POTENTIOMETER:86" panels={aft} widthM={0.72} position={[0, 1.86, 0.62]} rotation={[1.5, 0, 0]} />
      {/* glareshield: EFIS CAPT, FCU, EFIS F/O and the MASTER WARN / CAUT lights */}
      <Board name="glare" glowVar="LIGHT POTENTIOMETER:86" panels={glare} widthM={1.42} position={[0, 1.03, -0.69]} rotation={[-0.3, 0, 0]} />
      <Device3D dev="warn" widthM={0.09} position={[-0.8, 1.04, -0.69]} rotation={[-0.3, 0, 0]} />
      <Device3D dev="warn" widthM={0.09} position={[0.8, 1.04, -0.69]} rotation={[-0.3, 0, 0]} />
      {/* main instrument panel */}
      <group position={[0, 0.78, -0.755]} rotation={[-0.15, 0, 0]}>
        <Screen3D dev="pfd1" size={0.165} position={[-0.66, 0.09, 0]} />
        <Screen3D dev="nd1" size={0.165} position={[-0.445, 0.09, 0]} />
        <Screen3D dev="ewd" size={0.165} position={[0, 0.1, 0]} />
        <Screen3D dev="sd" size={0.165} position={[0, -0.115, 0]} />
        <Screen3D dev="nd2" size={0.165} position={[0.445, 0.09, 0]} />
        <Screen3D dev="pfd2" size={0.165} position={[0.66, 0.09, 0]} />
        <Screen3D dev="isis" size={0.085} position={[-0.215, -0.07, 0]} />
        <Device3D dev="clock" widthM={0.09} position={[-0.215, -0.175, 0.002]} />
        <Board name="main" glowVar="LIGHT POTENTIOMETER:85" panels={main} widthM={0.3} position={[0.28, -0.13, 0.002]} rotation={[0, 0, 0]} />
      </group>
      {/* pedestal: ECP, MCDUs, lever quadrant, then the rear panels */}
      <Device3D dev="ecp" widthM={0.2} position={[0, 0.6, -0.66]} rotation={[-0.95, 0, 0]} />
      <Device3D dev="mcdu1" widthM={0.18} position={[-0.115, 0.59, -0.47]} rotation={[-1.2, 0, 0]} />
      <Device3D dev="mcdu2" widthM={0.18} position={[0.115, 0.59, -0.47]} rotation={[-1.2, 0, 0]} />
      <Quadrant />
      <Board name="pedestal" glowVar="LIGHT POTENTIOMETER:85" panels={ped} widthM={pedW} compact position={[0, 0.556, -0.07 + pedH / 2]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}

export default function Cockpit3D() {
  const Bridge = useContextBridge(EcamContext, ExploreContext) as (p: { children: ReactNode }) => JSX.Element;
  const [view, setView] = useState(cam.view);
  const [quality, setQuality] = useState<Quality>(loadQuality);
  gfx.outline = quality !== 'low';
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      const k = e.key;
      const look: Record<string, [number, number]> = { ArrowLeft: [0.08, 0], ArrowRight: [-0.08, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] };
      if (look[k]) { cam.target.yaw += look[k][0]; cam.target.pitch = Math.max(-1.45, Math.min(1.45, cam.target.pitch + look[k][1])); cam.view = 'Free look'; }
      else if (k === ' ' || k === 'Escape') setView3D(cam.target.pos[0] > 0.2 ? 'f' : 'c');
      else if (!setView3D(k.toLowerCase())) return;
      setView(cam.view); e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    const t = setInterval(() => { setView(cam.view); }, 150);
    return () => { window.removeEventListener('keydown', onKey, true); clearInterval(t); document.body.style.cursor = ''; };
  }, []);
  const night = useSim(() => io.get('TRAINER_3D_NIGHT') > 0.5);
  return (
    <div className="cockpit3d" aria-label="3D flight deck">
      <DisplayFarm />
      <Canvas camera={{ fov: 70, near: 0.01, far: 9000, position: CAPT_EYE }} gl={{ antialias: quality === 'low', preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
        dpr={quality === 'high' ? [1, 2] : 1} shadows={quality === 'low' ? false : 'soft'} flat={quality !== 'low'}
        onContextMenu={(e) => e.preventDefault()}>
        <Bridge>
         <Selection>
          <CameraRig />
          <Environment />
          <Lights />
          <Outside />
          <FlightDeck />
          <Debug />
          <XrSupport />
          <Post quality={quality} />
         </Selection>
        </Bridge>
      </Canvas>
      <Tooltip />
      <div className="v3d-crumb">{view}</div>
      <div className="v3d-bar" role="toolbar" aria-label="3D views">
        {VIEWS_3D.map((v) => <button key={v.key} className={view === v.name ? 'on' : ''} onClick={() => { setView3D(v.key); setView(cam.view); }} title={`Key ${v.key.toUpperCase()}`}>{v.name} <kbd>{v.key.toUpperCase()}</kbd></button>)}
        <button onClick={() => io.set('TRAINER_3D_NIGHT', night ? 0 : 1)} aria-pressed={night}>{night ? 'Day' : 'Night'}</button>
        <button onClick={() => { const q: Quality = quality === 'high' ? 'medium' : quality === 'medium' ? 'low' : 'high'; try { localStorage.setItem('a320pt.gfx', q); } catch { /* blocked */ } setQuality(q); }} title="Graphics quality">Graphics: {quality}</button>
        <VrButton />
        <span className="hint">Captain's seat · drag or arrow keys: look · wheel: zoom · double-click a panel: fly to it · Space: back to seat · hover any control for help</span>
      </div>
    </div>
  );
}
