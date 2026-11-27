// E2E (Phase 7): scripted flight profile, T.O CONFIG memo, take-off through FWC phases 3-6 using taps only.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5173';
const out = process.argv[3] ?? '.';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => localStorage.setItem('a320pt.seenStart', '1'));
await page.goto(url);
await page.waitForSelector('[data-control="elec.bat1"]', { timeout: 20000 });
const check = (name, v) => { console.log(`${v ? 'PASS' : 'FAIL'} ${name}`); if (!v) process.exitCode = 1; };
const ewd = () => page.locator('figure[aria-label="Engine and warning display"] svg').getAttribute('data-memos');
const detent = async (id, label, times = 1) => { for (let i = 0; i < times; i++) { await page.click(`[data-control="${id}"] .lever-detent:has-text("${label}")`); await page.waitForTimeout(80); } };

// engines running via the training setup (After start flow), then end it
await page.click('.top button:has-text("Training")');
await page.click('[data-flow="afterstart"]');
await page.waitForSelector('.train-banner', { timeout: 60000 });
await page.click('.train-banner button:has-text("End")');
await page.click('.debrief button:has-text("Close")');

await page.click('.top button:has-text("Instructor")');
await page.click('.instructor button:has-text("Start profile")');
await page.click('.instructor button:has-text("4×")');
await page.waitForFunction(() => document.querySelector('[data-phase]')?.getAttribute('data-phase') === '2', null, { timeout: 30000 });
check('FWC phase 2 with engines running on the ground', true);
await page.click('.instructor .close');

await detent('flaps.lever', '1');
await page.click('[data-control="parkbrk"] button:has-text("OFF")').catch(() => {});
await page.waitForTimeout(3000);
await page.click('.ecp-key:has-text("CONFIG")');
await page.waitForTimeout(800);
const l1 = (await ewd()) ?? '';
check('T.O CONFIG pressed: T.O memo shown', /T\.O/.test(l1) && /FLAPS/.test(l1));
await page.screenshot({ path: `${out}/flight-to-memo.png` });

await detent('thr.lever1', 'FLX/MCT', 3); await detent('thr.lever2', 'FLX/MCT', 3);
await page.click('.top button:has-text("Instructor")');
await page.waitForFunction(() => +(document.querySelector('[data-phase]')?.getAttribute('data-phase') ?? 0) >= 4, null, { timeout: 60000 }).catch(() => {});
check('take-off roll: FWC phase 3/4', +(await page.locator('[data-phase]').getAttribute('data-phase')) >= 4);
await page.waitForFunction(() => +(document.querySelector('[data-phase]')?.getAttribute('data-phase') ?? 0) >= 5, null, { timeout: 90000 }).catch(() => {});
check('airborne: FWC phase 5', +(await page.locator('[data-phase]').getAttribute('data-phase')) >= 5);
await page.click('.instructor .close');
await page.screenshot({ path: `${out}/flight-airborne.png` });
check('no page errors', errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
