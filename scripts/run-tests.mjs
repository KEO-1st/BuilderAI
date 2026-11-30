import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

await build({
  entryPoints: ['tests/run.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: 'dist-tests/run.cjs',
  external: ['three', 'puppeteer-core', 'electron'],
  logLevel: 'error',
});

const res = spawnSync(process.execPath, ['dist-tests/run.cjs'], { stdio: 'inherit' });
process.exit(res.status ?? 1);
