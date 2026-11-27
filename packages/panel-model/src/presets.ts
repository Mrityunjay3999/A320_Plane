// SPDX-License-Identifier: GPL-3.0-only
import type { ControlDef } from './types';
import type { Io } from './operate';

/** Apply cold & dark initial values to trainer-owned variables (FBW Rust seeds its own). */
export function applyInitialValues(defs: ControlDef[], io: Io & { isFbw(name: string): boolean }) {
  for (const d of defs) {
    if (d.simVar && d.initial !== undefined && !io.isFbw(d.simVar)) io.set(d.simVar, d.initial);
  }
  if (!io.isFbw('OVHD_INTLT_ANN')) io.set('OVHD_INTLT_ANN', 1);
  // FCU starts in managed SPD/HDG/ALT (dashes and dots), V/S window dashed (UNVERIFIED power-up state).
  for (const v of ['FCU_SPD_MANAGED', 'FCU_HDG_MANAGED', 'FCU_ALT_MANAGED', 'FCU_VS_MANAGED']) if (!io.isFbw(v)) io.set(v, 1);

}
