import { build } from 'esbuild';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const roots = ['electron'];
const files = [];
for (const root of roots) {
  for (const entry of readdirSync(root)) {
    const full = path.join(root, entry);
    if (statSync(full).isFile() && entry.endsWith('.ts')) files.push(full);
  }
}

await build({
  entryPoints: files,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outdir: 'dist-electron',
  outExtension: { '.js': '.js' },
  sourcemap: true,
  external: ['electron', 'puppeteer-core', 'three'],
  logLevel: 'info',
});
