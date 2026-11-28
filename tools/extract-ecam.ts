// SPDX-License-Identifier: GPL-3.0-only
// Builds data/ecam-messages.json from FBW's E/WD message table
// (fbw-a32nx/src/systems/shared/src/EwdMessages.ts, GPL-3.0, (c) FlyByWire Simulations).
// Text keeps FBW's ESC formatting codes; packages/ecam/src/text.ts renders them.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = 'fbw-a32nx/src/systems/shared/src/EwdMessages.ts';
const ts = readFileSync(join(root, 'vendor/aircraft', SRC), 'utf8');
const decode = (s: string) => s.replace(/\\x1b/g, '\x1b').replace(/\\'/g, "'").replace(/\\\\/g, '\\');
const messages: Record<string, { text: string; group?: string; line: number }> = {};
const lineOf = (i: number) => ts.slice(0, i).split('\n').length;
for (const m of ts.matchAll(/\['(\d{9})',\s*\{([^}]*)\}\]/g)) {
  const text = m[2].match(/text:\s*'((?:[^'\\]|\\.)*)'/)?.[1] ?? m[2].match(/text:\s*"((?:[^"\\]|\\.)*)"/)?.[1];
  const group = m[2].match(/group:\s*'((?:[^'\\]|\\.)*)'/)?.[1];
  if (text !== undefined) messages[m[1]] = { text: decode(text), group, line: lineOf(m.index!) };
}
const groups: Record<string, string> = {};
for (const m of ts.matchAll(/^\s+'([^']+\$\d+)':\s*'((?:[^'\\]|\\.)*)'/gm)) groups[m[1]] = decode(m[2]);
writeFileSync(join(root, 'data/ecam-messages.json'), JSON.stringify({ source: SRC, messages, groups }, null, 1));
console.log(`ecam: ${Object.keys(messages).length} messages, ${Object.keys(groups).length} groups`);
