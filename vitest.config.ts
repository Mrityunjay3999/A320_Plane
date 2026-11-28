import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({ resolve: { alias: { '@microsoft/msfs-sdk': r('./packages/perf/src/msfs-sdk-shim.ts'), '@flybywiresim/fbw-sdk': r('./packages/perf/src/fbw-sdk-shim.ts') } }, test: { exclude: ['**/node_modules/**', 'vendor/**', 'dist/**'] } });
