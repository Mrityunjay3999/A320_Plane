// SPDX-License-Identifier: GPL-3.0-only
// Scripted flight profiles (SPEC Phase 7). This is NOT a flight model: it moves the aircraft
// along a kinematic profile so FBW's systems and the FWC see the right world inputs (speed,
// altitude, on ground). It responds to the crew's thrust levers, flaps, gear and brakes with
// simple trainer rules (all UNVERIFIED, see docs/UNVERIFIED.md). Phase 8 (JSBSim) would replace it.

export type Get = (name: string) => number;

export interface World { onGround: boolean; ias: number; tas: number; gs: number; alt: number; agl: number; vs: number; hdg: number; mach: number }

export type Mode = 'parked' | 'pushback' | 'taxi' | 'takeoff' | 'climb' | 'cruise' | 'descent' | 'approach' | 'rollout';

export interface ProfilePlan {
  depElev: number; // ft
  arrElev: number;
  rwyHdg: number;
  vr: number;
  cruiseAlt: number;
  climbIas: number;
  approachIas: number;
}
export const DEFAULT_PLAN: ProfilePlan = { depElev: 1135, arrElev: 125, rwyHdg: 258, vr: 145, cruiseAlt: 10000, climbIas: 250, approachIas: 137 };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const toward = (v: number, target: number, rate: number) => (v < target ? Math.min(target, v + rate) : Math.max(target, v - rate));
/** TAS from IAS with the usual ~2 % per 1000 ft rule of thumb. */
const tasOf = (ias: number, alt: number) => ias * (1 + 0.02 * Math.max(0, alt) / 1000);
const ISA_A0 = 661.47; // kt, speed of sound at sea level
const machOf = (tas: number, alt: number) => tas / (ISA_A0 * Math.sqrt(Math.max(0.75, (288.15 - 0.0019812 * Math.min(alt, 36089)) / 288.15)));

export class FlightProfile {
  mode: Mode = 'parked';
  plan: ProfilePlan;
  w: World;
  /** Seconds of the current mode (for rotation and flare timing). */
  t = 0;
  private liftoffTimer = 0;
  private pushGs = 0;
  constructor(plan: Partial<ProfilePlan> = {}) {
    this.plan = { ...DEFAULT_PLAN, ...plan };
    this.w = { onGround: true, ias: 0, tas: 0, gs: 0, alt: this.plan.depElev, agl: 0, vs: 0, hdg: this.plan.rwyHdg, mach: 0 };
  }
  private set(m: Mode) { if (m !== this.mode) { this.mode = m; this.t = 0; } }

  /** Instructor / script commands. */
  taxi() { if (this.w.onGround) this.set('taxi'); }
  /** Tug pushback: about 3 kt backwards for 60 s with a 90° turn (ground speed reported as positive). */
  pushback() { if (this.w.onGround && this.w.ias < 1) this.set('pushback'); }
  stop() { if (this.w.onGround) this.set('parked'); }
  descend() { if (!this.w.onGround) this.set('descent'); }
  /** Jump to a given point of the flight (time skip, 7B). */
  placeAt(where: 'runway' | 'cruise' | 'final') {
    const p = this.plan;
    if (where === 'runway') { this.w = { ...this.w, onGround: true, ias: 0, gs: 0, alt: p.depElev, agl: 0, vs: 0 }; this.set('parked'); }
    if (where === 'cruise') { this.w = { ...this.w, onGround: false, ias: p.climbIas, alt: p.cruiseAlt, agl: p.cruiseAlt - p.arrElev, vs: 0 }; this.set('cruise'); }
    if (where === 'final') { this.w = { ...this.w, onGround: false, ias: p.approachIas, alt: p.arrElev + 1800, agl: 1800, vs: -700 }; this.set('approach'); }
  }

  update(get: Get, dt: number): World {
    const p = this.plan, w = this.w;
    this.t += dt;
    const tla = Math.max(get('AUTOTHRUST_TLA:1'), get('AUTOTHRUST_TLA:2'));
    const rev = Math.min(get('AUTOTHRUST_TLA:1'), get('AUTOTHRUST_TLA:2')) < -1;
    const running = get('ENGINE_STATE:1') === 1 || get('ENGINE_STATE:2') === 1;
    const parkBrk = get('PARK_BRAKE_LEVER_POS') > 0.5;
    const gearDown = get('GEAR_LEVER_POSITION_REQUEST') > 0.5;
    const toPower = running && tla >= 33;
    const elev = this.mode === 'descent' || this.mode === 'approach' || this.mode === 'rollout' || this.mode === 'cruise' ? p.arrElev : p.depElev;

    switch (this.mode) {
      case 'parked':
        w.ias = toward(w.ias, 0, 3 * dt);
        if (toPower && !parkBrk) this.set('takeoff');
        break;
      case 'pushback':
        w.ias = 0;
        this.pushGs = this.t < 60 ? 3 : 0;
        if (this.t < 60) w.hdg = (w.hdg + 1.5 * dt + 360) % 360;
        if (this.t >= 62) this.set('parked');
        break;
      case 'taxi':
        w.ias = toward(w.ias, running && !parkBrk ? 15 : 0, 1.5 * dt);
        if (toPower && !parkBrk) this.set('takeoff');
        break;
      case 'takeoff': {
        if (!toPower) { this.set('rollout'); break; } // rejected take-off
        w.ias += 2.6 * dt;
        if (w.ias >= p.vr) {
          this.liftoffTimer += dt;
          if (this.liftoffTimer > 3) { w.onGround = false; this.set('climb'); this.liftoffTimer = 0; }
        }
        break;
      }
      case 'climb': {
        const target = w.alt - elev < 3000 ? p.vr + 20 : p.climbIas;
        w.ias = toward(w.ias, target, 1.5 * dt);
        const want = tla >= 22 ? (w.alt - elev < 1500 ? 2200 : 2000) : 300;
        w.vs = toward(w.vs, want, 600 * dt);
        if (w.alt >= p.cruiseAlt) { w.alt = p.cruiseAlt; this.set('cruise'); }
        break;
      }
      case 'cruise':
        w.vs = toward(w.vs, 0, 600 * dt);
        w.ias = toward(w.ias, p.climbIas, 1 * dt);
        break;
      case 'descent': {
        w.vs = toward(w.vs, -1800, 400 * dt);
        w.ias = toward(w.ias, w.alt - elev < 4000 ? 180 : 250, 1 * dt);
        if (w.alt - elev <= 2500) this.set('approach');
        break;
      }
      case 'approach': {
        const agl = w.alt - elev;
        // 3 degree path: V/S (ft/min) ≈ 5 × GS (kt); level off at 2500 ft until gear is down
        const want = gearDown || agl > 2500 ? -5 * w.gs : 0;
        w.vs = toward(w.vs, agl < 30 ? -150 : want, 400 * dt); // flare below 30 ft
        w.ias = toward(w.ias, get('FLAPS_HANDLE_INDEX') >= 3 ? p.approachIas : 180, 1 * dt);
        if (agl <= 0) { w.onGround = true; w.vs = 0; w.alt = elev; this.set('rollout'); }
        break;
      }
      case 'rollout': {
        const decel = rev ? 4 : get('AUTOBRAKES_ARMED_MODE') > 0 || parkBrk ? 3 : 1.5;
        w.ias = toward(w.ias, 0, decel * dt);
        if (w.ias < 20 && !w.onGround) w.onGround = true;
        if (w.ias <= 15 && this.t > 5) this.set(running ? 'taxi' : 'parked');
        break;
      }
    }
    if (!w.onGround) w.alt += (w.vs * dt) / 60;
    else { w.vs = 0; w.alt = elev; }
    w.agl = w.onGround ? 0 : Math.max(0, w.alt - elev);
    w.ias = clamp(w.ias, 0, 350);
    w.tas = tasOf(w.ias, w.alt);
    w.gs = this.mode === 'pushback' ? this.pushGs : w.tas;
    w.mach = machOf(w.tas, w.alt);
    return w;
  }
}

/** Apply a world state to the sim (WASM `Sim.setWorld`). */
export interface WorldSink { setWorld(onGround: boolean, ias: number, tas: number, gs: number, alt: number, agl: number, vs: number, hdg: number, mach: number): void }
export function applyWorld(s: WorldSink, w: World) { s.setWorld(w.onGround, w.ias, w.tas, w.gs, w.alt, w.agl, w.vs, w.hdg, w.mach); }
