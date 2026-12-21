// Seeded generation of the lease: a 7 m wide column from the surface, through the return line, to the valve.
// Pure: no rendering, no storage. generate(seed) always returns the same cells for the same seed.

import { WORLD } from './config.js';
import { M, hostOf } from './materials.js';
import { mulberry32, noise2 } from './rng.js';

const { width: W, rows: H } = WORLD;
const idx = (x, y) => y * W + x;

// Rows nothing may be scattered into: the gates must stay whole.
function reserved(y) {
  return y <= 0 || y === WORLD.rockRow || y === WORLD.rockRow + 1
    || (y >= WORLD.granite[0] - 1 && y <= WORLD.granite[1] + 1)
    || (y >= WORLD.aquifer[0] - 1 && y <= WORLD.aquifer[1] + 1)
    || (y >= WORLD.anomalyRow - 1 && y <= WORLD.deepRow)
    || (y >= WORLD.sill[0] - 1 && y <= WORLD.sill[1] + 1)
    || y >= WORLD.valveRow - 1;
}

function baseCell(x, y, seed) {
  if (y >= WORLD.valveRow) return M.ALLOY;
  if (y >= WORLD.anomalyRow && y < WORLD.deepRow) return x === WORLD.hatchX ? M.HATCH : M.ALLOY;
  if (y >= WORLD.deepRow) {
    const n = noise2(x * 0.55, y * 0.42, seed);
    if (y >= WORLD.sill[0] && y <= WORLD.sill[1]) return M.PERIDOTITE;
    if (y < WORLD.sill[0]) return n > 0.78 ? M.BASALT : M.GABBRO;
    return n > 0.76 ? M.GABBRO : M.GRANULITE;
  }
  if (y === 0) return M.TOPSOIL;
  const n = noise2(x * 0.55, y * 0.42, seed);
  const band = noise2(x * 0.18, y * 0.9, seed + 7);
  if (y < WORLD.rockRow) {
    if (y < 3) return M.SOIL;
    if (y >= 10 && n > 0.45) return M.GRAVEL;
    if (n > 0.72) return M.SAND;
    if (band > 0.52) return M.CLAY;
    return M.SOIL;
  }
  if (y >= WORLD.granite[0] && y <= WORLD.granite[1]) return M.GRANITE;
  if (y >= WORLD.aquifer[0] && y <= WORLD.aquifer[1]) {
    // open water across the whole lease, with a few shale pillars standing in the lower half
    if (y >= WORLD.aquifer[0] + 2 && n > 0.74) return M.SHALE;
    return M.WATER;
  }
  if (y < 30) return band > 0.66 ? M.SANDSTONE : M.LIMESTONE;
  if (y < WORLD.granite[0]) return n > 0.7 ? M.SHALE : band > 0.6 ? M.LIMESTONE : M.SANDSTONE;
  if (y < WORLD.aquifer[0]) return n > 0.78 ? M.GRANITE : band > 0.62 ? M.SANDSTONE : M.SHALE;
  return n > 0.76 ? M.GRANITE : M.BASALT;
}

// A vein is a short random walk that replaces ordinary rock with ore.
function vein(cells, rnd, ore, rowFrom, rowTo, length) {
  let x = Math.floor(rnd() * W);
  let y = rowFrom + Math.floor(rnd() * (rowTo - rowFrom + 1));
  let placed = 0;
  for (let step = 0; step < length * 4 && placed < length; step++) {
    if (x >= 0 && x < W && y >= rowFrom && y <= rowTo && !reserved(y)) {
      const c = cells[idx(x, y)];
      if (c !== M.AIR && c !== ore && c !== M.WATER && c !== M.ALLOY && c !== M.CURIO && c !== M.COAL && c !== M.IRON && c !== M.COPPER && c !== M.TUNGSTEN && c !== M.VOLATILE) {
        cells[idx(x, y)] = ore;
        placed++;
      }
    }
    const r = rnd();
    if (r < 0.38) x += 1; else if (r < 0.76) x -= 1; else if (r < 0.9) y += 1; else y -= 1;
    x = Math.max(0, Math.min(W - 1, x));
  }
  return placed;
}

function cave(cells, rnd, rowFrom, rowTo) {
  const cx = 1 + Math.floor(rnd() * (W - 2));
  const cy = rowFrom + Math.floor(rnd() * (rowTo - rowFrom + 1));
  const rx = 1.2 + rnd() * 1.4, ry = 0.9 + rnd() * 0.8;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (x < 0 || x >= W || y < rowFrom || y > rowTo || reserved(y)) continue;
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (d <= 1) cells[idx(x, y)] = M.AIR;
    }
  }
}

function boulder(cells, rnd, rowFrom, rowTo) {
  for (let tries = 0; tries < 12; tries++) {
    const x = Math.floor(rnd() * W);
    const y = rowFrom + Math.floor(rnd() * (rowTo - rowFrom + 1));
    if (reserved(y) || reserved(y + 1)) continue;
    const here = cells[idx(x, y)], below = cells[idx(x, y + 1)];
    const ordinary = (c) => c === M.LIMESTONE || c === M.SANDSTONE || c === M.SHALE || c === M.BASALT || c === M.GABBRO || c === M.GRANULITE;
    if (ordinary(here) && ordinary(below)) { cells[idx(x, y)] = M.BOULDER; return true; }
  }
  return false;
}

// Rows where something that is not rock waits in the rock. The order matches CURIOS in story.js.
export const CURIO_ROWS = [7, 22, 38, 62, 98, 151, 206];

// Volatile seams sit alone in ordinary deep rock, never two side by side at the start.
function seam(cells, rnd, rowFrom, rowTo) {
  for (let tries = 0; tries < 12; tries++) {
    const x = Math.floor(rnd() * W);
    const y = rowFrom + Math.floor(rnd() * (rowTo - rowFrom + 1));
    if (reserved(y)) continue;
    const c = cells[idx(x, y)];
    if (c !== M.GABBRO && c !== M.GRANULITE) continue;
    if ((x > 0 && cells[idx(x - 1, y)] === M.VOLATILE) || (x < W - 1 && cells[idx(x + 1, y)] === M.VOLATILE)) continue;
    cells[idx(x, y)] = M.VOLATILE;
    return true;
  }
  return false;
}

export function generate(seed) {
  const cells = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) cells[idx(x, y)] = baseCell(x, y, seed);
  const rnd = mulberry32(seed ^ 0x51ed270b);

  for (let i = 0; i < 5; i++) cave(cells, rnd, 18, 43);
  for (let i = 0; i < 6; i++) cave(cells, rnd, 50, 76);
  for (let i = 0; i < 5; i++) cave(cells, rnd, 88, 116);

  for (let i = 0; i < 4; i++) vein(cells, rnd, M.COAL, 4, 11, 4);       // shovel-deep: the first thing in the pack
  for (let i = 0; i < 8; i++) vein(cells, rnd, M.COAL, 14, 76, 4);
  for (let i = 0; i < 4; i++) vein(cells, rnd, M.COAL, 86, 116, 4);
  for (let i = 0; i < 6; i++) vein(cells, rnd, M.IRON, 14, 43, 5);      // above the shelf: enough steel for the drill
  for (let i = 0; i < 6; i++) vein(cells, rnd, M.IRON, 49, 76, 5);
  for (let i = 0; i < 4; i++) vein(cells, rnd, M.IRON, 86, 116, 5);
  for (let i = 0; i < 4; i++) vein(cells, rnd, M.COPPER, 30, 43, 4);
  for (let i = 0; i < 7; i++) vein(cells, rnd, M.COPPER, 49, 76, 5);    // above the aquifer: enough copper for the pump
  for (let i = 0; i < 6; i++) vein(cells, rnd, M.COPPER, 86, 116, 5);

  for (let i = 0; i < 6; i++) boulder(cells, rnd, 20, 43);
  for (let i = 0; i < 9; i++) boulder(cells, rnd, 50, 76);
  for (let i = 0; i < 8; i++) boulder(cells, rnd, 88, 116);

  const curios = CURIO_ROWS.map((row) => idx(1 + Math.floor(rnd() * (W - 2)), row));
  for (const i of curios) cells[i] = M.CURIO;

  // The deep crust draws from its own stream, so Phase One is the same Earth it always was for a seed.
  const deep = mulberry32(seed ^ 0x2f6e2b17);
  const [upA, upB] = [WORLD.deepRow + 3, WORLD.sill[0] - 3], [lowA, lowB] = [WORLD.sill[1] + 3, WORLD.valveRow - 3];
  for (let i = 0; i < 4; i++) cave(cells, deep, upA + 2, upB);
  for (let i = 0; i < 5; i++) cave(cells, deep, lowA, lowB);
  for (let i = 0; i < 6; i++) vein(cells, deep, M.TUNGSTEN, upA, upB, 4);    // above the sill: enough for the tungsten tip and the suit
  for (let i = 0; i < 6; i++) vein(cells, deep, M.TUNGSTEN, lowA, lowB, 4);  // below it: enough for the handwheel
  for (const [a, b] of [[upA, upB], [lowA, lowB]]) {
    for (let i = 0; i < 3; i++) vein(cells, deep, M.IRON, a, b, 4);
    for (let i = 0; i < 4; i++) vein(cells, deep, M.COPPER, a, b, 4);         // relays are made of copper
    for (let i = 0; i < 3; i++) vein(cells, deep, M.COAL, a, b, 4);
  }
  for (let i = 0; i < 7; i++) boulder(cells, deep, upA, upB);
  for (let i = 0; i < 9; i++) boulder(cells, deep, lowA, lowB);
  for (let i = 0; i < 9; i++) seam(cells, deep, upA + 4, upB);
  for (let i = 0; i < 16; i++) seam(cells, deep, lowA, lowB);
  // a deep cave may have opened where a curio was waiting, or under a boulder: put both right
  for (const i of curios) cells[i] = M.CURIO;
  for (let y = WORLD.deepRow; y < WORLD.valveRow - 1; y++) {
    for (let x = 0; x < W; x++) if (cells[idx(x, y)] === M.BOULDER && cells[idx(x, y + 1)] === M.AIR) cells[idx(x, y)] = hostOf(y);
  }
  return cells;
}

export function countOf(cells, material, rowFrom = 0, rowTo = H - 1) {
  let n = 0;
  for (let y = rowFrom; y <= rowTo; y++) for (let x = 0; x < W; x++) if (cells[idx(x, y)] === material) n++;
  return n;
}
