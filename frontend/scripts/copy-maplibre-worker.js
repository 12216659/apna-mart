// Copies maplibre-gl's web worker into public/ so Expo web serves it at /maplibre-gl-worker.mjs.
// maplibre-gl v6 is ESM-only and resolves its worker relative to the bundle URL, which Metro
// doesn't serve. Runs on postinstall; the copy is gitignored.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl-worker.mjs');
const dest = path.join(__dirname, '..', 'public', 'maplibre-gl-worker.mjs');

if (!fs.existsSync(src)) {
  console.warn('[copy-maplibre-worker] maplibre-gl not installed; skipping');
  process.exit(0);
}
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(src, dest);
console.log('[copy-maplibre-worker] copied to public/maplibre-gl-worker.mjs');
