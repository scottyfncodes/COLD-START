// The digger: a small person in a safety-orange parka with a head-lamp, built from primitives.
// Everything it does is posed procedurally from the simulation's runtime state.

import * as THREE from 'three';
import { LAMP_RADII } from '../game/config.js';
import { packCount } from '../game/state.js';
import { wx } from './blocks.js';

const ORANGE = '#ff6b1f';

function part(geo, color, opts = {}) {
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...opts }));
}

function makeShovel() {
  const g = new THREE.Group();
  const handle = part(new THREE.CylinderGeometry(0.022, 0.022, 0.62, 6), '#8a6238');
  handle.position.y = -0.2;
  const grip = part(new THREE.BoxGeometry(0.12, 0.035, 0.035), '#8a6238'); grip.position.y = 0.11;
  const blade = part(new THREE.BoxGeometry(0.19, 0.22, 0.03), '#aeb6bd', { metalness: 0.8, roughness: 0.35 });
  blade.position.y = -0.6;
  g.add(handle, grip, blade);
  return g;
}

function makePick() {
  const g = new THREE.Group();
  const handle = part(new THREE.CylinderGeometry(0.024, 0.028, 0.66, 6), '#8a6238');
  handle.position.y = -0.22;
  const head = new THREE.Group(); head.position.y = -0.55;
  for (const dir of [-1, 1]) {
    const tine = part(new THREE.ConeGeometry(0.045, 0.3, 5), '#aeb6bd', { metalness: 0.85, roughness: 0.3 });
    tine.rotation.z = dir * Math.PI / 2; tine.position.x = dir * 0.15; tine.position.y = dir * -0.0 - 0.02 * Math.abs(dir);
    head.add(tine);
  }
  head.add(part(new THREE.BoxGeometry(0.09, 0.07, 0.06), '#7d858c', { metalness: 0.8, roughness: 0.4 }));
  g.add(handle, head);
  return g;
}

function makeDrill() {
  const g = new THREE.Group();
  const body = part(new THREE.BoxGeometry(0.16, 0.3, 0.14), '#f2c230', { roughness: 0.5 });
  body.position.y = -0.22;
  const collar = part(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), '#3a4047', { metalness: 0.7, roughness: 0.4 });
  collar.position.y = -0.42;
  const bit = part(new THREE.ConeGeometry(0.055, 0.34, 6), '#c9d0d6', { metalness: 0.9, roughness: 0.25, flatShading: true });
  bit.rotation.x = Math.PI; bit.position.y = -0.63;
  const hose = part(new THREE.TorusGeometry(0.12, 0.018, 5, 10, Math.PI), '#22262a');
  hose.position.set(0, -0.05, -0.06); hose.rotation.y = Math.PI / 2;
  g.add(body, collar, bit, hose);
  g.userData.bit = bit;
  return g;
}

// The thermal lance: a tank, a long tube and a point that is always lit. tipped: the tungsten point.
function makeLance(tipped) {
  const g = new THREE.Group();
  const tank = part(new THREE.CylinderGeometry(0.07, 0.07, 0.26, 10), '#d9763a', { roughness: 0.45, metalness: 0.5 });
  tank.position.y = -0.16;
  const tube = part(new THREE.CylinderGeometry(0.022, 0.022, 0.5, 6), '#3a4047', { metalness: 0.8, roughness: 0.35 });
  tube.position.y = -0.5;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(tipped ? 0.05 : 0.035, tipped ? 0.2 : 0.14, 6), new THREE.MeshBasicMaterial({ color: tipped ? '#dfe6ff' : '#ffd08a' }));
  tip.rotation.x = Math.PI; tip.position.y = -0.8;
  const hose = part(new THREE.TorusGeometry(0.12, 0.018, 5, 10, Math.PI), '#22262a');
  hose.position.set(0, -0.05, -0.06); hose.rotation.y = Math.PI / 2;
  g.add(tank, tube, tip, hose);
  g.userData.bit = tip;
  return g;
}

export function createDigger(scene) {
  const root = new THREE.Group();     // sits at the centre of the digger's cell
  const body = new THREE.Group();     // turned to face left or right, squashed on landing
  root.add(body);
  scene.add(root);

  const legL = part(new THREE.BoxGeometry(0.11, 0.2, 0.13), '#2a3038'); legL.position.set(-0.08, -0.4, 0);
  const legR = legL.clone(); legR.position.x = 0.08;
  const torso = part(new THREE.CapsuleGeometry(0.19, 0.16, 4, 10), ORANGE); torso.position.y = -0.14;
  const stripe = part(new THREE.CylinderGeometry(0.2, 0.2, 0.045, 12), '#f4f1e4', { emissive: '#f4f1e4', emissiveIntensity: 0.25 });
  stripe.position.y = -0.2;
  const head = part(new THREE.SphereGeometry(0.15, 14, 10), '#e7b592'); head.position.y = 0.17;
  const hood = part(new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), ORANGE); hood.position.y = 0.17; hood.rotation.x = -0.25;
  const helmet = part(new THREE.SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), '#f2c230', { roughness: 0.4 }); helmet.position.y = 0.2;
  const brim = part(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 14), '#f2c230', { roughness: 0.4 }); brim.position.y = 0.2;
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff3d0' }));
  lens.position.set(0, 0.27, 0.15);
  const eyeGeo = new THREE.SphereGeometry(0.02, 6, 5);
  const eyeL = new THREE.Mesh(eyeGeo, new THREE.MeshBasicMaterial({ color: '#1b1b1b' })); eyeL.position.set(-0.055, 0.17, 0.138);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.055;
  const pack = part(new THREE.BoxGeometry(0.24, 0.26, 0.14), '#55606a'); pack.position.set(0, -0.1, -0.2);
  const load = part(new THREE.BoxGeometry(0.2, 0.1, 0.12), '#2b2d33'); load.position.set(0, 0.06, -0.2);
  body.add(legL, legR, torso, stripe, head, hood, helmet, brim, lens, eyeL, eyeR, pack, load);

  const armL = part(new THREE.CapsuleGeometry(0.05, 0.16, 3, 6), ORANGE); armL.position.set(-0.22, -0.12, 0.02);
  body.add(armL);
  const arm = new THREE.Group(); arm.position.set(0.2, 0.0, 0.06);       // shoulder pivot: holds the tool
  const sleeve = part(new THREE.CapsuleGeometry(0.05, 0.16, 3, 6), ORANGE); sleeve.position.y = -0.12;
  const glove = part(new THREE.SphereGeometry(0.055, 8, 6), '#2a3038'); glove.position.y = -0.24;
  arm.add(sleeve, glove);
  const hand = new THREE.Group(); hand.position.y = -0.24;
  const tools = [makeShovel(), makePick(), makeDrill(), makeLance(false), makeLance(true)];
  tools.forEach((t) => { t.visible = false; hand.add(t); });
  arm.add(hand);
  body.add(arm);

  const lamp = new THREE.PointLight('#ffd7a0', 0, 8, 1.5);
  lamp.position.set(0, 0.25, 0.9);
  root.add(lamp);

  // safety line: drawn when climbing or on the hoist
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4), new THREE.MeshBasicMaterial({ color: '#3a4046' }));
  line.visible = false;
  scene.add(line);

  let squash = 0, walk = 0, turn = 0.55, lean = 0;

  return {
    root, lamp,
    land(speed) { squash = Math.min(0.35, speed / 40); },
    update(dt, sim, time) {
      const { rt, state } = sim;
      const X = wx(rt.px), Y = -(rt.py + 0.5);
      root.position.set(X, Y, 0.05);
      tools.forEach((t, i) => { t.visible = i === state.tool; });

      const moving = !!rt.move, hoisting = rt.mode === 'hoisting' || rt.mode === 'descending';
      const targetTurn = rt.facing > 0 ? 0.6 : -0.6;
      turn += (targetTurn - turn) * Math.min(1, dt * 14);
      body.rotation.y = turn;

      walk += dt * (moving ? 16 : 0);
      const stride = moving ? Math.sin(walk) * 0.5 : 0;
      legL.rotation.x = stride; legR.rotation.x = -stride;
      const bob = moving ? Math.abs(Math.sin(walk)) * 0.035 : Math.sin(time * 2.2) * 0.008;

      squash += (0 - squash) * Math.min(1, dt * 12);
      body.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
      body.position.y = bob - squash * 0.3;

      // arm: rest, swing toward the aim, or held high on a fall
      const aimDown = rt.aim.y > 0, aimUp = rt.aim.y < 0;
      let base = aimDown ? 0.25 : aimUp ? 2.7 : 1.35;       // radians forward from hanging
      let rot = -0.35;
      if (rt.striking) {
        if (state.tool >= 2) {
          rot = -base + Math.sin(time * 95) * 0.035;
          const bit = tools[state.tool].userData.bit; bit.rotation.y += dt * 60;
          if (state.tool >= 3) bit.scale.setScalar(1 + Math.sin(time * 60) * 0.25);        // the flame gutters
        } else {
          const p = rt.swingPhase;                              // 0 just struck -> 1 about to strike
          const back = Math.sin(Math.min(1, p * 1.25) * Math.PI) * 1.25;
          rot = -base + back;
        }
        lean += ((aimDown ? 0.28 : aimUp ? -0.2 : 0.12) - lean) * Math.min(1, dt * 12);
      } else {
        lean += (0 - lean) * Math.min(1, dt * 10);
        if (rt.falling || hoisting) rot = -2.6;
        else if (moving) rot = -0.5 + stride * 0.5;
      }
      arm.rotation.x += (rot - arm.rotation.x) * Math.min(1, dt * 30);
      body.rotation.x = lean;
      armL.rotation.x = rt.falling ? -2.4 : -stride * 0.6;

      // the pack shows what it is carrying
      const cargo = packCount(state);
      load.visible = cargo > 0 && !state.built.lift;
      load.scale.y = 0.5 + Math.min(2.2, cargo / 5);
      load.position.y = 0.03 + load.scale.y * 0.05;

      const underground = rt.py > -0.6;
      lamp.intensity += ((underground ? 5.2 + state.lampTier * 2.2 : 0) - lamp.intensity) * Math.min(1, dt * 4);
      lamp.distance = LAMP_RADII[state.lampTier] * 2.1 + 2;
      lamp.position.x = rt.facing * 0.2 + rt.aim.x * 0.35;
      lamp.position.y = 0.25 - rt.aim.y * 0.5;

      const roped = hoisting || (rt.aim.y < 0 && rt.move && rt.move.ty < rt.cy) ;
      line.visible = roped && rt.py > -1;
      if (line.visible) { const len = 26; line.scale.y = len; line.position.set(X, Y + 0.3 + len / 2, 0.02); }
      root.visible = rt.mode !== 'incident' || Math.sin(time * 40) > 0;
    },
  };
}
