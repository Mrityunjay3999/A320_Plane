// SPDX-License-Identifier: GPL-3.0-only
// Builds data/navdb.json from OurAirports (public domain, https://ourairports.com/data/)
// CSV files: airports, runways, navaids. Usage: NAVSRC=<dir with csvs> tsx tools/build-navdb.ts
// FAA CIFP (SIDs/STARs/approaches) is not available in this environment: procedures are absent.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const src = process.env.NAVSRC ?? 'vendor/ourairports';
const AIRPORTS = ['KPHX', 'KLAX', 'KSFO', 'KJFK', 'KBOS', 'KDFW', 'KDEN', 'KSEA', 'KORD', 'KLAS', 'EGLL', 'LFPG', 'EDDF', 'VIDP', 'VABB', 'OMDB'];

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [h, ...rest] = rows;
  return rest.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
}
const nm = (a: number, b: number, c: number, d: number) => {
  const R = 3440.065, r = Math.PI / 180;
  const x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

const airports = parseCsv(readFileSync(join(src, 'airports.csv'), 'utf8')).filter((a) => AIRPORTS.includes(a.ident));
const runways = parseCsv(readFileSync(join(src, 'runways.csv'), 'utf8')).filter((r) => AIRPORTS.includes(r.airport_ident) && r.closed !== '1');
const navaidsAll = parseCsv(readFileSync(join(src, 'navaids.csv'), 'utf8')).filter((n) => ['VOR', 'VOR-DME', 'VORTAC', 'DME', 'NDB', 'NDB-DME', 'TACAN'].includes(n.type));

const out = {
  name: 'TRAINER OURAIRPORTS',
  source: 'OurAirports (public domain) airports.csv, runways.csv, navaids.csv',
  built: new Date().toISOString().slice(0, 10),
  note: 'No SIDs/STARs/approaches: FAA CIFP not reachable from the build environment (see docs/UNVERIFIED.md).',
  airports: airports.map((a) => ({
    ident: a.ident, name: a.name, lat: +a.latitude_deg, lon: +a.longitude_deg, elev: +a.elevation_ft || 0, city: a.municipality,
    runways: runways.filter((r) => r.airport_ident === a.ident).flatMap((r) => [
      { ident: r.le_ident, lat: +r.le_latitude_deg, lon: +r.le_longitude_deg, hdg: +r.le_heading_degT, length: +r.length_ft, elev: +r.le_elevation_ft || +a.elevation_ft || 0 },
      { ident: r.he_ident, lat: +r.he_latitude_deg, lon: +r.he_longitude_deg, hdg: +r.he_heading_degT, length: +r.length_ft, elev: +r.he_elevation_ft || +a.elevation_ft || 0 },
    ]).filter((r) => r.ident && Number.isFinite(r.lat) && r.lat !== 0 && r.length > 5000),
  })),
  navaids: navaidsAll
    .map((n) => ({ ident: n.ident, name: n.name, type: n.type, freq: n.type.startsWith('NDB') ? +n.frequency_khz : +n.frequency_khz / 1000, lat: +n.latitude_deg, lon: +n.longitude_deg }))
    .filter((n) => airports.some((a) => nm(+a.latitude_deg, +a.longitude_deg, n.lat, n.lon) < 250)),
};
writeFileSync('data/navdb.json', JSON.stringify(out));
console.log(`navdb: ${out.airports.length} airports, ${out.airports.reduce((s, a) => s + a.runways.length, 0)} runway ends, ${out.navaids.length} navaids`);
