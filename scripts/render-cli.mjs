import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

// bundle the TS CLI so node can run it directly
await build({
  entryPoints: ['scripts/render-cli.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: 'dist-cli/cli.cjs',
  external: ['puppeteer-core', 'three', 'electron'],
  logLevel: 'error',
});

const res = spawnSync(process.execPath, ['dist-cli/cli.cjs', ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(res.status ?? 1);
