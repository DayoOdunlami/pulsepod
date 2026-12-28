import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { viteSingleFile } from 'vite-plugin-singlefile';
// The commit in this folder, even when another repo's build is doing the building.
const sha = (() => { try { return execSync('git rev-parse HEAD').toString(); } catch { return process.env.GITHUB_SHA || 'local'; } })().slice(0, 7);
export const VERSION = `${JSON.parse(readFileSync(new URL('./package.json', import.meta.url))).version}-${sha}`;
export default ({ mode }) => ({
  base: './',
  define: { __VERSION__: JSON.stringify(VERSION), __UPDATE_SITE__: JSON.stringify(process.env.UPDATE_SITE ?? JSON.parse(readFileSync(new URL('./release.json', import.meta.url))).site) },
  plugins: [react(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  build: mode === 'demo' ? { outDir: 'dist-demo', assetsInlineLimit: 1e8 } : {},
  test: { environment: 'node' },
});
