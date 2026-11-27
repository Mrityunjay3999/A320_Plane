// SPDX-License-Identifier: GPL-3.0-only
// SPEC 5A.5 / section 11 coverage audit. Runs the control tests and prints coverage.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const j = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const panels = j('data/panels.json');
const docs = j('data/fbw-docs-panels.json').pages as { page: string }[];
const failures = j('data/failures.json').failures as { injectable: boolean }[];
const controls = panels.controls as { id: string; panel: string; docPage: string; unverified: string[]; impl: string }[];

const report = join(root, 'node_modules/.audit-vitest.json');
try { execSync(`npx vitest run tests/controls --reporter=json --outputFile=${report}`, { cwd: root, stdio: 'ignore' }); } catch { /* failures recorded in the report */ }
const vt = existsSync(report) ? j('node_modules/.audit-vitest.json') : { testResults: [] };
const passByControl = new Map<string, boolean>();
for (const f of vt.testResults as { name: string; status: string }[]) {
  const id = f.name.match(/generated\/[^/]+\/(.+)\.spec\.ts$/)?.[1];
  if (id) passByControl.set(id, f.status === 'passed');
}
const BEH = ['id', 'panel', 'label', 'positions', 'mechanics', 'controlPower', 'lightPower', 'simWrites', 'systemEffects', 'lights', 'ecam', 'sounds', 'interlocks', 'timing', 'failureModes', 'normalPosition', 'tests', 'source'];
const specComplete = controls.filter((c) => { const p = join(root, 'data/behaviour', c.panel, `${c.id}.json`); if (!existsSync(p)) return false; const b = JSON.parse(readFileSync(p, 'utf8')); return BEH.every((k) => k in b); }).length;

const pageOf = (u: string) => u.replace(/^.*flight-deck\//, '').replace(/\/$/, '');
const builtPages = new Set(controls.map((c) => pageOf(c.docPage)));
const areas = ['ovhd', 'ovhd-aft', 'glareshield', 'front', 'pedestal'];
const ewd = readFileSync(join(root, 'vendor/aircraft/fbw-a32nx/src/systems/shared/src/EwdMessages.ts'), 'utf8');
const ewdCount = [...ewd.matchAll(/^\s+'?[^:]+'?:\s+'/gm)].length;
const byImpl = controls.reduce<Record<string, number>>((a, c) => ((a[c.impl] = (a[c.impl] ?? 0) + 1), a), {});
const pct = (a: number, b: number) => `${a}/${b} (${b ? Math.round((100 * a) / b) : 0} %)`;

console.log('\nA320 Procedure Trainer — coverage audit\n');
console.log('FBW docs panel pages built:');
for (const a of areas) { const ps = docs.filter((d) => d.page.startsWith(a + '/')); console.log(`  ${a.padEnd(12)} ${pct(ps.filter((p) => builtPages.has(p.page)).length, ps.length)}`); }
console.log(`Controls in panels.json:          ${controls.length}  ${JSON.stringify(byImpl)}`);
console.log(`Behaviour specs complete (5A.2):  ${pct(specComplete, controls.length)}`);
console.log(`Controls with all tests passing:  ${pct([...passByControl.values()].filter(Boolean).length, controls.length)}`);
const fails = [...passByControl.entries()].filter(([, ok]) => !ok).map(([id]) => id);
if (fails.length) console.log(`  failing: ${fails.join(', ')}`);
console.log(`Controls with unverified fields:  ${controls.filter((c) => c.unverified.length).length} (see docs/UNVERIFIED.md)`);
console.log(`  excluding ECAM-pending only:    ${controls.filter((c) => c.unverified.some((u) => u !== 'ecam')).length}`);
console.log(`Failures injectable vs FBW list:  ${pct(failures.filter((f) => f.injectable).length, failures.length)}`);
console.log(`ECAM E/WD messages implemented:   ${pct(0, ewdCount)} (FWC port: Phase 2/4)`);
process.exit(fails.length ? 1 : 0);
