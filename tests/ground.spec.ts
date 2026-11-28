// SPDX-License-Identifier: GPL-3.0-only
import { describe, expect, it } from 'vitest';
import { cargoSplit, fuelToTanks, icingConditions, KG_PER_GAL, loadsheet, parseMetar, paxBits, stationPressureInHg } from '../packages/perf/src/ground';
import { Rig } from './controls/harness';

describe('METAR', () => {
  it('parses wind, visibility, temperature, QNH, weather and ceiling', () => {
    const w = parseMetar('EGLL 271050Z 24015G25KT 4000 -RA BKN008 OVC020 M02/M04 Q1003');
    expect(w.wind).toEqual({ dir: 240, kt: 15, gust: 25 });
    expect(w).toMatchObject({ visM: 4000, tempC: -2, dewC: -4, qnhHpa: 1003, precip: 'rain', cloud: 'ovc', ceilingFt: 800 });
    expect(icingConditions(w)).toBe(true);
  });
  it('US format (SM, inHg) and CAVOK', () => {
    expect(parseMetar('KPHX 271051Z 09005KT 10SM CLR 31/02 A2992')).toMatchObject({ visM: 16090, tempC: 31, qnhHpa: 1013 });
    expect(icingConditions(parseMetar('LFPG 271030Z 18004KT CAVOK 22/10 Q1020'))).toBe(false);
  });
  it('station pressure', () => { expect(stationPressureInHg(1013.25, 0)).toBeCloseTo(29.92, 2); expect(stationPressureInHg(1013.25, 1135)).toBeCloseTo(28.72, 1); });
});

describe('loadsheet and fuel', () => {
  it('fuel goes to outer, then inner, then centre tanks', () => {
    const f = fuelToTanks(10000);
    expect(f['FUEL TANK LEFT AUX QUANTITY']).toBe(228);
    expect(f['FUEL TANK CENTER QUANTITY']).toBe(0);
    expect(Object.values(f).reduce((a, b) => a + b, 0) * KG_PER_GAL).toBeCloseTo(10000, 0);
    expect(fuelToTanks(20000)['FUEL TANK CENTER QUANTITY']).toBeGreaterThan(0);
  });
  it('loadsheet arithmetic', () => { expect(loadsheet(150, 2500, 9000, 200)).toMatchObject({ zfw: 42500 + 150 * 84 + 2500, tow: 42500 + 150 * 84 + 2500 + 8800 }); });
  it('FBW payload model boards the passengers and cargo and computes ZFW/CG', () => {
    const r = new Rig().preset('extPwr');
    for (const [k, v] of Object.entries({ ...paxBits(150), ...cargoSplit(2500) })) r.set(k, v);
    r.set('BOARDING_RATE', 0); r.set('BOARDING_STARTED_BY_USR', 1); r.wait(3000);
    expect(r.get('AIRFRAME_ZFW')).toBeCloseTo(42500 + 150 * 84 + 2500, -1);
    const cg = r.get('AIRFRAME_ZFW_CG_PERCENT_MAC');
    expect(cg).toBeGreaterThan(15); expect(cg).toBeLessThan(40);
    r.free();
  });
});
