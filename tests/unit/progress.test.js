// Everything that keeps a lease worth playing past the next gate: near misses, the knock from
// below, purchase orders, the second hearth, and the service record that outlives a dig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, ECONOMY, HAZARD, PULSE } from '../../src/game/config.js';
import { M } from '../../src/game/materials.js';
import { newState, serialize, deserialize } from '../../src/game/state.js';
import { createSim } from '../../src/game/sim.js';
import { buy } from '../../src/game/economy.js';
import { currentOrder, fillOrder, canFill, ORDER_RATES } from '../../src/game/orders.js';
import { objective, CURIOS } from '../../src/game/story.js';
import { COMMENDATIONS, newCareer, fileLease, allowance, grade, earnedCount, serializeCareer, deserializeCareer, ALLOWANCE_PER_COMMENDATION } from '../../src/game/career.js';

const W = WORLD.width, X = WORLD.shaftX;
const NONE = { dx: 0, dy: 0, hoist: false, charge: false };
const RIGHT = { ...NONE, dx: 1 };
function run(sim, input, seconds, until) {
  const seen = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    seen.push(...sim.update(1 / 60, input));
    if (until && until(seen)) break;
  }
  return seen;
}
function shaftTo(row) {
  const s = newState(1);
  s.cells.fill(M.BASALT);
  for (let y = 0; y <= row; y++) s.cells[y * W + X] = M.AIR;
  s.player = { x: X, y: row };
  return s;
}

test('a boulder that lands in the next cell and misses pays hazard pay, once', () => {
  const s = newState(1); s.cells.fill(M.LIMESTONE); s.tool = 1;
  for (const y of [0, 1, 2]) s.cells[y * W + X] = M.AIR;
  s.cells[1 * W + X + 1] = M.BOULDER;
  s.player = { x: X, y: 2 };
  const sim = createSim(s); sim.begin();
  run(sim, RIGHT, 2, (seen) => seen.some((e) => e.type === 'break'));
  const before = s.funding;
  const ev = run(sim, NONE, 3, (seen) => seen.some((e) => e.type === 'boulderLand'));
  assert.equal(ev.filter((e) => e.type === 'closeCall').length, 1);
  assert.equal(s.stats.closeCalls, 1);
  assert.equal(s.funding, before + HAZARD.close_call_pay);
  assert.equal(sim.rt.mode, 'playing');
});

test('a boulder that lands far from the digger is not a near miss', () => {
  const s = newState(1); s.cells.fill(M.LIMESTONE);
  for (let y = 0; y <= 8; y++) s.cells[y * W + X] = M.AIR;
  s.cells[1 * W] = M.BOULDER; s.cells[2 * W] = M.AIR;
  s.player = { x: X, y: 8 };
  const sim = createSim(s); sim.begin();
  sim.rt.boulders.push({ x: 0, y: 1, t: 0.1, falling: false, vy: 0 });
  const ev = run(sim, NONE, 3, (seen) => seen.some((e) => e.type === 'boulderLand'));
  assert.ok(ev.some((e) => e.type === 'boulderLand'));
  assert.equal(s.stats.closeCalls, 0);
});

test('the return line knocks only when deep, and faster the closer the digger is', () => {
  const count = (row) => {
    const sim = createSim(shaftTo(row)); sim.begin();
    return run(sim, NONE, 30).filter((e) => e.type === 'pulse');
  };
  assert.equal(count(PULSE.fromRow - 10).length, 0);
  const far = count(PULSE.fromRow), near = count(WORLD.anomalyRow - 1);
  assert.ok(far.length >= 3, `far ${far.length}`);
  assert.ok(near.length > far.length * 3, `near ${near.length} far ${far.length}`);
  assert.equal(near.at(-1).near, 1);
});

test('purchase orders open with the furnace, pay on delivery and grow', () => {
  const s = newState(4);
  assert.equal(currentOrder(s), null);
  s.built.furnace = true;
  const first = currentOrder(s);
  assert.deepEqual([first.n, first.item, first.qty], [1, 'steel', 3]);     // copper is not asked for before the drill
  assert.equal(canFill(s), false);
  assert.equal(fillOrder(s), null);
  s.stores.steel = 5;
  const paid = fillOrder(s);
  assert.equal(paid.pay, 3 * ORDER_RATES.steel);
  assert.deepEqual([s.stores.steel, s.funding, s.orders], [2, paid.pay, 1]);
  const next = currentOrder(s);
  assert.ok(next.qty > first.qty && next.pay > first.pay);
});

test('with the drill the Bureau asks for copper as well as steel, and never more than the cap', () => {
  const s = newState(4); s.built.furnace = true; s.tool = 2;
  const asked = new Set();
  for (let i = 0; i < 40; i++) { const o = currentOrder(s); asked.add(o.item); assert.ok(o.qty <= 24); s.stores[o.item] = o.qty; assert.ok(fillOrder(s)); }
  assert.deepEqual([...asked].sort(), ['copperBar', 'steel']);
  assert.equal(s.stores.steel + s.stores.copperBar, 0);
});

test('once the core is running the objective is the open purchase order', () => {
  const s = newState(4); s.built.furnace = true; s.built.tap = true; s.tapClock = 600; s.stores.steel = 2;
  assert.match(objective(s).title, /thermal lance/);
  s.tool = 4; s.built.valve = true; s.valveClock = 900; s.built.core = true; s.flags.started = true; s.startClock = 1200;
  const o = objective(s);
  assert.match(o.title, /^Purchase order No\. 1$/);
  assert.match(o.detail, /Steel 2\/3 · pays §84/);
});

test('Furnace No. 2 halves the time an ingot takes', () => {
  const time = (hearth) => {
    const s = newState(1); s.built.furnace = true; s.built.hearth = hearth;
    Object.assign(s.stores, { iron: 1, coal: 1 });
    const sim = createSim(s); sim.begin();
    let t = 0;
    while (s.stores.steel < 1 && t < 20) { sim.update(1 / 60, NONE); t += 1 / 60; }
    return t;
  };
  const one = time(false), two = time(true);
  assert.ok(Math.abs(one - ECONOMY.smelt_s) < 0.1, `one hearth ${one}`);
  assert.ok(Math.abs(two - ECONOMY.smelt_s * ECONOMY.hearth_factor) < 0.1, `two hearths ${two}`);
  const s = newState(1); s.tool = 2; s.funding = 300; Object.assign(s.stores, { steel: 6, copperBar: 4 });
  assert.equal(buy(s, 'hearth'), true);
  assert.equal(s.built.hearth, true);
});

test('the new lease fields survive a save and are clamped on the way back in', () => {
  const s = newState(9); s.orders = 4; s.built.hearth = true; s.stats.closeCalls = 2; s.flags.filed = true;
  const back = deserialize(serialize(s));
  assert.deepEqual([back.orders, back.built.hearth, back.stats.closeCalls, back.flags.filed], [4, true, 2, true]);
  const raw = JSON.parse(serialize(s)); raw.orders = -5; raw.built.hearth = 'yes'; raw.stats.closeCalls = 'many';
  const safe = deserialize(JSON.stringify(raw));
  assert.deepEqual([safe.orders, safe.built.hearth, safe.stats.closeCalls], [0, false, 0]);
});

test('a lease earns nothing for the service record until the tap is running', () => {
  const career = newCareer(); const s = newState(1);
  assert.deepEqual(fileLease(career, s), []);
  assert.deepEqual([career.leases, earnedCount(career), allowance(career)], [0, 0, 0]);
  assert.equal(grade(career), 'Excavator, probationary');
});

test('a finished lease is counted once, and commendations accumulate across leases', () => {
  const career = newCareer();
  const slow = newState(1); slow.built.tap = true; slow.tapClock = 40 * 60; slow.stats.incidents = 2;
  assert.deepEqual(fileLease(career, slow).map((c) => c.id), ['phase1']);
  assert.deepEqual(fileLease(career, slow), []);
  assert.deepEqual([career.leases, career.best], [1, 2400]);
  slow.orders = 6;                                   // earned later on the same lease
  assert.deepEqual(fileLease(career, slow).map((c) => c.id), ['supplier']);
  assert.equal(career.leases, 1);

  const clean = newState(2); clean.built.tap = true; clean.tapClock = 15 * 60;
  clean.curios = CURIOS.map((_, i) => i); clean.stats.closeCalls = 3;
  assert.deepEqual(fileLease(career, clean).map((c) => c.id).sort(), ['hazard', 'prompt', 'property', 'safe', 'water']);
  assert.deepEqual([career.leases, career.best, earnedCount(career)], [2, 900, 7]);
  assert.equal(grade(career), 'Chief Excavator');
  // the valve is the same lease carried further: it adds commendations, not another lease
  clean.built.valve = true; clean.valveClock = 30 * 60;
  assert.deepEqual(fileLease(career, clean).map((c) => c.id).sort(), ['phase2', 'rare']);
  assert.deepEqual([career.leases, earnedCount(career)], [2, 9]);
  assert.equal(grade(career), 'Excavator Emeritus');
  // and so is the core
  clean.built.core = true; clean.flags.started = true; clean.startClock = 50 * 60;
  assert.deepEqual(fileLease(career, clean).map((c) => c.id).sort(), ['dry', 'phase3']);
  assert.equal(grade(career), 'Excavator of Record');
  // the two for how it was dug
  clean.stats.run = 40; clean.stats.plunge = 5;
  assert.deepEqual(fileLease(career, clean).map((c) => c.id).sort(), ['gravity', 'overtime']);
  assert.deepEqual([career.leases, earnedCount(career)], [2, COMMENDATIONS.length]);
  assert.equal(allowance(career), COMMENDATIONS.length * ALLOWANCE_PER_COMMENDATION);
  assert.equal(grade(career), 'Excavator of Record');
});

test('a service record read back from storage is validated', () => {
  const career = newCareer(); career.leases = 3; career.best = 1234; career.earned.phase1 = true;
  assert.deepEqual(deserializeCareer(serializeCareer(career)), career);
  assert.deepEqual(deserializeCareer('not json'), newCareer());
  assert.deepEqual(deserializeCareer('{"v":2,"leases":9}'), newCareer());
  const forged = deserializeCareer(JSON.stringify({ v: 1, leases: -4, best: 'fast', earned: { phase1: 'yes', safe: true, admin: true, __proto__: { x: 1 } } }));
  assert.deepEqual(forged, { leases: 0, best: null, earned: { safe: true } });
});
