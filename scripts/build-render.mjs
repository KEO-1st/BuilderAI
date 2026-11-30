import { build } from 'esbuild';

// The headless render page runs in Chrome: bundle Three.js + the animation
// engine into one IIFE so the page can be opened from file:// with no server.
await build({
  entryPoints: ['render/renderer.ts'],
  bundle: true,
  platform: 'browser',
  target: 'chrome120',
  format: 'iife',
  outfile: 'dist-render/renderer.js',
  sourcemap: true,
  logLevel: 'info',
});
