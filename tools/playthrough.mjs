// A simple bot that plays Phase One through the real simulation: dig down, pick up ore on the way,
// hoist when full or stopped, buy what the dig needs next. It knows where the ore is (a player has to
// look), so its times are a floor, not a forecast. Used by the completability test and for tuning:
//   node tools/playthrough.mjs [seed ...]

import { WORLD, TOOLS } from '../src/game/config.js';
import { M, MATERIALS, isOre } from '../src/game/materials.js';
import { newState, packCount, packCap } from '../src/game/state.js';
import { createSim } from '../src/game/sim.js';
import { CATALOGUE, buy, canBuy } from '../src/game/economy.js';

const { width: W, rows: H } = WORLD;
const DT = 1 / 30;
const NEEDED = ['pickaxe', 'furnace', 'drill', 'pump', 'tap'];
const NICE = ['lift', 'pack1', 'lamp1', 'pack2', 'lamp2'];
const DIRS = [[0, 1], [-1, 0], [1, 0], [0, -1]];

export function play(seed, { maxSeconds = 3 * 3600 } = {}) {
  const state = newState(seed);
  const sim = createSim(state);
  const { rt } = sim;
  sim.begin();
  const marks = {};
  const mark = (name) => { if (!(name in marks)) marks[name] = Math.round(state.clock); };
  let blocked = false, forage = false, idle = 0, lastBlocks = 0;

  const diggable = (x, y) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    const mat = sim.cell(x, y);
    if (mat === M.AIR) return true;
    if (mat === M.WATER || mat === M.BOULDER) return false;
    return MATERIALS[mat].tier <= TOOLS[state.tool].tier;
  };

  // Breadth-first from the digger to the nearest cell that passes `want`; returns the first step to take.
  function stepToward(want, limit) {
    const start = rt.cy * W + rt.cx, prev = new Map([[start, -1]]), queue = [[rt.cx, rt.cy, 0]];
    for (let q = 0; q < queue.length; q++) {
      const [x, y, d] = queue[q];
      if (d > 0 && want(x, y)) {
        let at = y * W + x;
        while (prev.get(at) !== start) at = prev.get(at);
        return { dx: (at % W) - rt.cx, dy: ((at / W) | 0) - rt.cy };
      }
      if (d >= limit) continue;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy, key = ny * W + nx;
        if (prev.has(key) || !diggable(nx, ny)) continue;
        if (dy < 0 && sim.cell(nx, ny) !== M.AIR) continue;            // you can climb an open shaft, not dig a ceiling
        if (dy === 0 && sim.cell(nx, ny) !== M.AIR && sim.cell(nx, ny - 1) === M.BOULDER) continue;
        if (dy === 0 && !sim.solidAt(x, y + 1) && sim.cell(nx, ny) === M.AIR && !sim.solidAt(nx, ny + 1)) continue;   // no walking on air
        prev.set(key, y * W + x);
        queue.push([nx, ny, d + 1]);
      }
    }
    return null;
  }

  function shop() {
    let bought = true;
    while (bought) {
      bought = false;
      for (const id of NEEDED) if (buy(state, id)) { bought = true; mark(id); }
      const waiting = NEEDED.some((id) => { const it = CATALOGUE.find((c) => c.id === id); return it.visible(state) && !it.owned(state); });
      if (!waiting) for (const id of NICE) if (buy(state, id)) { bought = true; mark(id); }
    }
  }
  const smelting = () => state.built.furnace && (state.furnace.job || ((state.stores.iron || state.stores.copper) && (state.furnace.fuel || state.stores.coal)));

  while (state.clock < maxSeconds && !state.built.tap) {
    let input = { dx: 0, dy: 0, hoist: false, charge: false };
    if (rt.mode === 'camp') {
      shop();
      const next = NEEDED.map((id) => CATALOGUE.find((c) => c.id === id)).find((it) => it.visible(state) && !it.owned(state));
      const waitForPump = state.flags.hitWater && state.built.pump && !state.flags.drained;
      if ((next && smelting() && !canBuy(state, next)) || waitForPump) { /* stand by the furnace */ }
      else { forage = blocked && !!next && !waitForPump; blocked = false; sim.descend(); }      // stopped and cannot buy the answer: go and find ore
    } else if (rt.mode === 'reveal') {
      mark('anomaly');
      if (rt.revealT > 8) sim.closeReport();
    } else if (rt.mode === 'playing' && !rt.move && !rt.falling) {
      const full = !state.built.lift && packCount(state) >= packCap(state);
      if (rt.cy < 0 && (packCount(state) > 0 || blocked)) input.hoist = true;
      else if (full || blocked) input.hoist = true;
      else {
        const ore = full ? null : stepToward((x, y) => isOre(sim.cell(x, y)), forage ? 200 : 5);
        const down = forage ? null : stepToward((x, y) => y > rt.cy && sim.cell(x, y) !== M.AIR, 12) || stepToward((x, y) => y > rt.cy, 40);
        const go = ore || down;
        if (go) { input.dx = go.dx; input.dy = go.dy; }
        else if (!forage && rt.cy === WORLD.anomalyRow - 1 && !state.flags.anomaly) input.dy = 1;      // knock on whatever that is
        else blocked = true;
      }
    }
    for (const e of sim.update(DT, input)) {
        if (e.type === 'clank' || e.type === 'water') blocked = true;
      if (e.type === 'anomaly') blocked = false;
    }
    if (state.stats.blocks !== lastBlocks || rt.mode !== 'playing') { lastBlocks = state.stats.blocks; idle = 0; }
    else if ((idle += DT) > 20) { blocked = true; idle = 0; }
    if (state.maxDepth >= WORLD.rockRow) mark('rock');
    if (state.flags.hitGranite) mark('granite');
    if (state.flags.hitWater) mark('water');
    if (state.flags.drained) mark('drained');
  }
  return {
    seed, done: state.built.tap, seconds: Math.round(state.clock), marks,
    depth: state.maxDepth, hoists: state.stats.hoists, incidents: state.stats.incidents, blocks: state.stats.blocks,
    funding: state.funding, stores: { ...state.stores },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const seeds = process.argv.slice(2).map(Number);
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  for (const seed of seeds.length ? seeds : [1, 7, 42, 1234, 99991]) {
    const r = play(seed);
    const marks = Object.entries(r.marks).map(([k, v]) => `${k} ${fmt(v)}`).join(' · ');
    console.log(`seed ${seed}: ${r.done ? 'done' : `STUCK at ${r.depth} m`} in ${fmt(r.seconds)} · hoists ${r.hoists} · incidents ${r.incidents}\n  ${marks}\n  left: §${r.funding} ${JSON.stringify(r.stores)}`);
  }
}
