import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, ECONOMY, LAMP_RADII, CLIMATE } from '../../src/game/config.js';
import { M } from '../../src/game/materials.js';
import { TERMS, offerLots } from '../../src/game/lots.js';
import { generate, countOf, CURIO_ROWS } from '../../src/game/worldgen.js';
import { newState, serialize, deserialize, lampRadius, royaltyOn } from '../../src/game/state.js';
import { trend, tempAt } from '../../src/game/climate.js';
import { play } from '../../tools/playthrough.mjs';

const W = WORLD.width, SEEDS = [1, 7, 42, 1234, 99991];
const odd = Object.keys(TERMS).filter((id) => id !== 'standard');

test('three lots are offered: one ordinary, two different ones, and not the terms just handed back', () => {
  for (let n = 0; n < 60; n++) {
    let k = n * 0.017;
    const lots = offerLots(() => (k = (k * 7.13 + 0.317) % 1), odd[n % odd.length]);
    assert.deepEqual([lots.length, lots[0].terms, new Set(lots.map((l) => l.terms)).size], [3, 'standard', 3]);
    assert.ok(!lots.some((l) => l.terms === odd[n % odd.length]));
    for (const l of lots) assert.ok(Number.isInteger(l.seed) && l.seed >= 0 && l.seed < 0x7fffffff && l.terms in TERMS);
  }
});

test('terms change the ground, and leave the gates, the finds and the mantle as they were', () => {
  for (const seed of SEEDS) {
    const plain = generate(seed);
    assert.deepEqual(generate(seed, 'standard'), plain);
    for (const terms of odd) {
      const cells = generate(seed, terms);
      assert.deepEqual(generate(seed, terms), cells, 'the same lot twice');
      const rows = (from, to) => [plain, cells].map((c) => [...c.subarray(from * W, to * W)]);
      for (const [from, to] of [[0, 14], WORLD.granite.map((r, i) => r + i), WORLD.aquifer.map((r, i) => r + i), [WORLD.anomalyRow, WORLD.deepRow], WORLD.sill.map((r, i) => r + i), [WORLD.valveRow, WORLD.rows]]) {
        const [a, b] = rows(from, to); assert.deepEqual(b, a, `${terms} seed ${seed} rows ${from}-${to}`);
      }
      for (const row of CURIO_ROWS) assert.equal(countOf(cells, M.CURIO, row, row), 1, `${terms} seed ${seed} find at ${row}`);
      for (let i = 0; i < cells.length - W; i++) if (cells[i] === M.BOULDER) assert.notEqual(cells[i + W], M.AIR, 'nothing hangs in the air');
    }
    assert.ok(countOf(generate(seed, 'rich'), M.IRON) > countOf(plain, M.IRON) * 1.2);
    assert.ok(countOf(generate(seed, 'honeycomb'), M.AIR) > countOf(plain, M.AIR) * 1.5);
  }
});

test('terms reach the pay, the lamp and the weather', () => {
  const [plain, winter, night] = ['standard', 'winter', 'night'].map((t) => newState(5, t));
  assert.equal(trend(winter), CLIMATE.per_minute_c * 2);
  assert.ok(tempAt(winter, 600) < tempAt(plain, 600));
  assert.equal(royaltyOn(night, 'copper'), ECONOMY.royalty.copper * 1.5);
  assert.ok(lampRadius(night) < LAMP_RADII[0]);
});

test('a lease keeps its terms through a save; anything unknown is a standard lease', () => {
  assert.equal(deserialize(serialize(newState(5, 'night'))).terms, 'night');
  for (const terms of [undefined, 'constructor', 7, 'free']) assert.equal(deserialize(JSON.stringify({ ...JSON.parse(serialize(newState(5))), terms })).terms, 'standard');
});

for (const terms of odd) {
  test(`a lease signed on ${terms} terms can be finished`, () => {
    const r = play(42, { maxSeconds: 120 * 60, until: 'start', from: newState(42, terms) });
    assert.ok(r.done, `stuck at ${r.depth} m with ${JSON.stringify(r.marks)}`);
  });
}
