// SPDX-License-Identifier: GPL-3.0-only
import { evalRpn } from './rpn';
import type { Legend } from './types';

export const ALIASES: Record<string, string> = {
  // MSFS A: vars mapped to the FBW Rust variable that the MSFS glue copies them into
  // (fbw-a32nx/src/wasm/systems/a320_systems_wasm/src/lib.rs builder.copy).
  'GENERAL ENG MASTER ALTERNATOR:1': 'OVHD_ELEC_ENG_GEN_1_PB_IS_ON',
  'GENERAL ENG MASTER ALTERNATOR:2': 'OVHD_ELEC_ENG_GEN_2_PB_IS_ON',
  'APU GENERATOR SWITCH:1': 'OVHD_ELEC_APU_GEN_PB_IS_ON',
  'APU GENERATOR SWITCH': 'OVHD_ELEC_APU_GEN_PB_IS_ON',
};

export type LightState = 0 | 0.1 | 1; // off, dim, bright

/**
 * FBW generic annunciator rule (A32NX_Interior_Generics.xml, FBW_Push_Toggle):
 *   lit = (code OR (ANN LT == TEST AND DC 2 BUS powered)) AND power;  DIM => 10 %.
 */
export function legendState(l: Legend, get: (n: string) => number): LightState {
  const ann = get('OVHD_INTLT_ANN');
  const test = !l.noAnnTest && ann === 0 && get('ELEC_DC_2_BUS_IS_POWERED') > 0.5;
  const on = evalRpn(l.code, get, ALIASES) > 0 || test;
  if (!on || evalRpn(l.power, get, ALIASES) <= 0) return 0;
  return ann === 2 ? 0.1 : 1;
}
