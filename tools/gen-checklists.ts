// SPDX-License-Identifier: GPL-3.0-only
// Writes data/checklists.json (SPEC 7B.5) from the training checklists: challenge/response items,
// whether the response is checked against the aircraft, and the trainer's operator-variable marks.
import { writeFileSync } from 'node:fs';
import { CHECKLISTS } from '../packages/training/src/flows';

const out = {
  note: 'Normal checklist items in the trainer\'s own wording, after the general Airbus SOP structure and the FBW beginner guide. Not an operator checklist. FlightGear A32X-Checklists.xml cross-check: not done (FlightGear sources not vendored).',
  checklists: CHECKLISTS.map((c) => ({
    id: c.id, title: c.title,
    items: c.steps.map((s) => { const [challenge, response] = s.text.split(' ... '); return { challenge, response, verified: !('manual' in s.expect), operatorVariable: /AS RQRD|_/.test(response ?? '') }; }),
  })),
};
writeFileSync(new URL('../data/checklists.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(`checklists: ${out.checklists.length}, items: ${out.checklists.reduce((a, c) => a + c.items.length, 0)}`);
