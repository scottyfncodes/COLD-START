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

// Phase Two, from a new dig all the way to the valve. The bot blunders into volatile seams, so its
// incident count says nothing; what matters is that every gate can be passed and the pacing holds.
for (const seed of [1, 42, 20261220]) {
  test(`Phase Two can be finished from a new dig (seed ${seed})`, () => {
    const r = play(seed, { maxSeconds: 80 * 60, until: 'valve' });
    assert.ok(r.done, `stuck at ${r.depth} m with ${JSON.stringify(r.marks)}`);
    const phaseTwo = r.seconds - r.marks.tap;
    assert.ok(phaseTwo > 5 * 60 && phaseTwo < 20 * 60, `Phase Two took ${phaseTwo} s`);
    for (const gate of ['lance', 'through', 'tip', 'valve', 'wheel']) assert.ok(gate in r.marks, `never reached ${gate}`);
    assert.ok(r.relays >= 4, `only ${r.relays} relays placed: the heat is not asking for them`);
  });
}

// Phase Three, from a new dig to the cold start. The bot keeps a wall between itself and the melt
// where it can, and takes its chances where it cannot. The floor is three minutes: runs and plunges make
// quicker work of the mantle, and the stock shelf sells what the core is short of.
for (const seed of [1, 7, 20261220]) {
  test(`Phase Three can be finished from a new dig (seed ${seed})`, () => {
    const r = play(seed, { maxSeconds: 120 * 60, until: 'start' });
    assert.ok(r.done, `stuck at ${r.depth} m with ${JSON.stringify(r.marks)}`);
    const phaseThree = r.seconds - r.marks.wheel;
    assert.ok(phaseThree > 3 * 60 && phaseThree < 20 * 60, `Phase Three took ${phaseThree} s`);
    for (const gate of ['mantle', 'core', 'start']) assert.ok(gate in r.marks, `never reached ${gate}`);
    assert.equal(r.depth, 298);
  });
}
