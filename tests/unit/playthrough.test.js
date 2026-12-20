import { test } from 'node:test';
import assert from 'node:assert/strict';
import { play } from '../../tools/playthrough.mjs';

// The bot knows where the ore is, so its time is a floor. If the floor moves outside this band the
// pacing of Phase One has changed and should be looked at on purpose.
for (const seed of [1, 42, 20261220]) {
  test(`Phase One can be finished from a new dig (seed ${seed})`, () => {
    const r = play(seed, { maxSeconds: 40 * 60 });
    assert.ok(r.done, `stuck at ${r.depth} m with ${JSON.stringify(r.marks)}`);
    assert.ok(r.seconds > 5 * 60 && r.seconds < 14 * 60, `finished in ${r.seconds} s`);
    for (const gate of ['pickaxe', 'furnace', 'drill', 'pump', 'anomaly', 'tap']) assert.ok(gate in r.marks, `never reached ${gate}`);
  });
}
