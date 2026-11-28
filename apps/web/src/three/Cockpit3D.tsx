// SPDX-License-Identifier: GPL-3.0-only
// 3D flight deck (SPEC 10A), seen from the captain's seat. Everything is modelled in WebGL:
// - cockpit shell, windshield, glareshield, consoles, seats, sidesticks, tiller, rudder pedals
//   (original procedural geometry, approximate A320 proportions; no MSFS or Airbus assets)
// - every panel control as a 3D pushbutton / selector / toggle / knob / lever (Controls3D.tsx),
//   driven by the same operate() and FBW light logic as the 2D panels
// - PFD, ND, E/WD, SD, ISIS and MCDU screens as live textures of the real displays (Devices3D.tsx)
import { useContextBridge } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { operate } from '../../../../packages/panel-model/src';
import { CONTROLS, DATA, io, useSim } from '../sim';
import { EcamContext } from '../components/Ecam';
import { ExploreContext } from '../components/Explore';
import { click } from '../sound';
import { Board, boardHeight, hover3d } from './Controls3D';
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
  { name: 'Pedestal', key: 'd', pos: [-0.36, 1.2, 0.2], yaw: -0.45, pitch: -0.95, fov: 66 },
  { name: 'Outside (windshield)', key: 'x', pos: CAPT_EYE, yaw: 0, pitch: 0.08, fov: 75 },
];

const cam = { yaw: 0, pitch: -0.2, fov: 70, pos: new THREE.Vector3(...CAPT_EYE), target: { ...VIEWS_3D[0] }, view: 'Captain seat', fps: 0, frames: 0 };
declare global { interface Window { __a320_3d?: { view: string; fps: number; pos: number[]; yaw: number; pitch: number; tla: number[]; get(n: string): number; setView(k: string): void } } }

export function setView3D(key: string) {
  const v = VIEWS_3D.find((x) => x.key === key);
  if (!v) return false;
  cam.target = { ...v };
  cam.view = v.name;
  return true;
}

/** Head movement: drag to look around (seated, the eye stays put), wheel to zoom. */
function CameraRig() {
  const { camera, gl } = useThree();
  const last = useRef(performance.now());
  useEffect(() => {
    const el = gl.domElement;
    let drag: { x: number; y: number; moved: boolean } | null = null;
    const down = (e: PointerEvent) => { if (e.button === 0) drag = { x: e.clientX, y: e.clientY, moved: false }; };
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
    const wheel = (e: WheelEvent) => { if (hover3d.label) return; cam.target.fov = Math.max(25, Math.min(95, cam.target.fov + Math.sign(e.deltaY) * 4)); e.preventDefault(); };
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
  lining: new THREE.MeshStandardMaterial({ color: '#8a939b', roughness: 0.9, side: THREE.DoubleSide }),
  dark: new THREE.MeshStandardMaterial({ color: '#2a3036', roughness: 0.85 }),
  hood: new THREE.MeshStandardMaterial({ color: '#30363c', roughness: 0.95, side: THREE.DoubleSide }),
  frame: new THREE.MeshStandardMaterial({ color: '#69737c', roughness: 0.6, metalness: 0.2 }),
  floor: new THREE.MeshStandardMaterial({ color: '#33373b', roughness: 1 }),
  seat: new THREE.MeshStandardMaterial({ color: '#2f3a48', roughness: 0.95 }),
  seatFrame: new THREE.MeshStandardMaterial({ color: '#4d555c', roughness: 0.5, metalness: 0.5 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#cfe4f5', transparent: true, opacity: 0.08, roughness: 0, metalness: 0, side: THREE.DoubleSide, depthWrite: false }),
  lever: new THREE.MeshStandardMaterial({ color: '#c9ced3', metalness: 0.6, roughness: 0.3 }),
  knob: new THREE.MeshStandardMaterial({ color: '#1c1f22', roughness: 0.6 }),
  rubber: new THREE.MeshStandardMaterial({ color: '#141618', roughness: 0.9 }),
  red: new THREE.MeshStandardMaterial({ color: '#b3261e' }),
  hl: new THREE.MeshStandardMaterial({ color: '#29d3ff', emissive: '#29d3ff', emissiveIntensity: 0.6 }),
  hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
};

function Box({ p, s, r = [0, 0, 0], m = mat.panel }: { p: [number, number, number]; s: [number, number, number]; r?: [number, number, number]; m?: THREE.Material }) {
  return <mesh position={p} rotation={r} material={m}><boxGeometry args={s} /></mesh>;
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
      <mesh material={mat.rubber}><cylinderGeometry args={[0.045, 0.05, 0.02, 20]} /></mesh>
      <mesh position={[0, 0.01, 0]} material={mat.rubber}><sphereGeometry args={[0.035, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <group rotation={[0.2, 0, -s * 0.12]}>
        <mesh position={[0, 0.1, 0]} material={mat.knob}><cylinderGeometry args={[0.018, 0.024, 0.16, 16]} /></mesh>
        <mesh position={[0, 0.19, -0.01]} scale={[1, 1.4, 1.1]} material={mat.knob}><sphereGeometry args={[0.026, 16, 12]} /></mesh>
        <mesh position={[-s * 0.012, 0.225, 0.004]} material={mat.red}><cylinderGeometry args={[0.007, 0.007, 0.006, 12]} /></mesh>
      </group>
    </group>
  );
}

function Tiller({ x }: { x: number }) {
  return (
    <group position={[x, 0.705, -0.34]} rotation={[-0.2, 0, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} material={mat.knob}><torusGeometry args={[0.05, 0.008, 8, 28]} /></mesh>
      <mesh position={[0.03, 0.015, 0]} material={mat.knob}><cylinderGeometry args={[0.008, 0.008, 0.03, 8]} /></mesh>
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

function Shell() {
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
          <mesh position={[s * 1.0, 1.3, -0.34]} rotation={[0, -s * 1.25, 0]} material={mat.glass}><planeGeometry args={[0.5, 0.42]} /></mesh>
          <Box p={[s * 1.08, 1.3, -0.08]} s={[0.07, 0.48, 0.07]} m={mat.frame} />
          <mesh position={[s * 1.12, 1.28, 0.2]} rotation={[0, -s * Math.PI / 2, 0]} material={mat.glass}><planeGeometry args={[0.46, 0.4]} /></mesh>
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
      <Quad pts={[[-1.0, 1.13, -0.88], [1.0, 1.13, -0.88], [0.95, 1.115, -0.71], [-0.95, 1.115, -0.71]]} m={mat.hood} />
      <Box p={[0, 1.112, -0.705]} s={[1.9, 0.02, 0.03]} m={mat.hood} />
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
    const next = c.positions[Math.max(0, Math.min(c.positions.length - 1, idx - dir))];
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
  const over = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHover(true); hover3d.label = `${l.c.label}: click ahead of / behind the handle to move one detent`; document.body.style.cursor = 'pointer'; };
  const out = () => { setHover(false); hover3d.label = null; document.body.style.cursor = ''; };
  return (
    <group position={position} name={`lever3d:${id}`} userData={{ control: id, angle: target }}>
      <group ref={ref} rotation={[target, 0, 0]}>
        <mesh position={[0, length / 2, 0]} material={mat.lever}><boxGeometry args={[0.012, length, 0.018]} /></mesh>
        <mesh position={[0, length, 0]} material={hover ? mat.hl : handle === 'knob' ? mat.knob : mat.lever} name={`lever3d-handle:${id}`}>
          {handle === 'knob' ? <sphereGeometry args={[0.02, 16, 12]} /> : handle === 'flap' ? <boxGeometry args={[0.05, 0.03, 0.04]} /> : <boxGeometry args={[0.085, 0.028, 0.04]} />}
        </mesh>
      </group>
      <mesh position={[0, length * 0.6, -0.06]} material={mat.hit} userData={{ xrStep: () => l.step(1) }} onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) l.step(1); }} onPointerOver={over} onPointerOut={out} name={`lever3d-fwd:${id}`}><boxGeometry args={[0.05, length, 0.06]} /></mesh>
      <mesh position={[0, length * 0.6, 0.06]} material={mat.hit} userData={{ xrStep: () => l.step(-1) }} onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) l.step(-1); }} onPointerOver={over} onPointerOut={out} name={`lever3d-aft:${id}`}><boxGeometry args={[0.05, length, 0.06]} /></mesh>
    </group>
  );
}

function Quadrant() {
  const thr = (v: number) => -(v / 45) * 0.9 + 0.25;
  const idxAngle = (_v: number, l: ReturnType<typeof useLever>) => -0.6 + (l.idx / Math.max(1, l.c.positions.length - 1)) * 1.2;
  return (
    <group position={[0, 0.555, -0.13]} rotation={[-0.06, 0, 0]}>
      <Box p={[0, -0.01, 0.03]} s={[0.48, 0.02, 0.32]} m={mat.panel} />
      {[-0.06, 0.06].map((x) => <Box key={x} p={[x, 0, 0.0]} s={[0.02, 0.012, 0.24]} m={mat.dark} />)}
      <Lever id="thr.lever1" position={[-0.06, 0, 0]} angleOf={thr} />
      <Lever id="thr.lever2" position={[0.06, 0, 0]} angleOf={thr} />
      <Lever id="spdbrk.lever" position={[-0.19, 0, 0.02]} angleOf={idxAngle} length={0.09} handle="knob" />
      <Lever id="flaps.lever" position={[0.19, 0, 0.02]} angleOf={(v, l) => -idxAngle(v, l)} length={0.09} handle="flap" />
      <Lever id="parkbrk" position={[0, 0, 0.15]} angleOf={(v) => (v > 0.5 ? -0.5 : 0.4)} length={0.045} handle="knob" />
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
    return () => { env.dispose(); pm.dispose(); };
  }, [gl, scene]);
  return null;
}

function Lights() {
  const dome = useSim(() => io.get('INTLT_DOME_POSITION'));
  const night = useSim(() => io.get('TRAINER_3D_NIGHT') > 0.5);
  return (
    <>
      <hemisphereLight args={[night ? '#203048' : '#dfeeff', '#3a3a3a', night ? 0.12 : 0.75]} />
      <directionalLight position={[1.5, 4, -4]} intensity={night ? 0.03 : 1.6} color="#fff6e8" />
      <pointLight position={[0, 1.75, 0.15]} intensity={dome === 2 ? 2.5 : dome === 1 ? 1 : 0} distance={3} color="#fff2dd" />
      <pointLight position={[0, 1.5, 0.1]} intensity={night ? 0.5 : 0} distance={2.5} color="#ffe6c4" />
    </>
  );
}

function Outside() {
  const w = useSim(() => ({ alt: io.get('PLANE ALT ABOVE GROUND'), gs: io.get('GPS GROUND SPEED') }));
  const night = useSim(() => io.get('TRAINER_3D_NIGHT') > 0.5);
  const ground = useRef<THREE.Group>(null);
  const runway = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 512;
    const g = c.getContext('2d')!; g.fillStyle = '#3a3d40'; g.fillRect(0, 0, 64, 512); g.fillStyle = '#e8e8e8';
    for (let y = 0; y < 512; y += 64) g.fillRect(30, y, 4, 32);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 20); return t;
  }, []);
  useFrame((_, dt) => {
    runway.offset.y += (w.gs * 0.5144 * dt) / 60;
    if (ground.current) ground.current.position.y = -Math.min(3000, w.alt * 0.3048) - 3.0;
  });
  return (
    <group>
      <mesh><sphereGeometry args={[4000, 32, 16]} /><meshBasicMaterial color={night ? '#05080f' : '#8fb8e0'} side={THREE.BackSide} /></mesh>
      <group ref={ground}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[8000, 8000]} /><meshStandardMaterial color={night ? '#0b0d0b' : '#4d6b3a'} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, -1200]}><planeGeometry args={[45, 3000]} /><meshStandardMaterial map={runway} /></mesh>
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

// ------------------------------------------------------------------ the flight deck
const panelsOf = (area: string, exclude: string[] = []) => DATA.panels.filter((p) => p.area === area && !exclude.includes(p.id));

function FlightDeck() {
  const ovhd = panelsOf('ovhd-fwd'), aft = panelsOf('ovhd-aft'), glare = panelsOf('glareshield'), main = panelsOf('main'), ped = panelsOf('pedestal', ['ped.levers']);
  const pedW = 0.46, pedH = boardHeight(ped, pedW, true);
  (window as unknown as { __pedH?: number }).__pedH = pedH;
  return (
    <group>
      <Shell />
      {/* overhead: diagram top (ADIRS) is towards the rear, as seen from the seats */}
      <Board name="ovhd" panels={ovhd} widthM={0.92} position={[0, 1.67, -0.27]} rotation={[1.32, 0, 0]} />
      <Board name="ovhd-aft" panels={aft} widthM={0.72} position={[0, 1.86, 0.62]} rotation={[1.5, 0, 0]} />
      {/* glareshield: EFIS CAPT, FCU, EFIS F/O and the MASTER WARN / CAUT lights */}
      <Board name="glare" panels={glare} widthM={1.42} position={[0, 1.03, -0.69]} rotation={[-0.3, 0, 0]} />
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
        <Board name="main" panels={main} widthM={0.3} position={[0.28, -0.13, 0.002]} rotation={[0, 0, 0]} />
      </group>
      {/* pedestal: ECP, MCDUs, lever quadrant, then the rear panels */}
      <Device3D dev="ecp" widthM={0.2} position={[0, 0.6, -0.66]} rotation={[-0.95, 0, 0]} />
      <Device3D dev="mcdu1" widthM={0.18} position={[-0.115, 0.585, -0.43]} rotation={[-1.2, 0, 0]} />
      <Device3D dev="mcdu2" widthM={0.18} position={[0.115, 0.585, -0.43]} rotation={[-1.2, 0, 0]} />
      <Quadrant />
      <Board name="pedestal" panels={ped} widthM={pedW} compact position={[0, 0.556, 0.05 + pedH / 2]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}

export default function Cockpit3D() {
  const Bridge = useContextBridge(EcamContext, ExploreContext) as (p: { children: ReactNode }) => JSX.Element;
  const [view, setView] = useState(cam.view);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (setView3D(e.key.toLowerCase())) { setView(cam.view); e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', onKey, true);
    const t = setInterval(() => { setView(cam.view); setHover(hover3d.label); }, 150);
    return () => { window.removeEventListener('keydown', onKey, true); clearInterval(t); document.body.style.cursor = ''; };
  }, []);
  const night = useSim(() => io.get('TRAINER_3D_NIGHT') > 0.5);
  return (
    <div className="cockpit3d" aria-label="3D flight deck">
      <DisplayFarm />
      <Canvas camera={{ fov: 70, near: 0.01, far: 9000, position: CAPT_EYE }} gl={{ antialias: true, preserveDrawingBuffer: true }} dpr={[1, 2]}
        onContextMenu={(e) => e.preventDefault()}>
        <Bridge>
          <CameraRig />
          <Environment />
          <Lights />
          <Outside />
          <FlightDeck />
          <Debug />
          <XrSupport />
        </Bridge>
      </Canvas>
      <div className="v3d-hover" aria-live="polite">{hover ?? ''}</div>
      <div className="v3d-bar" role="toolbar" aria-label="3D views">
        {VIEWS_3D.map((v) => <button key={v.key} className={view === v.name ? 'on' : ''} onClick={() => { setView3D(v.key); setView(cam.view); }} title={`Key ${v.key.toUpperCase()}`}>{v.name} <kbd>{v.key.toUpperCase()}</kbd></button>)}
        <button onClick={() => io.set('TRAINER_3D_NIGHT', night ? 0 : 1)} aria-pressed={night}>{night ? 'Day' : 'Night'}</button>
        <VrButton />
        <span className="hint">You are in the captain's seat. Drag to look around, wheel to zoom. Click switches and buttons; selectors: click left/right side; FCU knobs: sides turn, centre push, hold centre to pull; right-click explains a control.</span>
      </div>
    </div>
  );
}
