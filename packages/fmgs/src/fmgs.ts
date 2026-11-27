// SPDX-License-Identifier: GPL-3.0-only
// Trainer FMGS / MCDU engine (original implementation).
//
// FBW's FMGC (fbw-a32nx/src/systems/fmgc) is built on the MSFS avionics framework and
// its own navdata format, so it cannot run in the trainer yet. This engine follows the
// real page structure, colour rules and scratchpad behaviour (SPEC 7A.1) and is marked
// UNVERIFIED in docs/UNVERIFIED.md. Nav data: data/navdb.json (OurAirports, public domain).

export type Color = 'white' | 'cyan' | 'green' | 'amber' | 'magenta' | 'yellow';
export interface Cell { text: string; color: Color; small?: boolean }
export interface Row { left?: Cell; center?: Cell; right?: Cell }
export interface Screen { title: Cell; titleLeft?: Cell; rows: Row[]; scratchpad: string; arrows?: { up: boolean; down: boolean; lr: boolean } }

export interface Runway { ident: string; lat: number; lon: number; hdg: number; length: number; elev: number }
export interface Airport { ident: string; name: string; lat: number; lon: number; elev: number; city: string; runways: Runway[] }
export interface Navaid { ident: string; name: string; type: string; freq: number; lat: number; lon: number }
export interface NavDb { name: string; built: string; airports: Airport[]; navaids: Navaid[] }

export interface Waypoint { ident: string; lat: number; lon: number; kind: 'airport' | 'runway' | 'navaid' | 'disco'; alt?: number }

export type PageId = 'MENU' | 'STATUS' | 'INITA' | 'INITB' | 'FPLN' | 'LATREV' | 'DEPARTURE' | 'ARRIVAL' | 'PERFTO' | 'RADNAV' | 'PROG' | 'FUELPRED' | 'DATA' | 'DIR' | 'IRSINIT' | 'SECFPLN';

export const MSG = {
  FORMAT: 'FORMAT ERROR',
  NOT_ALLOWED: 'NOT ALLOWED',
  RANGE: 'ENTRY OUT OF RANGE',
  NOT_IN_DB: 'NOT IN DATABASE',
  DISAGREE: 'V1/VR/V2 DISAGREE',
} as const;

const nmDist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const R = 3440.065, r = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
export const bearing = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
};
export const distanceNm = nmDist;

const c = (text: string, color: Color = 'white', small = false): Cell => ({ text, color, small });
const box = (n: number) => '□'.repeat(n);
const dash = (n: number) => '-'.repeat(n);

export interface FmgsState {
  from?: Airport; to?: Airport; altn?: Airport; flt?: string; ci?: number; crzFl?: number; crzTemp?: number; tropo: number;
  depRwy?: Runway; arrRwy?: Runway; enroute: Waypoint[];
  zfw?: number; zfwcg?: number; block?: number; taxi: number; rteRsvPct: number; finalFuel: number;
  v1?: number; vr?: number; v2?: number; flaps?: number; ths?: string; flex?: number; transAlt: number; thrRed?: number; acc?: number; engOutAcc?: number;
  vor1?: Navaid; vor2?: Navaid; ils?: { freq: number; crs?: number }; adf1?: Navaid;
  irsInitLat?: number; irsInitLon?: number; secFpln?: Waypoint[]; dirTo?: Waypoint;
}

export class Fmgs {
  page: PageId = 'MENU';
  scratch = '';
  message: string | null = null;
  scroll = 0;
  latRevIndex = 0;
  state: FmgsState = { enroute: [], tropo: 36090, taxi: 0.2, rteRsvPct: 5, finalFuel: 1.3, transAlt: 18000 };
  constructor(public db: NavDb) {}

  // ---------------------------------------------------------------- database
  airport(id: string) { return this.db.airports.find((a) => a.ident === id); }
  navaid(id: string, near?: { lat: number; lon: number }) {
    const all = this.db.navaids.filter((n) => n.ident === id);
    if (!all.length) return undefined;
    const ref = near ?? this.state.from;
    return ref ? all.sort((a, b) => nmDist(ref, a) - nmDist(ref, b))[0] : all[0];
  }
  fix(id: string): Waypoint | undefined {
    const ap = this.airport(id);
    if (ap) return { ident: ap.ident, lat: ap.lat, lon: ap.lon, kind: 'airport' };
    const prev = this.route().filter((w) => w.kind !== 'disco').at(-2);
    const n = this.navaid(id, prev);
    return n ? { ident: n.ident, lat: n.lat, lon: n.lon, kind: 'navaid' } : undefined;
  }

  // ---------------------------------------------------------------- flight plan
  route(): Waypoint[] {
    const s = this.state;
    if (!s.from || !s.to) return [];
    const origin: Waypoint = s.depRwy ? { ident: `${s.from.ident}${s.depRwy.ident}`, lat: s.depRwy.lat, lon: s.depRwy.lon, kind: 'runway' } : { ident: s.from.ident, lat: s.from.lat, lon: s.from.lon, kind: 'airport' };
    const dest: Waypoint = s.arrRwy ? { ident: `${s.to.ident}${s.arrRwy.ident}`, lat: s.arrRwy.lat, lon: s.arrRwy.lon, kind: 'runway' } : { ident: s.to.ident, lat: s.to.lat, lon: s.to.lon, kind: 'airport' };
    const disco: Waypoint = { ident: 'F-PLN DISCONTINUITY', lat: NaN, lon: NaN, kind: 'disco' };
    return [origin, ...s.enroute, disco, dest];
  }
  legs() { return this.route().filter((w) => w.kind !== 'disco'); }
  totalDistance() {
    const l = this.legs();
    let d = 0;
    for (let i = 1; i < l.length; i++) d += nmDist(l[i - 1], l[i]);
    return d;
  }
  /** Simple fuel planning (UNVERIFIED: trainer approximation, not FBW predictions). */
  fuel() {
    const s = this.state;
    const dist = this.totalDistance();
    const tow = (s.zfw ?? 0) + (s.block ?? 0) - s.taxi;
    const trip = dist > 0 && s.zfw ? +(dist * 0.012 + 1.0 + Math.max(0, tow - 60) * 0.006 * dist / 100).toFixed(1) : undefined;
    const rte = trip !== undefined ? +((trip * s.rteRsvPct) / 100).toFixed(1) : undefined;
    const altn = s.altn && s.to ? +(nmDist(s.to, s.altn) * 0.012 + 0.8).toFixed(1) : 0;
    const extra = s.block !== undefined && trip !== undefined ? +(s.block - s.taxi - trip - (rte ?? 0) - altn - s.finalFuel).toFixed(1) : undefined;
    const timeMin = dist > 0 ? Math.round(dist / 7.3 + 20) : undefined; // ~440 kt + 20 min climb/descent
    return { trip, rte, altn, extra, tow: s.zfw && s.block !== undefined ? +tow.toFixed(1) : undefined, lw: s.zfw && s.block !== undefined && trip !== undefined ? +(tow - trip).toFixed(1) : undefined, timeMin };
  }

  // ---------------------------------------------------------------- keys
  key(k: string) {
    this.message = null;
    if (k === 'CLR') { if (this.scratch === '') this.scratch = 'CLR'; else if (this.scratch === 'CLR') this.scratch = ''; else this.scratch = this.scratch.slice(0, -1); return; }
    if (k === 'CLR_LONG') { this.scratch = ''; return; }
    if (k === 'SP') { this.scratch += ' '; return; }
    if (k === '+/-') { this.scratch = this.scratch.endsWith('-') ? this.scratch.slice(0, -1) + '+' : this.scratch.endsWith('+') ? this.scratch.slice(0, -1) + '-' : this.scratch + '-'; return; }
    if (k.length === 1 || k === '/' || k === '.') { if (this.scratch === 'CLR') this.scratch = ''; if (this.scratch.length < 22) this.scratch += k; return; }
    const pages: Record<string, PageId> = { DIR: 'DIR', PROG: 'PROG', PERF: 'PERFTO', INIT: 'INITA', DATA: 'DATA', 'F-PLN': 'FPLN', 'RAD NAV': 'RADNAV', 'FUEL PRED': 'FUELPRED', 'SEC F-PLN': 'SECFPLN', 'MCDU MENU': 'MENU' };
    if (pages[k]) { this.page = pages[k]; this.scroll = 0; return; }
    if (k === 'NEXT PAGE') { if (this.page === 'INITA') this.page = 'INITB'; else if (this.page === 'INITB') this.page = 'INITA'; return; }
    if (k === 'UP') { this.scroll = Math.max(0, this.scroll - 1); return; }
    if (k === 'DOWN') { this.scroll = Math.min(Math.max(0, this.route().length - 1), this.scroll + 1); return; }
    const m = k.match(/^([LR])([1-6])$/);
    if (m) this.lsk(m[1] as 'L' | 'R', +m[2]);
  }
  private err(msg: string) { this.message = msg; }
  private take() { const v = this.scratch; this.scratch = ''; return v; }

  lsk(side: 'L' | 'R', n: number) {
    const s = this.state;
    const sp = this.scratch;
    const fmt = () => this.err(MSG.FORMAT);
    switch (this.page) {
      case 'MENU':
        if (side === 'L' && n === 1) this.page = 'STATUS';
        return;
      case 'STATUS':
        return;
      case 'INITA': {
        if (side === 'R' && n === 1) {
          const mm = sp.match(/^([A-Z]{4})\/([A-Z]{4})$/);
          if (!mm) return fmt();
          const a = this.airport(mm[1]), b = this.airport(mm[2]);
          if (!a || !b) return this.err(MSG.NOT_IN_DB);
          s.from = a; s.to = b; s.depRwy = undefined; s.arrRwy = undefined; s.enroute = []; this.take(); return;
        }
        if (side === 'R' && n === 3) { this.page = 'IRSINIT'; return; }
        if (side === 'L' && n === 2) {
          if (!s.to) return this.err(MSG.NOT_ALLOWED);
          if (sp === 'CLR') { s.altn = undefined; this.take(); return; }
          const a = this.airport(sp); if (!/^[A-Z]{4}$/.test(sp)) return fmt(); if (!a) return this.err(MSG.NOT_IN_DB);
          s.altn = a; this.take(); return;
        }
        if (side === 'L' && n === 3) { if (!/^[A-Z0-9]{1,8}$/.test(sp)) return fmt(); s.flt = this.take(); return; }
        if (side === 'L' && n === 5) { if (!/^\d{1,3}$/.test(sp)) return fmt(); const v = +sp; if (v > 999) return this.err(MSG.RANGE); s.ci = v; this.take(); return; }
        if (side === 'L' && n === 6) {
          const mm = sp.match(/^(?:FL)?(\d{1,3})(?:\/(-?\d{1,3}))?$/);
          if (!mm) return fmt();
          const fl = +mm[1];
          if (fl < 10 || fl > 398) return this.err(MSG.RANGE);
          s.crzFl = fl; s.crzTemp = mm[2] !== undefined ? +mm[2] : Math.round(15 - (fl * 100 * 1.98) / 1000); this.take(); return;
        }
        if (side === 'R' && n === 5) { if (!/^\d{4,5}$/.test(sp)) return fmt(); const t = +sp; if (t < 20000 || t > 60000) return this.err(MSG.RANGE); s.tropo = t; this.take(); return; }
        return this.err(MSG.NOT_ALLOWED);
      }
      case 'INITB': {
        if (side === 'R' && n === 1) {
          const mm = sp.match(/^(\d{1,3}(?:\.\d)?)?\/?(\d{1,2}(?:\.\d)?)?$/);
          if (!mm || (!mm[1] && !mm[2])) return fmt();
          if (mm[1]) { const z = +mm[1]; if (z < 35 || z > 80) return this.err(MSG.RANGE); s.zfw = z; }
          if (mm[2]) { const cg = +mm[2]; if (cg < 8 || cg > 50) return this.err(MSG.RANGE); s.zfwcg = cg; }
          this.take(); return;
        }
        if (side === 'R' && n === 2) { if (!/^\d{1,2}(\.\d)?$/.test(sp)) return fmt(); const b = +sp; if (b > 19) return this.err(MSG.RANGE); s.block = b; this.take(); return; }
        if (side === 'L' && n === 1) { if (!/^\d(\.\d)?$/.test(sp)) return fmt(); s.taxi = +sp; this.take(); return; }
        return this.err(MSG.NOT_ALLOWED);
      }
      case 'FPLN': {
        if (side !== 'L') return;
        const r = this.route();
        const idx = this.scroll + n - 1;
        if (idx >= r.length || r[idx].kind === 'disco') {
          if (sp === 'CLR' && r[idx]?.kind === 'disco') { this.take(); return; }
          return;
        }
        if (sp === 'CLR') {
          const e = s.enroute.findIndex((w) => w === r[idx]);
          if (e >= 0) { s.enroute.splice(e, 1); this.take(); } else this.err(MSG.NOT_ALLOWED);
          return;
        }
        this.latRevIndex = idx; this.page = 'LATREV'; return;
      }
      case 'LATREV': {
        const r = this.route();
        const w = r[this.latRevIndex];
        const isOrigin = this.latRevIndex === 0, isDest = this.latRevIndex === r.length - 1;
        if (side === 'L' && n === 1 && isOrigin) { this.page = 'DEPARTURE'; return; }
        if (side === 'R' && n === 1 && isDest) { this.page = 'ARRIVAL'; return; }
        if (side === 'R' && n === 3) {
          if (isDest) return this.err(MSG.NOT_ALLOWED);
          const f = this.fix(sp);
          if (!/^[A-Z0-9]{2,5}$/.test(sp)) return fmt();
          if (!f) return this.err(MSG.NOT_IN_DB);
          const e = s.enroute.indexOf(w as Waypoint);
          s.enroute.splice(isOrigin ? 0 : e + 1, 0, f);
          this.take(); this.page = 'FPLN'; return;
        }
        if (side === 'L' && n === 6) { this.page = 'FPLN'; return; }
        return this.err(MSG.NOT_ALLOWED);
      }
      case 'DEPARTURE': {
        if (!s.from) return;
        const rw = s.from.runways.slice(this.scroll, this.scroll + 4);
        if (side === 'L' && n >= 2 && n <= 5 && rw[n - 2]) { s.depRwy = rw[n - 2]; return; }
        if (side === 'L' && n === 6) { this.page = 'FPLN'; return; }
        return this.err(MSG.NOT_ALLOWED);
      }
      case 'ARRIVAL': {
        if (!s.to) return;
        const rw = s.to.runways.slice(this.scroll, this.scroll + 4);
        if (side === 'L' && n >= 2 && n <= 5 && rw[n - 2]) { s.arrRwy = rw[n - 2]; return; }
        if (side === 'L' && n === 6) { this.page = 'FPLN'; return; }
        return this.err(MSG.NOT_ALLOWED);
      }
      case 'PERFTO': {
        const spd = (k: 'v1' | 'vr' | 'v2') => {
          if (sp === 'CLR') { s[k] = undefined; this.take(); return; }
          if (!/^\d{3}$/.test(sp)) return fmt();
          const v = +sp; if (v < 90 || v > 350) return this.err(MSG.RANGE);
          const next = { v1: s.v1, vr: s.vr, v2: s.v2, [k]: v };
          s[k] = v; this.take();
          if (next.v1 && next.vr && next.v2 && !(next.v1 <= next.vr && next.vr <= next.v2)) this.err(MSG.DISAGREE);
        };
        if (side === 'L' && n === 1) return spd('v1');
        if (side === 'L' && n === 2) return spd('vr');
        if (side === 'L' && n === 3) return spd('v2');
        if (side === 'L' && n === 4) { if (!/^\d{4,5}$/.test(sp)) return fmt(); s.transAlt = +sp; this.take(); return; }
        if (side === 'L' && n === 5) {
          const mm = sp.match(/^(\d{3,5})?\/?(\d{3,5})?$/);
          if (!mm || (!mm[1] && !mm[2])) return fmt();
          if (mm[1]) s.thrRed = +mm[1]; if (mm[2]) s.acc = +mm[2]; this.take(); return;
        }
        if (side === 'R' && n === 3) {
          const mm = sp.match(/^([0-3])?\/?((?:UP|DN)\d(?:\.\d)?)?$/);
          if (!mm || (!mm[1] && !mm[2])) return fmt();
          if (mm[1]) s.flaps = +mm[1]; if (mm[2]) s.ths = mm[2]; this.take(); return;
        }
        if (side === 'R' && n === 4) { if (!/^-?\d{1,2}$/.test(sp)) return fmt(); const t = +sp; if (t < -99 || t > 99) return this.err(MSG.RANGE); s.flex = t; this.take(); return; }
        if (side === 'R' && n === 5) { if (!/^\d{3,5}$/.test(sp)) return fmt(); s.engOutAcc = +sp; this.take(); return; }
        return this.err(MSG.NOT_ALLOWED);
      }
      case 'RADNAV': {
        const nav = (k: 'vor1' | 'vor2' | 'adf1', types: string[]) => {
          if (sp === 'CLR') { s[k] = undefined; this.take(); return; }
          if (!/^[A-Z0-9]{1,4}$/.test(sp)) return fmt();
          const nv = this.db.navaids.filter((x) => x.ident === sp && types.some((t) => x.type.startsWith(t)));
          if (!nv.length) return this.err(MSG.NOT_IN_DB);
          s[k] = s.from ? nv.sort((a, b) => nmDist(s.from!, a) - nmDist(s.from!, b))[0] : nv[0]; this.take();
        };
        if (side === 'L' && n === 1) return nav('vor1', ['VOR', 'TACAN']);
        if (side === 'R' && n === 1) return nav('vor2', ['VOR', 'TACAN']);
        if (side === 'L' && n === 5) return nav('adf1', ['NDB']);
        if (side === 'L' && n === 3) {
          const mm = sp.match(/^(1(0[89]|1[0-1])\.\d{1,2})(?:\/(\d{1,3}))?$/);
          if (!mm) return fmt();
          s.ils = { freq: +mm[1], crs: mm[3] ? +mm[3] : undefined }; this.take(); return;
        }
        return this.err(MSG.NOT_ALLOWED);
      }
      case 'DIR': {
        if (side === 'L' && n === 1) { const f = this.fix(sp); if (!f) return this.err(MSG.NOT_IN_DB); s.dirTo = f; this.take(); return; }
        return;
      }
      case 'IRSINIT': {
        if (side === 'L' && n === 6) { this.page = 'INITA'; return; }
        if (side === 'R' && n === 6) { if (!s.from) return this.err(MSG.NOT_ALLOWED); s.irsInitLat = s.from.lat; s.irsInitLon = s.from.lon; return; }
        return;
      }
      case 'SECFPLN': {
        if (side === 'L' && n === 1) { s.secFpln = this.route(); return; }
        if (side === 'L' && n === 2) { s.secFpln = undefined; return; }
        return;
      }
      default:
        return;
    }
  }

  // ---------------------------------------------------------------- rendering
  render(): Screen {
    const s = this.state;
    const rows: Row[] = Array.from({ length: 12 }, () => ({}));
    const L = (i: number, label: string, data: Cell) => { rows[i * 2 - 2].left = c(label, 'white', true); rows[i * 2 - 1].left = data; };
    const R = (i: number, label: string, data: Cell) => { rows[i * 2 - 2].right = c(label, 'white', true); rows[i * 2 - 1].right = data; };
    let title = c('');
    const f = this.fuel();
    switch (this.page) {
      case 'MENU':
        title = c('MCDU MENU');
        L(1, '', c('<FMGC (REQ)', 'green')); L(2, '', c('<ATSU')); L(3, '', c('<AIDS')); L(4, '', c('<CFDS'));
        break;
      case 'STATUS':
        title = c('A320-200');
        L(1, ' ENG', c('LEAP-1A26', 'green'));
        L(2, ' ACTIVE NAV DATA BASE', c(`${this.db.built}`, 'cyan'));
        L(3, ' SECOND NAV DATA BASE', c(this.db.name, 'cyan', true));
        L(5, 'CHG CODE', c('[  ]', 'cyan'));
        L(6, 'IDLE/PERF', c('+0.0/+0.0', 'green'));
        break;
      case 'INITA':
        title = c('INIT');
        L(1, 'CO RTE', c('NONE', 'white', true));
        R(1, 'FROM/TO  ', s.from ? c(`${s.from.ident}/${s.to!.ident}`, 'cyan') : c(`${box(4)}/${box(4)}`, 'amber'));
        L(2, 'ALTN/CO RTE', c(s.altn ? `${s.altn.ident}/NONE` : `${dash(4)}/${dash(10)}`, s.altn ? 'cyan' : 'white'));
        R(2, 'INIT ', c('REQUEST*', 'amber'));
        L(3, 'FLT NBR', s.flt ? c(s.flt, 'cyan') : c(box(8), 'amber'));
        R(3, '', c('IRS INIT>'));
        L(4, 'LAT', c(s.from ? `${s.from.lat.toFixed(1)}` : dash(5), 'white'));
        R(4, 'LONG', c(s.from ? `${s.from.lon.toFixed(1)}` : dash(6), 'white'));
        L(5, 'COST INDEX', s.ci !== undefined ? c(String(s.ci), 'cyan') : c(box(3), 'amber'));
        R(5, 'TROPO', c(String(s.tropo), 'cyan', true));
        L(6, 'CRZ FL/TEMP', s.crzFl ? c(`FL${String(s.crzFl).padStart(3, '0')}/${s.crzTemp}°`, 'cyan') : c(`${box(5)}/${box(3)}°`, 'amber'));
        R(6, 'GND TEMP', c(dash(3) + '°', 'white'));
        break;
      case 'INITB':
        title = c('INIT');
        L(1, 'TAXI', c(s.taxi.toFixed(1), 'cyan', true));
        R(1, 'ZFW/ZFWCG', s.zfw ? c(`${s.zfw.toFixed(1)}/${(s.zfwcg ?? 25).toFixed(1)}`, 'cyan') : c(`${box(4)}/${box(4)}`, 'amber'));
        L(2, 'TRIP/TIME', c(f.trip !== undefined ? `${f.trip.toFixed(1)}/${String(Math.floor(f.timeMin! / 60)).padStart(2, '0')}${String(f.timeMin! % 60).padStart(2, '0')}` : `${dash(4)}/${dash(4)}`, 'green', true));
        R(2, 'BLOCK', s.block !== undefined ? c(s.block.toFixed(1), 'cyan') : c(box(4), 'amber'));
        L(3, 'RTE RSV/%', c(f.rte !== undefined ? `${f.rte.toFixed(1)}/${s.rteRsvPct.toFixed(1)}` : `${dash(4)}/${s.rteRsvPct.toFixed(1)}`, 'cyan', true));
        L(4, 'ALTN/TIME', c(f.altn ? `${f.altn.toFixed(1)}/----` : `${dash(4)}/${dash(4)}`, 'green', true));
        R(4, 'TOW/LW', c(f.tow !== undefined ? `${f.tow.toFixed(1)}/${f.lw?.toFixed(1) ?? '----'}` : `${dash(4)}/${dash(4)}`, 'green', true));
        L(5, 'FINAL/TIME', c(`${s.finalFuel.toFixed(1)}/0030`, 'cyan', true));
        L(6, 'MIN DEST FOB', c(dash(5), 'white', true));
        R(6, 'EXTRA/TIME', c(f.extra !== undefined ? `${f.extra.toFixed(1)}/----` : `${dash(4)}/${dash(4)}`, f.extra !== undefined && f.extra < 0 ? 'amber' : 'green', true));
        break;
      case 'FPLN': {
        title = c(s.flt ? `FROM ${s.from?.ident ?? ''}` : 'F-PLN', 'white');
        const r = this.route();
        if (!r.length) { L(1, '', c('NO F-PLN')); break; }
        const vis = r.slice(this.scroll, this.scroll + 5);
        vis.forEach((w, i) => {
          if (w.kind === 'disco') { rows[i * 2 + 1].left = c('---F-PLN DISCONTINUITY--', 'white'); return; }
          const prev = r.slice(0, this.scroll + i).filter((x) => x.kind !== 'disco').at(-1);
          const d = prev ? Math.round(nmDist(prev, w)) : undefined;
          rows[i * 2].left = c(d !== undefined && i > 0 ? ` C${String(Math.round(bearing(prev!, w))).padStart(3, '0')}°` : '', 'green', true);
          rows[i * 2].right = c(d !== undefined && i > 0 ? `${d}NM` : '', 'green', true);
          rows[i * 2 + 1].left = c(w.ident, i === 0 && this.scroll === 0 ? 'white' : 'green');
          rows[i * 2 + 1].right = c(this.scroll + i === 0 ? '----/ ---' : '---/ -----', 'green', true);
        });
        rows[10].left = c(` DEST    TIME  DIST  EFOB`, 'white', true);
        rows[11].left = c(`${s.to?.ident ?? ''}${s.arrRwy?.ident ?? ''}`.padEnd(9) + `${f.timeMin ? String(Math.floor(f.timeMin / 60)).padStart(2, '0') + String(f.timeMin % 60).padStart(2, '0') : '----'}  ${Math.round(this.totalDistance())}`, 'green', true);
        break;
      }
      case 'LATREV': {
        const r = this.route();
        const w = r[this.latRevIndex];
        title = c(`LAT REV FROM ${w?.ident ?? ''}`);
        const isOrigin = this.latRevIndex === 0, isDest = this.latRevIndex === r.length - 1;
        if (isOrigin) L(1, '', c('<DEPARTURE'));
        if (isDest) R(1, '', c('ARRIVAL>'));
        if (!isDest) R(3, 'NEXT WPT ', c(box(5), 'amber'));
        R(4, 'NEW DEST ', c(box(4), 'amber'));
        L(6, '', c('<RETURN'));
        break;
      }
      case 'DEPARTURE':
      case 'ARRIVAL': {
        const dep = this.page === 'DEPARTURE';
        const ap = dep ? s.from : s.to;
        title = c(`${dep ? 'DEPARTURES FROM' : 'APPROACH TO'} ${ap?.ident ?? ''}`);
        const sel = dep ? s.depRwy : s.arrRwy;
        rows[0].left = c(dep ? ' RWY      SID     TRANS' : ' APPR     VIA     STAR', 'white', true);
        rows[1].left = c(`${sel ? (dep ? '' : 'RWY') + sel.ident : '---'}`.padEnd(9) + '------  ------', 'yellow');
        rows[2].left = c(dep ? ' AVAILABLE RUNWAYS' : ' APPR AVAILABLE', 'white', true);
        (ap?.runways ?? []).slice(this.scroll, this.scroll + 4).forEach((rw, i) => {
          rows[3 + i * 2].left = c(`${sel?.ident === rw.ident ? ' ' : '<'}${dep ? '' : 'RWY'}${rw.ident}  ${Math.round(rw.length * 0.3048)}M`, 'cyan');
          rows[2 + (i + 1) * 2].left = c(`    CRS${String(Math.round(rw.hdg)).padStart(3, '0')}`, 'cyan', true);
        });
        rows[10].center = c(dep ? 'NO SID IN NAV DATABASE' : 'NO STAR/APPR IN DATABASE', 'white', true);
        L(6, '', c('<RETURN'));
        break;
      }
      case 'PERFTO':
        title = c('TAKE OFF', 'green');
        L(1, 'V1', s.v1 ? c(String(s.v1), 'cyan') : c(box(3), 'amber'));
        R(1, 'RWY', c(s.depRwy?.ident ?? '---', 'green'));
        L(2, 'VR', s.vr ? c(String(s.vr), 'cyan') : c(box(3), 'amber'));
        L(3, 'V2', s.v2 ? c(String(s.v2), 'cyan') : c(box(3), 'amber'));
        R(3, 'FLAPS/THS', c(s.flaps !== undefined ? `${s.flaps}/${s.ths ?? '[   ]'}` : '[]/[   ]', 'cyan'));
        L(4, 'TRANS ALT', c(String(s.transAlt), 'cyan', true));
        R(4, 'FLEX TO TEMP', s.flex !== undefined ? c(`${s.flex}°`, 'cyan') : c('[  ]°', 'cyan'));
        L(5, 'THR RED/ACC', c(`${s.thrRed ?? ((s.from?.elev ?? 0) + 1500)}/${s.acc ?? ((s.from?.elev ?? 0) + 1500)}`, 'cyan', true));
        R(5, 'ENG OUT ACC', c(String(s.engOutAcc ?? ((s.from?.elev ?? 0) + 1500)), 'cyan', true));
        R(6, '', c('NEXT PHASE>'));
        break;
      case 'RADNAV':
        title = c('RADIO NAV');
        L(1, 'VOR1/FREQ', c(s.vor1 ? `${s.vor1.ident}/${s.vor1.freq.toFixed(2)}` : '[  ]/[   .  ]', 'cyan'));
        R(1, 'FREQ/VOR2', c(s.vor2 ? `${s.vor2.freq.toFixed(2)}/${s.vor2.ident}` : '[   .  ]/[  ]', 'cyan'));
        L(2, 'CRS', c('[  ]', 'cyan'));
        L(3, 'LS /FREQ', c(s.ils ? `/${s.ils.freq.toFixed(2)}` : '[  ]/[   .  ]', 'cyan'));
        L(4, 'CRS', c(s.ils?.crs !== undefined ? String(s.ils.crs).padStart(3, '0') : '[  ]', 'cyan'));
        L(5, 'ADF1/FREQ', c(s.adf1 ? `${s.adf1.ident}/${s.adf1.freq.toFixed(0)}` : '[  ]/[    .]', 'cyan'));
        break;
      case 'PROG':
        title = c(`PREFLIGHT ${s.flt ?? ''}`, 'green');
        L(1, 'CRZ', c(s.crzFl ? `FL${s.crzFl}` : dash(5), 'cyan'));
        R(1, 'OPT    REC MAX', c('-----  FL398', 'magenta', true));
        L(4, ' BRG /DIST', c(s.to && s.from ? `${String(Math.round(bearing(s.from, s.to))).padStart(3, '0')}° /${Math.round(nmDist(s.from, s.to))}` : '---° /----', 'green'));
        R(4, 'TO', c(s.to?.ident ?? '[    ]', 'cyan'));
        L(5, 'PREDICTIVE', c('<GPS'));
        L(6, 'REQUIRED ACCUR ESTIMATED', c('1.0NM   HIGH   0.08NM', 'cyan', true));
        rows[11].center = c('GPS PRIMARY', 'green');
        break;
      case 'FUELPRED':
        title = c('FUEL PRED');
        L(1, 'AT', c(s.to?.ident ?? dash(4), 'green'));
        R(1, 'UTC  EFOB', c(f.extra !== undefined ? `----  ${(s.block! - s.taxi - (f.trip ?? 0)).toFixed(1)}` : '----  ----', 'green', true));
        L(3, 'GW/CG', c(f.tow !== undefined ? `${f.tow.toFixed(1)}/${(s.zfwcg ?? 25).toFixed(1)}` : '----/----', 'green'));
        R(3, 'FOB', c(s.block !== undefined ? s.block.toFixed(1) : '----', 'green'));
        L(4, 'RTE RSV/%', c(f.rte !== undefined ? `${f.rte.toFixed(1)}/${s.rteRsvPct.toFixed(1)}` : '----', 'cyan', true));
        L(5, 'FINAL/TIME', c(`${s.finalFuel.toFixed(1)}/0030`, 'cyan', true));
        R(6, 'EXTRA/TIME', c(f.extra !== undefined ? `${f.extra.toFixed(1)}/----` : '----', 'green', true));
        break;
      case 'DATA':
        title = c('DATA INDEX');
        L(1, 'POSITION', c('<MONITOR')); L(2, 'IRS', c('<MONITOR')); L(3, 'GPS', c('<MONITOR')); L(4, '', c('<A/C STATUS'));
        R(1, 'STORED', c('WAYPOINTS>')); R(2, 'STORED', c('NAVAIDS>')); R(3, 'STORED', c('RUNWAYS>'));
        break;
      case 'DIR':
        title = c('DIR TO');
        L(1, 'WAYPOINT', s.dirTo ? c(s.dirTo.ident, 'yellow') : c('[     ]', 'cyan'));
        L(3, ' F-PLN WPTS', c(this.legs().slice(1, 2).map((w) => w.ident).join(' ') || '', 'cyan'));
        break;
      case 'IRSINIT':
        title = c('IRS INIT');
        L(1, 'LAT', c(s.from ? `${s.from.lat.toFixed(2)}` : dash(6), 'cyan'));
        R(1, 'LONG', c(s.from ? `${s.from.lon.toFixed(2)}` : dash(7), 'cyan'));
        L(2, 'REFERENCE', c(s.from?.ident ?? dash(4), 'green'));
        L(6, '', c('<RETURN'));
        R(6, '', c(s.irsInitLat !== undefined ? 'ALIGN ON REF' : 'ALIGN ON REF→', s.irsInitLat !== undefined ? 'green' : 'amber'));
        break;
      case 'SECFPLN':
        title = c('SEC INDEX');
        L(1, '', c('<COPY ACTIVE')); L(2, '', c('<DELETE SEC'));
        R(1, '', c(s.secFpln ? `SEC F-PLN: ${s.secFpln.length} WPTS` : 'SEC F-PLN EMPTY', 'white', true));
        break;
    }
    const scroll = this.page === 'FPLN' || this.page === 'DEPARTURE' || this.page === 'ARRIVAL';
    return { title, rows, scratchpad: this.message ?? this.scratch, arrows: { up: scroll, down: scroll, lr: this.page === 'INITA' || this.page === 'INITB' } };
  }
}
