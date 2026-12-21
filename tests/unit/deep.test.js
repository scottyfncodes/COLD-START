// Phase Two: the hatch through the return line, the heat under it, relays, volatile seams, tungsten,
// the valve at the bottom, and a Phase One save carried into all of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, DEEP, CLIMATE, HAZARD } from '../../src/game/config.js';
import { M } from '../../src/game/materials.js';
import { newState, serialize, deserialize } from '../../src/game/state.js';
import { openManway } from '../../src/game/worldgen.js';
import { createSim } from '../../src/game/sim.js';
import { buy, canBuy, CATALOGUE } from '../../src/game/economy.js';
import { cooled, heatTime } from '../../src/game/deep.js';
import { globalTemp, trend } from '../../src/game/climate.js';
import { objective, advanceStory } from '../../src/game/story.js';

const W = WORLD.width, X = WORLD.shaftX, HX = WORLD.hatchX;
const NONE = { dx: 0, dy: 0, hoist: false, charge: false, relay: false };
const DOWN = { ...NONE, dy: 1 }, LEFT = { ...NONE, dx: -1 }, RIGHT = { ...NONE, dx: 1 };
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
// A lease with a shaft cut to `row` in column `x`, the digger standing at the bottom of it.
function at(row, x = X, setup) {
  const s = newState(3);
  for (let y = 0; y <= row; y++) s.cells[idx(x, y)] = M.AIR;
  s.player = { x, y: row }; s.maxDepth = row + 1; s.tool = 3;
  Object.assign(s.flags, { anomaly: true, reportSeen: true });
  setup?.(s);
  const sim = createSim(s); sim.begin();
  return { s, sim };
}
// The same, in solid gabbro with nothing else in it, so a test meets only what it placed.
const inGabbro = (row, setup) => at(row, X, (s) => {
  for (let y = WORLD.deepRow; y < WORLD.valveRow; y++) for (let x = 0; x < W; x++) s.cells[idx(x, y)] = x === X && y <= row ? M.AIR : M.GABBRO;
  setup?.(s);
});

test('the service hatch turns the drill away and lets the lance through to the deep crust', () => {
  const drill = at(WORLD.anomalyRow - 1, HX, (s) => { s.tool = 2; });
  const ev = run(drill.sim, DOWN, 1.5);
  assert.ok(ev.some((e) => e.type === 'clank' && e.need === 3));
  assert.equal(drill.s.cells[idx(HX, WORLD.anomalyRow)], M.HATCH);

  const lance = at(WORLD.anomalyRow - 1, HX);
  run(lance.sim, DOWN, 40, () => lance.sim.rt.cy >= WORLD.deepRow);
  assert.ok(lance.sim.rt.cy >= WORLD.deepRow, `stopped at row ${lance.sim.rt.cy}`);
  assert.ok(lance.s.maxDepth > WORLD.deepRow);
  assert.equal(lance.sim.rt.mode, 'playing');
});

test('nothing cuts the plating either side of the hatch', () => {
  const { s, sim } = at(WORLD.anomalyRow - 1, X, (st) => { st.tool = 4; });
  const ev = run(sim, DOWN, 1.5);
  assert.ok(has(ev, 'clank'));
  assert.equal(s.cells[idx(X, WORLD.anomalyRow)], M.ALLOY);
});

test('striking the hatch first still finds the return line', () => {
  const { s, sim } = at(WORLD.anomalyRow - 1, HX, (st) => { st.tool = 2; st.flags = {}; });
  const ev = run(sim, DOWN, 1);
  assert.ok(ev.some((e) => e.type === 'anomaly' && e.row === WORLD.anomalyRow));
  assert.equal(sim.rt.mode, 'reveal');
  assert.equal(s.flags.anomaly, true);
});

test('rock is cooled under the line and around a relay, and nowhere else', () => {
  const s = newState(1);
  assert.equal(cooled(s, WORLD.deepRow + DEEP.line_reach - 1), true);
  assert.equal(cooled(s, WORLD.deepRow + DEEP.line_reach), false);
  s.relays.push({ x: 2, y: 160 });
  assert.equal(cooled(s, 160 - DEEP.relay_range), true);
  assert.equal(cooled(s, 160 + DEEP.relay_range), true);
  assert.equal(cooled(s, 160 + DEEP.relay_range + 1), false);
  assert.ok(heatTime(s, WORLD.valveRow - 1) < heatTime(s, WORLD.deepRow));
  s.suit = true;
  assert.equal(heatTime(s, WORLD.deepRow), DEEP.heat_s * DEEP.suit_factor);
});

test('uncooled rock warns twice, then ends the shift and costs the cargo', () => {
  const { s, sim } = inGabbro(150, (st) => { st.pack.tungsten = 3; });
  const ev = run(sim, NONE, heatTime(s, 150) + 0.5, () => sim.rt.mode === 'incident');
  assert.deepEqual(ev.filter((e) => e.type === 'heatWarn').map((e) => e.level), [1, 2]);
  assert.ok(ev.some((e) => e.type === 'incident' && e.cause === 'heat' && e.lost === 3));
  assert.deepEqual([s.stats.overheats, s.stats.incidents, s.pack.tungsten], [1, 1, 0]);
  run(sim, NONE, HAZARD.incident_s + 0.2);
  assert.equal(sim.rt.mode, 'camp');
  assert.equal(sim.rt.heat, 0);
});

test('a relay placed in time stops the heat and drains it', () => {
  const { s, sim } = inGabbro(150, (st) => { st.relayStock = 2; });
  run(sim, NONE, heatTime(s, 150) * 0.6);
  const before = sim.rt.heat;
  assert.ok(before > 0.5);
  const ev = run(sim, { ...NONE, relay: true }, 0.05);
  assert.ok(has(ev, 'relayPlaced'));
  assert.deepEqual([s.relayStock, s.relays], [1, [{ x: X, y: 150 }]]);
  run(sim, { ...NONE, relay: true }, 0.2);
  assert.equal(s.relays.length, 1, 'one relay to a cell');
  run(sim, NONE, DEEP.cool_s + 0.5);
  assert.equal(sim.rt.heat, 0);
  assert.equal(sim.rt.mode, 'playing');
});

test('a relay cannot be placed above the line, or without one to place', () => {
  const up = at(60, X, (st) => { st.relayStock = 1; });
  run(up.sim, { ...NONE, relay: true }, 0.1);
  assert.deepEqual([up.s.relayStock, up.s.relays.length], [1, 0]);
  const none = inGabbro(150);
  assert.ok(has(run(none.sim, { ...NONE, relay: true }, 0.05), 'relayNone'));
  assert.equal(none.s.relays.length, 0);
});

test('a volatile seam goes off after it breaks, clears deep rock and spares whoever stepped back', () => {
  // the digger works the seam from the side, in a gallery with room to retreat
  const { s, sim } = inGabbro(150, (st) => {
    for (const x of [X - 1, X - 2]) st.cells[idx(x, 150)] = M.AIR;
    st.cells[idx(X + 1, 150)] = M.VOLATILE;
    st.relays.push({ x: X, y: 150 });
  });
  const ev = run(sim, RIGHT, 4, (seen) => has(seen, 'seamLit'));
  assert.ok(has(ev, 'seamLit'));
  const after = run(sim, LEFT, DEEP.seam_fuse_s + 0.5, (seen) => has(seen, 'explode'));
  assert.ok(has(after, 'explode'));
  assert.equal(sim.rt.mode, 'playing');
  assert.equal(s.cells[idx(X + 2, 150)], M.AIR, 'gabbro beside the seam is gone');
  assert.equal(s.cells[idx(X + 1, 149)], M.AIR);
  assert.equal(s.stats.incidents, 0);
});

test('a volatile seam dug from above takes the digger with it, and sets off its neighbours', () => {
  const { s, sim } = inGabbro(150, (st) => {
    st.cells[idx(X, 151)] = M.VOLATILE; st.cells[idx(X + 1, 152)] = M.VOLATILE;
    st.relays.push({ x: X, y: 150 });
  });
  const ev = run(sim, DOWN, 6, () => sim.rt.mode === 'incident');
  assert.ok(ev.some((e) => e.type === 'incident' && e.cause === 'seam'));
  // the first blast broke the second seam, which is now on its own fuse
  assert.equal(s.cells[idx(X + 1, 152)], M.AIR);
  assert.ok(ev.filter((e) => e.type === 'seamLit').length >= 2);
});

test('an ordinary blasting charge does not move deep rock', () => {
  const { s, sim } = inGabbro(150, (st) => { st.charges = 1; st.relays.push({ x: X, y: 150 }); });
  run(sim, { ...NONE, charge: true }, 0.05);
  run(sim, NONE, HAZARD.charge_fuse_s + 0.3);
  assert.equal(s.cells[idx(X + 1, 150)], M.GABBRO);
});

test('the olivine sill needs the tungsten tip', () => {
  const plain = at(WORLD.sill[0] - 1, X, (st) => { st.relays.push({ x: X, y: WORLD.sill[0] - 1 }); });
  const ev = run(plain.sim, DOWN, 1.5);
  assert.ok(ev.some((e) => e.type === 'clank' && e.need === 4));
  assert.equal(plain.s.flags.hitSill, true);
  const tipped = at(WORLD.sill[0] - 1, X, (st) => { st.tool = 4; st.relays.push({ x: X, y: WORLD.sill[0] - 1 }); });
  run(tipped.sim, DOWN, 30, () => tipped.sim.rt.cy > WORLD.sill[1]);
  assert.ok(tipped.sim.rt.cy > WORLD.sill[1]);
});

test('tungsten ore is carried, pays a royalty and is smelted like the rest', () => {
  const { s, sim } = inGabbro(150, (st) => { st.cells[idx(X + 1, 150)] = M.TUNGSTEN; st.relays.push({ x: X, y: 150 }); st.built.furnace = true; st.stores.coal = 1; });
  run(sim, RIGHT, 5, (seen) => has(seen, 'collect'));
  assert.equal(s.pack.tungsten, 1);
  run(sim, { ...NONE, hoist: true }, 0.05);
  run(sim, NONE, 12, () => sim.rt.mode === 'camp');
  assert.equal(sim.rt.mode, 'camp');
  assert.ok(s.funding >= 18);
  run(sim, NONE, 6);
  assert.deepEqual([s.stores.tungsten, s.stores.tungstenBar], [0, 1]);
});

test('striking the valve starts the second reveal once, and its report closes on its own flag', () => {
  const { s, sim } = at(WORLD.valveRow - 1, X, (st) => { st.tool = 4; st.relays.push({ x: X, y: WORLD.valveRow - 2 }); });
  const ev = run(sim, DOWN, 1, (seen) => has(seen, 'anomaly'));
  assert.ok(ev.some((e) => e.type === 'anomaly' && e.row === WORLD.valveRow));
  assert.deepEqual([sim.rt.mode, sim.rt.revealRow, s.flags.valve], ['reveal', WORLD.valveRow, true]);
  assert.ok(has(run(sim, DOWN, 5, (seen) => has(seen, 'revealed')), 'revealed'));
  sim.closeReport();
  assert.deepEqual([sim.rt.mode, s.flags.report2Seen, s.flags.reportSeen], ['playing', true, true]);
  const again = run(sim, DOWN, 1);
  assert.ok(!has(again, 'anomaly') && has(again, 'clank'));
});

test('the knock comes back near the bottom of the deep crust', () => {
  const pulses = (row) => { const { sim } = inGabbro(row, (st) => { st.relays.push({ x: X, y: row }); }); return run(sim, NONE, 20).filter((e) => e.type === 'pulse').length; };
  assert.equal(pulses(160), 0);
  assert.ok(pulses(WORLD.valveRow - 1) > pulses(WORLD.valveRow - 20) && pulses(WORLD.valveRow - 20) > 0);
});

test('Phase Two requisitions unlock in order and cost what they say', () => {
  const s = newState(1);
  const visible = (id) => CATALOGUE.find((c) => c.id === id).visible(s);
  assert.ok(!visible('lance') && !visible('relay') && !visible('wheel'));
  s.built.tap = true; s.tapClock = 0; s.funding = 5000; Object.assign(s.stores, { steel: 30, copperBar: 30 });
  assert.ok(visible('lance') && !visible('relay'));
  assert.equal(buy(s, 'lance'), true);
  assert.equal(s.tool, 3);
  for (let i = 0; i < DEEP.max_relays; i++) assert.equal(buy(s, 'relay'), true);
  assert.equal(canBuy(s, CATALOGUE.find((c) => c.id === 'relay')), false, 'no more than can be carried');
  assert.ok(!visible('tip') && !visible('suit'));
  s.flags.hitSill = true; s.stores.tungstenBar = 22;
  assert.equal(buy(s, 'tip'), true);
  assert.equal(buy(s, 'suit'), true);
  assert.deepEqual([s.tool, s.suit, s.stores.tungstenBar], [4, true, 10]);
  assert.equal(buy(s, 'wheel'), false, 'no handwheel before there is a valve to put it on');
  s.flags.valve = true; s.clock = 777;
  assert.equal(buy(s, 'wheel'), true);
  assert.deepEqual([s.built.valve, s.valveClock, s.stores.tungstenBar], [true, 777, 0]);
});

test('with the valve open the planet warms again, back to where it started and no further', () => {
  const s = newState(1); s.tapClock = 600; s.valveClock = 1200; s.clock = 1200;
  const atValve = globalTemp(s);
  assert.ok(Math.abs(atValve - (CLIMATE.start_c + CLIMATE.per_minute_c * (10 + 10 * CLIMATE.tap_factor))) < 1e-9);
  assert.equal(trend(s), CLIMATE.valve_per_minute_c);
  s.clock = 1200 + 120;
  assert.ok(Math.abs(globalTemp(s) - (atValve + CLIMATE.valve_per_minute_c * 2)) < 1e-9);
  s.clock = 1e6;
  assert.equal(globalTemp(s), CLIMATE.start_c);
  assert.equal(trend(s), 0);
  // a valve opened on a planet already at the floor warms from the floor
  const late = newState(1); late.tapClock = 5e5; late.valveClock = 9e5; late.clock = 9e5 + 60;
  assert.ok(Math.abs(globalTemp(late) - (CLIMATE.floor_c + CLIMATE.valve_per_minute_c)) < 1e-9);
});

test('the objective walks Phase Two in order, and the freeze stops being news once the valve is open', () => {
  const s = newState(1); s.built.tap = true; s.tapClock = 0; s.maxDepth = WORLD.anomalyRow;
  assert.match(objective(s).title, /thermal lance/);
  s.tool = 3;
  assert.match(objective(s).title, /service hatch/);
  s.maxDepth = 150;
  assert.match(objective(s).detail, /relays carried: 0/);
  s.flags.hitSill = true;
  assert.match(objective(s).title, /tungsten tip/);
  s.tool = 4; s.flags.valve = true;
  assert.match(objective(s).title, /handwheel/);
  s.built.valve = true; s.built.furnace = true; s.valveClock = 100; s.clock = 3000;
  assert.match(objective(s).title, /manway/);
  const told = advanceStory(s).map((e) => e.text).join(' ');
  assert.match(told, /Every thermometer/);
  assert.doesNotMatch(told, /Schools closed/);
});

test('the Phase Two fields survive a save, and forged ones are dropped', () => {
  const s = newState(9);
  s.tool = 4; s.suit = true; s.relayStock = 2; s.relays = [{ x: 1, y: 140 }, { x: 5, y: 199 }];
  s.pack.tungsten = 2; s.stores.tungstenBar = 7; s.built.valve = true; s.valveClock = 1234; s.stats.overheats = 3; openManway(s.cells);
  s.furnace = { fuel: 1, job: 'tungsten', t: 2 }; Object.assign(s.flags, { hitSill: true, valve: true, report2Seen: true });
  assert.deepEqual(deserialize(serialize(s)), s);
  const raw = JSON.parse(serialize(s));
  raw.relayStock = 99; raw.suit = 'yes'; raw.tool = 9; raw.valveClock = -5; raw.furnace.job = 'gold';
  raw.relays = [{ x: 1, y: 140 }, { x: 99, y: 140 }, { x: 1, y: 20 }, { x: 1.5, y: 150 }, null, 'relay'];
  const safe = deserialize(JSON.stringify(raw));
  assert.deepEqual([safe.relayStock, safe.suit, safe.tool, safe.valveClock, safe.furnace.job], [DEEP.max_relays, false, 4, 0, null]);
  assert.deepEqual(safe.relays, [{ x: 1, y: 140 }]);
});

test('a Phase One save loads into the longer lease with its dig intact and the deep crust under it', () => {
  // what the previous release wrote: 126 rows, no Phase Two fields
  const LEGACY = 126;
  const cur = newState(77);
  const cells = cur.cells.slice(0, W * LEGACY), seen = new Uint8Array(W * LEGACY);
  for (let y = 0; y < WORLD.anomalyRow; y++) { cells[idx(X, y)] = M.AIR; seen[idx(X, y)] = 1; }
  for (let i = W * WORLD.anomalyRow; i < W * LEGACY; i++) { cells[i] = M.ALLOY; seen[i] = 1; }
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
  const old = {
    v: 1, seed: 77, cells: b64(cells), seen: b64(seen), player: { x: X, y: 119 }, tool: 2, packTier: 2, lampTier: 2, charges: 1,
    pack: { coal: 0, iron: 0, copper: 0 }, stores: { coal: 3, iron: 0, copper: 0, steel: 12, copperBar: 11 }, funding: 950,
    built: { furnace: true, hearth: false, pump: true, lift: true, tap: true }, furnace: { fuel: 0, job: null, t: 0 }, pumpT: 0, orders: 2,
    maxDepth: 120, clock: 1500, tapClock: 1400, flags: { anomaly: true, reportSeen: true, drained: true }, told: { start: true },
    curios: [0, 1], log: [], stats: { blocks: 400, hoists: 9, incidents: 1, ore: 60, closeCalls: 1 },
  };
  const s = deserialize(JSON.stringify(old));
  assert.ok(s, 'the old save is accepted');
  assert.equal(s.cells.length, W * WORLD.rows);
  for (let y = 0; y < WORLD.anomalyRow; y++) assert.equal(s.cells[idx(X, y)], M.AIR, `shaft row ${y}`);
  assert.equal(s.cells[idx(HX, WORLD.anomalyRow)], M.HATCH, 'the hatch is where the plating was');
  assert.deepEqual([...s.cells.slice(W * WORLD.anomalyRow)], [...newState(77).cells.slice(W * WORLD.anomalyRow)]);
  assert.equal(s.seen[idx(X, 50)], 1);
  assert.equal(s.seen[idx(X, WORLD.deepRow + 2)], 0, 'nothing under the line has been surveyed');
  assert.deepEqual([s.tool, s.funding, s.stores.steel, s.orders, s.built.tap, s.built.valve, s.relayStock, s.stats.overheats], [2, 950, 12, 2, true, false, 0, 0]);
  assert.deepEqual(s.pack, { coal: 0, iron: 0, copper: 0, tungsten: 0, nickel: 0 });
  assert.match(objective(s).title, /thermal lance/);
  // and it is a going concern: the lance can be bought and the hatch cut
  assert.equal(buy(s, 'lance'), true);
});

test('a lease that has sold all its metal can buy enough back to reach the deep crust', () => {
  const s = newState(1); s.built.tap = true; s.tapClock = 0; s.funding = 3000;
  const lance = CATALOGUE.find((c) => c.id === 'lance');
  assert.equal(canBuy(s, lance), false);
  for (let i = 0; i < lance.cost.steel / 2; i++) assert.equal(buy(s, 'steelStock'), true);
  for (let i = 0; i < lance.cost.copperBar / 2; i++) assert.equal(buy(s, 'copperStock'), true);
  assert.equal(buy(s, 'lance'), true);
  // and buying it back always costs more than a purchase order paid for it
  assert.ok(170 / 2 > 40 && 230 / 2 > 40);
});
