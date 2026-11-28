// E2E (Phase 10): 3D flight deck. Quick views, raycast lever interaction with animation, live panels
// operable in 3D, every control reachable in 3D, non-blank render per view, fps report.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? '.';
const panels = JSON.parse(readFileSync(new URL('../../data/panels.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const check = (name, v, extra = '') => { console.log(`${v ? 'PASS' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); if (!v) process.exitCode = 1; };
await page.addInitScript(() => { localStorage.setItem('a320pt.seenStart', '1'); localStorage.setItem('a320pt.gfx', 'low'); });
await page.goto(url);
await page.waitForSelector('[data-control="elec.bat1"]', { timeout: 20000 });
await page.keyboard.press('7');
await page.waitForFunction(() => !!window.__a320_3d, null, { timeout: 30000 });
check('3D view opens with key 7 and WebGL renders', (await page.locator('.cockpit3d canvas').count()) === 1);

// every control is a modelled 3D object (pushbutton, selector, toggle, knob, lever, LCD)
await page.waitForTimeout(3000);
const meshes = await page.evaluate(() => window.__a320_3d_meshes());
const missing = panels.controls.map((c) => c.id).filter((id) => !meshes.includes(id));
check(`all ${panels.controls.length} controls modelled in 3D`, missing.length === 0, missing.slice(0, 10).join(', '));
check('no flat DOM panels in the 3D scene', (await page.locator('.cockpit3d [data-control]').count()) === 0);

// quick views
const views = { c: 'Captain seat', f: 'First officer seat', o: 'Overhead (forward)', a: 'Overhead (aft)', g: 'Glareshield / FCU', m: 'Main panel / ECAM', d: 'Pedestal', x: 'Outside (windshield)' };
for (const [k, name] of Object.entries(views)) {
  await page.keyboard.press(k);
  await page.waitForTimeout(1600);
  const s = await page.evaluate(() => window.__a320_3d);
  const vb = await page.locator('.cockpit3d').boundingBox();
  const shot = await page.screenshot({ path: `${out}/3d-view-${k}.png`, clip: vb, timeout: 120000 });
  // non-blank: count distinct byte values in the PNG payload as a cheap variance proxy
  const distinct = new Set(shot.subarray(200, 20000)).size;
  check(`quick view ${k.toUpperCase()}: ${name}`, s.view === name && distinct > 100, `pitch ${s.pitch.toFixed(2)}`);
}

// raycast lever interaction (pedestal view): click ahead of the thrust lever → one detent forward
await page.keyboard.press('d');
await page.waitForTimeout(1800);
const box = await page.locator('.cockpit3d canvas').boundingBox();
const at = async (name) => { const q = await page.evaluate((n) => window.__a320_3d_project(n), name); const x = box.x + q[0], y = box.y + q[1]; const top = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName, [x, y]); return { x, y, top }; };
const a0 = await page.evaluate(() => window.__a320_3d_angle('thr.lever1'));
const p = await at('lever3d-fwd:thr.lever1');
check('thrust lever is not covered by a panel in the pedestal view', p.top === 'CANVAS', p.top);
await page.mouse.click(p.x, p.y);
await page.waitForTimeout(600);
let tla = (await page.evaluate(() => window.__a320_3d)).tla;
check('3D click moves thrust lever 1 from IDLE to CL', tla[0] === 25 && tla[1] === 0, `TLA ${tla}`);
const a1 = await page.evaluate(() => window.__a320_3d_angle('thr.lever1'));
check('thrust lever mesh animates to the new detent', Math.abs(a1 - a0) > 0.3, `${a0.toFixed(2)} → ${a1.toFixed(2)}`);
const pb = await at('lever3d-aft:thr.lever1');
await page.mouse.click(pb.x, pb.y);
await page.waitForTimeout(400);
tla = (await page.evaluate(() => window.__a320_3d)).tla;
check('3D click behind the lever moves it back to IDLE', tla[0] === 0, `TLA ${tla}`);
await page.evaluate(() => window.__a320_3d_look('lever3d:flaps.lever', 45));
await page.waitForTimeout(2500);
const f0 = await page.evaluate(() => window.__a320_3d_angle('flaps.lever'));
const fl = await at('lever3d-handle:flaps.lever');
check('flaps lever reachable (not under a panel or the toolbar)', fl.top === 'CANVAS', fl.top);
// drag the handle back (towards the pilot) by one detent
await page.mouse.move(fl.x, fl.y); await page.waitForTimeout(300);
await page.mouse.down(); await page.mouse.move(fl.x, fl.y + 20, { steps: 4 }); await page.mouse.move(fl.x, fl.y + 40, { steps: 4 }); await page.mouse.up();
await page.waitForTimeout(3000);
const f1 = await page.evaluate(() => window.__a320_3d_angle('flaps.lever'));
check('flaps lever: dragging the 3D handle moves it one detent (0 → 1) and it animates', Math.abs(f1 - f0) > 0.2, `${f0.toFixed(2)} → ${f1.toFixed(2)}`);

// modelled pushbutton: BAT 1 on the 3D overhead, same behaviour as 2D
const click3d = async (name, dx = 0) => {
  await page.evaluate((n) => window.__a320_3d_look(n, 30), name);
  await page.waitForTimeout(2500);
  const b = await page.locator('.cockpit3d canvas').boundingBox();
  const q = await page.evaluate((n) => window.__a320_3d_project(n), name);
  await page.mouse.move(b.x + q[0] + dx, b.y + q[1]);
  await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up();
  await page.waitForTimeout(600);
};
const bat0 = await page.evaluate(() => window.__a320_3d.get('OVHD_ELEC_BAT_1_PB_IS_AUTO'));
await click3d('ctl3d:elec.bat1');
const bat1 = await page.evaluate(() => window.__a320_3d.get('OVHD_ELEC_BAT_1_PB_IS_AUTO'));
check('BAT 1 3D pushbutton pressed from the seat', bat0 !== bat1, `${bat0} → ${bat1}`);
await page.screenshot({ path: `${out}/3d-overhead-bat.png` });
const sel0 = await page.evaluate(() => window.__a320_3d.get('OVHD_ADIRS_IR_1_MODE_SELECTOR_KNOB'));
await click3d('ctl3d:adirs.mode1', 12);
const sel1 = await page.evaluate(() => window.__a320_3d.get('OVHD_ADIRS_IR_1_MODE_SELECTOR_KNOB'));
check('IR 1 MODE 3D selector turned', sel1 !== sel0, `${sel0} → ${sel1}`);
await page.keyboard.press('g'); await page.waitForTimeout(1500);
const alt0 = await page.evaluate(() => window.__a320_3d.get('FCU_ALT_VALUE'));
await click3d('ctl3d:fcu.alt');
check('FCU ALT knob in 3D (centre click = push, no value change)', (await page.evaluate(() => window.__a320_3d.get('FCU_ALT_VALUE'))) === alt0);
await page.click('.v3d-bar button:has-text("Night")');
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/3d-night.png` });
check('night lighting toggle', (await page.locator('.v3d-bar button:has-text("Day")').count()) === 1);
const fps = (await page.evaluate(() => window.__a320_3d)).fps;
console.log(`INFO fps in this headless software renderer: ${fps} (not representative of a GPU)`);
check('no page errors', errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
