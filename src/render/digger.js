// The digger: a small person in a very large safety-orange parka. Built from primitives and posed every
// frame from the simulation: both hands on the tool, the tool on the rock, the scarf a moment behind.

import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';
import { LAMP_RADII } from '../game/config.js';
import { packCount, ITEMS } from '../game/state.js';
import { wx } from './blocks.js';
import { softDot } from './textures.js';

const ORANGE = '#ff6b1f', SUIT = '#cfd6da', CREAM = '#efe4cc', STEEL = { color: '#aeb6bd', metalness: 0.8, roughness: 0.35 };
const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...opts });
const part = (geo, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, typeof material === 'string' ? mat(material) : material); m.position.set(x, y, z); return m; };

// ---- tools: hands at the origin, business end down ----
const WOOD = '#9a6c3c';
function makeShovel() {
  const g = new THREE.Group();
  const blade = new THREE.CylinderGeometry(0.13, 0.03, 0.3, 4, 1); blade.rotateY(Math.PI / 4); blade.scale(1, 1, 0.24);
  g.add(part(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 6), WOOD, 0, -0.06), part(new THREE.TorusGeometry(0.06, 0.02, 5, 10), WOOD, 0, 0.26), part(blade, mat(STEEL.color, STEEL), 0, -0.46));
  g.userData.reach = 0.56;
  return g;
}
function makePick() {
  const g = new THREE.Group();
  const tines = mergeGeometries([-1, 1].map((d) => { const c = new THREE.ConeGeometry(0.05, 0.34, 5); c.rotateZ(-d * (Math.PI / 2 + 0.32)); c.translate(d * 0.18, -0.03, 0); return c; }));
  g.add(part(new THREE.CylinderGeometry(0.025, 0.03, 0.66, 6), WOOD, 0, -0.12), part(tines, mat(STEEL.color, STEEL), 0, -0.44), part(new THREE.BoxGeometry(0.1, 0.09, 0.08), mat('#7d858c', STEEL), 0, -0.44));
  g.userData.reach = 0.5;
  return g;
}
function makeDrill() {
  const g = new THREE.Group();
  const dark = mat('#2f353b', { metalness: 0.6, roughness: 0.45 });
  const bit = part(new THREE.ConeGeometry(0.062, 0.3, 5), new THREE.MeshStandardMaterial({ ...STEEL, flatShading: true }), 0, -0.5); bit.rotation.x = Math.PI;
  g.add(part(new THREE.CapsuleGeometry(0.095, 0.16, 4, 10), '#f2c230', 0, -0.12), part(new THREE.BoxGeometry(0.4, 0.05, 0.05), dark, 0, 0.09), part(new THREE.CylinderGeometry(0.07, 0.085, 0.1, 10), dark, 0, -0.3), bit);
  g.userData = { bit, reach: 0.62 };
  return g;
}
// The thermal lance: a tank, a long tube and a point that is always lit. tipped: the tungsten point.
function makeLance(tipped) {
  const g = new THREE.Group();
  const dark = mat('#3a4047', { metalness: 0.8, roughness: 0.35 });
  const bit = part(new THREE.ConeGeometry(tipped ? 0.055 : 0.04, tipped ? 0.24 : 0.18, 8), new THREE.MeshBasicMaterial({ color: tipped ? '#e4ebff' : '#ffd898' }), 0, -0.6); bit.rotation.x = Math.PI;
  g.add(part(new THREE.CylinderGeometry(0.08, 0.08, 0.26, 10), mat(tipped ? '#5f74c4' : '#d9763a', { roughness: 0.4, metalness: 0.5 }), 0, 0.02), part(new THREE.CylinderGeometry(0.026, 0.034, 0.46, 6), dark, 0, -0.3), part(new THREE.BoxGeometry(0.22, 0.045, 0.045), dark, 0, -0.14), bit);
  g.userData = { bit, reach: 0.72, lit: true };
  return g;
}

const UP = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
// Stretch a unit-long limb between two points.
function span(limb, a, b) {
  _d.subVectors(b, a); const len = _d.length();
  limb.position.addVectors(a, b).multiplyScalar(0.5); limb.scale.y = Math.max(0.2, len);
  limb.quaternion.setFromUnitVectors(UP, _d.divideScalar(len || 1));
}

const SCARF = 6;

export function createDigger(scene) {
  const root = new THREE.Group();      // sits at the centre of the digger's cell
  const body = new THREE.Group();      // turned to face left or right, squashed on landing
  const headG = new THREE.Group();
  root.add(body); root.scale.setScalar(1.12);
  scene.add(root);

  // the parka: quilted, and wider at the bottom than a person is
  const quilt = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; quilt.push(new THREE.Vector2((0.235 - t * 0.085) * (1 + 0.075 * Math.abs(Math.sin(t * Math.PI * 4))) * Math.sqrt(Math.min(1, (1.02 - t) * 9)), -0.33 + t * 0.44)); }
  const coat = mat(ORANGE, { roughness: 0.7 }), fur = mat(CREAM, { roughness: 1 }), dark = mat('#232a31'), pale = mat('#f4f1e4', { emissive: '#f4f1e4', emissiveIntensity: 0.35 });
  const boot = new THREE.CapsuleGeometry(0.068, 0.07, 3, 8); boot.scale(1, 1, 1.35);
  const legL = part(boot, dark, -0.095, -0.4, 0.02), legR = part(boot, dark, 0.095, -0.4, 0.02);
  const trim = (r, tube) => new THREE.TorusGeometry(r, tube, 7, 18);
  const hem = part(trim(0.215, 0.036).rotateX(Math.PI / 2), fur, 0, -0.32);
  const stripe = part(new THREE.CylinderGeometry(0.225, 0.236, 0.05, 18, 1, true), pale, 0, -0.17);
  const pack = part(new THREE.BoxGeometry(0.28, 0.3, 0.15), '#46525d', 0, -0.06, -0.24);
  const straps = part(new THREE.BoxGeometry(0.3, 0.05, 0.17), '#8a6238', 0, 0.0, -0.24);
  body.add(legL, legR, part(new THREE.LatheGeometry(quilt, 18), coat), hem, stripe, pack, straps, headG);
  // what is in the pack, in the colours of what it is
  const oreColor = { coal: '#2c313d', iron: '#c8572c', copper: '#35c2a2', tungsten: '#c5d0ff', nickel: '#f2d25a' };
  const lump = new THREE.IcosahedronGeometry(0.066, 0);
  const cargo = Array.from({ length: 8 }, (_, i) => { const m = part(lump, new THREE.MeshStandardMaterial({ color: '#888', roughness: 0.45, metalness: 0.4, flatShading: true }), ((i % 4) - 1.5) * 0.068, 0.12 + Math.floor(i / 4) * 0.075, -0.25 + (i % 2) * 0.05); m.rotation.set(i, i * 2, 0); m.visible = false; body.add(m); return m; });

  // the head: hood, fur, goggles, and a helmet on top of all of it
  headG.position.y = 0.21;
  const goggle = new THREE.MeshStandardMaterial({ color: '#0f2a33', roughness: 0.12, metalness: 0.3, emissive: '#4fd4ea', emissiveIntensity: 0.75 });
  const lensGeo = new THREE.SphereGeometry(0.062, 12, 8); lensGeo.scale(1, 1, 0.55);
  const helmetMat = mat('#f7c52e', { roughness: 0.35 });
  const face = part(new THREE.SphereGeometry(0.132, 14, 10), '#e7b592', 0, -0.005, 0.055);
  const scarfWrap = part(trim(0.125, 0.052).rotateX(Math.PI / 2), mat('#1f9fb4', { roughness: 0.95 }), 0, -0.135, 0.02);
  headG.add(
    part(new THREE.SphereGeometry(0.185, 16, 12), coat, 0, 0, -0.025), face,
    part(trim(0.142, 0.042), fur, 0, 0, 0.112),
    part(lensGeo, goggle, -0.058, 0.012, 0.172), part(lensGeo, goggle, 0.058, 0.012, 0.172),
    part(new THREE.BoxGeometry(0.27, 0.036, 0.03), dark, 0, 0.012, 0.145),
    part(new THREE.SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.46), helmetMat, 0, 0.055, 0),
    part(new THREE.CylinderGeometry(0.222, 0.222, 0.024, 18), helmetMat, 0, 0.075, 0.018),
    part(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12).rotateX(Math.PI / 2), dark, 0, 0.165, 0.175),
    scarfWrap,
  );
  const lens = part(new THREE.CircleGeometry(0.042, 14), new THREE.MeshBasicMaterial({ color: '#fff6dc' }), 0, 0.165, 0.202); headG.add(lens);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: '#ffdf9e', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
  halo.scale.setScalar(0.62); halo.position.set(0, 0.165, 0.25); headG.add(halo);

  // arms and tools live outside the body so that they point at the rock whichever way the body is turned
  const work = new THREE.Group(); root.add(work);
  const tools = [makeShovel(), makePick(), makeDrill(), makeLance(false), makeLance(true)];
  tools.forEach((t) => { t.visible = false; work.add(t); });
  const sleeve = new THREE.CapsuleGeometry(0.062, 0.88, 3, 8); sleeve.scale(1, 0.94, 1);
  const armL = part(sleeve, coat), armR = part(sleeve, coat);
  const mitt = new THREE.SphereGeometry(0.07, 9, 7), handL = part(mitt, dark), handR = part(mitt, dark);
  root.add(armL, armR, handL, handR);

  // the tail of the scarf: a strip hung from the neck, dragged about by everything the digger does
  const tail = Array.from({ length: SCARF }, () => ({ x: 0, y: 0, ox: 0, oy: 0 })), ribbon = new Float32Array(SCARF * 6), index = [];
  for (let i = 0; i < SCARF - 1; i++) { const o = i * 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  const tailGeo = new THREE.BufferGeometry(); tailGeo.setAttribute('position', new THREE.BufferAttribute(ribbon, 3)); tailGeo.setIndex(index);
  tailGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(SCARF * 6).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  const tailMesh = new THREE.Mesh(tailGeo, new THREE.MeshStandardMaterial({ color: '#25aabf', roughness: 0.95, side: THREE.DoubleSide })); tailMesh.frustumCulled = false; scene.add(tailMesh);
  let hung = false;

  const lamp = new THREE.PointLight('#ffd7a0', 0, 8, 1.5);
  lamp.position.set(0, 0.25, 1.1);
  root.add(lamp);

  // safety line: drawn when climbing or on the hoist
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 4), new THREE.MeshBasicMaterial({ color: '#4a5258' }));
  line.visible = false;
  scene.add(line);

  let squash = 0, walk = 0, turn = 0.55, lean = 0, swing = 0.5, reach = 0, idle = 0, flinch = 0, tilt = 0, recoil = 0;
  const C = { coat: new THREE.Color(ORANGE), suit: new THREE.Color(SUIT), hot: new THREE.Color('#ff3a10') };

  function dragScarf(dt, time, x, y, facing) {
    const seg = 0.058;
    if (!hung || Math.hypot(tail[0].x - x, tail[0].y - y) > 3) { hung = true; tail.forEach((p, i) => { p.x = p.ox = x - facing * i * 0.03; p.y = p.oy = y - i * seg; }); }
    if (dt > 0) {
      for (const p of tail) { const vx = (p.x - p.ox) * 0.9, vy = (p.y - p.oy) * 0.9; p.ox = p.x; p.oy = p.y; p.x += vx - facing * (4 + 3 * Math.sin(time * 2.3)) * dt * dt; p.y += vy - 7 * dt * dt; }
      for (let n = 0; n < 4; n++) {
        tail[0].x = x; tail[0].y = y;
        for (let i = 1; i < SCARF; i++) { const p = tail[i - 1], q = tail[i], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1e-4, k = (d - seg) / d; if (i === 1) { q.x -= dx * k; q.y -= dy * k; } else { p.x += dx * k * 0.5; p.y += dy * k * 0.5; q.x -= dx * k * 0.5; q.y -= dy * k * 0.5; } }
      }
    }
    for (let i = 0; i < SCARF; i++) {
      const p = tail[i], q = tail[Math.min(SCARF - 1, i + 1)], r = tail[Math.max(0, i - 1)], dx = q.x - r.x, dy = q.y - r.y, d = Math.hypot(dx, dy) || 1, w = 0.042 + i * 0.004;
      ribbon.set([p.x - (dy / d) * w, p.y + (dx / d) * w, 0.02 - i * 0.012, p.x + (dy / d) * w, p.y - (dx / d) * w, 0.02 - i * 0.012], i * 6);
    }
    tailGeo.attributes.position.needsUpdate = true;
  }

  return {
    root, lamp,
    land(speed) { squash = Math.min(0.42, speed / 34); },
    struck(weight) { recoil = Math.max(recoil, weight); },
    update(dt, sim, time) {
      const { rt, state } = sim, ease = (rate) => Math.min(1, dt * rate);
      const X = wx(rt.px), Y = -(rt.py + 0.5);
      const moving = !!rt.move, hoisting = rt.mode === 'hoisting' || rt.mode === 'descending', falling = rt.falling;
      const powered = state.tool >= 2;
      tools.forEach((t, i) => { t.visible = i === state.tool; });
      const tool = tools[state.tool], f = rt.facing;
      const { x: ax, y: ay } = rt.aim;

      // standing about: a look round, then a look at whoever is holding the phone
      const busy = moving || rt.striking || falling || hoisting;
      idle = busy ? 0 : idle + dt;
      const bored = rt.mode === 'title' ? 0.75 : idle > 3 ? 0.5 + 0.5 * Math.sin(idle * 0.9 - 2.7) : 0;
      turn += (f * 0.62 * (1 - bored) - (bored ? Math.sin(time * 0.7) * 0.25 : 0) - turn) * ease(12);
      body.rotation.y = turn;

      // something overhead is about to come down
      const danger = rt.boulders.some((b) => b.x === rt.cx && b.y < rt.cy && rt.cy - b.y < 9);
      flinch += ((danger ? 1 : 0) - flinch) * ease(16);

      walk += dt * (moving ? 17 : 0);
      const stride = moving ? Math.sin(walk) : 0, climb = moving && ay < 0;
      legL.position.y = -0.4 + Math.max(0, stride) * 0.09; legR.position.y = -0.4 + Math.max(0, -stride) * 0.09;
      legL.position.z = 0.02 + stride * 0.08; legR.position.z = 0.02 - stride * 0.08;
      if (falling) { legL.position.y = -0.35; legR.position.y = -0.42; }
      const bob = moving ? Math.abs(Math.cos(walk)) * 0.045 : Math.sin(time * 2.2) * 0.007;

      squash += (0 - squash) * ease(11); recoil += (0 - recoil) * ease(18);
      const crush = squash + flinch * 0.16 + (powered && rt.striking ? Math.sin(time * 90) * 0.012 : 0) - (falling ? Math.min(0.16, rt.vy * 0.011) : 0);
      body.scale.set(1 + crush * 0.55, 1 - crush, 1 + crush * 0.55);
      body.position.y = bob - Math.max(0, crush) * 0.42;
      lean += ((rt.striking ? ax * -0.16 + recoil * 0.1 : moving ? ax * -0.17 : 0) - lean) * ease(14);
      root.rotation.z = lean * 0.7;
      root.position.set(X - ax * recoil * 0.05, Y + ay * recoil * 0.05, 0.12);

      // the head goes where the work is
      const look = flinch > 0.3 ? -0.65 : rt.striking || moving ? ay * 0.42 : bored * -0.08;
      tilt += (look - tilt) * ease(13);
      headG.rotation.x = tilt; headG.position.y = 0.21 - Math.max(0, tilt) * 0.05;
      headG.rotation.y = bored ? 0 : Math.sin(time * 0.6) * 0.05;

      // ---- the tool: aimed in the plane of the rock ----
      let to = f * 0.62, out = 0;                                       // carried
      if (rt.striking) {
        to = ay > 0 ? 0 : ay < 0 ? f * Math.PI : f * Math.PI / 2;
        if (powered) { to += Math.sin(time * 95) * 0.025; out = 0.10 + Math.sin(time * 70) * 0.014; }
        else {
          const p = rt.swingPhase, up = p < 0.55 ? Math.sin((p / 0.55) * Math.PI / 2) : Math.cos(Math.min(1, (p - 0.55) / 0.35) * Math.PI / 2);
          to += (ay < 0 ? -1 : 1) * f * up * (state.tool ? 1.55 : 0.75);
          out = state.tool ? 0.05 : 0.1 - up * 0.2;                     // a shovel is driven, a pick is swung
        }
        out += sim.damageOf(rt.cx + ax, rt.cy + ay) * 0.2;
      } else if (falling || climb) to = f * 2.5;
      else if (hoisting) to = f * 0.3;
      else if (moving) to = f * (0.9 + stride * 0.1);
      swing += (to - swing) * (rt.striking && !powered ? ease(60) : ease(16));
      reach += (out - reach) * ease(40);
      const base = 0.10 + reach, sx = Math.sin(swing), sy = -Math.cos(swing);
      work.position.set(sx * base + (rt.striking ? 0 : f * 0.1), sy * base - 0.09 + bob, 0.27); work.rotation.z = swing;
      if (powered) {
        const { bit, lit } = tool.userData;
        if (rt.striking) { bit.rotation.y += dt * 60; if (lit) bit.scale.setScalar(1.15 + Math.sin(time * 60) * 0.3); } else if (lit) bit.scale.setScalar(0.75 + Math.sin(time * 14) * 0.06);
      }
      // both hands on it, one up the shaft from the other; on the hoist, one hand is for the rope
      const at = (along, side, out) => out.set(work.position.x + sx * along + Math.cos(swing) * side, work.position.y + sy * along + Math.sin(swing) * side, 0.29);
      at(powered ? -0.08 : -0.13, powered ? -0.13 : 0, _a); at(powered ? (state.tool > 2 ? 0.14 : -0.08) : 0.12, powered ? (state.tool > 2 ? 0.05 : 0.13) : 0, _b);
      if (hoisting || climb) _a.set(0.02, 0.47 + (climb ? stride * 0.08 : 0), 0.12);
      if (flinch > 0.3 && !rt.striking) { _a.set(-0.13, 0.5, 0.16); _b.set(0.13, 0.5, 0.16); }
      const cos = Math.cos(turn), shoulder = 0.17;
      handL.position.copy(_a); handR.position.copy(_b);
      _d.set(-shoulder * cos, 0.02 + body.position.y, 0.06 + shoulder * Math.sin(turn)); const l = _d.clone(); span(armL, l, handL.position);
      l.set(shoulder * cos, 0.02 + body.position.y, 0.06 - shoulder * Math.sin(turn)); span(armR, l, handR.position);

      // the pack shows what it is carrying
      const n = state.built.lift ? 0 : packCount(state), show = Math.min(cargo.length, n);
      const kinds = ITEMS.flatMap((k) => Array(state.pack[k]).fill(k));
      cargo.forEach((m, i) => { m.visible = i < show; if (m.visible) m.material.color.set(oreColor[kinds[Math.floor(i * n / show)]]); });

      // cooked, or dressed for it
      const cooked = Math.max(0, (rt.heat - 0.3) / 0.7);
      coat.color.copy(state.suit ? C.suit : C.coat).lerp(C.hot, cooked * 0.55); coat.metalness = state.suit ? 0.35 : 0;
      coat.emissive.setRGB(cooked * 0.5, cooked * 0.05, 0);
      goggle.emissive.set('#4fd4ea').lerp(C.hot, Math.min(1, cooked * 1.3));

      const underground = rt.py > -0.6;
      lamp.intensity += ((underground ? 6.5 + state.lampTier * 1.6 : 0) - lamp.intensity) * ease(4);
      lamp.distance = LAMP_RADII[state.lampTier] * 1.8 + 2;
      lamp.position.x = f * 0.25 + ax * 0.35; lamp.position.y = 0.3 - ay * 0.4;
      halo.material.opacity = Math.min(1, lamp.intensity / 6) * 0.55;

      const roped = hoisting || climb;
      line.visible = roped && rt.py > -1;
      if (line.visible) { const len = 26; line.scale.y = len; line.position.set(X + 0.02, Y + 0.45 + len / 2, 0.1); }
      root.visible = rt.mode !== 'incident' || Math.sin(time * 40) > 0;
      tailMesh.visible = root.visible;
      dragScarf(dt, time, X - f * 0.1, Y + 0.09 + body.position.y, f);
    },
  };
}
