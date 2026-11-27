// SPDX-License-Identifier: GPL-3.0-only
// UI binding to the sim worker. Controls only call operate(); lights read sim state.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import wasmUrl from '../../../packages/sim-core/pkg/sim_core_bg.wasm?url';
import { SimClient } from '../../../packages/sim-worker/src/client';
import { ALIASES, applyInitialValues, guardVar, rpnVars, type ControlDef, type Io, type PanelDef } from '../../../packages/panel-model/src';
import panelsJson from '../../../data/panels.json';

export const DATA = panelsJson as unknown as { panels: PanelDef[]; controls: ControlDef[] };
export const CONTROLS = new Map(DATA.controls.map((c) => [c.id, c]));

const worker = new Worker(new URL('../../../packages/sim-worker/src/worker.ts', import.meta.url), { type: 'module' });
export const client = new SimClient(worker, wasmUrl);

const fbwNames = new Set<string>();
export const io: Io & { isFbw(n: string): boolean } = {
  get: (n) => (n === '@ABSOLUTE TIME' ? performance.now() / 1000 : client.get(n)),
  set: (n, v) => client.set(n, v),
  isFbw: (n) => fbwNames.has(n),
};

export const EXTRA_VARS = [
  'ELEC_AC_1_BUS_IS_POWERED', 'ELEC_AC_2_BUS_IS_POWERED', 'ELEC_AC_ESS_BUS_IS_POWERED', 'ELEC_DC_1_BUS_IS_POWERED', 'ELEC_DC_2_BUS_IS_POWERED',
  'ELEC_DC_ESS_BUS_IS_POWERED', 'ELEC_DC_BAT_BUS_IS_POWERED', 'ELEC_DC_HOT_1_BUS_IS_POWERED', 'ELEC_DC_HOT_2_BUS_IS_POWERED', 'EXT_PWR_AVAIL:1',
  'APU_N', 'APU_EGT', 'APU_FLAP_OPEN_PERCENTAGE', 'ADIRS_REMAINING_IR_ALIGNMENT_TIME', 'HYD_GREEN_SYSTEM_1_SECTION_PRESSURE',
  'HYD_BLUE_SYSTEM_1_SECTION_PRESSURE', 'HYD_YELLOW_SYSTEM_1_SECTION_PRESSURE', 'OVHD_INTLT_ANN',
  // ECAM inputs owned by the trainer (FBW Rust variables are all subscribed)
  'CABIN SEATBELTS ALERT SWITCH', 'XMLVAR_SWITCH_OVHD_INTLT_NOSMOKING_POSITION', 'XMLVAR_ENG_MODE_SEL', 'ENGINE_STATE:1', 'ENGINE_STATE:2',
  'LIGHTING_LANDING_2', 'LIGHTING_LANDING_3',
  ...[1, 2].flatMap((n) => ['ENGINE_N1', 'ENGINE_EGT', 'ENGINE_FF', 'ENGINE_OIL_TEMPERATURE', 'ENGINE_FUEL_USED', 'FUELSYSTEM VALVE OPEN'].map((v) => `${v}:${n}`)),
  'FUELSYSTEM VALVE OPEN:3', 'TURB ENG IGNITION SWITCH EX1:1', 'AIRCOND_RAMAIR_TOGGLE', 'SPOILERS_HANDLE_POSITION', 'EFIS_L_BARO_HPA', 'EFIS_R_BARO_HPA', 'EFIS_L_BARO_STD', 'EFIS_R_BARO_STD', 'FD_1_ON', 'FD_2_ON', 'EFIS_LS_1', 'EFIS_LS_2', 'FCU_AP_1_LIGHT_ON', 'FCU_AP_2_LIGHT_ON', 'FCU_ATHR_LIGHT_ON', 'FCU_ALT_VALUE', 'FCU_ALT_MANAGED', 'BUTTON_OVHD_ANTI_ICE_ENG_1_POSITION', 'BUTTON_OVHD_ANTI_ICE_ENG_2_POSITION', 'BRAKE_FAN_BTN_PRESSED',
];

function allVars(): string[] {
  const s = new Set<string>(EXTRA_VARS);
  for (const c of DATA.controls) {
    if (c.simVar) s.add(c.simVar);
    if (c.guard) s.add(guardVar(c));
    if (c.display) { s.add(c.display.simVar); rpnVars(c.display.power, ALIASES).forEach((v) => s.add(v)); }
    for (const l of [c.upper, c.lower, ...(c.lights ?? [])]) if (l) { rpnVars(l.code, ALIASES).forEach((v) => s.add(v)); rpnVars(l.power, ALIASES).forEach((v) => s.add(v)); }
  }
  s.delete('@ABSOLUTE TIME');
  return [...s];
}

export async function coldAndDark() {
  applyInitialValues(DATA.controls, io);
}

export const ready = client.ready.then(async () => {
  client.variableNames.forEach((n) => fbwNames.add(n));
  client.subscribe([...new Set([...client.variableNames, ...allVars()])]);
  await coldAndDark();
});

/** Re-render when the derived value (compared by JSON) changes. */
export function useSim<T>(fn: () => T): T {
  const ref = useRef<{ key: string; val: T } | null>(null);
  const get = () => {
    const val = fn();
    const key = JSON.stringify(val);
    if (!ref.current || ref.current.key !== key) ref.current = { key, val };
    return ref.current.val;
  };
  return useSyncExternalStore((cb) => client.onFrame(cb), get, get);
}

export function useReady(): { ready: boolean; error: string | null } {
  const [r, setR] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ready.then(() => setR(true));
    worker.addEventListener('error', (e) => setError(e.message || 'The simulator worker failed to load.'));
    worker.addEventListener('message', (e: MessageEvent) => { if (e.data?.t === 'error') setError(String(e.data.message)); });
    const t = window.setTimeout(() => setError((x) => x ?? 'The simulator did not start within 20 s. This browser may block WebAssembly in this page.'), 20000);
    ready.then(() => window.clearTimeout(t));
    return () => window.clearTimeout(t);
  }, []);
  return { ready: r, error: r ? null : error };
}
