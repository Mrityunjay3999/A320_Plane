// MCDU / FMGS golden tests (SPEC 7A.5): KPHX -> KLAX preparation and scratchpad errors.
import { describe, expect, it } from 'vitest';
import { Fmgs, MSG, type NavDb } from '../packages/fmgs/src/fmgs';
import navdb from '../data/navdb.json';

const db = navdb as unknown as NavDb;
const type = (f: Fmgs, s: string) => { for (const ch of s) f.key(ch); };
const enter = (f: Fmgs, s: string, lsk: string) => { type(f, s); f.key(lsk); };
const rowText = (f: Fmgs) => f.render().rows.map((r) => [r.left?.text, r.center?.text, r.right?.text].filter(Boolean).join(' ')).join('\n');

describe('MCDU FMGS preparation KPHX -> KLAX', () => {
  it('A/C STATUS shows the nav database', () => {
    const f = new Fmgs(db);
    f.key('L1');
    expect(f.page).toBe('STATUS');
    expect(rowText(f)).toContain(db.built);
  });

  it('INIT A, F-PLN with departure, enroute fixes and arrival, RAD NAV, INIT B, PERF TAKE OFF', () => {
    const f = new Fmgs(db);
    f.key('INIT');
    expect(f.render().rows[1].right?.color).toBe('amber'); // mandatory boxes
    enter(f, 'KPHX/KLAX', 'R1');
    expect(f.state.from?.ident).toBe('KPHX');
    enter(f, 'KLAS', 'L2');
    enter(f, 'AAL123', 'L3');
    enter(f, '35', 'L5');
    enter(f, 'FL360', 'L6');
    expect(f.state.crzFl).toBe(360);
    expect(f.message).toBeNull();
    // F-PLN: departure runway
    f.key('F-PLN');
    expect(f.render().rows[1].left?.text).toBe('KPHX');
    f.key('L1');
    expect(f.page).toBe('LATREV');
    f.key('L1');
    expect(f.page).toBe('DEPARTURE');
    const rw = f.state.from!.runways[0].ident;
    f.key('L2');
    expect(f.state.depRwy?.ident).toBe(rw);
    f.key('L6');
    // enroute: insert two navaids after origin
    f.key('L1');
    enter(f, 'PXR', 'R3');
    expect(f.state.enroute.map((w) => w.ident)).toEqual(['PXR']);
    f.key('L2');
    enter(f, 'TRM', 'R3');
    expect(f.state.enroute.map((w) => w.ident)).toEqual(['PXR', 'TRM']);
    expect(f.totalDistance()).toBeGreaterThan(300);
    // arrival runway from the destination LAT REV
    const r = f.route();
    f.scroll = r.length - 1; f.key('L1');
    f.key('R1');
    expect(f.page).toBe('ARRIVAL');
    f.key('L2');
    expect(f.state.arrRwy).toBeDefined();
    // RAD NAV
    f.key('RAD NAV');
    enter(f, 'PXR', 'L1');
    expect(f.state.vor1?.freq).toBeGreaterThan(108);
    // INIT B
    f.key('INIT'); f.key('NEXT PAGE');
    enter(f, '62.5/27.0', 'R1');
    enter(f, '8.5', 'R2');
    const fuel = f.fuel();
    expect(fuel.trip).toBeGreaterThan(2);
    expect(fuel.tow).toBeCloseTo(70.8, 1);
    // PERF TAKE OFF
    f.key('PERF');
    enter(f, '142', 'L1'); enter(f, '145', 'L2'); enter(f, '149', 'L3');
    enter(f, '1/UP0.6', 'R3'); enter(f, '54', 'R4');
    expect(f.state).toMatchObject({ v1: 142, vr: 145, v2: 149, flaps: 1, ths: 'UP0.6', flex: 54 });
    expect(rowText(f)).toContain(rw);
  });

  it('scratchpad errors: FORMAT ERROR, NOT IN DATABASE, ENTRY OUT OF RANGE, NOT ALLOWED, V1/VR/V2 DISAGREE, CLR', () => {
    const f = new Fmgs(db);
    f.key('INIT');
    enter(f, 'KPHX-KLAX', 'R1'); expect(f.message).toBe(MSG.FORMAT);
    f.key('CLR_LONG');
    enter(f, 'ZZZZ/KLAX', 'R1'); expect(f.message).toBe(MSG.NOT_IN_DB);
    f.key('CLR_LONG');
    enter(f, 'KLAS', 'L2'); expect(f.message).toBe(MSG.NOT_ALLOWED); // ALTN before FROM/TO
    f.key('CLR_LONG');
    enter(f, 'FL500', 'L6'); expect(f.message).toBe(MSG.RANGE);
    f.key('CLR_LONG');
    f.key('PERF');
    enter(f, '150', 'L1'); enter(f, '140', 'L2'); enter(f, '145', 'L3');
    expect(f.message).toBe(MSG.DISAGREE);
    // CLR deletes characters, then offers CLR for field deletion
    type(f, 'AB'); f.key('CLR'); expect(f.scratch).toBe('A');
    f.key('CLR_LONG'); f.key('CLR'); expect(f.scratch).toBe('CLR');
    f.key('L1'); expect(f.state.v1).toBeUndefined();
  });
});
