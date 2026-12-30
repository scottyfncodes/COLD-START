import test from 'node:test';
import assert from 'node:assert/strict';
import { createPace, createStride, SHARP } from '../../src/render/pace.js';

const feed = (pace, ms, n) => { const out = []; for (let i = 0; i < n; i++) { const q = pace(ms); if (q !== null) out.push(q); } return out; };

test('a machine that keeps up keeps the full picture', () => {
  assert.deepEqual(feed(createPace(), 16.7, 600), []);
  assert.deepEqual(feed(createPace(), 33.4, 600), [], 'thirty a second, as a phone in low power mode is held to');
});
test('one that falls a little behind steps down one size at a time, and stops at the smallest', () => {
  assert.deepEqual(feed(createPace(), 40, 600), SHARP.slice(1));
});
test('one at a crawl goes straight to the smallest, however long its frames are', () => {
  for (const ms of [200, 900, 1600, 5000]) assert.deepEqual(feed(createPace(), ms, 14), [SHARP.at(-1)], `${ms} ms a frame`);
});
test('a stall or two is not the pace of play', () => {
  const pace = createPace(), seen = [];
  for (let i = 0; i < 600; i++) { const q = pace(i % 200 === 3 ? 9000 : i % 200 === 40 ? 700 : 16.7); if (q !== null) seen.push(q); }
  assert.deepEqual(seen, []);
});
test('a lone stall is not played out, and a slow machine does not get a slow game', () => {
  const smooth = createStride(), slow = createStride(), stuck = createStride();
  assert.equal(smooth(16), 0.016);
  assert.equal(smooth(4000), 0.1, 'a stall is a tenth of a second');
  assert.equal(smooth(16), 0.016);
  slow(180);
  for (let i = 0; i < 10; i++) assert.equal(slow(180), 0.18, 'five frames a second are played at full speed');
  stuck(2000);
  assert.equal(stuck(2000), 0.25, 'and no step is longer than a quarter of a second');
});
