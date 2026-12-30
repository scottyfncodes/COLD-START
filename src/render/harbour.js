// The town across the water, the ferry, and the people: what the dig is for. A row of lit windows on a dark
// headland that goes out house by house, and a sheet of water that goes white. town.js says what is so;
// this only draws it.

import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';
import { TOWN } from '../game/config.js';
import { townOf } from '../game/town.js';
import { softDot } from './textures.js';

export const SHORE_Z = -27.5;            // where the camp's ground stops
const LANE_Z = SHORE_Z - TOWN.lane_m;    // where the ferry runs
const STUCK_X = -4.6;                    // and where it is when it cannot: in plain sight from the camp

const tint = (geo, color) => {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv');
  return g;
};
const block = (w, h, d, color, x, y, z) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const painted = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, ...opts });
// a pitched roof, one metre each way, ridge along x
function gable() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1); g.rotateX(Math.PI / 2); g.rotateY(Math.PI / 2);
  g.computeBoundingBox(); const b = g.boundingBox, s = b.getSize(new THREE.Vector3());
  g.translate(0, -b.min.y, 0); g.scale(1 / s.x, 1 / s.y, 1 / s.z);
  return g;
}

// x, z, width, wall height, colour. The quay first, then the street above it.
const HOUSES = [
  [-22.5, -59, 3.4, 2.3, '#8e4038'], [-18.9, -58.6, 2.8, 2.7, '#c2a468'], [-15.8, -58.4, 3.2, 2.2, '#5d7282'], [-12.4, -58.6, 2.9, 2.8, '#9c4a3c'], [-9.2, -59, 3.2, 2.2, '#cfc6b4'],
  [-20.6, -64, 3.2, 2.5, '#6a7f77'], [-16.9, -64.6, 3.0, 2.3, '#b98a46'], [-10.8, -64.2, 3.0, 2.4, '#7a4640'],
];
const SCHOOL = [-13.8, -66.5, 3.6, 2.9, '#d8d2c4'];
const HILL = { x: -16, z: -68, rx: 17, ry: 6.2, rz: 13.5, y: -2.4 };
const hillAt = (x, z) => {
  const k = 1 - ((x - HILL.x) / HILL.rx) ** 2 - ((z - HILL.z) / HILL.rz) ** 2;
  return Math.max(0.1, HILL.y + HILL.ry * Math.sqrt(Math.max(0, k)));
};
const LIGHTHOUSE = { x: -3.6, z: -56 };

// People, in five draws however many there are. The same build as the digger: a coat with a head on it.
const COATS = ['#7d3b46', '#3f6472', '#a8873f', '#56664a', '#6d5a78', '#8a5a3c', '#45557c', '#93694f'];
const HATS = ['#e4d9c2', '#c8553d', '#2f4858', '#d9a441', '#7fa08c'];
function people(max) {
  const std = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
  const coat = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.25, 0.5, 9).translate(0, 0.45, 0), new THREE.SphereGeometry(0.13, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.7, 0)]);
  const legs = mergeGeometries([new THREE.CylinderGeometry(0.06, 0.07, 0.24, 6).translate(-0.09, 0.12, 0), new THREE.CylinderGeometry(0.06, 0.07, 0.24, 6).translate(0.09, 0.12, 0)]);
  const hat = mergeGeometries([new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.93, 0), new THREE.SphereGeometry(0.05, 6, 5).translate(0, 1.11, 0), new THREE.TorusGeometry(0.13, 0.045, 5, 10).rotateX(Math.PI / 2).translate(0, 0.77, 0)]);
  const head = new THREE.SphereGeometry(0.145, 10, 8).translate(0, 0.9, 0);
  const arm = new THREE.CapsuleGeometry(0.052, 0.26, 2, 6).translate(0, -0.15, 0);
  const mesh = (geo, color, n = max) => { const m = new THREE.InstancedMesh(geo, std(color), n); m.frustumCulled = false; m.count = 0; return m; };
  const coats = mesh(coat, '#ffffff'), hats = mesh(hat, '#ffffff'), heads = mesh(head, '#d8a684'), boots = mesh(legs, '#23262b'), arms = mesh(arm, '#ffffff', max * 2);
  const group = new THREE.Group(); group.add(coats, hats, heads, boots, arms);
  const c = new THREE.Color();
  const root = new THREE.Object3D(), limb = new THREE.Object3D(); root.add(limb);
  let n = 0;
  return {
    group,
    begin() { n = 0; },
    // who: picks the clothes. turn: 0 faces the camera. raise: 0 arms down .. 1 arms up. warm: hands out in front.
    put(who, x, y, z, { turn = 0, lean = 0, nod = 0, raise = 0, warm = 0, size = 1, coat: own = null } = {}) {
      if (n >= max) return;
      root.position.set(x, y, z); root.rotation.set(nod, turn, lean, 'YXZ'); root.scale.setScalar(size * (0.92 + ((who * 7) % 5) * 0.045));
      root.updateMatrixWorld(true);
      for (const m of [coats, hats, heads, boots]) m.setMatrixAt(n, root.matrixWorld);
      coats.setColorAt(n, c.set(own || COATS[who % COATS.length])); hats.setColorAt(n, c.set(HATS[(who * 3 + 1) % HATS.length]));
      for (const s of [-1, 1]) {
        limb.position.set(s * 0.15, 0.66, 0.02);
        limb.rotation.set(-warm * 1.35, 0, s * (0.28 + raise * 2.45));
        limb.updateMatrixWorld(true);
        const i = n * 2 + (s > 0 ? 1 : 0);
        arms.setMatrixAt(i, limb.matrixWorld); arms.setColorAt(i, c.set(own || COATS[who % COATS.length]).multiplyScalar(0.86));
      }
      n++;
    },
    end() {
      for (const m of [coats, hats, heads, boots, arms]) {
        m.count = m === arms ? n * 2 : n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    },
  };
}

// The queue for the radiator: three with their hands on it, and the rest back round the office towards the water.
const QUEUE = [[-4.95, -2.62, Math.PI, 1], [-4.3, -2.55, Math.PI + 0.2, 1], [-3.6, -2.62, Math.PI - 0.15, 1],
  [-2.75, -2.75, -1.9, 0], [-2.15, -3.05, -1.75, 0], [-1.62, -3.75, -2.4, 0], [-1.3, -4.9, -2.8, 0], [-1.05, -6.3, -2.9, 0], [-0.7, -8, -2.8, 0]];
// Who goes round where, on the ice: centre, radii, and how fast. Left of the ferry, in front of it, and out past the board.
const LAPS = [[-10.5, -46, 2.6, 3, 0.34], [-8.6, -44, 3.4, 2.4, -0.27], [-10, -49, 3.2, 2, 0.22], [-3.4, -39.5, 2.2, 1.4, 0.3], [4.2, -45, 3, 3.4, -0.3], [11.5, -45, 3, 3, 0.26], [1.8, -50, 4.4, 2.4, 0.24]];
// And everybody, on the day it starts.
const CROWD = [[-1.35, -0.95], [1.45, -0.9], [-2.3, -1.2], [2.35, -1.15], [-3.3, -0.9], [3.35, -1.0], [-0.95, -2.7], [1.0, -2.8], [-4.35, -1.3], [4.4, -1.5], [-2.8, -2.4], [2.6, -2.2], [-5.3, -1.0], [5.4, -1.2], [-1.8, -3.2], [-3.9, -2.5]];

export function createHarbour(group, seaMat, fx, dot = softDot()) {
  // ---- the headland and what stands on it ----
  const hillMat = new THREE.MeshStandardMaterial({ color: '#6b6f78', roughness: 1, flatShading: true });
  const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
  hill.position.set(HILL.x, HILL.y, HILL.z); hill.scale.set(HILL.rx, HILL.ry, HILL.rz); group.add(hill);
  const spit = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
  spit.position.set(LIGHTHOUSE.x, -0.9, LIGHTHOUSE.z); spit.scale.set(3.4, 1.3, 2.6); group.add(spit);

  const all = [...HOUSES, SCHOOL], parts = [], panes = [];
  for (const [x, z, w, h, color] of all) {
    const y = hillAt(x, z);
    parts.push(block(w, h + 1.6, 2.6, color, x, y + h / 2 - 0.8, z), block(0.34, 1.1, 0.34, '#4a3f3b', x + w * 0.26, y + h + 1.0, z - 0.2), block(0.5, 1.0, 0.06, '#2c2a2b', x - w * 0.02, y + 0.5, z + 1.32));
    for (const k of w > 3.1 ? [-0.34, 0.34] : [-0.3, 0.3]) panes.push([x + k * w, y + h * 0.42, z + 1.34]);
    if (h > 2.4) panes.push([x, y + h * 0.84, z + 1.34]);
  }
  // the school has the only bell, and the lighthouse the only paint
  const sy = hillAt(SCHOOL[0], SCHOOL[1]) + SCHOOL[3];
  parts.push(block(1.0, 2.6, 1.0, SCHOOL[4], SCHOOL[0], sy + 1.2, SCHOOL[1]));
  parts.push(tint(new THREE.ConeGeometry(0.86, 1.5, 4).rotateY(Math.PI / 4).translate(SCHOOL[0], sy + 3.2, SCHOOL[1]), '#3d4b55'));
  // the quay, and the ferry's landing on it
  parts.push(block(18, 0.9, 1.6, '#5a5049', -15.8, 0.05, -56.6));
  for (let i = 0; i < 5; i++) parts.push(tint(new THREE.CylinderGeometry(0.72 - i * 0.07, 0.79 - i * 0.07, 1.05, 10).translate(LIGHTHOUSE.x, 0.8 + i * 1.05, LIGHTHOUSE.z), i % 2 ? '#b8402f' : '#e8e4da'));
  parts.push(tint(new THREE.CylinderGeometry(0.42, 0.42, 0.7, 8).translate(LIGHTHOUSE.x, 6.0, LIGHTHOUSE.z), '#20262b'), tint(new THREE.ConeGeometry(0.62, 0.55, 8).translate(LIGHTHOUSE.x, 6.6, LIGHTHOUSE.z), '#b8402f'));
  const town = new THREE.Mesh(mergeGeometries(parts), painted()); group.add(town);

  const roofs = new THREE.InstancedMesh(gable(), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), all.length);
  const o = new THREE.Object3D(), c = new THREE.Color(), SLATE = ['#64727e', '#94594c', '#736a76'], SNOW = new THREE.Color('#e6edf3').multiplyScalar(1.7);      // it faces away from the sun
  all.forEach(([x, z, w, h], i) => { o.position.set(x, hillAt(x, z) + h - 0.02, z); o.rotation.set(0, 0, 0); o.scale.set(w + 0.5, 1.5, 3.2); o.updateMatrix(); roofs.setMatrixAt(i, o.matrix); roofs.setColorAt(i, c.set(SLATE[i % 3])); });
  roofs.frustumCulled = false; group.add(roofs);

  // windows: one pane each, and the light round it
  const pane = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.62, 0.72), new THREE.MeshBasicMaterial(), panes.length);
  panes.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.scale.set(1, 1, 1); o.updateMatrix(); pane.setMatrixAt(i, o.matrix); pane.setColorAt(i, c.set('#ffffff')); });
  pane.frustumCulled = false; group.add(pane);
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(panes.flatMap(([x, y, z]) => [x, y, z + 0.3]), 3));
  haloGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(panes.length * 3), 3));
  const halo = new THREE.Points(haloGeo, new THREE.PointsMaterial({ map: dot, size: 3.4, vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.frustumCulled = false; group.add(halo);
  // The order they go out in: scattered. The school keeps its own on until the notice goes up (stage four),
  // and by then there are only two or three others.
  const school = panes.length - (SCHOOL[2] > 3.1 ? 3 : 2);
  const order = panes.map((_, i) => ({ i, k: i >= school ? -1 : Math.abs(Math.sin(i * 91.7)) })).sort((a, b) => a.k - b.k).map((p) => p.i);
  const rank = []; order.forEach((i, n) => { rank[i] = (n + 0.5) / order.length; });
  for (const i of order.slice(3, 6)) rank[i] -= 3 / order.length;
  for (let i = school; i < panes.length; i++) rank[i] = 0.17 + (i - school) * 0.01;

  const beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: '#ffe9b8', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  beam.position.set(LIGHTHOUSE.x, 6.05, LIGHTHOUSE.z + 0.6); group.add(beam);

  // ---- the ferry ----
  const ferry = new THREE.Group();
  const keel = new THREE.CylinderGeometry(1, 0.8, 1, 4, 1).rotateY(Math.PI / 4); keel.scale(4.2, 1.15, 1.35);
  ferry.add(new THREE.Mesh(mergeGeometries([
    tint(keel.translate(0, 0.35, 0), '#27394a'), block(5.9, 0.16, 1.9, '#d9d4c8', 0, 0.98, 0), block(3.7, 0.95, 1.4, '#e8e4da', -0.2, 1.5, 0), block(1.5, 0.8, 1.2, '#e8e4da', 0.7, 2.35, 0),
    block(1.7, 0.12, 1.4, '#7c3128', 0.7, 2.8, 0), tint(new THREE.CylinderGeometry(0.3, 0.34, 1.5, 9).translate(-1.1, 2.7, 0), '#b8402f'), block(0.07, 1.6, 0.07, '#3d454d', 2.4, 1.8, 0),
  ]), painted()));
  const portMat = new THREE.MeshBasicMaterial({ color: '#ffd18a' });
  const port = new THREE.PlaneGeometry(0.42, 0.4);
  ferry.add(new THREE.Mesh(mergeGeometries([-1.6, -0.9, -0.2, 0.5, 1.2].map((x) => port.clone().translate(x, 1.55, 0.71)).concat([port.clone().scale(1.9, 1, 1).translate(0.75, 2.42, 0.61)])), portMat));
  // snow, once it has been there a while: along the hull, on the deck, on the roof
  const heap = (w, h, d, x, y, z) => new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(w, h, d).translate(x, y, z);
  const drift = new THREE.Mesh(mergeGeometries([heap(3.7, 0.5, 1.2, -0.7, 0, 0.9), heap(1.5, 0.75, 1, 2.0, 0, 0.8), heap(1.0, 0.24, 0.8, 0.7, 2.84, 0), heap(1.3, 0.2, 0.75, -1.1, 1.96, 0.1), heap(0.7, 0.3, 0.8, 2.4, 1.02, 0)]), new THREE.MeshStandardMaterial({ color: '#dfe8f0', roughness: 1, flatShading: true }));
  drift.position.y = -0.3; ferry.add(drift);
  ferry.position.set(STUCK_X, -0.35, LANE_Z); group.add(ferry);
  let way = 1, speed = 0, seen = -Infinity, smokeT = 0, lit = -1, white = -1;

  // ---- people ----
  const crowd = people(30); group.add(crowd.group);

  // A snowman, once there is snow enough. Somebody has lent it a helmet. It does not outlast the heat.
  const snowMat = new THREE.MeshStandardMaterial({ color: '#eef3f6', roughness: 1 });
  const snowman = new THREE.Group(), ball = new THREE.SphereGeometry(1, 14, 10);
  const balls = [[0.34, 0.3], [0.25, 0.78], [0.18, 1.12]].map(([r, y]) => { const m = new THREE.Mesh(ball, snowMat); m.scale.setScalar(r); m.position.y = y; snowman.add(m); return m; });
  const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ff8a2a', roughness: 0.8 })); snowman.add(carrot);
  const eyes = new THREE.Mesh(mergeGeometries([-1, 1].map((s) => new THREE.SphereGeometry(0.024, 6, 5).translate(s * 0.065, 0.05, 0.165))), new THREE.MeshBasicMaterial({ color: '#14181b' })); snowman.add(eyes);
  const helmet = new THREE.Mesh(mergeGeometries([new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.CylinderGeometry(0.235, 0.235, 0.025, 14)]), new THREE.MeshStandardMaterial({ color: '#f2b632', roughness: 0.5 })); snowman.add(helmet);
  snowman.position.set(2.75, 0, -2.2); snowman.rotation.y = -0.3; group.add(snowman);

  const uniforms = seaMat.uniforms;
  // it is dusk when the page opens: the windows come on one after another (or are simply on)
  const dusk = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2.4;

  return {
    update(dt, time, state, freeze, warmth, groundColor) {
      const t = townOf(state), lights = dusk ? t.lights * Math.min(1, Math.max(0, time - 0.4) / dusk) : t.lights;
      uniforms.uIce.value = t.ice; uniforms.uBroken.value = t.broken; uniforms.uTown.value = lights * (1 - t.spring * 0.9);
      hillMat.color.copy(groundColor).multiplyScalar(0.86);

      if (Math.abs(lights - lit) > 0.004) {
        lit = lights;
        const glow = haloGeo.attributes.color;
        for (let i = 0; i < panes.length; i++) {
          const on = THREE.MathUtils.clamp((lights - rank[i]) * 14 + 0.5, 0, 1);
          pane.setColorAt(i, c.set('#1b2530').lerp(tmpWarm, on));
          glow.setXYZ(i, on, on * 0.56, on * 0.2);
        }
        pane.instanceColor.needsUpdate = true; glow.needsUpdate = true;
      }
      halo.material.opacity = 0.6 * (1 - t.spring * 0.85);
      const cover = Math.min(1, 0.25 + freeze * 1.5) * (1 - t.spring);
      if (Math.abs(cover - white) > 0.01) {
        white = cover;
        for (let i = 0; i < all.length; i++) roofs.setColorAt(i, c.set(SLATE[i % 3]).lerp(SNOW, cover * (0.88 + 0.12 * Math.sin(i * 5))));
        roofs.instanceColor.needsUpdate = true;
      }
      // once every six seconds it is pointing this way
      const sweep = Math.max(0, Math.cos(time * 1.05)) ** 14;
      beam.material.opacity = (0.3 + 0.7 * sweep) * (1 - t.spring * 0.8); beam.scale.setScalar(1.6 + sweep * 5.5);

      // the ferry: back and forth, slower as the water stiffens, and then not
      const stuck = t.ferry === 'stuck';
      // nobody was looking: it has got where it was going. If it stops in front of you, it stops there.
      if (state.clock - seen > 4) { speed = 0; if (stuck) ferry.position.x = STUCK_X; }
      seen = state.clock;
      const want = stuck ? 0 : (1.5 - Math.min(1, t.ice / TOWN.lane_m) * 0.9) * way;
      speed += (want - speed) * Math.min(1, dt * (stuck ? 1.6 : 0.8));
      ferry.position.x += speed * dt;
      if (ferry.position.x > 13) way = -1; else if (ferry.position.x < -10) way = 1;
      const list = stuck ? 1 : 0;
      ferry.rotation.y += ((way < 0 ? Math.PI : 0) - ferry.rotation.y) * Math.min(1, dt * 1.2) * (1 - list);
      ferry.rotation.z += ((list ? 0.075 : Math.sin(time * 0.9) * 0.018) - ferry.rotation.z) * Math.min(1, dt * (list ? 0.7 : 3));
      ferry.position.y = -0.35 + (stuck ? 0.12 : Math.sin(time * 1.1) * 0.06);
      const drifted = stuck ? THREE.MathUtils.clamp((freeze - 0.5) * 3, 0, 1) : 0;
      drift.visible = drifted > 0.02; drift.scale.set(1, Math.max(0.05, drifted), 1); drift.position.y = -0.3 * drifted;
      portMat.color.set('#ffd18a').multiplyScalar(stuck ? 0.42 : 1);
      smokeT -= dt;
      if (smokeT <= 0 && dt > 0) {
        smokeT = 0.55;
        if (!stuck) fx.puff(ferry.position.x + (Math.cos(ferry.rotation.y) > 0 ? -1.1 : 1.1), 3.4, '#8d9299', 1, 2.0, LANE_Z);
        const i = Math.floor(Math.abs(Math.sin(time * 31.7)) * all.length) % all.length, [x, z, w, h] = all[i];
        if (t.lights > (i + 0.5) / all.length) fx.puff(x + w * 0.26, hillAt(x, z) + h + 1.9, '#a9b0b8', 1, 2.2, z);
      }

      // ---- who is about ----
      crowd.begin();
      // The people in the queue are the people in the crowd: when it starts, they turn round and run over.
      for (let i = 0; i < Math.max(Math.ceil(t.queue), Math.ceil(t.crowd)); i++) {
        const inQueue = i < t.queue, spot = QUEUE[i] || [CROWD[i][0] * 1.6, CROWD[i][1] - 7, 0, 0];
        const go = ease((t.crowd - i) * TOWN.crowd_s / 1.5);
        if (!inQueue && go <= 0) continue;
        if (go > 0) {
          const [x, z] = CROWD[i], hop = Math.max(0, Math.sin(time * (4.2 + (i % 4) * 0.5) + i * 1.7)), there = go >= 1;
          const glad = i % 3 !== 2;          // some of them only stand there, looking up
          const dx = x - spot[0], dz = z - spot[1];
          crowd.put(i, spot[0] + dx * go, there ? (glad ? hop * 0.16 : 0) : Math.abs(Math.sin(time * 9 + i)) * 0.08, spot[1] + dz * go,
            { turn: there ? -x * 0.09 + Math.sin(i * 7) * 0.35 : Math.atan2(dx, dz), raise: glad ? 0.55 + hop * 0.45 : 0.05, nod: there && !glad ? -0.16 : 0, lean: Math.sin(time * 2 + i) * 0.04 });
          continue;
        }
        const [x, z, turn, warm] = spot, come = ease((t.queue - i) * TOWN.queue_s / 5), shuffle = Math.max(0, Math.sin(time * 1.3 + i * 2.1)) ** 6;
        // up from the water, round the back of the office
        crowd.put(i, x + (1 - come) * (1.2 - x) * 0.8 + Math.sin(time * 0.7 + i) * 0.03, come < 1 ? Math.abs(Math.sin(time * 5)) * 0.04 : shuffle * 0.03, z - (1 - come) * 12,
          { turn: come < 1 ? 0 : turn + Math.sin(time * 0.4 + i * 3) * 0.12, lean: Math.sin(time * 2.6 + i * 1.9) * 0.035, nod: warm ? 0.1 : 0, warm: come < 1 ? 0 : warm ? 1 : 0.35 });
      }
      for (let i = 0; i < t.skaters; i++) {
        const [cx, cz, rx, rz, rate] = LAPS[i], a = time * rate + i * 2.4;
        // one of them has not done this before
        const wobble = i === 3 ? Math.sin(time * 5.1) * 0.22 : Math.sin(time * 1.9 + i) * 0.13;
        crowd.put(i + 11, cx + Math.cos(a) * rx, -0.55, cz + Math.sin(a) * rz, { turn: Math.atan2(-Math.sin(a) * rx * rate, Math.cos(a) * rz * rate), lean: wobble, raise: i === 3 ? 0.38 + Math.sin(time * 6) * 0.1 : 0.1, size: 1.9 });
      }
      // Whoever clocked out: seen once, from behind, going home, a little before Accounts mentions it.
      if (t.leaver >= 0) {
        const step = time * 5;
        crowd.put(5, -0.25 - t.leaver * 1.6, Math.abs(Math.sin(step)) * 0.03, -2.6 - t.leaver * 21, { turn: Math.PI + 0.08, lean: Math.sin(step) * 0.05, coat: '#b06a3c', size: 1.05 });
      }
      crowd.end();

      const built = THREE.MathUtils.clamp((freeze - 0.14) * 12, 0, 1), slump = Math.max(warmth, Math.min(1, t.spring * 3));
      snowman.visible = built > 0.02 && t.spring < 0.98;
      if (snowman.visible) {
        const s = built * (1 - slump * 0.85);
        const tops = [[0.34, 0.3], [0.25, 0.78], [0.18, 1.12]];
        balls.forEach((m, i) => { const [r, y] = tops[i]; m.scale.set(r * (built + slump * 0.55) * (i && slump > 0.75 ? 0.01 : 1), r * Math.max(0.03, s), r * (built + slump * 0.4)); m.position.y = y * s; });
        carrot.position.set(slump * 0.42, Math.max(0.03, 1.12 * s), 0.24 + slump * 0.2); carrot.rotation.y = slump * 1.2;
        eyes.visible = slump < 0.4; eyes.position.y = 1.12 * s;
        helmet.position.set(0, Math.max(0.1, 1.2 * s), 0); helmet.rotation.z = -0.12 - slump * 0.35;
      }
      return t;
    },
  };
}
const ease = (k) => THREE.MathUtils.smoothstep(k, 0, 1);
const tmpWarm = new THREE.Color('#ffc774');
