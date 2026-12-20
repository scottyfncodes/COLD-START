import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newState, serialize, deserialize } from '../../src/game/state.js';
import { CATALOGUE, buy, canBuy, missing, visibleItems } from '../../src/game/economy.js';
import { globalTemp, stageOf, freeze01 } from '../../src/game/climate.js';
import { objective, advanceStory, recordCurio } from '../../src/game/story.js';
import { CLIMATE } from '../../src/game/config.js';

test('a save survives a round trip exactly', () => {
  const s = newState(77);
  s.cells[40] = 0; s.seen[12] = 1; s.player = { x: 2, y: 31 };
  s.tool = 2; s.packTier = 1; s.lampTier = 2; s.charges = 3;
  s.pack.iron = 4; s.stores.steel = 9; s.funding = 815; s.built.furnace = true;
  s.furnace = { fuel: 2, job: 'iron', t: 1.5 }; s.maxDepth = 32; s.clock = 912.5;
  s.flags.hitRock = true; s.told.start = true; s.curios = [0, 2];
  s.log.push({ from: 'x', text: 'y', at: 3, kind: 'radio' });
  const back = deserialize(serialize(s));
  assert.deepEqual(back, s);
});

test('a damaged or foreign save is refused, never half-loaded', () => {
  assert.equal(deserialize('not json'), null);
  assert.equal(deserialize('{"v":99}'), null);
  assert.equal(deserialize(JSON.stringify({ v: 1, cells: 'AAAA', seen: 'AAAA' })), null);
  const s = JSON.parse(serialize(newState(3)));
  s.funding = 1e99; s.tool = 'drill'; s.charges = -4; s.stores.steel = NaN; s.log = [{ from: 1, text: {} }, null];
  const back = deserialize(JSON.stringify(s));
  assert.ok(back.funding <= 9999999); assert.equal(back.tool, 0); assert.equal(back.charges, 0);
  assert.equal(back.stores.steel, 0); assert.deepEqual(back.log, []);
});

test('requisitions cost what they say and unlock in order', () => {
  const s = newState(5);
  const ids = () => visibleItems(s).map((c) => c.id);
  assert.deepEqual(ids(), ['pickaxe']);
  assert.equal(buy(s, 'pickaxe'), false);
  assert.deepEqual(missing(s, CATALOGUE[0]), { funding: 120 });
  s.funding = 130;
  assert.equal(buy(s, 'pickaxe'), true);
  assert.equal(s.tool, 1); assert.equal(s.funding, 10);
  assert.equal(buy(s, 'pickaxe'), false, 'cannot buy what is owned');
  assert.ok(ids().includes('furnace') && ids().includes('charge') && !ids().includes('drill'));
  s.funding = 1000; buy(s, 'furnace');
  assert.ok(ids().includes('drill'));
  assert.equal(canBuy(s, CATALOGUE.find((c) => c.id === 'drill')), false);
  s.stores.steel = 6;
  assert.equal(buy(s, 'drill'), true);
  assert.equal(s.stores.steel, 0); assert.equal(s.tool, 2);
  for (let i = 0; i < 9; i++) buy(s, 'charge');
  assert.equal(s.charges, 5, 'charges cap at five');
});

test('the planet cools on the clock and the tap slows it', () => {
  const s = newState(1);
  assert.equal(globalTemp(s), CLIMATE.start_c);
  s.clock = 600;
  const cold = globalTemp(s);
  assert.ok(Math.abs(cold - (CLIMATE.start_c + CLIMATE.per_minute_c * 10)) < 1e-9);
  assert.ok(stageOf(cold) >= 1 && stageOf(CLIMATE.start_c) === 0 && stageOf(-9) === 4);
  const tapped = { ...s, tapClock: 300 };
  assert.ok(globalTemp(tapped) > cold);
  s.clock = 1e6;
  assert.equal(globalTemp(s), CLIMATE.floor_c);
  assert.ok(freeze01(4) === 0 && freeze01(-9) === 1);
});

test('the objective always names the next step and story beats fire once', () => {
  const s = newState(9);
  assert.equal(objective(s).title, 'Dig');
  const first = advanceStory(s);
  assert.equal(first.length, 1); assert.equal(advanceStory(s).length, 0);
  s.maxDepth = 13; s.flags.hitRock = true;
  assert.match(objective(s).title, /pickaxe/i);
  s.tool = 1; assert.match(objective(s).title, /Furnace/);
  s.built.furnace = true; s.flags.hitGranite = true; s.stores.steel = 2;
  assert.match(objective(s).title, /drill/); assert.match(objective(s).detail, /steel 2\/6/);
  s.tool = 2; s.flags.hitWater = true; assert.match(objective(s).title, /pump/);
  s.built.pump = true; s.flags.drained = true; s.flags.anomaly = true;
  assert.match(objective(s).title, /thermal tap/);
  const before = s.funding; const e = recordCurio(s, 0);
  assert.equal(s.funding, before + 40); assert.equal(e.kind, 'find');
});
