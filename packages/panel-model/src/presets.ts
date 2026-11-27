// SPDX-License-Identifier: GPL-3.0-only
import type { ControlDef } from './types';
import type { Io } from './operate';

/** Apply cold & dark initial values to trainer-owned variables (FBW Rust seeds its own). */
export function applyInitialValues(defs: ControlDef[], io: Io & { isFbw(name: string): boolean }) {
  for (const d of defs) {
    if (d.simVar && d.initial !== undefined && !io.isFbw(d.simVar)) io.set(d.simVar, d.initial);
  }
  if (!io.isFbw('OVHD_INTLT_ANN')) io.set('OVHD_INTLT_ANN', 1);
  // Pedestal ENG MODE SEL (Phase 5 control) rests in NORM.
  if (!io.isFbw('XMLVAR_ENG_MODE_SEL')) io.set('XMLVAR_ENG_MODE_SEL', 1);
}
