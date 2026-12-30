import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, FEEL, ECONOMY, HAZARD, PACK_SIZES, FLOW, PLUNGE } from '../../src/game/config.js';
import { M } from '../../src/game/materials.js';
import { smeltTime, newState, packCount } from '../../src/game/state.js';
import { createSim } from '../../src/game/sim.js';

const W = WORLD.width;
const NONE = { dx: 0, dy: 0, hoist: false, charge: false };
const DOWN = { ...NONE, dy: 1 }, RIGHT = { ...NONE, dx: 1 }, UP = { ...NONE, dy: -1 };

// A lease of plain soil with a rock floor far below: tests place what they need.
function blank(fill = M.SOIL) {
  const s = newState(1);
  s.cells.fill(fill);
  return s;
}
function run(sim, input, seconds, until) {
  const seen = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    seen.push(...sim.update(1 / 60, input));
    if (until && until(seen)) break;
  }
  return seen;
}
const types = (events) => events.map((e) => e.type);

test('holding down digs soil, drops into the hole and pays per metre', () => {
  const s = blank(); const sim = createSim(s); sim.begin();
  const ev = run(sim, DOWN, 3);
  assert.ok(types(ev).includes('hit') && types(ev).includes('break'));
  assert.ok(sim.rt.cy >= 2, `dug to row ${sim.rt.cy}`);
  assert.equal(s.maxDepth, sim.rt.cy + 1);
  assert.equal(s.funding, s.maxDepth * 10);
  assert.equal(s.cells[WORLD.shaftX], M.AIR);
});

test('the first strike lands within the input buffer of pressing', () => {
  const s = blank(); const sim = createSim(s); sim.begin();
  let t = 0, hit = false;
  while (t < 1 && !hit) { hit = sim.update(1 / 60, DOWN).some((e) => e.type === 'hit'); t += 1 / 60; }
  assert.ok(hit && t <= FEEL.shovel_swing_s + 0.02, `first hit at ${t.toFixed(3)} s`);
});

test('the shovel bounces off rock and says what is needed', () => {
  const s = blank(); s.cells.fill(M.LIMESTONE, 0, W); const sim = createSim(s); sim.begin();
  const ev = run(sim, DOWN, 1);
  assert.ok(ev.some((e) => e.type === 'clank' && e.need === 1));
  assert.equal(s.cells[WORLD.shaftX], M.LIMESTONE);
  assert.equal(s.flags.hitRock, true);
  s.tool = 1;
  assert.ok(types(run(sim, DOWN, 2)).includes('break'));
});

test('granite needs the drill', () => {
  const s = blank(); s.cells.fill(M.GRANITE, 0, W); s.tool = 1; const sim = createSim(s); sim.begin();
  run(sim, DOWN, 1.5);
  assert.equal(s.flags.hitGranite, true); assert.equal(s.cells[WORLD.shaftX], M.GRANITE);
  s.tool = 2;
  run(sim, DOWN, 2);
  assert.equal(s.cells[WORLD.shaftX], M.AIR);
});

test('ore goes in the pack until it is full, then stays in the wall', () => {
  const s = blank(M.COAL); const sim = createSim(s); sim.begin();
  const ev = run(sim, DOWN, 30, (seen) => seen.some((e) => e.type === 'packRefuse'));
  assert.equal(packCount(s), PACK_SIZES[0]);
  assert.ok(types(ev).includes('packFull'));
  assert.equal(s.cells[(sim.rt.cy + 1) * W + WORLD.shaftX], M.COAL, 'the next seam is still there');
});

test('the hoist returns to the surface, banks the cargo and sets you back down', () => {
  const s = blank(M.COAL); const sim = createSim(s); sim.begin();
  run(sim, DOWN, 4);
  const carried = packCount(s), at = sim.rt.cy;
  assert.ok(carried > 0 && at > 0);
  sim.update(1 / 60, { ...NONE, hoist: true });
  const ev = run(sim, NONE, 5, () => sim.rt.mode === 'camp');
  assert.equal(sim.rt.mode, 'camp');
  assert.equal(s.stores.coal, carried); assert.equal(packCount(s), 0);
  assert.ok(ev.some((e) => e.type === 'unload' && e.total === carried));
  assert.equal(s.flags.firstHoist, true);
  sim.descend();
  run(sim, NONE, 5, () => sim.rt.mode === 'playing');
  assert.equal(sim.rt.cy, at);
});

test('you fall through open space and land on the first solid block', () => {
  const s = blank();
  for (let y = 0; y < 6; y++) s.cells[y * W + WORLD.shaftX] = M.AIR;
  const sim = createSim(s); sim.begin();
  const ev = run(sim, NONE, 3);
  assert.equal(sim.rt.cy, 5);
  assert.ok(ev.some((e) => e.type === 'land'));
  run(sim, UP, 1);
  assert.ok(sim.rt.cy < 5, 'holding up climbs the open shaft');
});

test('an undermined boulder warns, then falls, and crushes whoever stayed under it', () => {
  const s = blank(M.LIMESTONE); s.tool = 1;
  const x = WORLD.shaftX;
  s.cells[0 * W + x] = M.AIR; s.cells[1 * W + x + 1] = M.BOULDER;
  s.player = { x, y: 0 };
  const sim = createSim(s); sim.begin();
  // dig under the boulder from the side: at (x+1, 2) via (x, 1)->(x, 2)
  run(sim, DOWN, 6, () => sim.rt.cy === 2 && !sim.rt.move && !sim.rt.falling);
  const ev = run(sim, RIGHT, 6, (seen) => seen.some((e) => e.type === 'boulderWarn'));
  assert.ok(types(ev).includes('boulderWarn'));
  // walk in under it and stand there
  run(sim, RIGHT, 0.5, () => sim.rt.cx === x + 1 && !sim.rt.move);
  const after = run(sim, NONE, HAZARD.boulder_warn_s + 1.5, () => sim.rt.mode === 'incident');
  assert.equal(sim.rt.mode, 'incident');
  assert.ok(after.some((e) => e.type === 'incident' && e.cause === 'boulder'));
  run(sim, NONE, HAZARD.incident_s + 0.2);
  assert.equal(sim.rt.mode, 'camp');
  assert.equal(s.stats.incidents, 1);
});

test('a boulder dropped into an empty gap lands and becomes rock again', () => {
  const s = blank(M.LIMESTONE); s.tool = 1;
  const x = WORLD.shaftX;
  s.cells[0 * W + x] = M.AIR; s.cells[1 * W + x] = M.AIR; s.cells[2 * W + x] = M.AIR;
  s.cells[1 * W + x + 1] = M.BOULDER; s.cells[2 * W + x + 1] = M.LIMESTONE; s.cells[3 * W + x + 1] = M.LIMESTONE;
  s.player = { x, y: 2 };
  const sim = createSim(s); sim.begin();
  const ev = run(sim, RIGHT, 2, (seen) => seen.some((e) => e.type === 'break'));
  assert.ok(types(ev).includes('boulderWarn'));
  const rest = run(sim, NONE, 3, (seen) => seen.some((e) => e.type === 'boulderLand'));
  assert.ok(types(rest).includes('boulderLand'));
  assert.equal(s.cells[2 * W + x + 1], M.BOULDER);
  assert.equal(s.cells[1 * W + x + 1], M.AIR);
  assert.equal(sim.rt.mode, 'playing');
});

test('a charge clears a 3 m square of rock but not granite, and punishes standing on it', () => {
  const s = blank(M.LIMESTONE); s.tool = 1; s.charges = 2;
  const x = WORLD.shaftX;
  for (let y = 0; y <= 5; y++) s.cells[y * W + x] = M.AIR;
  s.cells[6 * W + x] = M.GRANITE;
  s.player = { x, y: 5 };
  const sim = createSim(s); sim.begin();
  sim.update(1 / 60, { ...NONE, charge: true });
  assert.equal(s.charges, 1);
  run(sim, UP, 1.0);                      // climb away
  const ev = run(sim, UP, 1.0);
  assert.ok(types(ev).includes('explode'));
  assert.equal(s.cells[5 * W + x - 1], M.AIR); assert.equal(s.cells[4 * W + x + 1], M.AIR);
  assert.equal(s.cells[6 * W + x], M.GRANITE);
  assert.equal(sim.rt.mode, 'playing');
  run(sim, NONE, 1.5);                    // let go: drop back down the shaft
  assert.equal(sim.rt.cy, 5);
  sim.update(1 / 60, { ...NONE, charge: true });
  run(sim, NONE, HAZARD.charge_fuse_s + 0.1);
  assert.equal(sim.rt.mode, 'incident');
});

test('the furnace smelts unattended while it has coal', () => {
  const s = blank(); s.built.furnace = true; s.stores.iron = 4; s.stores.copper = 1; s.stores.coal = 2;
  const sim = createSim(s); sim.begin();
  run(sim, NONE, ECONOMY.smelt_s * 5 + 1);
  assert.equal(s.stores.steel, 4); assert.equal(s.stores.copperBar, 1);
  assert.equal(s.stores.coal, 0); assert.equal(s.furnace.fuel, 1);
  s.stores.iron = 3;
  run(sim, NONE, ECONOMY.smelt_s * 4);
  assert.equal(s.stores.steel, 5, 'one more on the last of the fuel, then it stalls');
  assert.equal(s.stores.iron, 2);
});

test('a furnace with a backlog burns hotter, and a few pieces take as long as they always did', () => {
  const s = blank(); s.built.furnace = true;
  s.stores.iron = ECONOMY.draw_from; assert.equal(smeltTime(s), ECONOMY.smelt_s);
  s.stores.copper = ECONOMY.draw_ore; assert.equal(smeltTime(s), ECONOMY.smelt_s / 2);
  s.stores.copper = 500; assert.equal(smeltTime(s), ECONOMY.smelt_s / (1 + ECONOMY.draw_max), 'and there is a limit');
});

test('water blocks the digger until the pump has drained it', () => {
  const s = blank(M.SHALE); s.tool = 2;
  const top = WORLD.aquifer[0], x = WORLD.shaftX;
  for (let y = top; y <= WORLD.aquifer[1]; y++) s.cells.fill(M.WATER, y * W, (y + 1) * W);
  s.cells[(top - 1) * W + x] = M.AIR;
  s.player = { x, y: top - 1 };
  const sim = createSim(s); sim.begin();
  const ev = run(sim, DOWN, 1);
  assert.ok(types(ev).includes('water')); assert.equal(sim.rt.cy, top - 1); assert.equal(s.flags.hitWater, true);
  s.built.pump = true;
  const drain = run(sim, NONE, ECONOMY.pump_row_s * 6);
  assert.ok(types(drain).includes('drained'));
  assert.equal(s.cells[top * W], M.AIR);
  run(sim, NONE, 2);
  assert.equal(sim.rt.cy, WORLD.aquifer[1], 'with the water gone the digger drops to the aquifer floor');
});

test('the bucket line sends ore up without the pack', () => {
  const s = blank(M.IRON); s.tool = 1; s.built.lift = true;
  const sim = createSim(s); sim.begin();
  const ev = run(sim, DOWN, 12);
  assert.equal(packCount(s), 0);
  assert.ok(s.stores.iron > PACK_SIZES[0], `delivered ${s.stores.iron}`);
  assert.ok(types(ev).includes('delivered') && !types(ev).includes('packFull'));
});

test('striking the alloy at the bottom starts the reveal once', () => {
  const s = blank(M.BASALT); s.tool = 2;
  const y = WORLD.anomalyRow, x = WORLD.shaftX;
  s.cells.fill(M.ALLOY, y * W);
  s.cells[(y - 1) * W + x] = M.AIR; s.player = { x, y: y - 1 };
  const sim = createSim(s); sim.begin();
  const ev = run(sim, DOWN, 1);
  assert.equal(ev.filter((e) => e.type === 'anomaly').length, 1);
  assert.equal(sim.rt.mode, 'reveal'); assert.equal(s.flags.anomaly, true);
  const done = run(sim, DOWN, 6);
  assert.ok(types(done).includes('revealed'));
  sim.closeReport();
  assert.equal(sim.rt.mode, 'playing');
});

test('hanging in an open shaft, the digger can still work the wall beside them', () => {
  const s = blank(); const x = WORLD.shaftX;
  for (let y = 0; y < 6; y++) s.cells[y * W + x] = M.AIR;
  s.player = { x, y: 2 };
  const sim = createSim(s); sim.begin();
  run(sim, RIGHT, 1.2, (ev) => types(ev).includes('break'));
  assert.equal(s.cells[2 * W + x + 1], M.AIR, 'dug sideways from the rope');
  run(sim, RIGHT, 0.25);
  assert.deepEqual([sim.rt.cx, sim.rt.cy], [x + 1, 2], 'stepped onto the ledge it made');
  run(sim, { ...NONE, dx: -1 }, 0.1); run(sim, NONE, 1);
  assert.equal(sim.rt.cx, x); assert.equal(sim.rt.cy, 5, 'stepping back over the open shaft and letting go is a fall');
});

test('ore that reaches the stores pays a royalty, so funding cannot run dry', () => {
  const s = blank(); s.cells[0 * W + WORLD.shaftX] = M.COAL;
  const sim = createSim(s); sim.begin();
  run(sim, DOWN, 3, (ev) => types(ev).includes('collect'));
  const before = s.funding;
  const ev = run(sim, { ...NONE, hoist: true }, 3, (e) => types(e).includes('unload'));
  assert.equal(ev.find((e) => e.type === 'unload').royalty, ECONOMY.royalty.coal);
  assert.equal(s.funding, before + ECONOMY.royalty.coal);
});

test('events raised between updates are delivered with the next one', () => {
  const s = blank(); const sim = createSim(s); sim.begin();
  sim.openCamp();
  assert.ok(types(sim.update(1 / 60, NONE)).includes('camp'));
});

// ---- rhythm: runs, plunges and veins ----

test('breaking rock without a break builds a run, quickens the swing and starts overtime', () => {
  const s = blank(M.SOIL); s.tool = 1; const sim = createSim(s); sim.begin();
  const at = [];
  let t = 0;
  const ev = [];
  while (sim.rt.run < FLOW.full && t < 20) { for (const e of sim.update(1 / 60, DOWN)) { ev.push(e); if (e.type === 'break') at.push(t); } t += 1 / 60; }
  assert.equal(sim.rt.run, FLOW.full);
  assert.equal(ev.filter((e) => e.type === 'run' && e.began).length, 1, 'overtime is announced once');
  assert.ok(at.at(-1) - at.at(-2) < at[1] - at[0], 'the twelfth block takes less time than the second');
  // and standing about ends it, with one summary
  const over = run(sim, NONE, FLOW.window_s + 0.5).filter((e) => e.type === 'runOver');
  assert.deepEqual([sim.rt.run, over.length, s.stats.run], [0, 1, FLOW.full]);
});

test('a run ends on something the tool cannot cut, and on the hoist', () => {
  const s = blank(M.SOIL); s.tool = 1; s.cells.fill(M.GRANITE, 4 * W, 5 * W); const sim = createSim(s); sim.begin();
  run(sim, DOWN, 8, (seen) => seen.some((e) => e.type === 'clank'));
  assert.equal(sim.rt.run, 0);
  run(sim, RIGHT, 3, () => sim.rt.run >= 1);
  assert.ok(sim.rt.run >= 1);
  run(sim, { ...NONE, hoist: true }, 0.05);
  assert.equal(sim.rt.run, 0);
});

test('overtime pays half again on ore, on the spot; a short run does not', () => {
  const s = blank(M.SOIL); s.tool = 1; s.packTier = 2; const x = WORLD.shaftX;
  s.cells[2 * W + x] = M.IRON; s.cells[14 * W + x] = M.IRON;
  const sim = createSim(s); sim.begin();
  const ev = run(sim, DOWN, 20, () => sim.rt.cy >= 15);
  const pays = ev.filter((e) => e.type === 'overtimePay');
  assert.deepEqual(pays.map((e) => [e.y, e.pay]), [[14, ECONOMY.royalty.iron * FLOW.overtime_pay]]);
  assert.equal(s.stats.overtime, pays[0].pay);
});

test('dropping with the tool held down spends the fall on the rock; a short drop or an idle one does not', () => {
  const fall = (rows, input, tool = 1) => {
    const s = blank(M.LIMESTONE); s.tool = tool; const x = WORLD.shaftX;
    for (let y = 0; y < rows; y++) s.cells[y * W + x] = M.AIR;
    const sim = createSim(s); sim.begin();
    const seen = run(sim, input, 3, (ev) => ev.some((e) => e.type === 'land'));
    return { broke: seen.filter((e) => e.type === 'break' && e.cause === 'plunge').length, row: sim.rt.cy, seen };
  };
  const deep = fall(6, DOWN);
  assert.ok(deep.broke >= 2, `broke ${deep.broke}`);
  assert.equal(deep.row, 5 + deep.broke, 'and the digger ends up at the bottom of what they broke');
  assert.ok(deep.seen.some((e) => e.type === 'plunge' && e.n === deep.broke));
  assert.equal(fall(6, NONE).broke, 0);
  assert.equal(fall(1, DOWN).broke, 0);
  assert.equal(fall(8, DOWN, 0).broke, 0, 'and a shovel is still not rated for rock');
  assert.ok(fall(60, DOWN).broke <= PLUNGE.max_m * PLUNGE.per_m * 2, 'a very long drop is no better than a long one');
});

test('a plunge stops at ore when the pack is full', () => {
  const s = blank(M.LIMESTONE); s.tool = 1; const x = WORLD.shaftX;
  for (let y = 0; y < 8; y++) s.cells[y * W + x] = M.AIR;
  s.cells[8 * W + x] = M.IRON; s.pack.iron = PACK_SIZES[0];
  const sim = createSim(s); sim.begin();
  run(sim, DOWN, 3, (ev) => ev.some((e) => e.type === 'land'));
  assert.equal(s.cells[8 * W + x], M.IRON);
  assert.equal(packCount(s), PACK_SIZES[0]);
});

test('clearing the whole of a vein pays for it again, once', () => {
  const s = blank(M.SOIL); s.tool = 1; const x = WORLD.shaftX;
  for (const y of [1, 2, 3]) s.cells[y * W + x] = M.COAL;
  s.cells[9 * W + x] = M.COAL;                               // a lone piece is not a vein
  const sim = createSim(s); sim.begin();
  const ev = run(sim, DOWN, 12, () => sim.rt.cy >= 10);
  const paid = ev.filter((e) => e.type === 'vein');
  assert.deepEqual(paid.map((e) => [e.item, e.size, e.pay]), [['coal', 3, 3 * ECONOMY.royalty.coal]]);
  assert.equal(s.stats.veins, 1);
});
