// One thumb or four keys. Touch anywhere outside the buttons and drag: a floating stick appears under
// the thumb. The result is always one of four directions, held for as long as the thumb or key is.

import { FEEL } from '../game/config.js';

const KEYS = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
};

export function createInput(surface, stickEl) {
  const held = [];                 // key codes, most recent last
  const stick = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
  let hoist = false, charge = false, relay = false;
  let lastDir = { dx: 0, dy: 0 }, lastDirAt = -1e9;
  let latched = null;              // a direction given since the last read, in case it is gone again before the next
  const knob = stickEl.querySelector('.stick-knob');

  function showStick() {
    stickEl.hidden = !stick.active;
    if (!stick.active) return;
    stickEl.style.transform = `translate(${stick.ox}px, ${stick.oy}px)`;
    const len = Math.hypot(stick.dx, stick.dy), max = 44, k = len > max ? max / len : 1;
    knob.style.transform = `translate(${stick.dx * k}px, ${stick.dy * k}px)`;
  }

  function stickDir() {
    if (Math.hypot(stick.dx, stick.dy) <= FEEL.stick_deadzone_px) return null;
    return Math.abs(stick.dx) > Math.abs(stick.dy) ? { dx: Math.sign(stick.dx), dy: 0 } : { dx: 0, dy: Math.sign(stick.dy) };
  }

  surface.addEventListener('pointerdown', (e) => {
    if (stick.active || (e.pointerType === 'mouse' && e.button !== 0)) return;
    stick.active = true; stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.dx = stick.dy = 0;
    surface.setPointerCapture?.(e.pointerId);
    showStick();
    e.preventDefault();
  });
  surface.addEventListener('pointermove', (e) => {
    if (!stick.active || e.pointerId !== stick.id) return;
    stick.dx = e.clientX - stick.ox; stick.dy = e.clientY - stick.oy;
    // let the stick origin trail the thumb so a long drag never pins it
    const len = Math.hypot(stick.dx, stick.dy), max = 70;
    if (len > max) { stick.ox += stick.dx * (1 - max / len); stick.oy += stick.dy * (1 - max / len); stick.dx *= max / len; stick.dy *= max / len; }
    const dir = stickDir();
    if (dir) latched = dir;
    showStick();
  });
  const end = (e) => {
    if (e.pointerId !== stick.id) return;
    stick.active = false; stick.id = null; stick.dx = stick.dy = 0;
    showStick();
  };
  surface.addEventListener('pointerup', end);
  surface.addEventListener('pointercancel', end);
  surface.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest('button, a, input')) { if (e.code === 'Space' || e.code === 'Enter') return; }
    if (KEYS[e.code]) { if (!held.includes(e.code)) held.push(e.code); latched = { dx: KEYS[e.code][0], dy: KEYS[e.code][1] }; e.preventDefault(); }
    else if (e.code === 'Space') { hoist = true; e.preventDefault(); }
    else if (e.code === 'KeyE') { charge = true; }
    else if (e.code === 'KeyR') { relay = true; }
  });
  window.addEventListener('keyup', (e) => { const i = held.indexOf(e.code); if (i >= 0) held.splice(i, 1); });
  window.addEventListener('blur', () => { held.length = 0; stick.active = false; showStick(); });

  return {
    pressHoist() { hoist = true; },
    pressCharge() { charge = true; },
    pressRelay() { relay = true; },
    // Read once per simulation step. A direction released a moment ago still counts (input buffer),
    // so a quick tap always produces at least one strike.
    read(now) {
      let dx = 0, dy = 0;
      if (held.length) [dx, dy] = KEYS[held[held.length - 1]];
      else if (stick.active) ({ dx, dy } = stickDir() || { dx: 0, dy: 0 });
      // a flick or a key tap that began and ended inside one frame was never seen held: it counts from now
      if (!dx && !dy && latched) ({ dx, dy } = latched);
      latched = null;
      if (dx || dy) { lastDir = { dx, dy }; lastDirAt = now; }
      else if (now - lastDirAt < FEEL.input_buffer_ms) ({ dx, dy } = lastDir);
      const out = { dx, dy, hoist, charge, relay };
      hoist = false; charge = false; relay = false;
      return out;
    },
    clear() { held.length = 0; stick.active = false; hoist = charge = relay = false; lastDirAt = -1e9; latched = null; showStick(); },
  };
}
