// SPDX-License-Identifier: GPL-3.0-only
// 3D flight deck (SPEC 10A). The cockpit shell is built procedurally in code (original geometry,
// approximate proportions; no MSFS or Airbus 3D assets). The panels are the same live, interactive
// 2D panels as the flat views, placed in 3D with CSS3D transforms, so every control behaves exactly
// as in 2D (same operate() code). Levers, sidesticks and the gear lever are 3D meshes that are
// raycast-interactive and animate from the sim variables.
import { Html, useContextBridge } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { operate } from '../../../../packages/panel-model/src';
import { CONTROLS, io, useSim } from '../sim';
import { EcamContext, Ecp, Ewd, Sd, WarningPanel } from '../components/Ecam';
import { ExploreContext } from '../components/Explore';
import { OverheadView } from '../components/OverheadView';
import { Clock, Isis, Nd, Pfd } from '../components/Instruments';
import { Mcdu } from '../components/Mcdu';
import { click } from '../sound';

// ------------------------------------------------------------------ views
export interface View3D { name: string; key: string; pos: [number, number, number]; yaw: number; pitch: number; fov: number }
const CAPT_EYE: [number, number, number] = [-0.5, 1.3, 0.35];
export const VIEWS_3D: View3D[] = [
  { name: 'Captain seat', key: 'c', pos: CAPT_EYE, yaw: 0, pitch: -0.18, fov: 62 },
  { name: 'First officer seat', key: 'f', pos: [0.5, 1.3, 0.35], yaw: 0, pitch: -0.18, fov: 62 },
  { name: 'Overhead (forward)', key: 'o', pos: [0, 1.2, 0.35], yaw: 0, pitch: 1.0, fov: 62 },
  { name: 'Overhead (aft)', key: 'a', pos: [0, 1.25, -0.1], yaw: Math.PI, pitch: 1.2, fov: 55 },
  { name: 'Glareshield / FCU', key: 'g', pos: [0, 1.32, -0.2], yaw: 0, pitch: -0.25, fov: 55 },
  { name: 'Main panel / ECAM', key: 'm', pos: [0, 1.22, 0.05], yaw: 0, pitch: -0.35, fov: 55 },
  { name: 'Pedestal', key: 'd', pos: [0, 1.3, 0.2], yaw: 0, pitch: -1.3, fov: 62 },
  { name: 'Outside (windshield)', key: 'x', pos: CAPT_EYE, yaw: 0, pitch: 0.12, fov: 70 },
];

/** State shared with the UI bar, keyboard handler and tests (window.__a320_3d). */
const cam = { yaw: 0, pitch: -0.18, fov: 62, pos: new THREE.Vector3(...CAPT_EYE), target: { ...VIEWS_3D[0] }, view: 'Captain seat', fps: 0, frames: 0 };
declare global { interface Window { __a320_3d?: { view: string; fps: number; pos: number[]; yaw: number; pitch: number; tla: number[]; setView(k: string): void } } }

export function setView3D(key: string) {
  const v = VIEWS_3D.find((x) => x.key === key);
  if (!v) return false;
  cam.target = { ...v };
  cam.view = v.name;
  return true;
}

function CameraRig() {
  const { camera, gl } = useThree();
  const last = useRef(performance.now());
  useEffect(() => {
    const el = gl.domElement;
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { if (e.button === 0) drag = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      cam.target.yaw -= (e.clientX - drag.x) * 0.004;
      cam.target.pitch = Math.max(-1.4, Math.min(1.45, cam.target.pitch - (e.clientY - drag.y) * 0.004));
      drag = { x: e.clientX, y: e.clientY };
      cam.view = 'Free look';
    };
    const up = () => { drag = null; };
    const wheel = (e: WheelEvent) => { cam.target.fov = Math.max(25, Math.min(90, cam.target.fov + Math.sign(e.deltaY) * 3)); e.preventDefault(); };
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
    const pc = camera as THREE.PerspectiveCamera;
    if (Math.abs(pc.fov - cam.fov) > 0.01) { pc.fov = cam.fov; pc.updateProjectionMatrix(); }
    cam.frames++;
    const now = performance.now();
    if (now - last.current > 1000) { cam.fps = Math.round((cam.frames * 1000) / (now - last.current)); cam.frames = 0; last.current = now; }
  });
  return null;
}

// ------------------------------------------------------------------ procedural cockpit shell
const mat = {
  panel: new THREE.MeshStandardMaterial({ color: '#4a5560', roughness: 0.85 }),
  dark: new THREE.MeshStandardMaterial({ color: '#2a3036', roughness: 0.9 }),
  frame: new THREE.MeshStandardMaterial({ color: '#59636d', roughness: 0.7 }),
  floor: new THREE.MeshStandardMaterial({ color: '#2b2f33', roughness: 1 }),
  seat: new THREE.MeshStandardMaterial({ color: '#3b4148', roughness: 0.95 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#9fc7e6', transparent: true, opacity: 0.08, roughness: 0, transmission: 0.9 }),
  lever: new THREE.MeshStandardMaterial({ color: '#c9ced3', metalness: 0.4, roughness: 0.4 }),
  knob: new THREE.MeshStandardMaterial({ color: '#1c1f22', roughness: 0.6 }),
  hl: new THREE.MeshStandardMaterial({ color: '#29d3ff', emissive: '#29d3ff', emissiveIntensity: 0.6 }),
  hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
};

function Box({ p, s, r = [0, 0, 0], m = mat.panel }: { p: [number, number, number]; s: [number, number, number]; r?: [number, number, number]; m?: THREE.Material }) {
  return <mesh position={p} rotation={r} material={m} castShadow receiveShadow><boxGeometry args={s} /></mesh>;
}

function Shell() {
  // Windshield: 2 front + 2 side windows per side, framed (approximate A320 layout).
  const frames: ReactNode[] = [];
  for (const sx of [-1, 1]) {
    frames.push(<Box key={`post${sx}`} p={[0.02 * sx, 1.35, -0.95]} s={[0.06, 0.55, 0.06]} m={mat.frame} />);
    frames.push(<Box key={`a${sx}`} p={[0.78 * sx, 1.32, -0.78]} s={[0.07, 0.6, 0.07]} r={[0, 0.5 * sx, 0]} m={mat.frame} />);
    frames.push(<Box key={`b${sx}`} p={[1.0 * sx, 1.3, -0.25]} s={[0.07, 0.6, 0.07]} m={mat.frame} />);
    frames.push(<mesh key={`wf${sx}`} position={[0.4 * sx, 1.35, -0.92]} rotation={[-0.35, 0.25 * sx, 0]} material={mat.glass}><planeGeometry args={[0.72, 0.5]} /></mesh>);
    frames.push(<mesh key={`ws${sx}`} position={[0.93 * sx, 1.32, -0.5]} rotation={[0, -1.1 * sx, 0]} material={mat.glass}><planeGeometry args={[0.5, 0.48]} /></mesh>);
    frames.push(<Box key={`wall${sx}`} p={[1.08 * sx, 0.6, 0.2]} s={[0.06, 1.2, 1.9]} m={mat.dark} />);
    frames.push(<Box key={`cons${sx}`} p={[0.92 * sx, 0.68, 0.0]} s={[0.28, 0.06, 0.9]} m={mat.panel} />);
    // seats
    frames.push(<group key={`seat${sx}`} position={[0.5 * sx, 0, 0.55]}>
      <Box p={[0, 0.45, 0]} s={[0.5, 0.1, 0.5]} m={mat.seat} />
      <Box p={[0, 0.85, 0.24]} s={[0.5, 0.8, 0.1]} r={[-0.15, 0, 0]} m={mat.seat} />
      <Box p={[0, 0.22, 0]} s={[0.12, 0.44, 0.12]} m={mat.dark} />
    </group>);
  }
  return (
    <group>
      <Box p={[0, 0, 0.1]} s={[2.2, 0.04, 2.2]} m={mat.floor} />
      <Box p={[0, 1.9, 0.15]} s={[2.2, 0.04, 1.6]} m={mat.dark} />
      {/* main instrument panel body and knee panel */}
      <Box p={[0, 0.75, -0.86]} s={[2.0, 0.55, 0.08]} r={[-0.25, 0, 0]} />
      <Box p={[0, 0.35, -0.8]} s={[2.0, 0.5, 0.1]} m={mat.dark} />
      {/* glareshield hood */}
      <Box p={[0, 1.07, -0.82]} s={[2.0, 0.05, 0.3]} r={[0.15, 0, 0]} m={mat.dark} />
      {/* pedestal body */}
      <Box p={[0, 0.22, -0.2]} s={[0.5, 0.44, 1.1]} m={mat.dark} />
      {/* overhead housing */}
      <Box p={[0, 1.78, -0.15]} s={[1.15, 0.08, 1.2]} r={[-0.25, 0, 0]} m={mat.dark} />
      {/* windshield frame top bar */}
      <Box p={[0, 1.62, -0.85]} s={[2.0, 0.06, 0.1]} m={mat.frame} />
      {frames}
    </group>
  );
}

// ------------------------------------------------------------------ live panels (CSS3D)
type Bridge = (p: { children: ReactNode }) => JSX.Element;
/** Places DOM content `px` pixels wide so that it measures `widthM` metres in the scene. */
function Panel({ Bridge, px, widthM, position, rotation, children, id }: { Bridge: Bridge; px: number; widthM: number; position: [number, number, number]; rotation: [number, number, number]; children: ReactNode; id: string }) {
  return (
    <Html transform position={position} rotation={rotation} distanceFactor={(400 * widthM) / px} zIndexRange={[5, 0]} pointerEvents="auto">
      <Bridge><div className="p3d" data-panel3d={id} style={{ width: px }}>{children}</div></Bridge>
    </Html>
  );
}

// ------------------------------------------------------------------ 3D interactive levers
function useLever(id: string) {
  const c = CONTROLS.get(id)!;
  const value = useSim(() => (c.simVar ? io.get(c.simVar) : 0));
  const idx = c.positions.reduce((b, p, i) => (Math.abs(p.value - value) < Math.abs(c.positions[b].value - value) ? i : b), 0);
  /** Move one detent toward the front (+1) or back (−1). Detent order: as listed in the control (first = forward-most). */
  const step = (dir: 1 | -1) => {
    const next = c.positions[Math.max(0, Math.min(c.positions.length - 1, idx - dir))];
    if (next && operate(c, io, { type: 'select', label: next.label }).ok) click('detent');
  };
  return { c, value, idx, step };
}

function Lever({ id, position, angleOf, length = 0.12, color = mat.lever, handle = 'bar' }: { id: string; position: [number, number, number]; angleOf: (v: number, l: ReturnType<typeof useLever>) => number; length?: number; color?: THREE.Material; handle?: 'bar' | 'knob' | 'wheel' }) {
  const l = useLever(id);
  const ref = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const target = angleOf(l.value, l);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.x += (target - ref.current.rotation.x) * (1 - Math.exp(-dt * 12)); });
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    // Click on the forward half of the handle path moves it forward, rear half moves it back.
    const local = e.object.worldToLocal(e.point.clone());
    l.step(local.z < 0 ? 1 : -1);
  };
  return (
    <group position={position} name={`lever3d:${id}`} userData={{ control: id, angle: target }}>
      <group ref={ref} rotation={[target, 0, 0]}>
        <mesh position={[0, length / 2, 0]} material={color}><cylinderGeometry args={[0.008, 0.01, length, 12]} /></mesh>
        <mesh position={[0, length, 0]} material={hover ? mat.hl : handle === 'knob' ? mat.knob : color}
          onClick={onClick} onPointerOver={(e) => { e.stopPropagation(); setHover(true); }} onPointerOut={() => setHover(false)} name={`lever3d-handle:${id}`}>
          {handle === 'wheel' ? <cylinderGeometry args={[0.03, 0.03, 0.025, 20]} /> : handle === 'knob' ? <sphereGeometry args={[0.022, 16, 12]} /> : <boxGeometry args={[0.07, 0.025, 0.035]} />}
        </mesh>
      </group>
      {/* invisible hit areas in front of / behind the lever for easy clicking */}
      <mesh position={[0, length * 0.6, -0.06]} material={mat.hit} userData={{ xrStep: () => l.step(1) }} onClick={(e) => { e.stopPropagation(); l.step(1); }} name={`lever3d-fwd:${id}`}><boxGeometry args={[0.05, length, 0.06]} /></mesh>
      <mesh position={[0, length * 0.6, 0.06]} material={mat.hit} userData={{ xrStep: () => l.step(-1) }} onClick={(e) => { e.stopPropagation(); l.step(-1); }} name={`lever3d-aft:${id}`}><boxGeometry args={[0.05, length, 0.06]} /></mesh>
    </group>
  );
}

function PedestalLevers() {
  // Thrust levers: TLA −20…45° maps to a handle angle (forward = negative x rotation).
  const thr = (v: number) => -(v / 45) * 0.9 + 0.25;
  const idxAngle = (_v: number, l: ReturnType<typeof useLever>) => -0.6 + (l.idx / Math.max(1, l.c.positions.length - 1)) * 1.2;
  return (
    <group position={[0, 0.46, -0.12]} rotation={[-0.1, 0, 0]}>
      <Box p={[0, -0.01, 0.04]} s={[0.5, 0.02, 0.36]} m={mat.panel} />
      <Lever id="thr.lever1" position={[-0.06, 0, 0]} angleOf={thr} />
      <Lever id="thr.lever2" position={[0.06, 0, 0]} angleOf={thr} />
      <Lever id="spdbrk.lever" position={[-0.19, 0, 0.02]} angleOf={idxAngle} length={0.1} handle="knob" />
      <Lever id="flaps.lever" position={[0.19, 0, 0.02]} angleOf={(v, l) => -idxAngle(v, l)} length={0.1} />
      <Lever id="parkbrk" position={[0, 0, 0.17]} angleOf={(v) => (v > 0.5 ? -0.5 : 0.4)} length={0.05} handle="knob" />
    </group>
  );
}

function GearLever() {
  return <Lever id="gear.lever" position={[0.3, 0.56, -0.8]} angleOf={(v) => (v > 0.5 ? 0.6 : -0.6)} length={0.08} handle="wheel" />;
}

function Sidestick({ x }: { x: number }) {
  return (
    <group position={[x, 0.72, -0.05]}>
      <mesh material={mat.knob}><cylinderGeometry args={[0.035, 0.045, 0.04, 16]} /></mesh>
      <mesh position={[0, 0.09, 0]} rotation={[0.25, 0, 0]} material={mat.knob}><cylinderGeometry args={[0.018, 0.022, 0.16, 12]} /></mesh>
      <mesh position={[0, 0.17, -0.015]} material={mat.lever}><sphereGeometry args={[0.012, 10, 8]} /></mesh>
    </group>
  );
}

// ------------------------------------------------------------------ lights and outside
function Lights() {
  const dome = useSim(() => io.get('INTLT_DOME_POSITION'));
  const night = useSim(() => io.get('TRAINER_3D_NIGHT') > 0.5);
  return (
    <>
      <hemisphereLight args={[night ? '#203048' : '#cfe6ff', '#303030', night ? 0.15 : 0.9]} />
      <directionalLight position={[2, 4, -3]} intensity={night ? 0.05 : 1.4} castShadow />
      <pointLight position={[0, 1.75, 0.2]} intensity={dome === 2 ? 3 : dome === 1 ? 1.2 : 0} distance={3} color="#fff2dd" />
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
    runway.offset.y += (w.gs * 0.5144 * dt) / 60; // texture scroll with ground speed
    if (ground.current) ground.current.position.y = -Math.min(3000, w.alt * 0.3048) - 2.5;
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
/** Starts an immersive-vr session on the three.js renderer; controllers raycast the 3D levers. */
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
      // Put the headset origin at the captain's eye point.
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

function Debug() {
  useFrame(() => {
    window.__a320_3d = {
      view: cam.view, fps: cam.fps, pos: cam.pos.toArray(), yaw: cam.yaw, pitch: cam.pitch,
      tla: [io.get('AUTOTHRUST_TLA:1'), io.get('AUTOTHRUST_TLA:2')], setView: setView3D,
    };
  });
  return null;
}

/** Screen position of a named 3D object (tests: raycast interaction like a user click). */
function Probe() {
  const { scene, camera, size } = useThree();
  useEffect(() => {
    (window as unknown as { __a320_3d_project?: (n: string) => [number, number] | null }).__a320_3d_project = (name: string) => {
      const o = scene.getObjectByName(name);
      if (!o) return null;
      const v = new THREE.Vector3(); o.getWorldPosition(v); v.project(camera);
      return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height];
    };
    (window as unknown as { __a320_3d_angle?: (id: string) => number | null }).__a320_3d_angle = (id: string) => {
      const g = scene.getObjectByName(`lever3d:${id}`);
      return g ? (g.children[0] as THREE.Object3D).rotation.x : null;
    };
    (window as unknown as { __a320_3d_meshes?: () => string[] }).__a320_3d_meshes = () => {
      const out: string[] = []; scene.traverse((o) => { if (o.name.startsWith('lever3d:')) out.push(o.name.slice(8)); }); return out;
    };
  }, [scene, camera, size]);
  return null;
}

export default function Cockpit3D() {
  const Bridge = useContextBridge(EcamContext, ExploreContext) as Bridge;
  const [view, setView] = useState(cam.view);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (setView3D(e.key.toLowerCase())) { setView(cam.view); e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', onKey, true);
    const t = setInterval(() => setView(cam.view), 500);
    return () => { window.removeEventListener('keydown', onKey, true); clearInterval(t); };
  }, []);
  const night = useSim(() => io.get('TRAINER_3D_NIGHT') > 0.5);
  return (
    <div className="cockpit3d" aria-label="3D flight deck">
      <Canvas camera={{ fov: 62, near: 0.02, far: 9000, position: CAPT_EYE }} gl={{ antialias: true, preserveDrawingBuffer: true }} dpr={[1, 2]}>
        <Bridge>
          <CameraRig />
          <Lights />
          <Outside />
          <Shell />
          <PedestalLevers />
          <GearLever />
          <Sidestick x={-0.92} />
          <Sidestick x={0.92} />
          <Debug />
          <Probe />
          <XrSupport />
          {/* Main instrument panel (scale 0.0007 m/px): DU row, then ISIS / clock / SD / gear row */}
          <Panel id="main" Bridge={Bridge} px={2004} widthM={1.4} position={[0, 0.96, -0.8]} rotation={[-0.2, 0, 0]}>
            <div className="p3d-main"><Pfd side={1} /><Nd side={1} /><Ewd /><Nd side={2} /><Pfd side={2} /></div>
          </Panel>
          <Panel id="lower" Bridge={Bridge} px={2004} widthM={1.4} position={[0, 0.67, -0.77]} rotation={[-0.2, 0, 0]}>
            <div className="p3d-lower"><div className="p3d-isis"><Isis /><Clock /></div><Sd /><OverheadView area="main" label="Main panel: gear, autobrake, brakes" flow /></div>
          </Panel>
          <Panel id="glare" Bridge={Bridge} px={2200} widthM={1.6} position={[0, 1.17, -0.74]} rotation={[-0.7, 0, 0]}>
            <div className="p3d-glare"><OverheadView area="glareshield" label="Glareshield" /><WarningPanel /></div>
          </Panel>
          {/* Pedestal (0.5 m wide, sloping down to the rear): front DOM, 3D lever quadrant, rear DOM */}
          <Panel id="pedestal" Bridge={Bridge} px={1100} widthM={0.5} position={[0, 0.5, -0.6]} rotation={[-1.35, 0, 0]}>
            <div className="p3d-ped"><Ecp /><div className="pedestal-mcdus"><Mcdu side={1} /><Mcdu side={2} /></div></div>
          </Panel>
          <Panel id="pedestal-rear" Bridge={Bridge} px={1400} widthM={0.5} position={[0, 0.44, 0.22]} rotation={[-1.5, 0, 0]}>
            <OverheadView area="pedestal" label="Pedestal (rear)" exclude={['ped.levers']} flow />
          </Panel>
          <Panel id="ovhd" Bridge={Bridge} px={1600} widthM={0.95} position={[0, 1.74, -0.3]} rotation={[1.33, 0, 0]}>
            <OverheadView />
          </Panel>
          <Panel id="ovhd-aft" Bridge={Bridge} px={1600} widthM={0.8} position={[0, 1.88, 0.42]} rotation={[1.5, 0, 0]}>
            <OverheadView area="ovhd-aft" label="Overhead panel, aft" flow />
          </Panel>
        </Bridge>
      </Canvas>
      <div className="v3d-bar" role="toolbar" aria-label="3D views">
        {VIEWS_3D.map((v) => <button key={v.key} className={view === v.name ? 'on' : ''} onClick={() => { setView3D(v.key); setView(cam.view); }} title={`Key ${v.key.toUpperCase()}`}>{v.name} <kbd>{v.key.toUpperCase()}</kbd></button>)}
        <button onClick={() => io.set('TRAINER_3D_NIGHT', night ? 0 : 1)} aria-pressed={night}>{night ? 'Day' : 'Night'}</button>
        <VrButton />
        <span className="hint">Drag the background to look around, wheel to zoom. Panels work exactly like the 2D views; click the levers in 3D to move them one detent.</span>
      </div>
    </div>
  );
}

