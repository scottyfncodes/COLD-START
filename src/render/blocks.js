// Everything in the cut that is a thing rather than rock: hatches, relays, boulders, finds, the shaft
// furniture and the paperwork nailed to the edges. The rock, and what is liquid in it, is strata.js,
// which this owns and feeds: where the lamp is, what else glows, and what is being dug.
// Rebuilt only when the world or the window on it changes.

import * as THREE from 'three';
import { RoundedBoxGeometry } from '../../vendor/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from '../../vendor/BufferGeometryUtils.js';
import { WORLD, LAMP_RADII } from '../game/config.js';
import { M, MATERIALS } from '../game/materials.js';
import { signTexture, platingTexture } from './textures.js';
import { createRelics } from './relics.js';
import { createStrata } from './strata.js';

const { width: W, rows: H } = WORLD;
export const wx = (x) => x - (W - 1) / 2;
export const wy = (row) => -(row + 0.5);

// Inside the return line and the supply line only one column is cells: the hatch, and the manway.
// The rest of each is drawn as one piece.
const inLine = (row) => (row >= WORLD.anomalyRow && row < WORLD.deepRow) || (row >= WORLD.valveRow && row < WORLD.mantleRow);
const _m = new THREE.Matrix4(), _c = new THREE.Color(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _z = new THREE.Vector3(0, 0, 1);

// A boulder: a stone that has been rolled about, not a die.
function boulderGeometry() {
  const g = mergeVertices(new THREE.IcosahedronGeometry(0.5, 4).deleteAttribute('normal').deleteAttribute('uv')), pos = g.attributes.position, v = new THREE.Vector3(), uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 7.1 + 1.3) * Math.sin(v.y * 6.3 + 0.4) * Math.sin(v.z * 6.7 + 2.1) + 0.5 * Math.sin(v.x * 13 + v.y * 11 + 0.7);
    v.multiplyScalar(0.96 + n * 0.09); v.y *= 0.94; v.z *= 0.86;
    pos.setXYZ(i, v.x, v.y, v.z); uv[i * 2] = v.x * 0.6 + 0.5; uv[i * 2 + 1] = v.y * 0.6 + 0.5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Something in the rock: a corner of a thing with straight edges, which nothing down here should have.
function findGeometry() {
  return mergeGeometries([
    new RoundedBoxGeometry(0.46, 0.3, 0.3, 2, 0.05).rotateZ(0.24),
    new THREE.TorusGeometry(0.11, 0.028, 6, 12, Math.PI).rotateZ(0.24).translate(-0.045, 0.15, 0).toNonIndexed(),
  ]);
}

export function createBlocks(renderer, scene, assets, state, alight) {
  const group = new THREE.Group();
  scene.add(group);
  const strata = createStrata(renderer, scene, assets, state, createRelics(), alight);

  // The rock leaves no depth, so that what stands in the tunnels can be drawn over it. This does: it
  // keeps the sea and the far island from showing through the ground.
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(1200, 420), new THREE.MeshBasicMaterial({ colorWrite: false }));
  curtain.position.set(0, -210, -0.62); curtain.renderOrder = -4;
  group.add(curtain);
  // looking down into the top of the hole from the camp
  const throat = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.12), new THREE.MeshBasicMaterial({ color: '#0d0906' }));
  throat.rotation.x = -Math.PI / 2; throat.position.set(0, -0.012, -0.06);
  group.add(throat);

  const mesh = (geo, mat, count) => {
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.count = 0;
    group.add(im);
    return im;
  };

  const hatch = mesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.07), new THREE.MeshStandardMaterial({ map: platingTexture(), color: '#e8d6a8', roughness: 0.4, metalness: 0.8 }), 16);
  const finds = mesh(findGeometry(), new THREE.MeshStandardMaterial({ color: '#d8a24a', roughness: 0.35, metalness: 0.75, emissive: '#6b4310', emissiveIntensity: 0.7 }), 16);
  const relayGeo = mergeGeometries([new THREE.BoxGeometry(0.3, 0.42, 0.16), new THREE.TorusGeometry(0.1, 0.025, 6, 14).translate(0, 0.04, 0.09)]);
  const relayMat = new THREE.MeshStandardMaterial({ color: '#9fd8ee', roughness: 0.35, metalness: 0.6, emissive: '#35b8ff', emissiveIntensity: 1.2 });
  const relays = mesh(relayGeo, relayMat, 64);
  const boulders = mesh(boulderGeometry(), new THREE.MeshLambertMaterial({ map: assets.stoneColor, normalMap: assets.stoneNormal, color: new THREE.Color(1.9, 1.75, 1.6) }), 80);
  const snowGeo = new THREE.BoxGeometry(1.02, 0.1, 1.02); snowGeo.translate(0, 0.05, 0);
  const snow = mesh(snowGeo, new THREE.MeshStandardMaterial({ color: '#e8eef0', roughness: 0.85 }), W);
  const lamps = mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }), 24);

  const STRETCHES = [[0, WORLD.anomalyRow], [WORLD.deepRow, WORLD.valveRow], [WORLD.mantleRow, WORLD.coreRow]];
  // Lease posts: hazard-striped edges where the Bureau's paperwork ends.
  const postMat = new THREE.MeshStandardMaterial({ color: '#ff6b1f', roughness: 0.6 });
  for (const [from, to] of STRETCHES) {
    for (const dir of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, to - from, 0.04), postMat);
      post.position.set(dir * (W / 2 + 0.03), -(from + to) / 2, 0.53);
      group.add(post);
    }
  }
  // Depth plates on the left boundary, every ten metres, and the occasional notice.
  const notices = { 5: ['LEASE BOUNDARY', 'DIGGING BEYOND THIS LINE', 'REQUIRES FORM 27-B'], 44: ['YOU ARE HERE.', 'THE CORE IS NOT.'], 77: ['CAUTION', 'GEOLOGY'], 133: ['NO MAP', 'BEYOND THIS POINT'], 181: ['CAUTION', 'STILL GEOLOGY'], 244: ['CAUTION', 'GEOLOGY, LIQUID'], 291: ['YOU ARE HERE.', 'SO IS THE CORE.'] };
  const depthPlates = [], noticePlates = [];
  for (let row = 10; row < WORLD.coreRow; row += 10) {
    if (inLine(row)) continue;
    const tex = signTexture(256, 96, [{ text: `−${row} M`, size: 58 }], { pad: 12, align: 'center' });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.56), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    plate.position.set(-(W / 2) - 0.95, -row, 0.54);
    group.add(plate); depthPlates.push(plate);
  }
  for (const [row, lines] of Object.entries(notices)) {
    const tex = signTexture(384, 192, lines.map((text, i) => ({ text, size: i === 0 ? 46 : 30, color: i === 0 ? '#ff6b1f' : '#eef3f1' })), { pad: 22 });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    plate.position.set(W / 2 + 1.35, -Number(row), 0.54);
    group.add(plate); noticePlates.push(plate);
  }

  // Shaft cable, pump main and thermal riser.
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 5), new THREE.MeshStandardMaterial({ color: '#2a2f34', roughness: 0.5, metalness: 0.6 }));
  group.add(cable);
  // it stops at pump height: any taller and it stands in front of the project board
  const pumpPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, WORLD.aquifer[1] + 2.2, 8), new THREE.MeshStandardMaterial({ color: '#c0703a', roughness: 0.4, metalness: 0.7 }));
  pumpPipe.position.set(W / 2 + 0.2, -(WORLD.aquifer[1] + 2.2) / 2 + 1.2, 0.62);
  group.add(pumpPipe);
  const tapPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, WORLD.anomalyRow + 3, 8), new THREE.MeshStandardMaterial({ color: '#d9763a', roughness: 0.4, metalness: 0.6, emissive: '#ff5a1a', emissiveIntensity: 0.5 }));
  tapPipe.position.set(-(W / 2) - 0.24, -(WORLD.anomalyRow + 3) / 2 + 3, 0.62);
  group.add(tapPipe);
  const buckets = mesh(new THREE.BoxGeometry(0.22, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: '#8a9096', roughness: 0.5, metalness: 0.7 }), 8);

  let dirty = true, rowTop = 0, rowBottom = 30, top = 0, bottom = 30, freeze = 0, portrait = false;
  const slot = new Map();      // cell index -> { id, x, y } for a boulder standing still
  let shaftBottom = -1, still = 0, rocking = false;
  // what is being dug, for the rock to give way under, and the jolt of the last strike
  const jolt = strata.uniforms.uJolt.value;
  const lamp = { x: 0, row: 0, r: 4, power: 0, ax: 0, ay: 1, color: new THREE.Color(1.0, 0.80, 0.55) }, flashLamp = { x: 0, row: 0, r: 7, power: 0, ax: 0, ay: 0, color: new THREE.Color(1.0, 0.72, 0.4) };
  const lampsLit = [lamp, flashLamp];

  function put(im, x, y, z, scale = 1, turn = 0) {
    _p.set(x, y, z); _s.setScalar(scale); _q.setFromAxisAngle(_z, turn);
    _m.compose(_p, _q, _s);
    im.setMatrixAt(im.count, _m);
    return im.count++;
  }

  function placePlates() {
    // On a phone the plates hang in the shaft, so there has to be a shaft there for them to hang in.
    for (const p of depthPlates) {
      const row = -p.position.y, open = (r) => state.cells[r * W + WORLD.shaftX] === M.AIR && state.seen[r * W + WORLD.shaftX];
      p.visible = !portrait || (open(row) && open(row - 1));
    }
  }

  function rebuild() {
    const all = [boulders, snow, lamps, hatch, finds, relays];
    for (const im of all) im.count = 0;
    slot.clear(); strata.glowSrc.length = 0;
    const cells = state.cells, seen = state.seen;
    const y0 = Math.max(0, rowTop), y1 = Math.min(WORLD.coreRow - 1, rowBottom);
    for (let row = y0; row <= y1; row++) {
      for (let x = 0; x < W; x++) {
        const i = row * W + x, mat = cells[i], X = wx(x), Y = wy(row);
        if (row === 0 && mat !== M.AIR) { _p.set(X, 0, 0); _s.set(1, 0.5 + freeze * 2.2, 1); _m.compose(_p, _q.identity(), _s); snow.setMatrixAt(snow.count++, _m); }
        if (!seen[i]) continue;
        if (mat === M.BOULDER) slot.set(i, { id: put(boulders, X, Y, 0, 1, (i * 2.4) % 6.28), x: X, y: Y, turn: (i * 2.4) % 6.28 });
        else if (mat === M.HATCH || mat === M.MANWAY) put(hatch, X, Y, 0);
        else if (mat === M.CURIO) put(finds, X, Y, 0.5);
      }
    }
    still = boulders.count;
    for (const r of state.relays) if (r.y >= y0 && r.y <= y1) { put(relays, wx(r.x) - 0.26, wy(r.y) + 0.12, -0.4); strata.glowSrc.push({ x: wx(r.x) - 0.26, row: r.y + 0.38, r: 0.22, g: 1.0, b: 1.7 }); }
    // the main shaft: how far the cable hangs, and a lamp every 8 m
    shaftBottom = -1;
    for (let row = 0; row < H && cells[row * W + WORLD.shaftX] === M.AIR; row++) shaftBottom = row;
    for (let row = 4; row <= shaftBottom; row += 8) if (row >= y0 && row <= y1) { put(lamps, wx(WORLD.shaftX) + 0.38, wy(row) + 0.2, -0.42); strata.glowSrc.push({ x: wx(WORLD.shaftX) + 0.38, row: row + 0.3, r: 0.85, g: 0.52, b: 0.24 }); }
    cable.visible = shaftBottom >= 0;
    if (cable.visible) { const len = shaftBottom + 1 + 3.4; cable.scale.y = len; cable.position.set(wx(WORLD.shaftX), 3.4 - len / 2, -0.25); }
    placePlates();
    for (const im of all) im.instanceMatrix.needsUpdate = true;
  }

  function placeBoulder(id, x, y, turn) { _p.set(x, y, 0); _s.set(1, 1, 1); _m.compose(_p, _q.setFromAxisAngle(_z, turn), _s); boulders.setMatrixAt(id, _m); }

  return {
    group, strata,
    markDirty() { dirty = true; },
    // A phone shows the lease edge to edge, so the depth plates move onto the shaft's back wall,
    // where they turn up as the shaft is sunk past them; the notices outside the lease stay on wide screens.
    setPortrait(is) {
      portrait = is;
      for (const p of depthPlates) {
        p.position.x = portrait ? wx(WORLD.shaftX) : -(W / 2) - 0.95;
        p.position.z = portrait ? -0.2 : 0.54;          // in front of the hoist cable, behind the digger
        p.scale.setScalar(portrait ? 0.56 : 1);
      }
      for (const p of noticePlates) p.visible = !portrait;
      placePlates();
    },
    setWindow(from, to) {
      top = from; bottom = to;
      from = Math.floor(from) - 2; to = Math.ceil(to) + 2;
      if (from !== rowTop || to !== rowBottom) { rowTop = from; rowBottom = to; rebuild(); }
    },
    // with a new core running the strip of snow along the top of the lease is grass
    setSpring(s) { snow.material.color.set('#e8eef0').lerp(_c.set('#6f9a4e'), s); },
    setFreeze(f) { if (Math.abs(f - freeze) > 0.04) { freeze = f; dirty = true; } },
    strike(x, y, aim) { jolt.set(wx(x), wy(y), aim.x, -aim.y); strata.uniforms.uJoltT.value = 1; },
    flash(x, y, power) { flashLamp.x = wx(x); flashLamp.row = y + 0.5; flashLamp.power = power; },
    // air: 0 at the surface to 1 well underground. camera: where the picture is being taken from.
    update(dt, sim, time, camera, air, sunlight) {
      const { rt } = sim, u = strata.uniforms;
      if (dirty) rebuild();

      // the block being worked gives way from the side the tool is on
      const { dmgIndex, dmg } = rt;
      if (dmgIndex >= 0 && dmg > 0 && state.cells[dmgIndex] !== M.AIR) {
        const cx = dmgIndex % W, cy = (dmgIndex / W) | 0;
        strata.setCarve({ i: dmgIndex, p: Math.min(1, dmg / MATERIALS[state.cells[dmgIndex]].hp), dx: Math.sign(cx - rt.cx), dy: Math.sign(cy - rt.cy) });
      } else strata.setCarve(null);

      // the head-lamp, a touch unsteady, thrown the way the digger is facing
      const under = rt.py > -0.6 && rt.mode !== 'title';
      const want = under ? 3.0 + state.lampTier * 0.5 : 0;
      lamp.power += (want - lamp.power) * Math.min(1, dt * 5);
      lamp.x = wx(rt.px) + rt.facing * 0.12; lamp.row = rt.py + 0.3; lamp.r = 3.6 + LAMP_RADII[state.lampTier] * 0.85;
      const k = Math.min(1, dt * 9);
      lamp.ax += ((rt.aim.y ? rt.aim.x : rt.facing) - lamp.ax) * k; lamp.ay += (rt.aim.y * 0.9 + 0.1 - lamp.ay) * k;
      flashLamp.power *= Math.exp(-dt * 9); if (flashLamp.power < 0.02) flashLamp.power = 0;

      u.uTime.value = time; u.uEye.value.copy(camera.position); u.uFreeze.value = freeze;
      u.uShow.value = rt.mode === 'title' ? 1 : 0;
      u.uDay.value = 1 - air; u.uDayColor.value.copy(sunlight.color).multiplyScalar(0.55 + sunlight.intensity * 0.55);
      const deep = THREE.MathUtils.clamp((top - 100) / 60, 0, 1);
      u.uAmb.value.setRGB(0.052 + deep * 0.03, 0.062 + deep * 0.004, 0.080 - deep * 0.004).multiplyScalar(1 + (1 - air) * 0.8);
      u.uJoltT.value *= Math.exp(-dt * 24);
      const hot = rt.striking && state.tool >= 2;
      u.uTool.value.z += ((hot ? (state.tool >= 3 ? 1.5 : 0.35) : 0) - u.uTool.value.z) * Math.min(1, dt * 18);
      if (rt.striking) { u.uTool.value.x = wx(rt.cx) + rt.aim.x * 0.56; u.uTool.value.y = wy(rt.cy) - rt.aim.y * 0.56; }
      u.uToolColor.value.set(state.tool >= 4 ? '#bcd0ff' : '#ffae55');
      strata.update(dt, { top, bottom, dirty, lamps: lampsLit });
      dirty = false;

      // boulders about to fall shudder; falling ones are drawn where they are
      let extra = 0, moved = false;
      for (const b of rt.boulders) {
        if (!b.falling) {
          const at = slot.get(Math.round(b.y) * W + b.x);
          if (at) { placeBoulder(at.id, at.x + Math.sin(time * 70) * 0.035, at.y + Math.cos(time * 55) * 0.02, at.turn); moved = true; }
        } else if (still + extra < 80) { placeBoulder(still + extra, wx(b.x), -(b.y + 0.5), b.y * 1.3); extra++; }
      }
      if (extra || moved || rocking) { boulders.count = still + extra; boulders.instanceMatrix.needsUpdate = true; }
      rocking = extra > 0;

      relayMat.emissiveIntensity = 1.1 + Math.sin(time * 3.1) * 0.25;
      finds.material.emissiveIntensity = 0.75 + Math.sin(time * 2.6) * 0.35;
      pumpPipe.visible = state.built.pump;
      tapPipe.visible = state.built.tap;
      tapPipe.material.emissiveIntensity = 0.45 + Math.sin(time * 2.2) * 0.12;
      // bucket line: buckets ride the cable up from the bottom of the shaft
      buckets.count = 0;
      if (state.built.lift && shaftBottom >= 0) {
        const span = shaftBottom + 4;
        for (let n = 0; n < 5; n++) {
          const along = ((time * 7 + n * (span / 5)) % span);
          _p.set(wx(WORLD.shaftX) + 0.16, -(shaftBottom + 0.5) + along, -0.25); _s.set(1, 1, 1);
          _m.compose(_p, _q.identity(), _s); buckets.setMatrixAt(buckets.count++, _m);
        }
        buckets.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
