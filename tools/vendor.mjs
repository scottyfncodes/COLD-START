// Copies the pinned runtime dependencies out of node_modules into vendor/ and assets/fonts/,
// so the deployed site is plain static files with no build step and no third-party requests.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const copies = [
  ['node_modules/three/build/three.module.min.js', 'vendor/three.module.min.js'],
  ['node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js', 'vendor/RoundedBoxGeometry.js'],
  ['node_modules/three/examples/jsm/loaders/GLTFLoader.js', 'vendor/GLTFLoader.js'],
  ['node_modules/three/examples/jsm/utils/BufferGeometryUtils.js', 'vendor/BufferGeometryUtils.js'],
  ['node_modules/three/LICENSE', 'vendor/THREE-LICENSE.txt'],
  ['node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2', 'assets/fonts/barlow-condensed-600.woff2'],
  ['node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2', 'assets/fonts/barlow-condensed-700.woff2'],
  ['node_modules/@fontsource/barlow-condensed/LICENSE', 'assets/fonts/BARLOW-OFL.txt'],
  ['node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2', 'assets/fonts/ibm-plex-mono-400.woff2'],
  ['node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2', 'assets/fonts/ibm-plex-mono-600.woff2'],
  ['node_modules/@fontsource/ibm-plex-mono/LICENSE', 'assets/fonts/PLEX-OFL.txt'],
];
mkdirSync('vendor', { recursive: true });
mkdirSync('assets/fonts', { recursive: true });
for (const [from, to] of copies) { copyFileSync(from, to); console.log(to); }

// GLTFLoader expects the examples folder layout: point it at the vendored copy instead.
const gltf = readFileSync('vendor/GLTFLoader.js', 'utf8').replace("'../utils/BufferGeometryUtils.js'", "'./BufferGeometryUtils.js'");
writeFileSync('vendor/GLTFLoader.js', gltf);
