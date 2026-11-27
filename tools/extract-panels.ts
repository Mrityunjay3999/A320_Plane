// SPDX-License-Identifier: GPL-3.0-only
// Reads the FBW docs flight-deck pages (vendor/fbw-docs) and builds
// data/fbw-docs-panels.json (page -> title -> control headings -> URL), then diffs
// it against data/panels.json. Only names/headings (facts) are extracted, no prose.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = join(root, 'vendor/fbw-docs/docs/pilots-corner/a32nx/a32nx-briefing/flight-deck');
const URL = 'https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/flight-deck/';
const areaArg = process.argv[2] ?? 'ovhd';

// Headings that describe context rather than a control (reason recorded).
const NOT_CONTROLS: Record<string, string> = {
  'ovhd/ext-lt|External lighting configuration:': 'overview table of the lights, not a control',
  'ovhd/elec|ECAM ELEC page': 'refers to the ECAM page (section 6)',
  'ovhd/wipers|DESCRIPTION': 'section heading',
};

type DocPanel = { page: string; title: string; url: string; headings: string[] };
const out: DocPanel[] = [];
for (const area of ['ovhd', 'ovhd-aft', 'glareshield', 'front', 'pedestal']) {
  for (const f of readdirSync(join(base, area)).filter((f) => f.endsWith('.md')).sort()) {
    const md = readFileSync(join(base, area, f), 'utf8');
    const title = md.match(/^# (.+)$/m)?.[1].trim() ?? f;
    const headings = [...md.matchAll(/^###\s+(.+)$/gm)].map((m) => m[1].trim());
    const page = `${area}/${f.replace(/\.md$/, '')}`;
    out.push({ page, title, url: `${URL}${page}/`, headings: [...new Set(headings)] });
  }
}
writeFileSync(join(root, 'data/fbw-docs-panels.json'), JSON.stringify({ source: 'vendor/fbw-docs @ ' + execSync('git -C vendor/fbw-docs rev-parse HEAD', { cwd: root }).toString().trim(), pages: out }, null, 1));

const panels = JSON.parse(readFileSync(join(root, 'data/panels.json'), 'utf8'));
const controls: { id: string; docPage: string; docHeading?: string }[] = panels.controls;
const pageOf = (url: string) => url.replace(URL, '').replace(/\/$/, '');

let missing = 0;
const lines: string[] = [];
for (const p of out.filter((p) => p.page.startsWith(areaArg + '/'))) {
  const onPage = controls.filter((c) => pageOf(c.docPage) === p.page);
  if (!onPage.length) { lines.push(`MISSING PANEL  ${p.page} (${p.title})`); missing++; continue; }
  for (const h of p.headings) {
    if (NOT_CONTROLS[`${p.page}|${h}`]) continue;
    if (!onPage.some((c) => c.docHeading === h)) { lines.push(`MISSING CONTROL ${p.page} § ${h}`); missing++; }
  }
}
const pages = out.filter((p) => p.page.startsWith(areaArg + '/')).length;
console.log(lines.join('\n') || `All ${pages} FBW docs pages in '${areaArg}' are covered; every documented control heading maps to at least one control.`);
console.log(`extract-panels: ${missing} missing`);
process.exit(missing ? 1 : 0);
