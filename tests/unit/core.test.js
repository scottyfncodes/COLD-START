// Phase Three: the manway that opens with the valve, the mantle and its melt, nickel, the core at the
// bottom, the cold start, and a Phase Two save carried into all of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, MANTLE, CLIMATE, PULSE, START } from '../../src/game/config.js';
import { M, layerAt, hostOf } from '../../src/game/materials.js';
import { newState, serialize, deserialize } from '../../src/game/state.js';
import { generate, countOf, openManway, CURIO_ROWS } from '../../src/game/worldgen.js';
import { createSim } from '../../src/game/sim.js';
import { buy, canBuy, CATALOGUE } from '../../src/game/economy.js';
import { globalTemp, trend, stageName, spring01 } from '../../src/game/climate.js';
import { objective, advanceStory, refusal, CURIOS } from '../../src/game/story.js';

const W = WORLD.width, X = WORLD.shaftX, MX = WORLD.manX;
const NONE = { dx: 0, dy: 0, hoist: false, charge: false, relay: false };
const DOWN = { ...NONE, dy: 1 }, LEFT = { ...NONE, dx: -1 }, RIGHT = { ...NONE, dx: 1 };
const SEEDS = [1, 7, 42, 1234, 99991, 20261220];
const idx = (x, y) => y * W + x;
function run(sim, input, seconds, until) {
  const seen = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    seen.push(...sim.update(1 / 60, input));
    if (until && until(seen)) break;
  }
  return seen;
}
const has = (events, type) => events.some((e) => e.type === type);
// A lease at the end of Phase Two: tipped lance, valve found. The digger stands at the bottom of a
// shaft cut to `row` in column `x`.
function at(row, x = X, setup) {
  const s = newState(3);
  for (let y = 0; y <= row; y++) s.cells[idx(x, y)] = M.AIR;
  s.player = { x, y: row }; s.maxDepth = row + 1; s.tool = 4; s.suit = true;
  Object.assign(s.flags, { anomaly: true, reportSeen: true, valve: true, report2Seen: true });
  setup?.(s);
  const sim = createSim(s); sim.begin();
  return { s, sim };
}
// The same, in solid eclogite with nothing else in it and a relay keeping it workable.
const inMantle = (row, setup) => at(row, X, (s) => {
  s.built.valve = true; s.valveClock = 0;
  for (let y = WORLD.mantleRow; y < WORLD.coreRow; y++) for (let x = 0; x < W; x++) s.cells[idx(x, y)] = x === X && y <= row ? M.AIR : M.ECLOGITE;
  s.relays = [{ x: 0, y: row }];
  setup?.(s);
});

test('the mantle holds what the core costs, and its melt always leaves a way round', () => {
  const need = (key) => CATALOGUE.find((c) => c.id === 'core').cost[key];
  for (const seed of SEEDS) {
    const c = generate(seed);
    const [a, b] = [WORLD.mantleRow, WORLD.coreRow - 1];
    assert.equal(countOf(c, M.NICKEL, 0, a - 1), 0, 'no nickel above the mantle');
    assert.ok(countOf(c, M.NICKEL, a, b) >= need('nickelBar') * 1.5, `nickel, seed ${seed}: ${countOf(c, M.NICKEL, a, b)}`);
    assert.ok(countOf(c, M.TUNGSTEN, a, b) >= need('tungstenBar'), `mantle tungsten, seed ${seed}`);
    assert.ok(countOf(c, M.COPPER, a, b) >= 8, `mantle copper for relays, seed ${seed}`);
    assert.ok(countOf(c, M.MELT, a, b) >= 12, `melt, seed ${seed}`);
    assert.equal(countOf(c, M.MELT, 0, a + 3), 0, 'no melt where the digger lands');
    for (let y = a; y <= b; y++) {
      let melt = 0;
      for (let x = 0; x < W; x++) {
        if (c[idx(x, y)] !== M.MELT) continue;
        melt++;
        // sealed: melt with open air beside it would already have run
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          if (x + dx >= 0 && x + dx < W) assert.notEqual(c[idx(x + dx, y + dy)], M.AIR, `melt at ${x},${y} is open to the air, seed ${seed}`);
        }
      }
      assert.ok(melt <= MANTLE.melt_row_max, `row ${y} is ${melt} wide in melt, seed ${seed}`);
    }
  }
});

test('the crust above the valve is the same Earth it was before the mantle existed', () => {
  // a fingerprint of rows 0-229 for seed 42, taken before Phase Three was added
  const c = generate(42);
  let h = 0;
  for (let i = 0; i < WORLD.valveRow * W; i++) h = (Math.imul(h, 31) + c[i]) >>> 0;
  assert.equal(h, 3531978953);
  assert.equal(CURIO_ROWS.length, CURIOS.length);
  assert.equal(layerAt(WORLD.mantleRow).name, 'Mantle');
  assert.equal(hostOf(WORLD.coreRow), M.ALLOY);
});

test('the manway is shut until the valve is open, and then it is a way down', () => {
  // knocking on it before anything else still finds the supply line
  const first = at(WORLD.valveRow - 1, MX, (s) => { delete s.flags.valve; delete s.flags.report2Seen; });
  const ev = run(first.sim, DOWN, 1);
  assert.ok(ev.some((e) => e.type === 'anomaly' && e.key === 'valve'));
  assert.equal(first.s.flags.valve, true);

  const shut = at(WORLD.valveRow - 1, MX);
  assert.ok(run(shut.sim, DOWN, 1.5).some((e) => e.type === 'clank' && e.mat === M.MANWAY));
  assert.equal(shut.s.cells[idx(MX, WORLD.valveRow)], M.MANWAY);
  assert.match(refusal(M.MANWAY, 99, shut.s, WORLD.valveRow), /opens when the valve does/);

  // the handwheel releases it: the digger steps onto the opening and comes out on top of the mantle
  const { s, sim } = at(WORLD.valveRow - 1, MX - 1);
  Object.assign(s.stores, { tungstenBar: 10, steel: 12 }); s.funding = 1500;
  assert.equal(buy(s, 'wheel'), true);
  for (let y = WORLD.valveRow; y < WORLD.mantleRow; y++) assert.equal(s.cells[idx(MX, y)], M.AIR, `manway row ${y}`);
  assert.equal(s.cells[idx(MX - 1, WORLD.valveRow)], M.ALLOY, 'only the manway opens');
  assert.match(objective(s).title, /manway/);
  const before = s.funding;
  run(sim, RIGHT, 2, () => sim.rt.cx === MX);
  run(sim, NONE, 6, () => sim.rt.cy === WORLD.mantleRow - 1 && !sim.rt.falling);
  assert.deepEqual([sim.rt.cx, sim.rt.cy, sim.rt.mode], [MX, WORLD.mantleRow - 1, 'playing']);
  assert.ok(s.funding > before, 'the supply line is paid by the metre like anything else');
  assert.match(objective(s).title, /Keep digging/);
});

test('melt sealed in rock stays where it is', () => {
  const { s, sim } = inMantle(250, (st) => { st.cells[idx(X + 2, 250)] = M.MELT; st.cells[idx(X + 2, 251)] = M.MELT; });
  const ev = run(sim, NONE, 6);
  assert.equal(has(ev, 'meltFlow'), false);
  assert.deepEqual([s.cells[idx(X + 2, 250)], s.cells[idx(X + 2, 251)]], [M.MELT, M.MELT]);
});

test('melt runs down into whatever is opened under it, and lands on whoever opened it', () => {
  // a pocket one column over and one row up: dig down beside it and the room made is the room it takes
  const { s, sim } = inMantle(250, (st) => { st.cells[idx(X + 1, 250)] = M.MELT; st.cells[idx(X + 1, 249)] = M.MELT; });
  const ev = run(sim, DOWN, 12, (seen) => has(seen, 'incident'));
  assert.ok(ev.some((e) => e.type === 'meltFlow' && e.wake), 'the flow is announced when it starts');
  assert.ok(ev.some((e) => e.type === 'incident' && e.cause === 'melt'));
  assert.deepEqual([s.stats.melts, s.stats.incidents, sim.rt.mode], [1, 1, 'incident']);
  assert.match(advanceStory(s).map((e) => e.text).join(' '), /never under it/);
});

test('a direction still held from the dig does not walk the digger under melt it has just let down', () => {
  // two metres along from the shaft: a metre of set crust with liquid sitting on top of it, sealed in rock
  const { s, sim } = inMantle(250, (st) => { st.cells[idx(X + 2, 250)] = M.BASALT; st.cells[idx(X + 2, 249)] = M.MELT; });
  // a thumb that never lifts: the rock goes, the crust goes, the melt comes down into the gap, and the digger is not in it
  const ev = run(sim, RIGHT, 8, (seen) => seen.some((e) => e.type === 'clank' && e.mat === M.MELT));
  assert.ok(ev.some((e) => e.type === 'break' && e.x === X + 2 && e.y === 250));
  assert.ok(ev.some((e) => e.type === 'meltFlow' && e.wake));
  assert.equal(has(ev, 'incident'), false);
  assert.deepEqual([sim.rt.cx, sim.rt.mode, s.stats.melts, s.cells[idx(X + 2, 250)]], [X + 1, 'playing', 0, M.MELT]);
  // left to stand in the open it sets, and the same thumb then digs through what is only rock
  run(sim, RIGHT, MANTLE.melt_set_s + 3, () => sim.rt.cx === X + 2);
  assert.deepEqual([sim.rt.cx, sim.rt.mode, s.stats.melts], [X + 2, 'playing', 0]);
});

test('letting go and pressing again is a decision, and the digger acts on it', () => {
  const { sim } = inMantle(250, (st) => { st.cells[idx(X + 2, 250)] = M.BASALT; st.cells[idx(X + 2, 249)] = M.MELT; });
  run(sim, RIGHT, 8, (seen) => seen.some((e) => e.type === 'break' && e.x === X + 2));
  assert.deepEqual(sim.rt.holdOff, { dx: 1, dy: 0 });
  run(sim, NONE, 0.25);
  assert.equal(sim.rt.holdOff, null);
  // rock with nothing on top of it is walked into as it always was
  const plain = inMantle(250, (st) => { st.cells[idx(X + 2, 250)] = M.BASALT; });
  run(plain.sim, RIGHT, 8, () => plain.sim.rt.cx === X + 2);
  assert.equal(plain.sim.rt.cx, X + 2);
});

test('a wall left standing keeps the melt where it is', () => {
  // the same pocket two columns over: one metre of rock between it and the shaft
  const { s, sim } = inMantle(250, (st) => { st.cells[idx(X + 2, 250)] = M.MELT; st.cells[idx(X + 2, 249)] = M.MELT; });
  const ev = run(sim, DOWN, 6, () => sim.rt.cy >= 254);
  assert.equal(has(ev, 'incident'), false);
  assert.ok(sim.rt.cy >= 254);
  assert.equal(s.cells[idx(X + 2, 250)], M.MELT);
});

test('melt cannot be dug, and sets to basalt once it has stopped in the open', () => {
  const { s, sim } = inMantle(250, (st) => { st.cells[idx(X, 251)] = M.MELT; st.cells[idx(X, 252)] = M.MELT; });
  // standing on the pocket with its roof off: the tool will not take it
  const ev = run(sim, DOWN, 1);
  assert.ok(ev.some((e) => e.type === 'clank' && e.mat === M.MELT));
  assert.match(refusal(M.MELT, 99, s, 251), /never under/);
  assert.equal(sim.rt.mode, 'playing', 'a skinned-over pocket holds a digger');
  // but open to the air it sets, a metre at a time, and basalt can be dug
  const set = run(sim, NONE, MANTLE.melt_set_s + 0.5);
  assert.ok(set.some((e) => e.type === 'meltSet' && e.y === 251));
  assert.deepEqual([s.cells[idx(X, 251)], s.cells[idx(X, 252)]], [M.BASALT, M.MELT], 'the cell under the skin is still sealed');
  run(sim, DOWN, 8, () => sim.rt.cy === 251);
  assert.equal(sim.rt.cy, 251);
});

test('melt slides off a ledge like wet sand and comes to rest in a heap', () => {
  // a 2 m column of melt standing beside an open pit two metres deep
  const { s, sim } = inMantle(250, (st) => {
    for (const y of [249, 250]) st.cells[idx(X + 2, y)] = M.MELT;
    for (const y of [249, 250, 251, 252]) st.cells[idx(X + 3, y)] = M.AIR;
    st.player = { x: X, y: 250 };
  });
  run(sim, NONE, 3);
  assert.equal(s.cells[idx(X + 2, 249)], M.AIR, 'the top of the column went over the edge');
  assert.equal(countOf(s.cells, M.MELT, 249, 252) + countOf(s.cells, M.BASALT, 249, 252), 2, 'no melt is made or lost');
  assert.notEqual(s.cells[idx(X + 3, 252)], M.AIR, 'and fetched up at the bottom of the pit');
  run(sim, NONE, MANTLE.melt_set_s + 1);
  assert.equal(s.cells[idx(X + 3, 251)], M.BASALT, 'then set, from the top of the heap');
});

test('a boulder resting on melt comes down when the melt runs out from under it', () => {
  const { s, sim } = inMantle(250, (st) => {
    st.cells[idx(X + 2, 249)] = M.BOULDER; st.cells[idx(X + 2, 250)] = M.MELT;
    for (const y of [250, 251, 252]) st.cells[idx(X + 3, y)] = M.AIR;
  });
  const ev = run(sim, NONE, 4);
  assert.ok(has(ev, 'boulderDrop'));
  assert.equal(s.cells[idx(X + 2, 249)], M.AIR);
});

test('melt far from the digger is left alone until they come back', () => {
  const { s, sim } = inMantle(245, (st) => {
    st.cells[idx(X + 2, 245 + MANTLE.melt_window + 3)] = M.MELT;
    st.cells[idx(X + 2, 245 + MANTLE.melt_window + 4)] = M.AIR;
  });
  run(sim, NONE, 2);
  assert.equal(s.cells[idx(X + 2, 245 + MANTLE.melt_window + 3)], M.MELT);
});

test('the core is found, replaced and started cold, in that order', () => {
  const { s, sim } = inMantle(WORLD.coreRow - 1, (st) => { st.clock = 2000; st.valveClock = 1900; });
  assert.ok(globalTemp(s) < CLIMATE.start_c);
  // first strike: it is found, and it is spent
  const found = run(sim, DOWN, 1);
  assert.ok(found.some((e) => e.type === 'anomaly' && e.key === 'core' && e.row === WORLD.coreRow));
  assert.deepEqual([sim.rt.mode, sim.rt.revealKey, s.flags.core, !!s.flags.started], ['reveal', 'core', true, false]);
  assert.match(objective(s).title, /replacement core/);
  sim.closeReport();
  assert.deepEqual([sim.rt.mode, s.flags.report3Seen], ['playing', true]);
  // hitting it again does nothing until there is a new one in it
  assert.ok(has(run(sim, DOWN, 1), 'clank'));
  assert.equal(sim.rt.mode, 'playing');
  assert.match(refusal(M.ALLOY, 99, s, WORLD.coreRow), /Spent/);

  const core = CATALOGUE.find((c) => c.id === 'core');
  assert.equal(canBuy(s, core), false);
  Object.assign(s.stores, { nickelBar: 12, steel: 14, tungstenBar: 4 }); s.funding = 3000;
  assert.equal(buy(s, 'core'), true);
  assert.deepEqual([s.stores.nickelBar, s.funding, s.built.core], [0, 0, true]);
  assert.match(objective(s).title, /Start the core/);

  // one strike, from cold
  const at0 = s.clock, cold = globalTemp(s);
  const started = run(sim, DOWN, 1);
  assert.ok(started.some((e) => e.type === 'anomaly' && e.key === 'start'));
  assert.deepEqual([sim.rt.mode, sim.rt.revealKey, s.flags.started], ['reveal', 'start', true]);
  assert.ok(Math.abs(s.startClock - at0) < 0.5);
  sim.closeReport();
  assert.deepEqual([sim.rt.mode, s.flags.report4Seen], ['playing', true]);
  assert.match(objective(s).title, /core is running/);
  assert.match(refusal(M.ALLOY, 99, s, WORLD.coreRow), /Running/);
  // and it cannot be started twice
  assert.equal(has(run(sim, DOWN, 1), 'anomaly'), false);

  // the planet warms properly now, past where it started, and settles
  s.clock = s.startClock + CLIMATE.start_delay_s;
  assert.ok(Math.abs(globalTemp(s) - cold) < 0.01, 'the surface has not felt it yet');
  assert.ok(trend(s) > 0);
  s.clock += CLIMATE.start_rise_s / 2;
  assert.ok(Math.abs(globalTemp(s) - (cold + CLIMATE.target_c) / 2) < 0.01, 'half way up, half way through');
  s.clock += 3600;
  assert.deepEqual([globalTemp(s), trend(s), stageName(globalTemp(s)), spring01(globalTemp(s))], [CLIMATE.target_c, 0, 'Mild', 1]);
  const told = advanceStory(s).map((e) => e.text).join(' ');
  assert.match(told, /not stopping at chilly/);
  assert.match(told, /clocked out/);
});

test('the old core can be heard failing to turn over, until the new one runs', () => {
  const quiet = inMantle(PULSE.coreFromRow - 4);
  assert.equal(has(run(quiet.sim, NONE, PULSE.far_s + 1), 'pulse'), false);
  const near = inMantle(WORLD.coreRow - 2);
  const ev = run(near.sim, NONE, 5);
  assert.ok(ev.some((e) => e.type === 'pulse' && e.core && e.near > 0.9));
  const done = inMantle(WORLD.coreRow - 2, (s) => { s.flags.started = true; s.startClock = 0; });
  assert.equal(has(run(done.sim, NONE, 5), 'pulse'), false);
});

test('the Phase Three fields survive a save, and forged ones are dropped', () => {
  const s = newState(9);
  s.tool = 4; s.built.valve = true; s.valveClock = 1000; openManway(s.cells);
  s.built.core = true; s.startClock = 2222; s.pack.nickel = 2; s.stores.nickel = 3; s.stores.nickelBar = 7; s.stats.melts = 2;
  s.furnace = { fuel: 1, job: 'nickel', t: 2 }; s.curios = [7, 8];
  Object.assign(s.flags, { valve: true, report2Seen: true, core: true, report3Seen: true, started: true, report4Seen: true });
  s.relays = [{ x: 2, y: 260 }];
  assert.deepEqual(deserialize(serialize(s)), s);
  const raw = JSON.parse(serialize(s));
  raw.startClock = -9; raw.stores.nickelBar = 1e12; raw.stats.melts = 'lots'; raw.flags.started = 'yes'; raw.built.core = 1;
  const safe = deserialize(JSON.stringify(raw));
  assert.deepEqual([safe.startClock, safe.stores.nickelBar, safe.stats.melts, !!safe.flags.started, safe.built.core], [0, 99999, 0, false, false]);
});

test('a Phase Two save loads with its dig intact, the manway open and the mantle under it', () => {
  // what the previous release wrote: 236 rows ending in solid plating, the valve already open
  const LEGACY = 236;
  const cur = newState(77);
  const cells = cur.cells.slice(0, W * LEGACY), seen = new Uint8Array(W * LEGACY);
  for (let y = 0; y < WORLD.valveRow; y++) { cells[idx(X, y)] = M.AIR; seen[idx(X, y)] = 1; }
  for (let i = W * WORLD.valveRow; i < W * LEGACY; i++) { cells[i] = M.ALLOY; seen[i] = 1; }
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
  const old = {
    v: 1, seed: 77, cells: b64(cells), seen: b64(seen), player: { x: X, y: 229 }, tool: 4, packTier: 2, lampTier: 2, charges: 0,
    relayStock: 1, relays: [{ x: 3, y: 222 }], suit: true,
    pack: { coal: 0, iron: 0, copper: 0, tungsten: 0 }, stores: { coal: 3, iron: 0, copper: 0, tungsten: 1, steel: 4, copperBar: 6, tungstenBar: 2 }, funding: 700,
    built: { furnace: true, hearth: true, pump: true, lift: true, tap: true, valve: true }, furnace: { fuel: 0, job: null, t: 0 }, pumpT: 0, orders: 5,
    maxDepth: 230, clock: 3000, tapClock: 1400, valveClock: 2800, flags: { anomaly: true, reportSeen: true, drained: true, valve: true, report2Seen: true },
    told: { start: true, wheel: true }, curios: [0, 1, 5], log: [], stats: { blocks: 900, hoists: 20, incidents: 3, ore: 150, closeCalls: 1, overheats: 1 },
  };
  const s = deserialize(JSON.stringify(old));
  assert.ok(s, 'the old save is accepted');
  assert.equal(s.cells.length, W * WORLD.rows);
  for (let y = 0; y < WORLD.valveRow; y++) assert.equal(s.cells[idx(X, y)], M.AIR, `shaft row ${y}`);
  for (let y = WORLD.valveRow; y < WORLD.mantleRow; y++) assert.equal(s.cells[idx(MX, y)], M.AIR, `manway row ${y}`);
  assert.deepEqual([...s.cells.slice(W * WORLD.mantleRow)], [...newState(77).cells.slice(W * WORLD.mantleRow)], 'the mantle is the one the seed makes');
  assert.equal(s.seen[idx(X, WORLD.mantleRow + 2)], 0, 'nothing under the supply line has been surveyed');
  assert.deepEqual([s.stores.nickel, s.stores.nickelBar, s.pack.nickel, s.stats.melts, s.built.core, s.startClock], [0, 0, 0, 0, false, null]);
  assert.match(objective(s).title, /manway/);
  // and it is a going concern: the digger can walk to the manway and go down it
  const sim = createSim(s); sim.begin();
  for (let t = 0; t < 8 && sim.rt.cy < WORLD.mantleRow - 1; t += 1 / 60) sim.update(1 / 60, sim.rt.cx < MX ? RIGHT : NONE);
  assert.equal(sim.rt.cy, WORLD.mantleRow - 1);
  assert.match(advanceStory(s).map((e) => e.text).join(' '), /Phase Three is the core/);
});

test('the objective walks Phase Three in order', () => {
  const s = newState(1); s.built.furnace = true; s.built.tap = true; s.tapClock = 0; s.tool = 4;
  s.flags.valve = true; s.built.valve = true; s.valveClock = 10; s.maxDepth = WORLD.valveRow;
  assert.match(objective(s).title, /manway/);
  s.maxDepth = 260; s.relayStock = 2;
  assert.match(objective(s).detail, /Melt runs downhill.*Relays carried: 2/);
  s.flags.core = true;
  assert.match(objective(s).detail, /nickel 0\/12/i);
  s.built.core = true;
  assert.match(objective(s).detail, /strike once/);
  s.flags.started = true; s.startClock = 20;
  assert.match(objective(s).title, /Purchase order/);
  assert.match(objective(s).detail, /core is running/);
});

test('the ending keeps its order: two turns, the catch, the cut, the thaw, then the report', () => {
  const [first, second] = START.turns_s;
  assert.ok(0 < first && first + 0.5 <= second && second + 0.5 <= START.catch_s, 'each attempt is over before the next');
  assert.ok(START.catch_s + 2 <= START.cut_s, 'the wheel is seen running before the cut');
  // the camp has finished thawing before the report covers it
  assert.ok(CLIMATE.start_delay_s >= START.cut_s, 'the thaw is seen from the surface, not missed underground');
  assert.ok(CLIMATE.start_delay_s + CLIMATE.start_rise_s <= START.report_s - 1);
});
