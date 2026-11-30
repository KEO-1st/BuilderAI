import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

await build({
  entryPoints: ['scripts/benchmark.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: 'dist-cli/benchmark.cjs',
  external: ['puppeteer-core', 'three', 'electron'],
  logLevel: 'error',
});

const res = spawnSync(process.execPath, ['dist-cli/benchmark.cjs', ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(res.status ?? 1);
