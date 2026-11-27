// SPDX-License-Identifier: GPL-3.0-only
// Generates data/failures.json from FBW's failure list (GPL-3.0, (c) FlyByWire Simulations)
// fbw-a32nx/src/systems/failures/src/a320.ts, marking which ids sim-core can inject.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = 'fbw-a32nx/src/systems/failures/src/a320.ts';
const ts = readFileSync(join(root, 'vendor/aircraft', src), 'utf8');
const ids = Object.fromEntries([...ts.matchAll(/^\s+(\w+): (\d{5}),?$/gm)].map((m) => [m[1], +m[2]]));
const defs = [...ts.matchAll(/\[(\d+), A320Failure\.(\w+), '([^']+)'\]/g)].map((m) => ({ ata: +m[1], key: m[2], id: ids[m[2]], name: m[3] }));
const rust = readFileSync(join(root, 'packages/sim-core/src/failures.rs'), 'utf8');
const injectable = new Set([...rust.matchAll(/\b(\d{2})_(\d{3})\b/g)].map((m) => +(m[1] + m[2])));
const failures = defs.map((d) => ({ ...d, injectable: injectable.has(d.id), handledBy: injectable.has(d.id) ? 'fbw-rust (sim-core)' : 'FBW C++/TS (not yet compiled) — pending', source: src }));
// Trainer-owned failures (FBW has no fire failures; MSFS provides fire state).
const aux = readFileSync(join(root, 'packages/sim-core/src/aux_systems.rs'), 'utf8');
const trainer = [...aux.matchAll(/\((\d{2})_(\d{3}), "([A-Z0-9_]+)", "([^"]+)"\)/g)].map((m) => ({
  ata: 26, key: m[3], id: +(m[1] + m[2]), name: `${m[4]} (trainer scenario)`, injectable: true, handledBy: 'trainer aux (unverified)', source: 'packages/sim-core/src/aux_systems.rs',
}));
writeFileSync(join(root, 'data/failures.json'), JSON.stringify({ source: `${src} @ vendor/aircraft + trainer`, failures: [...failures, ...trainer] }, null, 1));
console.log(`trainer failures: ${trainer.length}`);
console.log(`failures: ${failures.length} in FBW list, ${failures.filter((f) => f.injectable).length} injectable now`);
