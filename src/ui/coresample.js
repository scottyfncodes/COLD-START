// A lease as a core sample: a picture of what is in the ground, a pixel to the metre.

import { WORLD } from '../game/config.js';
import { M, MATERIALS } from '../game/materials.js';

const W = WORLD.width;
const rgb = MATERIALS.map((m) => { const n = parseInt((m?.color || '#0b0f13').slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; });
rgb[M.AIR] = [9, 12, 15];

// rows: how much of the lease the picture covers. dug: how far down is known; the rest is left clear.
export function drawCore(canvas, cells, rows, dug = rows) {
  canvas.width = W; canvas.height = rows;
  const g = canvas.getContext('2d'), img = g.createImageData(W, rows);
  for (let i = 0; i < W * Math.min(rows, dug); i++) {
    const c = rgb[cells[i]], round = 1 - 0.34 * Math.abs((i % W) - 2.4) / 4;        // it is a cylinder, lit from the left
    img.data.set([c[0] * round, c[1] * round, c[2] * round, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
}
