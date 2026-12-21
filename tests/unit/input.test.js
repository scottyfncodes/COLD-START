// The input module against a stand-in for the page: what the simulation is told, frame by frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FEEL } from '../../src/game/config.js';

globalThis.window = new EventTarget();
globalThis.HTMLElement = class {};
const { createInput } = await import('../../src/input/input.js');

function rig() {
  const surface = new EventTarget();
  surface.setPointerCapture = () => {};
  const part = () => ({ hidden: true, style: {} });
  const stick = { ...part(), querySelector: () => part() };
  const input = createInput(surface, stick);
  const send = (target, type, props) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  return {
    input, stick,
    pointer: (type, x, y) => send(surface, type, { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y }),
    key: (type, code) => send(globalThis.window, type, { code }),
  };
}
const dir = (r) => [r.dx, r.dy];

test('a held drag is a direction for as long as it is held', () => {
  const { input, pointer, stick } = rig();
  pointer('pointerdown', 100, 100);
  assert.equal(stick.hidden, false, 'the stick shows under the thumb at once');
  assert.deepEqual(dir(input.read(0)), [0, 0], 'a touch that has not moved is no direction');
  pointer('pointermove', 100, 160);
  assert.deepEqual(dir(input.read(16)), [0, 1]);
  assert.deepEqual(dir(input.read(2000)), [0, 1]);
  pointer('pointerup', 100, 160);
  assert.equal(stick.hidden, true);
});

test('a flick that starts and ends between two frames is still acted on, once', () => {
  const { input, pointer } = rig();
  input.read(0);
  pointer('pointerdown', 100, 100); pointer('pointermove', 40, 104); pointer('pointerup', 40, 104);
  assert.deepEqual(dir(input.read(200)), [-1, 0], 'the frame after the flick hears about it');
  assert.deepEqual(dir(input.read(200 + FEEL.input_buffer_ms - 1)), [-1, 0], 'and it lasts as long as any released direction');
  assert.deepEqual(dir(input.read(200 + FEEL.input_buffer_ms + 1)), [0, 0], 'and no longer');
});

test('a key tapped and let go between two frames is still acted on', () => {
  const { input, key } = rig();
  input.read(0);
  key('keydown', 'ArrowDown'); key('keyup', 'ArrowDown');
  assert.deepEqual(dir(input.read(300)), [0, 1]);
});

test('a touch inside the dead zone is never a direction, and nothing pressed before a clear survives it', () => {
  const { input, pointer, key } = rig();
  pointer('pointerdown', 100, 100); pointer('pointermove', 100 + FEEL.stick_deadzone_px - 2, 100); pointer('pointerup', 100, 100);
  assert.deepEqual(dir(input.read(16)), [0, 0]);
  key('keydown', 'ArrowLeft'); key('keyup', 'ArrowLeft');
  input.clear();
  assert.deepEqual(dir(input.read(32)), [0, 0]);
});
