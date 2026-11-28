// SPDX-License-Identifier: GPL-3.0-only
// Ground services, loadsheet and weather helpers (SPEC 7B.2, 7B.3, 7B.6). Pure functions.
// Cabin station and cargo compartment limits are FBW's (a320_systems/src/payload/mod.rs);
// tank capacities are A320neo figures (UNVERIFIED trainer values).

/** FBW passenger stations A..D (max seats) and cargo compartments (max kg). */
export const PAX_STATIONS = [['PAX_A', 36], ['PAX_B', 42], ['PAX_C', 48], ['PAX_D', 48]] as const;
export const CARGO_HOLDS = [['CARGO_FWD_BAGGAGE_CONTAINER', 3402], ['CARGO_AFT_CONTAINER', 2426], ['CARGO_AFT_BAGGAGE', 2110], ['CARGO_AFT_BULK_LOOSE', 1497]] as const;
export const MAX_PAX = 174;
export const OEW_KG = 42500; // FBW AIRFRAME_ZFW with nothing on board
export const PAX_KG = 84; // FBW WB_PER_PAX_WEIGHT

/** FBW stores seated passengers as a bit set per station; fill stations proportionally. */
export function paxBits(total: number): Record<string, number> {
  const n = Math.max(0, Math.min(MAX_PAX, Math.round(total)));
  const out: Record<string, number> = {};
  let left = n;
  PAX_STATIONS.forEach(([id, max], i) => {
    const share = i === PAX_STATIONS.length - 1 ? left : Math.min(max, Math.round((n * max) / MAX_PAX));
    const k = Math.min(max, share);
    left -= k;
    out[`${id}_DESIRED`] = 2 ** k - 1;
  });
  return out;
}
export function cargoSplit(kg: number): Record<string, number> {
  const total = CARGO_HOLDS.reduce((a, [, m]) => a + m, 0);
  const c = Math.max(0, Math.min(total, kg));
  return Object.fromEntries(CARGO_HOLDS.map(([id, m]) => [`${id}_DESIRED`, Math.round((c * m) / total)]));
}

export const KG_PER_GAL = 6.7 * 0.45359237; // FBW fuel density convention (6.7 lb/gal)
const TANKS: [string, number][] = [
  ['FUEL TANK LEFT AUX QUANTITY', 228], ['FUEL TANK RIGHT AUX QUANTITY', 228], // outer
  ['FUEL TANK LEFT MAIN QUANTITY', 1816], ['FUEL TANK RIGHT MAIN QUANTITY', 1816], // inner
  ['FUEL TANK CENTER QUANTITY', 2179],
];
export const MAX_FUEL_KG = TANKS.reduce((a, [, g]) => a + g, 0) * KG_PER_GAL;
/** Refuel order: outer, then inner wing tanks (symmetric), then centre. Returns gallons per tank. */
export function fuelToTanks(kg: number): Record<string, number> {
  let gal = Math.max(0, Math.min(MAX_FUEL_KG, kg)) / KG_PER_GAL;
  const out: Record<string, number> = {};
  for (const pair of [[0, 1], [2, 3], [4]]) {
    const cap = pair.reduce((a, i) => a + TANKS[i][1], 0);
    const put = Math.min(cap, gal);
    for (const i of pair) out[TANKS[i][0]] = (put * TANKS[i][1]) / cap;
    gal -= put;
  }
  return out;
}

export interface Loadsheet { pax: number; cargoKg: number; fuelKg: number; taxiKg: number; zfw: number; tow: number; block: number }
export function loadsheet(pax: number, cargoKg: number, fuelKg: number, taxiKg = 200): Loadsheet {
  const zfw = OEW_KG + pax * PAX_KG + cargoKg;
  return { pax, cargoKg, fuelKg, taxiKg, zfw, block: fuelKg, tow: zfw + fuelKg - taxiKg };
}

// ------------------------------------------------------------------ METAR (subset)
export interface Weather { wind: { dir: number; kt: number; gust?: number } | null; visM: number | null; tempC: number | null; dewC: number | null; qnhHpa: number | null; precip: 'none' | 'rain' | 'snow' | 'drizzle'; cloud: 'clear' | 'few' | 'sct' | 'bkn' | 'ovc'; ceilingFt: number | null; raw: string }

export function parseMetar(raw: string): Weather {
  const t = raw.trim().toUpperCase().split(/\s+/);
  const w: Weather = { wind: null, visM: null, tempC: null, dewC: null, qnhHpa: null, precip: 'none', cloud: 'clear', ceilingFt: null, raw };
  const cloudRank = { clear: 0, few: 1, sct: 2, bkn: 3, ovc: 4 } as const;
  for (const s of t) {
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
      const f = m[4] === 'MPS' ? 1.94384 : 1;
      w.wind = { dir: m[1] === 'VRB' ? 0 : +m[1], kt: Math.round(+m[2] * f), gust: m[3] ? Math.round(+m[3] * f) : undefined };
    } else if ((m = s.match(/^(\d{4})$/)) && w.visM === null) w.visM = +m[1];
    else if (s === 'CAVOK') { w.visM = 10000; w.cloud = 'clear'; }
    else if ((m = s.match(/^(\d+)SM$/))) w.visM = Math.round(+m[1] * 1609);
    else if ((m = s.match(/^(M?\d{2})\/(M?\d{2})?$/))) { const n = (x: string) => (x.startsWith('M') ? -+x.slice(1) : +x); w.tempC = n(m[1]); w.dewC = m[2] ? n(m[2]) : null; }
    else if ((m = s.match(/^Q(\d{4})$/))) w.qnhHpa = +m[1];
    else if ((m = s.match(/^A(\d{4})$/))) w.qnhHpa = Math.round((+m[1] / 100) * 33.8639);
    else if ((m = s.match(/^[-+]?(?:VC)?(?:SH|TS|FZ)?(RA|SN|DZ)/))) w.precip = m[1] === 'RA' ? 'rain' : m[1] === 'SN' ? 'snow' : 'drizzle';
    else if ((m = s.match(/^(FEW|SCT|BKN|OVC)(\d{3})/))) {
      const c = m[1].toLowerCase() as Weather['cloud'];
      if (cloudRank[c] > cloudRank[w.cloud]) w.cloud = c;
      if ((c === 'bkn' || c === 'ovc') && w.ceilingFt === null) w.ceilingFt = +m[2] * 100;
    }
  }
  return w;
}

/** Icing conditions for anti-ice training: OAT ≤ 10 °C with visible moisture (trainer rule after the usual SOP definition). */
export function icingConditions(w: Weather): boolean {
  return w.tempC !== null && w.tempC <= 10 && (w.precip !== 'none' || (w.visM !== null && w.visM <= 1500) || w.cloud === 'bkn' || w.cloud === 'ovc');
}
/** Static pressure (inHg) at field elevation for a QNH (ISA lapse). */
export function stationPressureInHg(qnhHpa: number, elevFt: number): number {
  return (qnhHpa / 33.8639) * Math.pow(1 - 6.8756e-6 * elevFt, 5.2559);
}
