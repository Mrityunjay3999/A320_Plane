// E2E: 2D ↔ 3D parity. (1) every interactive element of the 2D cockpit views exists in the 3D
// flight deck; (2) a complete procedure (cold & dark → engine 2 running) done with 3D clicks only.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? '.';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const check = (name, v, extra = '') => { console.log(`${v ? 'PASS' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); if (!v) process.exitCode = 1; };
await page.addInitScript(() => { localStorage.setItem('a320pt.seenStart', '1'); localStorage.setItem('a320pt.gfx', 'low'); });
await page.goto(url);
await page.waitForSelector('[data-control="elec.bat1"]', { timeout: 20000 });
const norm = (t) => t.replace(/—/g, '').replace(/\s+/g, ' ').trim();

// ---- 1. inventory of the 2D cockpit views
const controls2d = new Set(), keys2d = { mcdu1: new Set(), mcdu2: new Set(), ecp: new Set(), clock: new Set(), warn: new Set() };
for (const v of ['Overhead + ECAM', 'Overhead', 'Overhead aft', 'ECAM', 'Glareshield + Main', 'Pedestal']) {
  await page.click(`nav button:text-is("${v}")`);
  await page.waitForTimeout(400);
  for (const id of await page.evaluate(() => [...document.querySelectorAll('main [data-control]')].map((e) => e.getAttribute('data-control')))) controls2d.add(id);
  const dev = await page.evaluate(() => {
    const lab = (b) => (b.innerText.replace(/—/g, '').trim() || b.getAttribute('aria-label') || '');
    const pick = (sel) => [...document.querySelectorAll(`main ${sel} button`)].map(lab);
    const mcdus = [...document.querySelectorAll('main .mcdu')].map((m) => [m.getAttribute('aria-label'), [...m.querySelectorAll('button')].map(lab)]);
    return { mcdus, ecp: pick('.ecp'), clock: pick('.clock'), warn: pick('.warnpanel') };
  });
  for (const [name, labels] of dev.mcdus) labels.forEach((l) => keys2d[name === 'MCDU 1' ? 'mcdu1' : 'mcdu2'].add(norm(l)));
  dev.ecp.forEach((l) => keys2d.ecp.add(norm(l))); dev.clock.forEach((l) => keys2d.clock.add(norm(l))); dev.warn.forEach((l) => keys2d.warn.add(norm(l)));
}
console.log(`INFO 2D: ${controls2d.size} panel controls, keys: ${Object.entries(keys2d).map(([k, v]) => `${k} ${v.size}`).join(', ')}`);

await page.keyboard.press('7');
await page.waitForFunction(() => !!window.__a320_3d && window.__a320_3d_keys().length > 100, null, { timeout: 60000 });
await page.waitForTimeout(2000);
const meshes = new Set(await page.evaluate(() => window.__a320_3d_meshes()));
const keys3d = await page.evaluate(() => window.__a320_3d_keys());
const missingCtl = [...controls2d].filter((id) => !meshes.has(id));
check(`all ${controls2d.size} 2D panel controls are 3D objects`, missingCtl.length === 0, missingCtl.slice(0, 8).join(', '));
for (const [dev, set] of Object.entries(keys2d)) {
  const have = new Set(keys3d.filter((k) => k.startsWith(`${dev}:`)).map((k) => norm(k.slice(dev.length + 1))));
  const miss = [...set].filter((l) => !have.has(l));
  check(`${dev}: all ${set.size} 2D keys exist as 3D keys`, set.size > 0 && miss.length === 0, miss.slice(0, 8).join(', '));
}

// ---- 2. procedure with 3D clicks only: cold & dark → engine 2 running
const box = await page.locator('.cockpit3d canvas').boundingBox();
const get = (n) => page.evaluate((x) => window.__a320_3d.get(x), n);
const click3d = async (name, dx = 0, dy = 0) => {
  await page.evaluate((n) => window.__a320_3d_look(n, 28), name);
  await page.waitForTimeout(2500);
  const q = await page.evaluate((n) => window.__a320_3d_project(n), name);
  const x = box.x + q[0] + dx, y = box.y + q[1] + dy;
  const top = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName, [x, y]);
  await page.mouse.move(x, y); await page.waitForTimeout(150);
  await page.mouse.down(); await page.waitForTimeout(120); await page.mouse.up();
  await page.waitForTimeout(500);
  return top;
};
const until = async (cond, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await cond()) return true; await page.waitForTimeout(500); } return false; };

await click3d('ctl3d:elec.bat1'); await click3d('ctl3d:elec.bat2');
check('BAT 1 + 2 AUTO from the 3D overhead', (await get('OVHD_ELEC_BAT_1_PB_IS_AUTO')) === 1 && (await get('OVHD_ELEC_BAT_2_PB_IS_AUTO')) === 1);
await page.click('.top button:has-text("Instructor")');
await page.check('text=Ground power unit connected');
await page.click('.instructor button:has-text("8×")');
await page.click('.instructor .close');
await page.waitForTimeout(800);
await click3d('ctl3d:elec.extpwr');
check('EXT PWR ON (3D)', (await get('OVHD_ELEC_EXT_PWR_PB_IS_ON')) === 1);
await click3d('ctl3d:apu.master');
await page.waitForTimeout(3000);
await click3d('ctl3d:apu.start');
check('APU AVAIL after 3D start', await until(async () => (await get('OVHD_APU_START_PB_IS_AVAILABLE')) === 1, 90000));
await click3d('ctl3d:cond.apubleed');
check('APU BLEED ON (3D)', (await get('OVHD_PNEU_APU_BLEED_PB_IS_ON')) === 1);
await click3d('ctl3d:eng.modesel', 12, 0);
check('ENG MODE SEL to IGN/START (3D selector)', (await get('TURB ENG IGNITION SWITCH EX1:1')) === 2);
await click3d('ctl3d:eng.master2', 0, -8); // first click lifts the lever
await click3d('ctl3d:eng.master2', 0, -8); // second click moves it to ON
check('ENG MASTER 2 ON (3D lift-to-move lever)', (await get('FUELSYSTEM VALVE SWITCH:2')) === 1);
check('engine 2 starts and stabilises at idle', await until(async () => (await get('ENGINE_STATE:2')) === 1, 120000));
await click3d('ctl3d:eng.modesel', -12, 0);
check('ENG MODE SEL back to NORM (3D)', (await get('TURB ENG IGNITION SWITCH EX1:1')) === 1);
await page.keyboard.press('d'); await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/parity3d-engine-running.png` });
check('no page errors', errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
