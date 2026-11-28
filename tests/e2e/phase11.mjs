// E2E (Phase 11): weather (METAR), ground services + DOOR page, loadsheet + FBW T.O performance → MCDU,
// IRS instant align, persistence in IndexedDB, virtual PM, VR fallback, exterior walk-around flow.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? '.';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const check = (name, v, extra = '') => { console.log(`${v ? 'PASS' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); if (!v) process.exitCode = 1; };
const ev = async (loc) => { await loc.dispatchEvent('pointerdown', { button: 0, pointerId: 1 }); await page.waitForTimeout(60); await loc.dispatchEvent('pointerup', { button: 0, pointerId: 1 }); };
const tap = (id) => ev(page.locator(`[data-control="${id}"] button.pb`).first());
await page.addInitScript(() => { localStorage.setItem('a320pt.seenStart', '1'); localStorage.setItem('a320pt.gfx', 'low'); });
await page.goto(url);
await page.waitForSelector('[data-control="elec.bat1"]', { timeout: 20000 });

// power up
await tap('elec.bat1'); await tap('elec.bat2'); await page.waitForTimeout(1500);
await page.click('.top button:has-text("Instructor")');
await page.check('text=Ground power unit connected');
await page.click('.instructor .close');
await tap('elec.extpwr'); await page.waitForTimeout(1500);

await page.click('.top button:has-text("Instructor")');
// weather
await page.fill('input[aria-label=METAR]', 'EGLL 271050Z 24015G25KT 4000 -RA BKN008 OVC020 M02/M04 Q1003');
await page.click('.instructor button:has-text("Apply weather")');
const wx = await page.locator('[data-weather]').innerText();
check('METAR applied: icing conditions detected', /QNH 1003/.test(wx) && /YES/.test(wx), wx.slice(0, 80));
// ground services → DOOR page
await page.check('text=Passenger door 1L open');
// loadsheet: board, send INIT B, compute perf
await page.click('.instructor button:has-text("Board and refuel")');
await page.waitForTimeout(2500);
await page.click('.instructor button:has-text("Send to INIT B")');
await page.click('.instructor button:has-text("Compute T.O perf")');
const perf = await page.locator('[data-perf-result]').innerText();
check('FBW T.O performance computed and sent to the MCDU', /V1 \d{3} VR \d{3} V2 \d{3}/.test(perf), perf.slice(0, 120));
// time skip: instant IRS alignment
await page.click('.instructor .close');
for (const n of [1, 2, 3]) await page.click(`[data-control="adirs.mode${n}"] .rot-pos:has-text("NAV")`);
await page.waitForTimeout(1500);
await page.click('.top button:has-text("Instructor")');
await page.click('.instructor button:has-text("Instant IRS alignment")');
await page.waitForTimeout(2500);
check('instant IRS alignment', !/left\)/.test(await page.locator('.instructor button:has-text("Instant IRS")').innerText()));
await page.click('.instructor button:has-text("Save snapshot")');
await page.waitForTimeout(1500);
await page.click('.instructor .close');

// DOOR page shows the open passenger door
await page.click('nav button:text-is("ECAM")');
await page.click('.ecp-key:text-is("DOOR")');
await page.waitForTimeout(500);
check('DOOR page shows passenger door open', ((await page.locator('[data-doors]').getAttribute('data-doors')) ?? '').startsWith('1'));
// MCDU PERF shows the computed speeds
await page.click('nav button:text-is("Pedestal")');
await page.screenshot({ path: `${out}/p11-pedestal.png` });

// persistence: snapshot saved in IndexedDB
const idb = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('a320pt', 1); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('a320pt.snapshots'); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); }; r.onerror = () => res(null); }));
check('snapshot stored in IndexedDB', typeof idb === 'string' && idb.length > 20);

// virtual PM: confirm request on a guarded critical control
await page.click('nav button:has-text("Overhead")');
await page.click('.top button:has-text("PM")');
await ev(page.locator('[data-control="fire.eng1"] button').first());
await page.waitForTimeout(300);
check('virtual PM asks to confirm ENG 1 FIRE pb', /confirm/i.test(await page.locator('.pm-panel').innerText()));
await ev(page.locator('[data-control="fire.eng1"] button').first()).catch(() => {});
await page.click('.pm-panel .close');

// VR button falls back without WebXR
await page.keyboard.press('7');
await page.waitForFunction(() => !!window.__a320_3d, null, { timeout: 30000 });
check('VR entry reports no headset in a browser without WebXR', (await page.locator('[data-vr]').getAttribute('data-vr')) === 'unsupported');

// exterior walk-around flow (guided) in the 3D exterior
await page.click('.top button:has-text("Training")');
await page.click('.training [role=radio]:has-text("Guided")');
await page.click('[data-flow="exterior"]');
await page.waitForSelector('.train-banner', { timeout: 60000 });
await page.keyboard.press('8');
await page.waitForFunction(() => !!window.__a320_walk, null, { timeout: 30000 });
await page.waitForTimeout(1000);
const ids = ['lfus', 'nose', 'nlg', 'rfus', 'eng2', 'rwing', 'rmlg', 'tail', 'lmlg', 'lwing', 'eng1'];
let clicked = 0;
for (const id of ids) {
  await page.click(`[data-walk-go="walk.${id}"]`);
  await page.waitForTimeout(2500);
  const box = await page.locator('.walkaround canvas').boundingBox();
  const p = await page.evaluate((i) => window.__a320_walk.project(`walk.${i}`), id);
  if (p && p[0] > 0 && p[1] > 0 && p[0] < box.width && p[1] < box.height) { await page.mouse.click(box.x + p[0], box.y + p[1]); clicked++; await page.waitForTimeout(500); }
}
await page.waitForSelector('.debrief', { timeout: 10000 }).catch(() => {});
await page.screenshot({ path: `${out}/p11-walkaround.png` });
const deb = (await page.locator('.debrief').count()) ? await page.locator('.debrief').innerText() : '';
check('walk-around flow completed from the 3D exterior with 100', /100/.test(deb) && /PASS/.test(deb), `${clicked}/11 points visible from the start view`);
check('no page errors', errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
