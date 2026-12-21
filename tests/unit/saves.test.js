// Saves written by the game as it was released, phase by phase. Each was made by playing that release
// with its own bot (see tests/fixtures/saves). Every one must still load, keep the ground it had, and
// be playable from where it stopped to the cold start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WORLD } from '../../src/game/config.js';
import { deserialize, serialize } from '../../src/game/state.js';
import { generate } from '../../src/game/worldgen.js';
import { play } from '../../tools/playthrough.mjs';

const W = WORLD.width;
// name, the release that wrote it, rows that release had, and the row its ground is kept down to
const SAVES = [
  ['v2-early', 'first playable: 45 m down, at the camp', 126, WORLD.anomalyRow],
  ['phase1-mid', 'Phase One: 88 m down, underground', 126, WORLD.anomalyRow],
  ['phase1-done', 'Phase One: the heat tap built', 126, WORLD.anomalyRow],
  ['phase2-mid', 'Phase Two: 153 m down, in the deep crust', 236, WORLD.valveRow],
  ['phase2-done', 'Phase Two: the valve open', 236, WORLD.valveRow],
];

for (const [name, what, rows, kept] of SAVES) {
  test(`a save from ${what} loads, keeps its ground and can be finished`, () => {
    const text = readFileSync(new URL(`../fixtures/saves/${name}.json`, import.meta.url), 'utf8');
    const raw = JSON.parse(text);
    const old = Buffer.from(raw.cells, 'base64');
    assert.equal(old.length, rows * W, 'the fixture is the size that release wrote');
    const s = deserialize(text);
    assert.ok(s, 'it loads');
    // every cell the player could have touched is exactly as they left it
    for (let i = 0; i < kept * W; i++) assert.equal(s.cells[i], old[i], `cell ${i} changed`);
    // and everything under it is what the seed generates today, less a manway the open valve has released
    const fresh = generate(s.seed);
    for (let i = WORLD.mantleRow * W; i < WORLD.rows * W; i++) assert.equal(s.cells[i], fresh[i]);
    assert.deepEqual([s.funding, s.tool, s.maxDepth, s.built.tap], [raw.funding, raw.tool, raw.maxDepth, raw.built.tap === true]);
    // written back out and read again it is the same dig
    assert.deepEqual(deserialize(serialize(s)), s);
    const before = s.clock;
    const r = play(s.seed, { until: 'start', from: s });
    assert.ok(r.done, `stuck at ${r.at} after ${r.seconds - Math.round(before)} s`);
    assert.ok(s.flags.started && s.built.core);
  });
}
