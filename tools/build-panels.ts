// SPDX-License-Identifier: GPL-3.0-only
// Builds data/panels.json and data/behaviour/<panel>/<control>.json from the
// authored definitions, resolving light expressions from FBW XML and checking
// every FBW-backed variable against the real FBW registry.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ControlDef, Legend, PanelDef } from '../packages/panel-model/src';
import { rpnVars, ALIASES } from '../packages/panel-model/src';
import { DOCS, type LegendSpec, type PanelSpec, type Spec } from './panels/dsl';
import { OVHD_FWD } from './panels/ovhd-fwd';
import { MAIN_PANEL, PEDESTAL } from './panels/pedestal';
import { GLARESHIELD } from './panels/glareshield';
import { PEDESTAL2 } from './panels/pedestal2';
import { OVHD_AFT } from './panels/ovhd-aft';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const fbwVars: Record<string, number> = rd('data/fbw-variables.json').variables;
const interior: any[] = rd('data/fbw-xml-interior.json');
const behav: any[] = rd('data/fbw-xml-controls.json');
const INTERIOR_PATH = 'fbw-a32nx/src/base/flybywire-aircraft-a320-neo/SimObjects/AirPlanes/FlyByWire_A320_NEO/model/A320_NEO_INTERIOR.xml';

const errors: string[] = [];
const powerDefaulted = new Set<string>();
const ANN_SUPPLY = '(L:A32NX_ELEC_DC_BAT_BUS_IS_POWERED, Bool) (L:A32NX_ELEC_DC_ESS_BUS_IS_POWERED, Bool) or (L:A32NX_ELEC_DC_1_BUS_IS_POWERED, Bool) or (L:A32NX_ELEC_DC_2_BUS_IS_POWERED, Bool) or';
const PANELS: PanelSpec[] = [...OVHD_FWD, ...PEDESTAL, ...MAIN_PANEL, ...GLARESHIELD, ...PEDESTAL2, ...OVHD_AFT];

function resolveXml(s: Spec) {
  if (!s.xml) return undefined;
  const sub = (x?: string) => x?.replace(/#ID#/g, s.xml!.id ?? '').replace(/#TYPE#/g, s.xml!.type ?? '');
  if (s.xml.node) {
    const d = interior.find((e) => e.NODE_ID === s.xml!.node);
    if (!d) { errors.push(`${s.id}: XML node ${s.xml.node} not found`); return undefined; }
    return { seq1: sub(d.SEQ1_CODE), seq2: sub(d.SEQ2_CODE), p1: sub(d.SEQ1_POWERED ?? d.SEQ_POWERED), p2: sub(d.SEQ2_POWERED ?? d.SEQ_POWERED), src: `${INTERIOR_PATH}:${d.line} (${s.xml.node})` };
  }
  const [file, line] = s.xml.template!.split(':');
  const d = behav.find((e) => e.file === file && String(e.line) === line);
  if (!d) { errors.push(`${s.id}: template ${s.xml.template} not found`); return undefined; }
  return { seq1: sub(d.SEQ1_CODE), seq2: sub(d.SEQ2_CODE), p1: sub(d.SEQ1_POWERED ?? d.SEQ_POWERED), p2: sub(d.SEQ2_POWERED ?? d.SEQ_POWERED), src: `fbw-a32nx/src/behavior/src/${file}:${line}` };
}

function legend(s: Spec, l: LegendSpec | undefined, slot: 1 | 2): Legend | undefined {
  if (!l) return undefined;
  const x = resolveXml(s);
  const code = l.code ?? (slot === 1 ? x?.seq1 : x?.seq2);
  if (!code) { errors.push(`${s.id}: no light code for ${l.text}`); return undefined; }
  const fbwPower = l.power ?? (slot === 1 ? x?.p1 : x?.p2);
  // FBW gives no power expression -> MSFS circuit config (not available) gates emissives.
  // Trainer fallback: annunciator supply = any main DC bus. UNVERIFIED.
  const defaulted = fbwPower === undefined || (fbwPower === '1' && l.power === undefined);
  const power = defaulted ? ANN_SUPPLY : fbwPower!;
  const fromXml = !l.code && !!x;
  const note = [l.note, defaulted ? 'Light power: FBW XML has none (MSFS circuit gating); trainer assumes any of DC BAT/DC ESS/DC 1/DC 2 (unverified)' : undefined].filter(Boolean).join('; ') || undefined;
  if (defaulted) powerDefaulted.add(s.id);
  return { text: l.text, color: l.color, code, power, noAnnTest: l.noAnnTest, source: l.source ?? (fromXml ? x!.src : 'unverified'), status: l.unverified || (!fromXml && !l.source) ? 'unverified' : 'verified', note };
}

const allDefs: ControlDef[] = [];
const panels: PanelDef[] = [];
for (const p of PANELS) {
  const rows: string[][] = [];
  for (const row of p.controls) {
    rows.push(row.map((s) => s.id));
    for (const s of row) {
      const unverified = new Set(s.unverified ?? []);
      const impl = s.impl ?? 'stored-only';
      if (s.simVar && impl === 'fbw-rust' && !(s.simVar in fbwVars)) errors.push(`${s.id}: impl fbw-rust but ${s.simVar} is not an FBW variable`);
      if (s.simVar && impl !== 'fbw-rust' && s.simVar in fbwVars) errors.push(`${s.id}: ${s.simVar} is an FBW variable; mark impl fbw-rust`);
      const def: ControlDef = {
        id: s.id, panel: p.id, label: s.label, kind: s.kind, simVar: s.simVar, positions: s.positions ?? [],
        initial: s.initial, momentary: s.momentary, latch: s.latch, guard: s.guard, oneWay: s.oneWay, springReturn: s.springReturn,
        upper: legend(s, s.upper, 1), lower: legend(s, s.lower, 2), lights: s.lights?.map((l) => legend(s, l, 1)!).filter(Boolean),
        display: s.display, knob: s.knob, description: s.description, docPage: DOCS + s.doc + '/', docHeading: s.heading,
        impl, controlPower: s.controlPower ?? (impl === 'fbw-rust' ? 'Modelled inside FBW Rust (the system ignores commands when its computer is unpowered).' : 'unverified'),
        systemEffects: s.systemEffects ?? (impl === 'fbw-rust' ? 'FBW Rust system model (see source).' : impl === 'aux-sourced' ? 'Trainer aux logic ported from FBW XML (see source).' : 'unverified'),
        ecam: s.ecam ?? 'Pending FWC port (Phase 2/4).', sounds: s.sounds ?? 'Mechanical click.', interlocks: s.interlocks ?? 'none known',
        timing: s.timing ?? (impl === 'fbw-rust' ? 'FBW model timing.' : 'none'), failureModes: s.failureModes ?? [], normalPosition: s.normal ?? {},
        effects: s.effects ?? [], source: s.source ?? [], unverified: [],
      };
      if (def.controlPower === 'unverified') unverified.add('controlPower');
      if (powerDefaulted.has(def.id)) unverified.add('lightPower');
      if (def.systemEffects === 'unverified') unverified.add('systemEffects');
      if (def.ecam.startsWith('Pending')) unverified.add('ecam');
      for (const l of [def.upper, def.lower, ...(def.lights ?? [])]) if (l?.status === 'unverified') unverified.add('lights');
      if (!def.source.length) unverified.add('source');
      def.unverified = [...unverified].sort();
      for (const l of [def.upper, def.lower]) if (l) try { rpnVars(l.code, ALIASES); rpnVars(l.power, ALIASES); } catch (e) { errors.push(`${s.id}: ${e}`); }
      if (allDefs.some((d) => d.id === def.id)) errors.push(`duplicate id ${def.id}`);
      allDefs.push(def);
    }
  }
  const { controls: _c, ...rest } = p;
  panels.push({ ...rest, rows });
}

if (errors.length) {
  console.error('build-panels errors:\n  ' + errors.join('\n  '));
  process.exit(1);
}

writeFileSync(join(root, 'data/panels.json'), JSON.stringify({ generatedBy: 'tools/build-panels.ts', panels, controls: allDefs }, null, 1));

// Behaviour spec files (SPEC 5A.2)
rmSync(join(root, 'data/behaviour'), { recursive: true, force: true });
for (const d of allDefs) {
  const dir = join(root, 'data/behaviour', d.panel);
  mkdirSync(dir, { recursive: true });
  const lightPower = Object.fromEntries([d.upper, d.lower, ...(d.lights ?? [])].filter(Boolean).map((l) => [l!.text, l!.power]));
  const spec = {
    id: d.id, panel: d.panel, label: d.label,
    positions: d.positions.map((p) => p.label),
    mechanics: { kind: d.kind, momentary: !!d.momentary, latch: !!d.latch, guard: d.guard ?? null, oneWay: !!d.oneWay, springReturnTo: d.springReturn ?? null },
    controlPower: d.controlPower,
    lightPower: Object.keys(lightPower).length ? lightPower : d.display ? { display: d.display.power } : 'n/a',
    simWrites: d.simVar ? Object.fromEntries(d.positions.map((p) => [p.label, { [d.simVar!]: p.value }])) : 'n/a (indicator)',
    systemEffects: d.systemEffects,
    lights: [d.upper, d.lower, ...(d.lights ?? [])].filter(Boolean).map((l) => ({ legend: l!.text, colour: l!.color, condition: l!.code, status: l!.status, source: l!.source, note: l!.note })),
    ecam: d.ecam, sounds: d.sounds, interlocks: d.interlocks, timing: d.timing, failureModes: d.failureModes,
    normalPosition: d.normalPosition,
    impl: d.impl,
    tests: [`tests/controls/generated/${d.panel}/${d.id}.spec.ts`],
    source: [...d.source, d.docPage + (d.docHeading ? ` § ${d.docHeading}` : '')],
    unverified: d.unverified,
  };
  writeFileSync(join(dir, `${d.id}.json`), JSON.stringify(spec, null, 2));
}

// Generated per-control test files (SPEC 5A.5)
rmSync(join(root, 'tests/controls/generated'), { recursive: true, force: true });
for (const d of allDefs) {
  const dir = join(root, 'tests/controls/generated', d.panel);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${d.id}.spec.ts`), `// Generated by tools/build-panels.ts — do not edit.\nimport { runControlSpec } from '../../harness';\nrunControlSpec('${d.id}');\n`);
}

// UNVERIFIED.md control section
const unv = allDefs.filter((d) => d.unverified.length);
const lines = [
  '<!-- BEGIN GENERATED CONTROLS (tools/build-panels.ts) -->',
  `## Controls with unverified fields (${unv.length} of ${allDefs.length})`, '',
  '| Control | Panel | Implementation | Unverified fields |', '|---|---|---|---|',
  ...unv.map((d) => `| ${d.label} (\`${d.id}\`) | ${d.panel} | ${d.impl} | ${d.unverified.join(', ')} |`),
  '', '<!-- END GENERATED CONTROLS -->',
];
const up = join(root, 'docs/UNVERIFIED.md');
let md = readFileSync(up, 'utf8');
md = md.includes('<!-- BEGIN GENERATED CONTROLS') ? md.replace(/<!-- BEGIN GENERATED CONTROLS[\s\S]*<!-- END GENERATED CONTROLS -->/, lines.join('\n')) : md.trimEnd() + '\n\n' + lines.join('\n') + '\n';
writeFileSync(up, md);

const byImpl = allDefs.reduce<Record<string, number>>((a, d) => ((a[d.impl] = (a[d.impl] ?? 0) + 1), a), {});
console.log(`panels: ${panels.length}, controls: ${allDefs.length}`, byImpl, `unverified: ${unv.length}`);
