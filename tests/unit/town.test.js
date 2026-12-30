// The harbour behind the camp, and the radio that talks about it: what is on the screen has to be what is said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOWN, CLIMATE, WORLD } from '../../src/game/config.js';
import { M } from '../../src/game/materials.js';
import { newState } from '../../src/game/state.js';
import { globalTemp, stageOf } from '../../src/game/climate.js';
import { townOf, iceReach } from '../../src/game/town.js';
import { advanceStory, objective, recordCommendations } from '../../src/game/story.js';
import { CATALOGUE } from '../../src/game/economy.js';
import { createRadio, RADIO } from '../../src/game/radio.js';

// a lease left alone until the global mean falls past `temp`
function at(temp, extra = {}) {
  const s = Object.assign(newState(1), extra);
  while (globalTemp(s) >= temp) s.clock++;
  return s;
}
const heard = (s) => advanceStory(s).map((e) => e.id);

test('the harbour is as the broadcast describes it, stage by stage', () => {
  const fresh = townOf(newState(1));
  assert.deepEqual([fresh.ice, fresh.ferry, fresh.skaters, fresh.queue, fresh.crowd, fresh.lights], [0, 'running', 0, 0, 0, 1]);
  // "icing from the shore outward. The ferry will run until it cannot."
  const icing = at(CLIMATE.stages[1]);
  assert.ok(heard(icing).includes('s2'));
  assert.ok(townOf(icing).ice > 0 && townOf(icing).ice < TOWN.lane_m); assert.equal(townOf(icing).ferry, 'running');
  // "The sea has frozen over. Skating is permitted."
  const frozen = at(CLIMATE.stages[2]);
  assert.ok(heard(frozen).includes('s3'));
  assert.equal(townOf(frozen).ferry, 'stuck'); assert.equal(townOf(frozen).skaters, TOWN.skaters);
  // "Schools closed until further notice."
  const deep = at(CLIMATE.stages[3]);
  assert.ok(heard(deep).includes('s4'));
  assert.equal(townOf(deep).skaters, 0); assert.ok(townOf(deep).lights < 0.2 && townOf(deep).lights > 0);
  let was = -1;
  for (let t = CLIMATE.start_c; t > -9; t -= 0.1) { assert.ok(iceReach(t) >= was, 'the ice only advances as it gets colder'); was = iceReach(t); }
});

test('the tap brings a queue, the valve breaks the ice before the radio says so, and the core brings everyone out', () => {
  const s = at(-1);
  s.built.tap = true; s.tapClock = s.clock;
  assert.equal(Math.floor(townOf(s).queue), 1);
  s.clock += 600; assert.equal(townOf(s).queue, TOWN.queue);
  s.built.valve = true; s.valveClock = s.clock;
  const before = townOf(s);
  assert.equal(before.ferry, 'stuck');
  heard(s);
  while (!heard(s).includes('thaw')) s.clock++;
  assert.ok(townOf(s).broken > 0.9, 'the ice is in pieces when the broadcast mentions it');
  s.clock += 60;
  assert.equal(townOf(s).ferry, 'running'); assert.equal(townOf(s).lights, 1); assert.equal(townOf(s).skaters, 0);
  s.startClock = s.clock;
  assert.equal(townOf(s).crowd, 0);
  s.clock += 10; assert.ok(townOf(s).leaver >= 0, 'somebody is leaving'); assert.ok(townOf(s).crowd > 0);
  s.clock += 60; assert.equal(townOf(s).crowd, TOWN.crowd); assert.equal(townOf(s).leaver, -1); assert.equal(stageOf(globalTemp(s)), 0);
});

// one line, as story.js hands it over
const line = (text, urgent = false) => ({ from: 'X', text, urgent });
function listen(radio, seconds, place) {
  const said = [];
  for (let t = 0; t < seconds; t += 0.1) { const e = radio.step(0.1, place); if (e && said.at(-1) !== e.text) said.push(e.text); }
  return said;
}

test('a direction cuts in underground; the line it cut off is finished in camp', () => {
  const r = createRadio();
  r.say(line('a remark about paperwork, of some length, that nobody needs')); r.say(line('another remark'));
  assert.deepEqual(listen(r, 1, 'dig'), ['a remark about paperwork, of some length, that nobody needs']);
  r.say(line('do not stand there', true));
  assert.equal(r.step(0.1, 'dig').text, 'do not stand there');
  assert.deepEqual(listen(r, 60, 'dig'), ['do not stand there', 'another remark']);
  assert.deepEqual(listen(r, 60, 'camp'), ['a remark about paperwork, of some length, that nobody needs']);
});

test('small talk is prompt or it waits for the camp, and what the camp does not get to is left to the log', () => {
  const r = createRadio();
  for (let i = 0; i < 7; i++) r.say(line(`line ${i} ${'and so on '.repeat(12)}`));
  const said = listen(r, 90, 'dig');
  assert.ok(said.length >= 2 && said.length <= 3, `said ${said.length} underground`);
  const camp = listen(r, 60, 'camp');
  assert.equal(camp.length, RADIO.held);
  assert.equal(said.length + camp.length + r.missed, 7);
  // leaving early: nothing old follows you back down
  for (let i = 0; i < 3; i++) r.say(line(`late ${i} ${'and so on '.repeat(12)}`));
  listen(r, 14, 'camp'); const missed = r.missed;
  const after = listen(r, 60, 'dig');
  assert.ok(after.length <= 1); assert.ok(r.missed > missed);
});

test('nothing is said where nobody can hear it, and a direction interrupted by a report is said after it', () => {
  const r = createRadio();
  r.say(line('stop digging', true));
  assert.equal(r.step(1, null), null);
  assert.equal(r.step(0.1, 'dig').text, 'stop digging');
  assert.equal(r.step(0.1, null), null);
  assert.equal(r.step(0.1, 'dig').text, 'stop digging', 'said again after whatever covered it');
  r.skip(); assert.equal(r.step(0.1, 'dig'), null);
  r.say(line('x')); r.clear(); assert.deepEqual(listen(r, 5, 'camp'), []);
});

test('the warning about volatile seams comes when the lamp finds one, not at a depth', () => {
  const s = newState(1);
  s.maxDepth = WORLD.deepRow + 3; s.player = { x: 3, y: WORLD.deepRow + 2 };
  for (let y = WORLD.deepRow; y < WORLD.deepRow + 20; y++) for (let x = 0; x < WORLD.width; x++) s.cells[y * WORLD.width + x] = M.BASALT;
  assert.ok(!heard(s).includes('seam'));
  const i = (WORLD.deepRow + 5) * WORLD.width + 4;
  s.cells[i] = M.VOLATILE; assert.ok(!heard(s).includes('seam'), 'it is there, but not seen');
  s.seen[i] = 1;
  const seam = advanceStory(s).find((e) => e.id === 'seam');
  assert.ok(seam?.urgent);
  assert.deepEqual(Object.keys(s.log.at(-1)).sort(), ['at', 'from', 'kind', 'text'], 'the log that is saved keeps its shape');
});

test('an objective that asks for something in the catalogue says which', () => {
  const ids = new Set(CATALOGUE.map((c) => c.id));
  const s = newState(1);
  s.flags.hitRock = true; assert.equal(objective(s).item, 'pickaxe');
  s.tool = 1; assert.equal(objective(s).item, 'furnace');
  s.built.furnace = true; s.flags.hitGranite = true; assert.equal(objective(s).item, 'drill');
  s.tool = 2; s.flags.hitWater = true; assert.equal(objective(s).item, 'pump');
  s.flags.anomaly = true; assert.equal(objective(s).item, 'tap');
  s.built.tap = true; assert.equal(objective(s).item, 'lance');
  for (const id of ['pickaxe', 'furnace', 'drill', 'pump', 'tap', 'lance']) assert.ok(ids.has(id));
  s.flags.started = true; assert.equal(objective(s).item, undefined);
});

test('commendations earned together arrive together', () => {
  const s = newState(1), c = (name) => ({ name, text: 'For it.' });
  assert.match(recordCommendations(s, [c('One')]).from, /^Commendation: One$/);
  const three = recordCommendations(s, [c('One'), c('Two'), c('Three')]);
  assert.equal(three.from, '3 commendations'); assert.match(three.text, /^One, Two and Three\./);
  assert.equal(s.log.length, 2);
});
