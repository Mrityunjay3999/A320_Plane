import { describe, expect, it } from 'vitest';
import { evalRpn, rpnVars, legendState } from '../packages/panel-model/src';

const env = (o: Record<string, number>) => (n: string) => o[n] ?? 0;

describe('RPN evaluator (FBW XML subset)', () => {
  it('evaluates FBW EXT PWR AVAIL expression verbatim', () => {
    const code = '(L:A32NX_EXT_PWR_AVAIL:1, Bool) (L:A32NX_OVHD_ELEC_EXT_PWR_PB_IS_ON, Bool) ! and';
    expect(evalRpn(code, env({ 'EXT_PWR_AVAIL:1': 1 }))).toBe(1);
    expect(evalRpn(code, env({ 'EXT_PWR_AVAIL:1': 1, OVHD_ELEC_EXT_PWR_PB_IS_ON: 1 }))).toBe(0);
    expect(rpnVars(code)).toEqual(['EXT_PWR_AVAIL:1', 'OVHD_ELEC_EXT_PWR_PB_IS_ON']);
  });
  it('handles &gt; entities, arithmetic and if/els', () => {
    expect(evalRpn('(A:X, pound) 550 &gt;', env({ X: 600 }))).toBe(1);
    expect(evalRpn('(L:A) if{ 5 } els{ 7 }', env({ A: 0 }))).toBe(7);
    expect(evalRpn('(L:A) if{ 5 } els{ 7 }', env({ A: 1 }))).toBe(5);
    expect(evalRpn('(E:ABSOLUTE TIME, seconds) 1 % 0.4 &gt;', env({ '@ABSOLUTE TIME': 10.5 }))).toBe(1);
  });
  it('applies the FBW annunciator rule (ANN LT TEST needs DC 2, DIM, power)', () => {
    const l = { text: 'OFF', color: 'white' as const, code: '(L:A32NX_X)', power: '(L:A32NX_P)', source: '', status: 'verified' as const };
    expect(legendState(l, env({ OVHD_INTLT_ANN: 1, X: 1, P: 1 }))).toBe(1);
    expect(legendState(l, env({ OVHD_INTLT_ANN: 2, X: 1, P: 1 }))).toBe(0.1);
    expect(legendState(l, env({ OVHD_INTLT_ANN: 1, X: 1, P: 0 }))).toBe(0);
    expect(legendState(l, env({ OVHD_INTLT_ANN: 0, X: 0, P: 1 }))).toBe(0);
    expect(legendState(l, env({ OVHD_INTLT_ANN: 0, X: 0, P: 1, ELEC_DC_2_BUS_IS_POWERED: 1 }))).toBe(1);
  });
});
