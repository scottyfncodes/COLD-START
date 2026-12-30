// A simple bot that plays the lease through the real simulation, to the tap, the valve or the cold start: dig down, pick up ore on the way,
// hoist when full or stopped, buy what the dig needs next. It knows where the ore is (a player has to
// look), so its times are a floor, not a forecast. Used by the completability test and for tuning:
//   node tools/playthrough.mjs [--tap | --valve] [seed ...]

import { WORLD, TOOLS } from '../src/game/config.js';
import { M, MATERIALS, isOre } from '../src/game/materials.js';
import { newState, packCount, packCap } from '../src/game/state.js';
import { createSim } from '../src/game/sim.js';
import { CATALOGUE, buy, canBuy } from '../src/game/economy.js';
import { cooled } from '../src/game/deep.js';

const { width: W, rows: H } = WORLD;
const DT = 1 / 30;
const NEEDED = ['pickaxe', 'furnace', 'drill', 'pump', 'tap', 'lance', 'tip', 'wheel', 'core'];
const NICE = ['lift', 'pack1', 'lamp1', 'pack2', 'lamp2', 'relay', 'relay', 'relay', 'suit', 'hearth'];
const DIRS = [[0, 1], [-1, 0], [1, 0], [0, -1]];

// from: a loaded state to carry on from, in place of a new dig
export function play(seed, { maxSeconds = 3 * 3600, until = 'tap', from = null } = {}) {
  const state = from || newState(seed);
  const sim = createSim(state);
  const { rt } = sim;
  sim.begin();
  const marks = {};
  const mark = (name) => { if (!(name in marks)) marks[name] = Math.round(state.clock); };
  let blocked = false, forage = false, idle = 0, lastBlocks = 0;
  let low = -1;        // the lowest row stood on this trip: "down" means below that, wherever a detour has it standing now

  const diggable = (x, y) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    const mat = sim.cell(x, y);
    if (mat === M.AIR) return true;
    if (mat === M.WATER || mat === M.BOULDER) return false;
    return MATERIALS[mat].tier <= TOOLS[state.tool].tier;
  };

  // Would opening this cell make room for melt? True with melt above it, diagonally above it or beside it.
  const melt = (x, y) => x >= 0 && x < W && sim.cell(x, y) === M.MELT;
  const underMelt = (x, y) => melt(x, y - 1) || melt(x - 1, y - 1) || melt(x + 1, y - 1) || melt(x - 1, y) || melt(x + 1, y);

  // Breadth-first from the digger to the nearest cell that passes `want`; returns the first step to take.
  // careful: keep a wall between the route and any melt.
  function stepToward(want, limit, careful = true, climb = true) {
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
        // a boulder can be dug from on top of it, where it has nowhere to fall
        if (prev.has(key) || !(diggable(nx, ny) || (dy === 1 && sim.cell(nx, ny) === M.BOULDER && state.tool >= 1))) continue;
        if (dy < 0 && (!climb || sim.cell(nx, ny) !== M.AIR)) continue;            // you can climb an open shaft, not dig a ceiling
        if (careful && ny >= WORLD.mantleRow && underMelt(nx, ny)) continue;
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
      // short of steel or copper with money to spare: the Bureau sells it back
      const wants = NEEDED.map((id) => CATALOGUE.find((c) => c.id === id)).find((it) => it.visible(state) && !it.owned(state));
      if (wants) for (const [bar, stock] of [['steel', 'steelStock'], ['copperBar', 'copperStock']]) {
        if ((wants.cost[bar] || 0) > state.stores[bar] && state.funding > (wants.cost.funding || 0) + 230 && buy(state, stock)) bought = true;
      }
      if (state.stores.coal + state.furnace.fuel === 0 && (state.stores.iron || state.stores.copper || state.stores.tungsten || state.stores.nickel) && buy(state, 'coalStock')) bought = true;
      if (state.tool >= 3) while (buy(state, 'relay')) bought = true;      // never go under the line without them
      if (!waiting) for (const id of NICE) if (buy(state, id)) { bought = true; mark(id); }
    }
  }
  const smelting = () => state.built.furnace && (state.furnace.job || ((state.stores.iron || state.stores.copper || state.stores.tungsten) && (state.furnace.fuel || state.stores.coal)));

  const done = () => (until === 'start' ? !!state.flags.started && rt.mode !== 'reveal' : state.built[until]);
  while (state.clock < maxSeconds && !done()) {
    let input = { dx: 0, dy: 0, hoist: false, charge: false, relay: false };
    if (rt.mode === 'camp') {
      shop();
      const next = NEEDED.map((id) => CATALOGUE.find((c) => c.id === id)).find((it) => it.visible(state) && !it.owned(state));
      const waitForPump = state.flags.hitWater && state.built.pump && !state.flags.drained;
      if ((next && smelting() && !canBuy(state, next)) || waitForPump) { /* stand by the furnace */ }
      else { forage = blocked && !!next && !waitForPump; blocked = false; low = -1; sim.descend(); }      // stopped and cannot buy the answer: go and find ore
    } else if (rt.mode === 'reveal') {
      mark({ line: 'anomaly', valve: 'valve', core: 'core', start: 'start' }[rt.revealKey]);
      if (rt.revealT > 14) sim.closeReport();
    } else if (rt.mode === 'playing' && !rt.move && !rt.falling) {
      const full = !state.built.lift && packCount(state) >= packCap(state);
      const hot = rt.cy >= WORLD.deepRow && !cooled(state, rt.cy);
      if (hot && rt.heat > 0.45 && state.relayStock > 0) input.relay = true;
      else if (hot && rt.heat > 0.6) input.hoist = true;                    // out of relays: go and get more
      else if (rt.cy < 0 && (packCount(state) > 0 || blocked)) input.hoist = true;
      else if (full || blocked) input.hoist = true;
      else if (forage && NEEDED.some((id) => canBuy(state, CATALOGUE.find((c) => c.id === id)))) input.hoist = true;      // the bucket line has sent up enough
      else {
        // on the way down it takes ore it can reach without climbing: going back up for ore it has passed
        // is how a bot ends up pacing the same two metres
        const ore = full ? null : stepToward((x, y) => isOre(sim.cell(x, y)), forage ? 200 : 5, true, forage);
        low = Math.max(low, rt.cy);
        const lower = (x, y) => y > low && sim.cell(x, y) !== M.AIR;
        // with no way down that keeps a wall between it and the melt, it takes its chances
        const down = forage ? null : stepToward(lower, 12) || stepToward((x, y) => y > low, 40) || stepToward(lower, 12, false);
        const go = ore || down;
        if (go) { input.dx = go.dx; input.dy = go.dy; }
        else if (!forage && rt.cy === WORLD.anomalyRow - 1 && !state.flags.anomaly) input.dy = 1;      // knock on whatever that is
        else if (!forage && rt.cy === WORLD.valveRow - 1 && !state.flags.valve) input.dy = 1;
        else if (!forage && rt.cy === WORLD.coreRow - 1 && (!state.flags.core || (state.built.core && !state.flags.started))) input.dy = 1;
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
    if (state.maxDepth > WORLD.deepRow) mark('through');
    if (state.flags.hitSill) mark('sill');
    if (state.maxDepth > WORLD.mantleRow) mark('mantle');
  }
  return {
    seed, done: done(), melts: state.stats.melts, at: [rt.cx, rt.cy, rt.mode, state.relayStock, +rt.heat.toFixed(2), blocked, forage], seconds: Math.round(state.clock), marks,
    depth: state.maxDepth, hoists: state.stats.hoists, incidents: state.stats.incidents, overheats: state.stats.overheats, relays: state.relays.length, blocks: state.stats.blocks,
    funding: state.funding, stores: { ...state.stores },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const until = process.argv.includes('--tap') ? 'tap' : process.argv.includes('--valve') ? 'valve' : 'start';
  const seeds = process.argv.slice(2).filter((a) => !a.startsWith('--')).map(Number);
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  for (const seed of seeds.length ? seeds : [1, 7, 42, 1234, 99991]) {
    const r = play(seed, { until });
    const marks = Object.entries(r.marks).map(([k, v]) => `${k} ${fmt(v)}`).join(' · ');
    console.log(`seed ${seed}: ${r.done ? 'done' : `STUCK at ${r.depth} m`} in ${fmt(r.seconds)} · hoists ${r.hoists} · incidents ${r.incidents} (heat ${r.overheats}, melt ${r.melts}) · relays ${r.relays}\n  ${marks}\n  left: §${r.funding} ${JSON.stringify(r.stores)}`);
  }
}
