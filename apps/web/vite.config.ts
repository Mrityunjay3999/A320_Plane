import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

/** Writes dist/sw.js: precaches every built file so the trainer works offline after the first load (SPEC 7B.11). */
function serviceWorker() {
  let outDir = 'dist';
  return {
    name: 'a320pt-sw',
    apply: 'build' as const,
    configResolved(c: { build: { outDir: string }; root: string }) { outDir = join(c.root, c.build.outDir); },
    closeBundle() {
      const files: string[] = [];
      const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(relative(outDir, p).split('\\').join('/')); } };
      walk(outDir);
      const list = ['./', ...files.filter((f) => f !== 'sw.js').map((f) => `./${f}`)];
      const version = createHash('sha256').update(list.join('|')).digest('hex').slice(0, 12);
      writeFileSync(join(outDir, 'sw.js'), `// Generated at build time. Cache-first for the app shell and assets; network fallback.
const CACHE = 'a320pt-${version}';
const FILES = ${JSON.stringify(list)};
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('a320pt-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match('./'))));
});
`);
    },
  };
}

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  resolve: { alias: { '@microsoft/msfs-sdk': fileURLToPath(new URL('../../packages/perf/src/msfs-sdk-shim.ts', import.meta.url)), '@flybywiresim/fbw-sdk': fileURLToPath(new URL('../../packages/perf/src/fbw-sdk-shim.ts', import.meta.url)) } },
  server: { fs: { allow: [repoRoot] }, port: 5173 },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
