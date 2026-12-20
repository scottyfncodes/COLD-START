import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD } from '../../src/game/config.js';
import { M } from '../../src/game/materials.js';
import { generate, countOf, CURIO_ROWS } from '../../src/game/worldgen.js';
import { CATALOGUE } from '../../src/game/economy.js';

const W = WORLD.width;
const SEEDS = [1, 7, 42, 1234, 99991, 20261220, 5550123, 0x7ffffffe];

test('the same seed always generates the same Earth', () => {
  assert.deepEqual(generate(42), generate(42));
  assert.notDeepEqual(generate(42), generate(43));
});

test('the gates span the whole lease on every seed', () => {
  for (const seed of SEEDS) {
    const c = generate(seed);
    for (let x = 0; x < W; x++) {
      assert.equal(c[x], M.TOPSOIL);
      for (const y of [WORLD.rockRow, WORLD.rockRow + 1]) assert.ok([M.LIMESTONE, M.SANDSTONE].includes(c[y * W + x]), `rock row ${y}`);
      for (let y = WORLD.granite[0]; y <= WORLD.granite[1]; y++) assert.equal(c[y * W + x], M.GRANITE);
      for (const y of [WORLD.aquifer[0], WORLD.aquifer[0] + 1]) assert.equal(c[y * W + x], M.WATER);
      assert.notEqual(c[(WORLD.aquifer[0] - 1) * W + x], M.AIR, 'the aquitard is solid');
      assert.equal(c[WORLD.anomalyRow * W + x], M.ALLOY);
    }
  }
});

test('nothing above the rock line needs more than a shovel', () => {
  for (const seed of SEEDS) {
    const c = generate(seed);
    for (let i = 0; i < WORLD.rockRow * W; i++) {
      assert.ok([M.TOPSOIL, M.SOIL, M.CLAY, M.SAND, M.GRAVEL, M.COAL, M.CURIO].includes(c[i]), `cell ${i} is ${c[i]}`);
    }
  }
});

test('each stage holds the ore its gate costs, on every seed', () => {
  const need = (ids, key) => ids.reduce((n, id) => n + (CATALOGUE.find((c) => c.id === id).cost[key] || 0), 0);
  for (const seed of SEEDS) {
    const c = generate(seed);
    // before the granite shelf: steel for the drill and the steel pack
    assert.ok(countOf(c, M.IRON, 0, WORLD.granite[0] - 1) >= need(['drill', 'pack2'], 'steel') * 1.5, `iron above shelf, seed ${seed}`);
    assert.ok(countOf(c, M.COAL, 0, WORLD.rockRow - 1) >= 6, `shovel-deep coal, seed ${seed}`);
    // before the aquifer: copper for the pump, the arc lamp and the bucket line
    assert.ok(countOf(c, M.COPPER, 0, WORLD.aquifer[0] - 1) >= need(['pump', 'lamp2', 'lift'], 'copperBar') * 1.5, `copper above aquifer, seed ${seed}`);
    // the whole lease: everything in the catalogue
    const steel = need(['drill', 'pack2', 'pump', 'lift', 'tap'], 'steel');
    const copper = need(['lamp2', 'pump', 'lift', 'tap'], 'copperBar');
    assert.ok(countOf(c, M.IRON) >= steel * 1.3, `iron total, seed ${seed}`);
    assert.ok(countOf(c, M.COPPER) >= copper * 1.3, `copper total, seed ${seed}`);
    assert.ok(countOf(c, M.COAL) >= (steel + copper) / 3 + 6, `coal total, seed ${seed}`);
  }
});

test('boulders start supported and every curio is placed', () => {
  for (const seed of SEEDS) {
    const c = generate(seed);
    for (let y = 0; y < WORLD.rows - 1; y++) for (let x = 0; x < W; x++) {
      if (c[y * W + x] === M.BOULDER) assert.notEqual(c[(y + 1) * W + x], M.AIR, `boulder at ${x},${y} hangs in the air`);
    }
    for (const row of CURIO_ROWS) assert.equal(countOf(c, M.CURIO, row, row), 1);
  }
});
