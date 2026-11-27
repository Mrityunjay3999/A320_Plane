// Phase 2 acceptance: cold & dark to APU running with correct memos and SD pages.
import { describe, expect, it } from 'vitest';
import { computeMemos, computeState, parseEcamText, SdLogic } from '../packages/ecam/src';
import { Rig } from './controls/harness';
import messages from '../data/ecam-messages.json';

const memoTexts = (r: Rig) => computeMemos(r.get).map((m) => parseEcamText((messages as any).messages[m.code].text).map((s) => s.text).join('').trim());

describe('ECAM memos (FBW PseudoFWC port)', () => {
  it('no memos without AC ESS (E/WD unpowered on batteries only)', () => {
    const r = new Rig().preset('batteries');
    r.set('CABIN SEATBELTS ALERT SWITCH', 1);
    r.wait(200);
    expect(memoTexts(r)).toEqual([]);
    r.free();
  });
  it('SEAT BELTS and NO SMOKING memos on EXT PWR', () => {
    const r = new Rig().preset('extPwr');
    r.set('CABIN SEATBELTS ALERT SWITCH', 1);
    r.set('XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION', 0);
    r.wait(200);
    expect(memoTexts(r)).toEqual(expect.arrayContaining(['SEAT BELTS', 'NO SMOKING']));
    r.free();
  });
  it('IR IN ALIGN memo counts down after selecting NAV', () => {
    const r = new Rig().preset('extPwr');
    for (const n of [1, 2, 3]) r.set(`OVHD_ADIRS_IR_${n}_MODE_SELECTOR_KNOB`, 1);
    r.wait(5000);
    const s = computeState(r.get);
    expect(s.alignTimeMin).toBeGreaterThan(0);
    expect(memoTexts(r).some((t) => t.startsWith('IR IN ALIGN'))).toBe(true);
    r.free();
  });
  it('APU AVAIL memo after start, APU BLEED memo with bleed on; SD shows APU page then DOOR', () => {
    const r = new Rig().preset('extPwr');
    const sd = new SdLogic();
    expect(sd.page(r.get, 1, 0.1).page).toBe('DOOR');
    r.set('OVHD_APU_MASTER_SW_PB_IS_ON', 1);
    r.wait(1000);
    expect(sd.page(r.get, 1, 1).page).toBe('APU');
    r.wait(25000);
    r.set('OVHD_APU_START_PB_IS_ON', 1);
    for (let i = 0; i < 70; i++) { r.wait(1000); sd.page(r.get, 1, 1); }
    expect(memoTexts(r)).toContain('APU AVAIL');
    expect(sd.page(r.get, 1, 1).page).toBe('DOOR'); // APU > 95 % confirmed -> back to flight-phase page
    r.set('OVHD_PNEU_APU_BLEED_PB_IS_ON', 1);
    r.wait(5000);
    expect(memoTexts(r)).toContain('APU BLEED');
    expect(memoTexts(r)).not.toContain('APU AVAIL');
    r.free();
  });
  it('ECP key selects a page and a second press returns to automatic', () => {
    const r = new Rig().preset('extPwr');
    const sd = new SdLogic();
    sd.press('ELEC');
    expect(sd.page(r.get, 1, 0.1)).toEqual({ page: 'ELEC', manual: true });
    sd.press('ELEC');
    expect(sd.page(r.get, 1, 0.1).manual).toBe(false);
    r.free();
  });
  it('parses FBW formatting codes', () => {
    expect(parseEcamText('\x1b<3mIR IN ALIGN \x1b)m5 MN\x1bm')).toEqual([
      { text: 'IR IN ALIGN ', color: 'green', underline: false, flash: false },
      { text: '5 MN', color: 'green', underline: false, flash: true },
    ]);
  });
});
