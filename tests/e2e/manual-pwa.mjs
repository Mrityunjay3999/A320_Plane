// E2E (Phase 9): first-run manual with disclaimer, keyboard shortcuts, overhead aft panel, PWA manifest and offline reload.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? '.';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const check = (name, v) => { console.log(`${v ? 'PASS' : 'FAIL'} ${name}`); if (!v) process.exitCode = 1; };
await page.goto(url);
await page.waitForSelector('.manual', { timeout: 20000 });
check('first run shows the manual with the disclaimer', /Unofficial trainer/.test(await page.locator('.manual').innerText()));
await page.screenshot({ path: `${out}/manual-start.png` });
for (const t of ['Tutorial', 'Controls', 'Keyboard', 'Glossary', 'What is simulated', 'Sources & credits']) {
  await page.click(`.manual-tabs button:has-text("${t}")`);
  const txt = await page.locator('.manual-body').innerText();
  check(`manual tab ${t} has content`, txt.length > 200);
}
check('credits list FlyByWire GPL-3.0', /flybywiresim\/aircraft/.test(await page.locator('.manual-body').innerText()));
await page.click('.manual-tabs button:has-text("Start")');
await page.click('.manual button:has-text("I understand")');
check('manual closes and is not shown again', (await page.locator('.manual').count()) === 0);
await page.keyboard.press('3');
await page.waitForSelector('[data-control="cb.esstr"]', { timeout: 5000 }).catch(() => {});
check('key 3 opens the overhead aft panel with C/Bs', (await page.locator('[data-control="cb.esstr"]').count()) === 1);
await page.screenshot({ path: `${out}/ovhd-aft.png` });
await page.keyboard.press('t');
check('key T opens training', (await page.locator('.training').count()) === 1);
await page.keyboard.press('Escape');
check('Esc closes it', (await page.locator('.training').count()) === 0);
await page.keyboard.press('h');
check('key H opens the manual', (await page.locator('.manual').count()) === 1);
await page.keyboard.press('Escape');

const man = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); const r = await fetch(l.href); return r.json(); });
check('manifest has name, icons and standalone display', !!man.name && man.icons?.length >= 2 && man.display === 'standalone');
const swOk = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
check('service worker active', swOk);
await page.waitForTimeout(1500);
await ctx.setOffline(true);
await page.reload();
await page.waitForSelector('[data-control="elec.bat1"]', { timeout: 20000 }).catch(() => {});
check('reload works offline (app and WASM from cache)', (await page.locator('[data-control="elec.bat1"]').count()) === 1 && (await page.locator('.loading.error').count()) === 0);
await ctx.setOffline(false);
check('no page errors', errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
