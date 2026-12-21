// The strata: every cell in view drawn as a bevelled 1 m block, instanced by material family.
// Unlit (unsurveyed) rock is drawn dark, ore sits proud of the face as faceted nuggets, dug cells
// show the back wall of the cut. Rebuilt only when the world or the lit set changes.

import * as THREE from 'three';
import { RoundedBoxGeometry } from '../../vendor/RoundedBoxGeometry.js';
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';
import { WORLD, FEEL } from '../game/config.js';
import { M, MATERIALS, hostOf } from '../game/materials.js';
import { cooled } from '../game/deep.js';
import { crackTexture, sideRockTexture, signTexture, platingTexture } from './textures.js';

const { width: W, rows: H } = WORLD;
export const wx = (x) => x - (W - 1) / 2;
export const wy = (row) => -(row + 0.5);

const tint = MATERIALS.map((m) => new THREE.Color(m.color || '#000000'));
const COOL = new THREE.Color('#2c6f8f'), HOT = new THREE.Color('#a8321a');
const EMBER = new THREE.Color(0.62, 0.13, 0.02);
// Inside the return line and the supply line only one column is cells: the hatch, and the manway.
// The rest of each is drawn as one piece. Returns that column, or -1 outside both lines.
const lineColumn = (row) => (row >= WORLD.anomalyRow && row < WORLD.deepRow ? WORLD.hatchX : row >= WORLD.valveRow && row < WORLD.mantleRow ? WORLD.manX : -1);
const inLine = (row) => lineColumn(row) >= 0;
const _m = new THREE.Matrix4(), _c = new THREE.Color(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);

// scale: how much of the tile one 1 m cell shows (sand is fine-rippled, so soil shows less of it and reads as strata)
function perCellUv(material, scale = 0.5) {
  const k = scale.toFixed(3);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 cellOffset = fract(instanceMatrix[3].xy * vec2(0.37, 0.53));
        #ifdef USE_MAP
          vMapUv = vMapUv * ${k} + cellOffset;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = vRoughnessMapUv * ${k} + cellOffset;
        #endif
        #ifdef USE_AOMAP
          vAoMapUv = vAoMapUv * ${k} + cellOffset;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = vNormalMapUv * ${k} + cellOffset;
        #endif
      #endif`);
  };
  return material;
}

function nuggetGeometry() {
  const spots = [[-0.2, 0.18, 0.15], [0.2, 0.08, 0.13], [-0.05, -0.2, 0.17], [0.24, -0.24, 0.1], [-0.28, -0.1, 0.09], [0.05, 0.28, 0.08]];
  const parts = spots.map(([x, y, r], i) => {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.rotateX(i * 1.3); g.rotateY(i * 0.7);
    g.scale(1, 1, 0.75);
    g.translate(x, y, 0.47);
    return g;
  });
  return mergeGeometries(parts);
}

// A volatile seam is a bright fissure across the face of the block, not something to collect.
function fissureGeometry() {
  const pts = [[-0.42, 0.3], [-0.18, 0.08], [-0.02, 0.2], [0.14, -0.12], [0.3, -0.04], [0.42, -0.34]];
  const parts = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const g = new THREE.BoxGeometry(Math.hypot(bx - ax, by - ay) + 0.05, 0.075 - i * 0.008, 0.06);
    g.rotateZ(Math.atan2(by - ay, bx - ax));
    g.translate((ax + bx) / 2, (ay + by) / 2, 0.5);
    parts.push(g);
  }
  for (const [x, y, len, rot] of [[-0.1, 0.3, 0.2, 1.1], [0.2, -0.28, 0.18, -1.9]]) {
    const g = new THREE.BoxGeometry(len, 0.04, 0.05); g.rotateZ(rot); g.translate(x, y, 0.5); parts.push(g);
  }
  return mergeGeometries(parts);
}

export function createBlocks(scene, assets, state) {
  const group = new THREE.Group();
  scene.add(group);

  const box = new RoundedBoxGeometry(1, 1, 1, 2, 0.07);
  const MAX = 900;

  const rockMat = perCellUv(new THREE.MeshStandardMaterial({ map: assets.stoneColor, normalMap: assets.stoneNormal, roughnessMap: assets.stoneOrm, aoMap: assets.stoneOrm, roughness: 1, metalness: 0 }));
  rockMat.color.setScalar(2.0);
  rockMat.normalScale.set(0.9, 0.9);
  const softMat = perCellUv(new THREE.MeshStandardMaterial({ map: assets.sandColor, normalMap: assets.sandNormal, roughnessMap: assets.sandOrm, aoMap: assets.sandOrm, roughness: 1, metalness: 0 }), 0.14);
  softMat.color.setScalar(1.35);
  softMat.normalScale.set(0.3, 0.3);
  softMat.aoMapIntensity = 0.25;        // the sand AO is all ripple; at full strength it stripes the soil
  const darkMat = perCellUv(new THREE.MeshStandardMaterial({ map: assets.stoneColor, roughness: 1, metalness: 0 }));
  darkMat.color.setScalar(2.0);
  const backMat = perCellUv(new THREE.MeshStandardMaterial({ map: assets.stoneColor, roughness: 1, metalness: 0 }));
  backMat.color.setScalar(2.0);

  const mesh = (geo, mat, count = MAX) => {
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.count = 0;
    im.setColorAt(0, _c.set('#ffffff'));
    group.add(im);
    return im;
  };

  const rock = mesh(box, rockMat);
  const soft = mesh(box, softMat, 400);
  const dark = mesh(box, darkMat);
  const back = mesh(new THREE.PlaneGeometry(1, 1), backMat);
  const nuggets = nuggetGeometry();
  const ore = {
    [M.COAL]: mesh(nuggets, new THREE.MeshStandardMaterial({ color: '#191a20', roughness: 0.25, metalness: 0.3, flatShading: true }), 200),
    [M.IRON]: mesh(nuggets, new THREE.MeshStandardMaterial({ color: '#c8572c', roughness: 0.45, metalness: 0.55, flatShading: true, emissive: '#3a1206', emissiveIntensity: 0.6 }), 200),
    [M.COPPER]: mesh(nuggets, new THREE.MeshStandardMaterial({ color: '#35c2a2', roughness: 0.35, metalness: 0.6, flatShading: true, emissive: '#06362c', emissiveIntensity: 0.7 }), 200),
    [M.CURIO]: mesh(nuggets, new THREE.MeshStandardMaterial({ color: '#efe2c0', roughness: 0.6, metalness: 0.1, flatShading: true, emissive: '#57462a', emissiveIntensity: 0.8 }), 16),
    [M.TUNGSTEN]: mesh(nuggets, new THREE.MeshStandardMaterial({ color: '#dfe6ff', roughness: 0.18, metalness: 0.9, flatShading: true, emissive: '#3a4a90', emissiveIntensity: 0.9 }), 120),
    [M.NICKEL]: mesh(nuggets, new THREE.MeshStandardMaterial({ color: '#f2d25a', roughness: 0.28, metalness: 0.85, flatShading: true, emissive: '#6a4a08', emissiveIntensity: 0.9 }), 120),
    [M.VOLATILE]: mesh(fissureGeometry(), new THREE.MeshStandardMaterial({ color: '#fff0c0', roughness: 0.6, metalness: 0, emissive: '#ff6a12', emissiveIntensity: 3 }), 60),
  };
  const seamMat = ore[M.VOLATILE].material;
  const hatch = mesh(box, new THREE.MeshStandardMaterial({ map: platingTexture(), color: '#e8d6a8', roughness: 0.4, metalness: 0.8 }), 16);
  // melt: liquid rock, bright enough to see by. It lights the rock around the nearest of it.
  const meltMat = perCellUv(new THREE.MeshStandardMaterial({ color: '#7a1c04', roughness: 0.5, metalness: 0, emissive: '#ff5a0a', emissiveMap: assets.stoneColor, emissiveIntensity: 2.4 }));
  const melt = mesh(new THREE.BoxGeometry(1, 1, 0.98), meltMat, 160);
  const meltGlow = new THREE.PointLight('#ff7a2a', 0, 9, 1.6);
  group.add(meltGlow);
  let meltLit = false;        // the light stays in the scene and goes dark: see rig.js
  const relayGeo = mergeGeometries([new THREE.BoxGeometry(0.3, 0.42, 0.16), new THREE.TorusGeometry(0.1, 0.025, 6, 14).translate(0, 0.04, 0.09)]);
  const relayMat = new THREE.MeshStandardMaterial({ color: '#9fd8ee', roughness: 0.35, metalness: 0.6, emissive: '#35b8ff', emissiveIntensity: 1.2 });
  const relays = mesh(relayGeo, relayMat, 64);
  const boulderGeo = new THREE.DodecahedronGeometry(0.5, 0);
  boulderGeo.scale(1, 0.94, 0.9);
  const boulders = mesh(boulderGeo, new THREE.MeshStandardMaterial({ map: assets.stoneColor, color: new THREE.Color(1.5, 1.45, 1.4), roughness: 0.95, flatShading: true }), 80);
  const waterMat = new THREE.MeshStandardMaterial({ color: '#2f86ad', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.78, emissive: '#0b2c40', emissiveIntensity: 0.8 });
  const water = mesh(new THREE.BoxGeometry(1, 1, 0.96), waterMat, 60);
  const snowGeo = new THREE.BoxGeometry(1.02, 0.1, 1.02); snowGeo.translate(0, 0.05, 0);
  const snow = mesh(snowGeo, new THREE.MeshStandardMaterial({ color: '#e8eef0', roughness: 0.85 }), W);
  const lamps = mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }), 24);

  // Unsurveyed rock either side of the lease.
  const sideTex = sideRockTexture();
  const SIDE = 60;
  // two stretches: the crust above the return line, and the hotter crust between it and the supply line
  const STRETCHES = [[0, WORLD.anomalyRow, '#ffffff'], [WORLD.deepRow, WORLD.valveRow, '#ffb9a2'], [WORLD.mantleRow, WORLD.coreRow, '#9a8fe0']];
  for (const [from, to, colour] of STRETCHES) {
    for (const dir of [-1, 1]) {
      const tex = sideTex.clone(); tex.needsUpdate = true; tex.repeat.set(SIDE, to - from);
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(SIDE, to - from), new THREE.MeshStandardMaterial({ map: tex, color: colour, roughness: 1 }));
      wall.position.set(dir * (W / 2 + SIDE / 2), -(from + to) / 2, 0.5);
      group.add(wall);
    }
  }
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

  const crackTex = crackTexture();
  crackTex.repeat.set(1 / 3, 1);
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, depthWrite: false }));
  crack.visible = false;
  group.add(crack);

  let dirty = true, rowTop = 0, rowBottom = 30, freeze = 0;
  const slot = new Map();      // cell index -> { mesh, id, x, y } for the main block of a cell
  const recoil = new Map();    // cell index -> seconds since struck
  let shaftBottom = -1;

  function put(im, x, y, z, color, scale = 1) {
    _p.set(x, y, z); _s.set(scale, scale, scale);
    _m.compose(_p, _q.identity(), _s);
    im.setMatrixAt(im.count, _m);
    if (color) im.setColorAt(im.count, color);
    return im.count++;
  }

  function rebuild() {
    dirty = false;
    const all = [rock, soft, dark, back, boulders, water, snow, lamps, hatch, relays, melt, ...Object.values(ore)];
    let glowAt = null, glowD = Infinity;
    const mid = (rowTop + rowBottom) / 2;
    for (const im of all) im.count = 0;
    slot.clear();
    const cells = state.cells, seen = state.seen;
    const y0 = Math.max(0, rowTop), y1 = Math.min(WORLD.coreRow - 1, rowBottom);
    for (let row = y0; row <= y1; row++) {
      const host = hostOf(row);
      const column = lineColumn(row), deep = row >= WORLD.deepRow, cool = deep && cooled(state, row);
      for (let x = 0; x < W; x++) {
        if (column >= 0 && x !== column) continue;            // a line is drawn as one piece; only its hatch is cells
        const i = row * W + x, mat = cells[i], X = wx(x), Y = wy(row);
        const lit = seen[i] === 1;
        if (!lit) {
          // rock nobody has surveyed is dark; melt in it shows as a dull ember all the same
          if (mat === M.MELT) _c.copy(EMBER); else _c.copy(tint[host]).multiplyScalar(0.13);
          slot.set(i, { mesh: dark, id: put(dark, X, Y, 0, _c), x: X, y: Y });
          continue;
        }
        if (mat === M.AIR || mat === M.WATER) {
          _c.copy(tint[host]).multiplyScalar(0.34);
          // under the line the cut shows what the rock is doing to you: blue where a relay reaches, red where none does
          if (deep) _c.lerp(cool ? COOL : HOT, cool ? 0.4 : 0.3);
          put(back, X, Y, -0.5, _c);
          if (mat === M.WATER) {
            const top = row === 0 || cells[i - W] !== M.WATER;
            _p.set(X, Y - (top ? 0.07 : 0), 0); _s.set(1, top ? 0.86 : 1, 1);
            _m.compose(_p, _q.identity(), _s); water.setMatrixAt(water.count++, _m);
          }
          continue;
        }
        if (mat === M.BOULDER) {
          _c.copy(tint[host]).multiplyScalar(0.34);
          put(back, X, Y, -0.5, _c);
          slot.set(i, { mesh: boulders, id: put(boulders, X, Y, 0), x: X, y: Y });
          continue;
        }
        if (mat === M.HATCH || mat === M.MANWAY) { slot.set(i, { mesh: hatch, id: put(hatch, X, Y, 0), x: X, y: Y }); continue; }
        if (mat === M.MELT) {
          const v = 0.85 + (((x * 31 + row * 57) % 11) / 11) * 0.3;
          put(melt, X, Y, 0, _c.setScalar(v));
          const d = Math.abs(row - mid);
          if (d < glowD) { glowD = d; glowAt = [X, Y]; }
          continue;
        }
        const def = MATERIALS[mat];
        const isOre = ore[mat] !== undefined;
        const body = isOre ? MATERIALS[mat === M.COAL && row < WORLD.rockRow ? M.SOIL : host] : def;
        const im = body.family === 'soft' ? soft : rock;
        // a little per-cell value variation so a stratum never reads as wallpaper
        const v = 0.92 + (((x * 73 + row * 151) % 17) / 17) * 0.16;
        _c.copy(tint[body.id]).multiplyScalar(v);
        slot.set(i, { mesh: im, id: put(im, X, Y, 0, _c), x: X, y: Y });
        if (isOre) put(ore[mat], X, Y, 0);
        if (row === 0) { _p.set(X, 0, 0); _s.set(1, 0.5 + freeze * 2.2, 1); _m.compose(_p, _q.identity(), _s); snow.setMatrixAt(snow.count++, _m); }
      }
    }
    meltLit = !!glowAt;
    if (glowAt) meltGlow.position.set(glowAt[0], glowAt[1], 1.4);
    for (const r of state.relays) if (r.y >= y0 && r.y <= y1) put(relays, wx(r.x) - 0.26, wy(r.y) + 0.12, -0.4);
    // the main shaft: how far the cable hangs, and a lamp every 8 m
    shaftBottom = -1;
    for (let row = 0; row < H && cells[row * W + WORLD.shaftX] === M.AIR; row++) shaftBottom = row;
    for (let row = 4; row <= shaftBottom; row += 8) if (row >= y0 && row <= y1) put(lamps, wx(WORLD.shaftX) + 0.38, wy(row) + 0.2, -0.42);
    cable.visible = shaftBottom >= 0;
    if (cable.visible) { const len = shaftBottom + 1 + 3.4; cable.scale.y = len; cable.position.set(wx(WORLD.shaftX), 3.4 - len / 2, -0.25); }

    for (const im of all) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  function setInstanceOffset(entry, dx, dy, dz) {
    _p.set(entry.x + dx, entry.y + dy, dz); _s.set(1, 1, 1);
    _m.compose(_p, _q.identity(), _s);
    entry.mesh.setMatrixAt(entry.id, _m);
    entry.mesh.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    markDirty() { dirty = true; },
    // A phone shows the lease edge to edge, so the depth plates move onto the shaft's back wall,
    // where they turn up as the shaft is sunk past them; the notices outside the lease stay on wide screens.
    setPortrait(portrait) {
      for (const p of depthPlates) {
        p.position.x = portrait ? wx(WORLD.shaftX) : -(W / 2) - 0.95;
        p.position.z = portrait ? -0.2 : 0.54;          // in front of the hoist cable, behind the digger
        p.scale.setScalar(portrait ? 0.56 : 1);
      }
      for (const p of noticePlates) p.visible = !portrait;
    },
    setWindow(top, bottom) {
      top = Math.floor(top) - 2; bottom = Math.ceil(bottom) + 2;
      if (top !== rowTop || bottom !== rowBottom) { rowTop = top; rowBottom = bottom; dirty = true; }
    },
    // with a new core running the strip of snow along the top of the lease is grass
    setSpring(s) { snow.material.color.set('#e8eef0').lerp(_c.set('#6f9a4e'), s); },
    setFreeze(f) { if (Math.abs(f - freeze) > 0.04) { freeze = f; dirty = true; } },
    strike(x, y) { recoil.set(y * W + x, 0); },
    update(dt, sim, time) {
      if (dirty) rebuild();
      // struck blocks kick back toward the wall and settle
      for (const [i, t] of recoil) {
        const entry = slot.get(i);
        const nt = t + dt;
        if (!entry || nt > 0.18) { recoil.delete(i); if (entry) setInstanceOffset(entry, 0, 0, 0); continue; }
        recoil.set(i, nt);
        const k = Math.exp(-nt * 22) * FEEL.block_recoil_m;
        setInstanceOffset(entry, Math.sin(nt * 90) * k * 0.3, Math.cos(nt * 70) * k * 0.2, -k);
      }
      // boulders about to fall shudder; falling ones are drawn where they are
      let extra = 0;
      for (const b of sim.rt.boulders) {
        if (!b.falling) {
          const entry = slot.get(Math.round(b.y) * W + b.x);
          if (entry) setInstanceOffset(entry, Math.sin(time * 70) * 0.03, Math.cos(time * 55) * 0.02, 0);
        } else if (boulders.count + extra < 80) {
          _p.set(wx(b.x), -(b.y + 0.5), 0); _s.set(1, 1, 1);
          _q.setFromAxisAngle(_s.set(0, 0, 1), b.y * 1.3); _s.set(1, 1, 1);
          _m.compose(_p, _q, _s);
          boulders.setMatrixAt(boulders.count + extra, _m);
          extra++;
        }
      }
      if (extra || boulders.userData.extra) {
        boulders.userData.base = boulders.userData.extra ? boulders.userData.base : boulders.count;
        boulders.count = boulders.userData.base + extra;
        boulders.userData.extra = extra;
        boulders.instanceMatrix.needsUpdate = true;
      }
      // crack decal on the block being dug
      const { dmgIndex, dmg } = sim.rt;
      if (dmgIndex >= 0 && dmg > 0 && state.cells[dmgIndex] !== M.AIR) {
        const cx = dmgIndex % W, cy = (dmgIndex / W) | 0;
        const p = Math.min(0.999, dmg / MATERIALS[state.cells[dmgIndex]].hp);
        crack.visible = true;
        crack.position.set(wx(cx), wy(cy), 0.512);
        crackTex.offset.x = Math.min(2, Math.floor(p * 3)) / 3;
        crack.material.opacity = 0.55 + p * 0.45;
      } else crack.visible = false;

      waterMat.emissiveIntensity = 0.7 + Math.sin(time * 1.7) * 0.15;
      seamMat.emissiveIntensity = 2.6 + Math.sin(time * 6.5) * 1.4;
      meltMat.emissiveIntensity = 3.0 + Math.sin(time * 2.3) * 0.6;
      meltGlow.intensity = meltLit ? 26 + Math.sin(time * 2.3) * 6 : 0;
      relayMat.emissiveIntensity = 1.1 + Math.sin(time * 3.1) * 0.25;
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
