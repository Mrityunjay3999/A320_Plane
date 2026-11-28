// SPDX-License-Identifier: GPL-3.0-only
// Shared geometry cache for the 3D flight deck. Hundreds of controls use identical shapes; building
// each once (instead of per instance) cuts the 3D view's start-up time. Meshes using these must not
// dispose them (dispose={null}).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const cache = new Map<string, THREE.BufferGeometry>();
function cached<A extends unknown[]>(name: string, make: (...a: A) => THREE.BufferGeometry) {
  return (...a: A): THREE.BufferGeometry => {
    const k = name + a.map((x) => (typeof x === 'number' ? x.toFixed(5) : String(x))).join(',');
    let g = cache.get(k);
    if (!g) { g = make(...a); cache.set(k, g); }
    return g;
  };
}

export const geo = {
  box: cached('box', (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)),
  /** Rounded box; radius is clamped so it always fits. */
  rbox: cached('rbox', (w: number, h: number, d: number, r: number, seg: number = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.max(0.0001, Math.min(r, Math.min(w, h, d) / 2 - 1e-5)))),
  cylinder: cached('cyl', (...a: ConstructorParameters<typeof THREE.CylinderGeometry>) => new THREE.CylinderGeometry(...a)),
  sphere: cached('sph', (...a: ConstructorParameters<typeof THREE.SphereGeometry>) => new THREE.SphereGeometry(...a)),
  plane: cached('pln', (w: number, h: number) => new THREE.PlaneGeometry(w, h)),
  circle: cached('cir', (r: number, s: number) => new THREE.CircleGeometry(r, s)),
  ring: cached('rng', (ri: number, ro: number, s: number) => new THREE.RingGeometry(ri, ro, s)),
  torus: cached('tor', (...a: ConstructorParameters<typeof THREE.TorusGeometry>) => new THREE.TorusGeometry(...a)),
};
export const geometryCount = () => cache.size;
