// SPDX-License-Identifier: GPL-3.0-only
// Exterior walk-around (SPEC 10A.8). Procedural A320-like exterior (original, approximate
// proportions: 37.6 m long, 35.8 m span) with clickable inspection points. Each point reports to
// the training engine (Training → Exterior walk-around) through notifyOperated().
import { Html, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { Canvas, useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { notifyOperated } from '../../../../packages/panel-model/src';
import { WALK_POINTS } from '../../../../packages/training/src/flows';
import { io } from '../sim';
import { trainingHighlights } from '../components/Training';
import { click } from '../sound';

const white = new THREE.MeshStandardMaterial({ color: '#e9edf1', roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide });
const grey = new THREE.MeshStandardMaterial({ color: '#9aa3ab', roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
const dark = new THREE.MeshStandardMaterial({ color: '#23272b', roughness: 0.8 });
const glass = new THREE.MeshStandardMaterial({ color: '#1a2633', roughness: 0.1, metalness: 0.6 });

/** Inspection point positions (metres; x right wing, y up, z towards the tail). */
const POS: Record<string, [number, number, number]> = {
  'walk.lfus': [-2.6, 3.0, -12], 'walk.nose': [0, 3.2, -18.8], 'walk.nlg': [0, 1.0, -15.0], 'walk.rfus': [2.6, 3.0, -12],
  'walk.eng2': [5.7, 1.2, -7.0], 'walk.rwing': [13, 4.0, 0.5], 'walk.rmlg': [3.8, 1.2, -1.4], 'walk.tail': [0, 3.0, 19.8],
  'walk.lmlg': [-3.8, 1.2, -1.4], 'walk.lwing': [-13, 4.0, 0.5], 'walk.eng1': [-5.7, 1.2, -7.0],
};

function Wing({ side }: { side: 1 | -1 }) {
  const shape = new THREE.Shape();
  shape.moveTo(0, -3.2); shape.lineTo(16.5, 2.2); shape.lineTo(16.9, 3.3); shape.lineTo(0, 3.8); shape.closePath();
  return (
    <group position={[side * 1.9, 2.3, 0]} scale={[side, 1, 1]} rotation={[0, 0, 0.09]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} material={white}><extrudeGeometry args={[shape, { depth: 0.35, bevelEnabled: false }]} /></mesh>
      <mesh position={[16.8, 0.7, 2.8]} material={white}><boxGeometry args={[0.12, 1.4, 0.9]} /></mesh>{/* sharklet */}
      {/* engine under the wing */}
      <group position={[3.8, -1.2, -4.2]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={grey}><cylinderGeometry args={[1.05, 0.95, 4.2, 28]} /></mesh>
        <mesh position={[0, 0, -2.11]} rotation={[Math.PI / 2, 0, 0]} material={dark}><cylinderGeometry args={[0.92, 0.92, 0.05, 28]} /></mesh>
        <mesh position={[0, 0.9, 0.8]} material={grey}><boxGeometry args={[0.25, 1.0, 2.2]} /></mesh>{/* pylon */}
      </group>
    </group>
  );
}

function Gear({ x, z, nose }: { x: number; z: number; nose?: boolean }) {
  const down = useSimGear();
  return (
    <group position={[x, 0, z]} visible={down}>
      <mesh position={[0, 1.2, 0]} material={grey}><cylinderGeometry args={[0.12, 0.12, 2.0, 10]} /></mesh>
      {(nose ? [-0.3, 0.3] : [-0.45, 0.45]).map((dx) => (
        <mesh key={dx} position={[dx, nose ? 0.38 : 0.58, 0]} rotation={[0, 0, Math.PI / 2]} material={dark}><cylinderGeometry args={[nose ? 0.38 : 0.58, nose ? 0.38 : 0.58, 0.35, 20]} /></mesh>
      ))}
    </group>
  );
}
function useSimGear() { return io.get('GEAR_LEVER_POSITION_REQUEST') > 0.5 || io.get('SIM ON GROUND') > 0.5; }

function Aircraft() {
  return (
    <group>
      {/* fuselage */}
      <mesh position={[0, 3.0, 0]} rotation={[Math.PI / 2, 0, 0]} material={white}><cylinderGeometry args={[1.98, 1.98, 27, 40]} /></mesh>
      <mesh position={[0, 3.0, -15.8]} rotation={[-Math.PI / 2, 0, 0]} material={white}><coneGeometry args={[1.98, 4.6, 40]} /></mesh>
      <mesh position={[0, 3.0, 16.25]} rotation={[Math.PI / 2, 0, 0]} material={white}><coneGeometry args={[1.98, 5.5, 40]} /></mesh>
      {/* cockpit windows */}
      <mesh position={[0, 3.95, -15.0]} rotation={[-1.0, 0, 0]} material={glass}><boxGeometry args={[1.5, 0.45, 0.05]} /></mesh>
      <Wing side={1} /><Wing side={-1} />
      {/* fin and horizontal stabilisers */}
      <mesh position={[0, 6.8, 15.6]} rotation={[0.45, 0, 0]} material={white}><boxGeometry args={[0.3, 5.6, 3.4]} /></mesh>
      {[1, -1].map((s) => <mesh key={s} position={[s * 3.2, 3.9, 16.2]} rotation={[0, -s * 0.5, 0]} material={white}><boxGeometry args={[6.2, 0.18, 2.4]} /></mesh>)}
      <Gear x={0} z={-13.2} nose /><Gear x={3.8} z={0.3} /><Gear x={-3.8} z={0.3} />
    </group>
  );
}

function Hotspot({ id, label, check }: { id: string; label: string; check: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const [done, setDone] = useState(false);
  const [hover, setHover] = useState(false);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const hl = trainingHighlights.ids.includes(id);
    const s = hl ? 1 + 0.35 * Math.sin(clock.elapsedTime * 5) : 1;
    ref.current.scale.setScalar(s);
    (ref.current.material as THREE.MeshStandardMaterial).color.set(done ? '#5fd47a' : hl ? '#29d3ff' : '#ffb347');
  });
  return (
    <group position={POS[id]}>
      <mesh ref={ref} name={`walk3d:${id}`} onClick={(e) => { e.stopPropagation(); click('pb'); setDone(true); notifyOperated(id, label, io); }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); }} onPointerOut={() => setHover(false)}>
        <sphereGeometry args={[0.35, 20, 14]} />
        <meshStandardMaterial color="#ffb347" emissive="#331a00" />
      </mesh>
      {hover && <Html center distanceFactor={18} style={{ pointerEvents: 'none' }}><div className="walk-tip"><strong>{label}</strong><br />{check}</div></Html>}
    </group>
  );
}

/** Where the inspector stands to look at a point: outside the aircraft, about 7 m away. */
const goal = { target: new THREE.Vector3(0, 2.5, -2), cam: new THREE.Vector3(-14, 6, -24), moving: false };
export function walkTo(id: string) {
  const p = new THREE.Vector3(...POS[id]);
  const out = new THREE.Vector3(p.x, 0, Math.abs(p.x) < 0.5 ? Math.sign(p.z) * 4 : p.z * 0.35).normalize();
  goal.target.copy(p);
  goal.cam.copy(p).addScaledVector(out, 7).add(new THREE.Vector3(0, 1.6, 0));
  goal.moving = true;
}
function Follow({ controls }: { controls: React.RefObject<OrbitImpl> }) {
  useFrame(({ camera }, dt) => {
    if (!goal.moving || !controls.current) return;
    const k = 1 - Math.exp(-dt * 4);
    camera.position.lerp(goal.cam, k);
    controls.current.target.lerp(goal.target, k);
    controls.current.update();
    if (camera.position.distanceTo(goal.cam) < 0.05) goal.moving = false;
  });
  return null;
}

function Debug() {
  useFrame(({ scene, camera, size }) => {
    (window as unknown as { __a320_walk?: unknown }).__a320_walk = {
      project: (id: string) => {
        const o = scene.getObjectByName(`walk3d:${id}`); if (!o) return null;
        const v = new THREE.Vector3(); o.getWorldPosition(v); v.project(camera);
        return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height];
      },
    };
  });
  return null;
}

export default function WalkAround() {
  const controls = useRef<OrbitImpl>(null);
  return (
    <div className="cockpit3d walkaround" aria-label="Exterior walk-around">
      <Canvas camera={{ position: [-14, 6, -24], fov: 55, near: 0.1, far: 2000 }}>
        <hemisphereLight args={['#cfe6ff', '#4d5a40', 1.0]} />
        <directionalLight position={[20, 30, -10]} intensity={1.5} />
        <mesh><sphereGeometry args={[900, 32, 16]} /><meshBasicMaterial color="#9cc4e8" side={THREE.BackSide} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[400, 400]} /><meshStandardMaterial color="#6b6f72" /></mesh>
        <Aircraft />
        {WALK_POINTS.map((p) => <Hotspot key={p.id} {...p} />)}
        <OrbitControls ref={controls as never} target={[0, 2.5, -2]} maxPolarAngle={Math.PI / 2 - 0.05} minDistance={2} maxDistance={60} onStart={() => { goal.moving = false; }} />
        <Follow controls={controls} />
        <Debug />
      </Canvas>
      <div className="v3d-bar">{WALK_POINTS.map((p) => <button key={p.id} data-walk-go={p.id} onClick={() => walkTo(p.id)}>{p.label}</button>)}<span className="hint">Drag to walk around the aircraft, wheel to zoom. Click each orange point to inspect it (Training → Exterior walk-around checks the order). Green = inspected.</span></div>
    </div>
  );
}
