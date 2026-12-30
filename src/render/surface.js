// The surface: the camp, the sea and the sky. This is the scoreboard. Everything here blends on
// one number, freeze (0 = the day the dig starts, 1 = deep freeze), plus what the operation has built.

import * as THREE from 'three';
import { WORLD } from '../game/config.js';
import { signTexture, softDot } from './textures.js';
import { aim } from './rig.js';
import { furnaceDraw } from '../game/state.js';
import { createHarbour, SHORE_Z } from './harbour.js';

const W = WORLD.width;
const SUN_DIR = new THREE.Vector3(0.55, 0.2, -0.8).normalize();
const lerpColor = (a, b, t, out) => out.copy(a).lerp(b, t);

const C = {
  groundWarm: new THREE.Color('#878a92'), groundCold: new THREE.Color('#dfe8f0'),
  leafWarm: new THREE.Color('#3f5a4c'), leafDead: new THREE.Color('#6b5a42'),
  fogWarm: new THREE.Color('#b59a96'), fogCold: new THREE.Color('#7d8ea2'),
  sunWarm: new THREE.Color('#ffd3a0'), sunCold: new THREE.Color('#b9c6d6'),
  // with a new core running: what the place looks like when a planet is warm
  groundSpring: new THREE.Color('#6f9a4e'), leafSpring: new THREE.Color('#5fa040'), fogSpring: new THREE.Color('#e3d2c0'),
  thaw: new THREE.Color('#6f7a52'),
};
// The sky, from overhead to the horizon: a dusk that has been going on for some time; the same with the
// heat gone out of it; and a morning.
const SKY = {
  warm: ['#16263f', '#56688c', '#f0a878'], cold: ['#070d1a', '#22364f', '#8aa3b8'], spring: ['#2f6fb4', '#86bce6', '#ffe2b4'],
};

function box(w, h, d, color, opts = {}) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts }));
}

// Painted, not photographed: the gradient, the sun low over the water, two ranges of mountains standing in
// the haze, a few stars, and an aurora once it is cold enough to have one.
function skyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uHigh: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() }, uSunAt: { value: new THREE.Vector3(0, 0, -1) }, uSunPower: { value: 1 },
      uAurora: { value: 0 }, uStars: { value: 0 }, uTime: { value: 0 }, uSnow: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uHigh, uMid, uLow, uSunColor, uSunAt; uniform float uSunPower, uAurora, uStars, uTime, uSnow; varying vec3 vDir;
      float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
      float n1(float x){ float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      float ridge(float a, float s){ float v = 0.0, w = 0.5; a = a * s + s; for (int i = 0; i < 5; i++) { v += w * (1.0 - abs(2.0 * n1(a) - 1.0)); a = a * 2.13 + 7.3; w *= 0.5; } return v; }
      void main(){
        vec3 d = normalize(vDir);
        float e = d.y, az = atan(d.x, -d.z);
        vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.17, e));
        c = mix(c, uHigh, smoothstep(0.12, 0.52, e));
        float s = max(dot(d, uSunAt), 0.0);
        // the glow lies along the horizon, as it does through that much air
        float along = exp(-pow((az - atan(uSunAt.x, -uSunAt.z)) * 2.6, 2.0)) * exp(-abs(e - uSunAt.y) * 11.0);
        c += uSunColor * uSunPower * (along * 0.55 + pow(s, 420.0) * 0.8 + smoothstep(0.99955, 0.99975, s) * 3.0);
        // stars, overhead first
        if (e > 0.14) {
          vec2 g = vec2(az * 60.0, e * 60.0), id = floor(g);
          float r = h1(id.x + id.y * 157.0);
          c += vec3(0.8, 0.9, 1.0) * uStars * step(0.955, r) * smoothstep(0.12, 0.0, length(fract(g) - 0.5)) * smoothstep(0.14, 0.5, e) * (0.6 + 0.4 * sin(uTime * 1.5 + r * 900.0));
        }
        // curtains of it, hanging and folding
        if (uAurora > 0.01) {
          float fold = az * 5.0 + sin(az * 9.0 + uTime * 0.16) * 0.7 + sin(uTime * 0.07) * 0.8;
          float foot = 0.20 + 0.05 * sin(fold) + 0.03 * sin(az * 17.0 - uTime * 0.2);
          float up = (e - foot) / 0.30;
          float rays = 0.55 + 0.45 * n1(az * 70.0 + sin(fold) * 6.0 + uTime * 0.5);
          float curtain = smoothstep(0.0, 0.06, up) * exp(-up * 3.4) * rays * (0.5 + 0.5 * n1(az * 5.0 - uTime * 0.05));
          c += mix(vec3(0.10, 0.95, 0.55), vec3(0.45, 0.20, 0.95), smoothstep(0.05, 0.7, up)) * curtain * uAurora;
        }
        // the ranges, far then near: snow on the side the light is on
        if (e < 0.102) for (int k = 0; k < 2; k++) {
          float near = float(k), sc = mix(5.0, 8.0, near), hi = mix(0.100, 0.052, near);
          float top = ridge(az + near * 3.1, sc) * hi - mix(0.012, 0.008, near);
          float cover = smoothstep(-0.0012, 0.0012, top - e);
          if (cover <= 0.0) continue;
          float slope = ridge(az + near * 3.1 + 0.006, sc) - ridge(az + near * 3.1 - 0.006, sc);
          float down = clamp((top - e) / hi, 0.0, 1.0);
          float lit = smoothstep(-0.10, 0.12, slope * sign(uSunAt.x - d.x + 0.001) * -1.0 + (n1(az * 160.0 + e * 420.0) - 0.5) * 0.12);
          float snow = smoothstep(0.55 + uSnow * 0.5, 0.15, down + (n1(az * 90.0 - e * 300.0) - 0.5) * 0.3);
          vec3 rock = mix(uMid * 0.55, uHigh * 0.9, near * 0.6);
          vec3 face = mix(rock, mix(uMid * 0.9, uLow * 1.05 + uSunColor * 0.12, lit), snow * 0.85);
          face = mix(face, uLow, mix(0.45, 0.16, near) + 0.45 * smoothstep(0.03, 0.0, e));
          c = mix(c, face, cover);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), mat);
  dome.renderOrder = -10;
  return dome;
}

function seaMaterial(assets, fog) {
  const sea = { tile_size_m: 48, fps: 4, frames: 32, ...(assets.oceanInfo || {}) };      // from the ocean's own manifest
  return new THREE.ShaderMaterial({
    uniforms: {
      uTile: { value: sea.tile_size_m }, uFps: { value: sea.fps }, uFrames: { value: sea.frames },
      uNormals: { value: assets.oceanNormals }, uFloes: { value: assets.oceanFoam },
      uTime: { value: 0 }, uFreeze: { value: 0 }, uSun: { value: SUN_DIR }, uShore: { value: SHORE_Z },
      uIce: { value: 0 }, uBroken: { value: 0 }, uTown: { value: 1 }, uSpring: { value: 0 },      // metres of ice, how far it has come apart, and the lights on it
      uFogColor: { value: fog.color }, uFogNear: { value: 60 }, uFogFar: { value: 520 }, uSunColor: { value: new THREE.Color() },
    },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform sampler2D uNormals, uFloes; uniform float uTime, uFreeze, uFogNear, uFogFar, uTile, uFps, uFrames, uShore, uIce, uBroken, uTown, uSpring; uniform vec3 uSun, uFogColor, uSunColor;
      varying vec3 vWorld;
      vec3 frameAt(sampler2D t, vec2 uv, float f){ float col = mod(f, 6.0), row = floor(f / 6.0); return texture2D(t, (fract(uv) * 0.96 + 0.02 + vec2(col, 5.0 - row)) / 6.0).rgb; }
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
      // ice cut into plates: how near the crack is, and which plate this is
      vec2 plates(vec2 p){
        vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0, id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), o = vec2(h2(i + g), h2(i + g + 41.0)); float d = length(g + o - f); if (d < a) { b = a; a = d; id = h2(i + g + 7.0); } else if (d < b) b = d; }
        return vec2(b - a, id);
      }
      void main(){
        vec2 uv = vWorld.xz / uTile;
        float f = uTime * uFps; float f0 = mod(floor(f), uFrames), f1 = mod(f0 + 1.0, uFrames);
        vec3 n = mix(frameAt(uNormals, uv, f0), frameAt(uNormals, uv, f1), fract(f)) * 2.0 - 1.0;
        n = normalize(vec3(n.x, n.z * 0.6, n.y));
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(view, vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
        // dark enough that ice on it can be seen from the camp to be ice
        vec3 water = mix(mix(vec3(0.010, 0.040, 0.070), vec3(0.030, 0.150, 0.215), uSpring), uFogColor * mix(vec3(0.42), vec3(0.30, 0.52, 0.66), uSpring), 0.04 + fres * 0.26);
        float glint = pow(max(dot(reflect(-uSun, n), view), 0.0), 90.0);
        water += uSunColor * glint * 1.6 * (1.0 - uFreeze * 0.7);
        water += (n.x + n.z) * 0.05;
        // the town's lights, lying on the water towards whoever is looking
        if (uTown > 0.01 && vWorld.z < -32.0 && vWorld.z > -90.0) {
          float az = (vWorld.x - cameraPosition.x) / (cameraPosition.z - vWorld.z) + n.x * 0.004, lamps = 0.0;
          for (int i = 0; i < 6; i++) { float d = (az - (-22.0 + float(i) * 3.4 - cameraPosition.x) / (cameraPosition.z + 57.0)) * 260.0; lamps += exp(-d * d); }
          water += vec3(1.0, 0.52, 0.18) * lamps * uTown * 0.34 * smoothstep(-32.0, -50.0, vWorld.z) * smoothstep(-0.25, 0.35, n.z + n.x * 0.6);
        }
        vec3 c = water;
        // ice: out from the shore, with a ragged edge that has already let go of a few pieces
        float out_ = uShore - vWorld.z;
        if (uIce > 0.0 && uBroken < 1.0 && out_ < uIce + 6.0) {
          float ragged = (vnoise(vWorld.xz * 0.42) - 0.5) * 7.0 + (vnoise(vWorld.xz * 1.3) - 0.5) * 3.0;
          float cover = smoothstep(0.6, -0.6, out_ - uIce + ragged * min(1.0, uIce / 8.0));
          // when the heat comes back it goes the other way: cracks, then floes, then water
          if (uBroken > 0.0 && cover > 0.0) {
            vec2 cell = plates(vWorld.xz * vec2(0.30, 0.42) + vec2(uTime * 0.012 * uBroken, 0.0));
            cover *= 1.0 - smoothstep(0.0, 0.05, uBroken) * smoothstep(0.02 + uBroken * 0.34, uBroken * 0.26, cell.x);
            cover *= 1.0 - smoothstep(0.35, 1.0, uBroken) * step(cell.y, 0.45 + 0.55 * smoothstep(0.8, 1.0, uBroken));
          }
          if (cover > 0.0) {
            // lit by the same low sky as the snow, a little paler than it, with the sun lying along it
            float floe = frameAt(uFloes, vWorld.xz / 70.0, 3.0).r * 0.6 + frameAt(uFloes, vWorld.xz / 23.0 + 0.3, 11.0).r * 0.4;
            vec3 ice = mix(vec3(0.30, 0.42, 0.60), vec3(0.50, 0.60, 0.74), smoothstep(0.25, 0.75, floe + (vnoise(vWorld.xz * vec2(0.05, 0.5)) - 0.5) * 0.7));
            ice += uSunColor * pow(max(dot(reflect(-uSun, vec3(0.0, 1.0, 0.0)), view), 0.0), 14.0) * 0.16;
            // where it has been skated on, swept and cracked
            if (out_ < 40.0) ice *= 1.0 - 0.30 * smoothstep(0.05, 0.0, plates(vWorld.xz * vec2(0.13, 0.16) + 4.0).x) * smoothstep(40.0, 25.0, out_);
            float edge = smoothstep(0.0, 0.5, cover) * (1.0 - smoothstep(0.5, 1.0, cover));
            c = mix(water, ice, cover) + edge * 0.12;
          }
        }
        float dist = length(cameraPosition - vWorld);
        c = mix(c, uFogColor, smoothstep(uFogNear + 25.0, uFogFar * 1.25, dist));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Every tree in the picture in three draws: boughs, the snow on them, and wood. at: [x, z, scale]
function forest(at) {
  const TIERS = 5, BOUGHS = 4;
  const bough = new THREE.ConeGeometry(1, 1, 8), wood = new THREE.CylinderGeometry(0.6, 1, 1, 5);
  const mat = (color, roughness = 1) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
  const leaves = new THREE.InstancedMesh(bough, mat('#ffffff'), at.length * TIERS);
  const caps = new THREE.InstancedMesh(bough, mat('#e9eff5', 0.9), at.length * TIERS);
  const trunks = new THREE.InstancedMesh(wood, mat('#3a2f28'), at.length * (1 + BOUGHS));
  const o = new THREE.Object3D(), c = new THREE.Color();
  const turn = (i, k) => Math.sin(i * 12.9 + k * 4.1);
  const put = (mesh, n, i, k, y, r, h, tilt = 0) => {
    const [x, z, s] = at[i];
    o.position.set(x + tilt * s * 0.25, y * s, z); o.rotation.set(turn(i, k) * 0.05, i * 1.7 + k * 0.8, tilt * 1.1); o.scale.set(r * s, h * s, r * s);
    o.updateMatrix(); mesh.setMatrixAt(n, o.matrix);
  };
  const group = new THREE.Group(); group.add(leaves, caps, trunks);
  for (const m of [leaves, caps, trunks]) m.frustumCulled = false;
  for (let i = 0; i < at.length; i++) {
    put(trunks, i * (1 + BOUGHS), i, 0, 1.3, 0.1, 2.6);
    for (let k = 0; k < BOUGHS; k++) put(trunks, i * (1 + BOUGHS) + 1 + k, i, k, 1.1 + k * 0.42, 0.03, 0.75, k % 2 ? -1 : 1);
  }
  let was = '';
  return {
    group,
    // freeze takes the needles, then the snow has less to sit on
    update(freeze, spring, haze) {
      const sig = `${freeze.toFixed(2)}:${spring.toFixed(2)}`;
      if (sig === was) return;
      was = sig;
      const bare = Math.max(0, Math.min(1, (freeze - 0.25) / 0.5)), snow = (0.3 + 0.7 * Math.min(1, freeze * 1.6)) * (1 - bare * 0.7) * (1 - spring);
      for (let i = 0; i < at.length; i++) {
        const far = Math.min(0.72, Math.max(0, (-at[i][1] - 13) / 34));
        for (let k = 0; k < TIERS; k++) {
          const n = i * TIERS + k, r = (0.98 - k * 0.18) * (1 + turn(i, k) * 0.08), y = 0.95 + k * 0.5;
          put(leaves, n, i, k, y, r * (1 - bare * 0.86) + 0.001, 1.0);
          put(caps, n, i, k, y + 0.17, Math.max(0.001, r * 0.80 * (1 - bare * 0.86) * Math.min(1, snow * 1.5)), Math.max(0.001, 0.78 * Math.min(1, snow * 1.6)));
          c.copy(C.leafWarm).lerp(C.leafDead, Math.min(1, freeze * 2.2)).lerp(C.leafSpring, spring).multiplyScalar(0.85 + 0.25 * turn(i, 9)).lerp(haze, far);
          leaves.setColorAt(n, c);
          caps.setColorAt(n, c.set('#ffffff').lerp(haze, far * 0.8));
        }
        c.set('#ffffff').lerp(haze, far * 0.5);
      }
      for (const m of [leaves, caps]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    },
  };
}

export function createSurface(scene, assets, fx, rig) {
  const group = new THREE.Group();
  scene.add(group);
  scene.fog = new THREE.Fog('#aab6c4', 70, 520);

  const dome = skyDome();
  scene.add(dome);

  const sun = new THREE.DirectionalLight('#ffd3a0', 2.2);
  sun.position.copy(SUN_DIR).multiplyScalar(100);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight('#8fa6d0', '#6a5a5c', 1.2);
  scene.add(hemi);

  // Ground: behind the cut, and the two shoulders either side of the lease.
  const groundMat = new THREE.MeshStandardMaterial({ color: '#7c8064', roughness: 1, normalMap: assets.sandNormal });
  groundMat.normalMap.repeat.set(1, 1);
  groundMat.normalScale.set(0.18, 0.18);
  const groundUv = (geo, sx, sz) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sz); return geo; };
  const backGround = new THREE.Mesh(groundUv(new THREE.PlaneGeometry(700, -SHORE_Z - 0.5), 35, 1.35), groundMat);
  backGround.rotation.x = -Math.PI / 2; backGround.position.set(0, 0, (SHORE_Z - 0.5) / 2);
  group.add(backGround);
  for (const dir of [-1, 1]) {
    const shoulder = new THREE.Mesh(groundUv(new THREE.PlaneGeometry(345, 1), 17, 0.05), groundMat);
    shoulder.rotation.x = -Math.PI / 2; shoulder.position.set(dir * (W / 2 + 172.5), 0, 0);
    group.add(shoulder);
  }
  // the thawed ring the thermal tap melts around the camp
  const thaw = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: '#6f7a52', roughness: 1, transparent: true, opacity: 0, depthWrite: false }));
  thaw.rotation.x = -Math.PI / 2; thaw.position.set(-1.5, 0.02, -4.2); thaw.scale.set(0.01, 0.01, 1);
  group.add(thaw);

  // Sea: a flat sheet to the horizon plus the modelled swell near the shore, both on the same shader.
  const seaMat = seaMaterial(assets, scene.fog);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 900), seaMat);
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.6, SHORE_Z + 1 - 450);
  group.add(sea);
  const swells = [];
  if (assets.oceanTile) {
    for (let i = -3; i <= 3; i++) {
      const tile = assets.oceanTile.clone(); tile.material = seaMat;
      tile.position.set(i * 49, -0.55, -66); tile.scale.set(1, 0.5, 1);
      group.add(tile); swells.push(tile);
    }
  }
  // shoreline: the ground drops to the water
  const shore = new THREE.Mesh(new THREE.PlaneGeometry(700, 3), groundMat);
  shore.rotation.x = -Math.PI / 2 + 0.2; shore.position.set(0, -0.3, SHORE_Z - 1.4);
  group.add(shore);

  // Trees: a few round the camp, and the rest of the wood behind them going off into the haze.
  const wood = forest([[-9.5, -7, 1.35], [-7.0, -9, 1.5], [-12, -12, 1.8], [8.4, -8, 1.45], [11, -11, 1.8], [15.5, -12, 1.25], [13.5, -6.5, 1.3], [-15, -5.5, 1.4], [6.6, -13, 1.2],
    ...Array.from({ length: 58 }, (_, i) => {
      const r = (n) => { const v = Math.sin((i + 1) * n) * 43758.5; return v - Math.floor(v); };
      const z = -13 - r(12.98) * 12.5, x = (r(78.2) - 0.5) * (56 - z * 1.7);
      // a gap in it, for the harbour: the town, the ferry and the sun going down
      return [x > -17 && x < 4.6 ? x + (x < -6 ? -17 : 17) : x, z, 0.95 + r(37.7) * 0.75];
    })]);
  group.add(wood.group);

  // ---- The camp ----
  const steel = { color: '#3d454d', roughness: 0.55, metalness: 0.6 };

  // Headframe: a lattice tower behind the cut with a jib carrying the sheave over the shaft.
  const headframe = new THREE.Group();
  for (const [x, z] of [[-0.9, -0.95], [0.9, -0.95], [-0.9, -2.1], [0.9, -2.1]]) {
    const leg = box(0.1, 4.3, 0.1, steel.color, steel); leg.position.set(x * 0.8, 2.15, z);
    leg.rotation.z = -x * 0.1; headframe.add(leg);
  }
  for (const y of [1.1, 2.3, 3.5]) {
    for (const z of [-0.95, -2.1]) { const bar = box(1.6 - y * 0.12, 0.06, 0.06, steel.color, steel); bar.position.set(0, y, z); headframe.add(bar); }
    for (const x of [-0.72, 0.72]) { const bar = box(0.06, 0.06, 1.15, steel.color, steel); bar.position.set(x * (1 - y * 0.03), y, -1.52); headframe.add(bar); }
  }
  for (const [y, s] of [[1.7, 1], [2.9, -1]]) { const brace = box(1.75, 0.05, 0.05, steel.color, steel); brace.position.set(0, y, -0.95); brace.rotation.z = s * 0.6; headframe.add(brace); }
  const jib = box(0.12, 0.12, 1.9, '#ff6b1f', { roughness: 0.6 }); jib.position.set(0, 4.25, -0.9); headframe.add(jib);
  const cabin = box(1.25, 0.5, 1.2, '#ff6b1f', { roughness: 0.6 }); cabin.position.set(0, 4.05, -1.55); headframe.add(cabin);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 20), new THREE.MeshStandardMaterial(steel));
  wheel.position.set(0.02, 3.86, -0.25); wheel.rotation.y = Math.PI / 2; headframe.add(wheel);
  const spokes = box(0.04, 0.8, 0.04, steel.color, steel); spokes.position.copy(wheel.position); headframe.add(spokes);
  const spokes2 = box(0.04, 0.04, 0.8, steel.color, steel); spokes2.position.copy(wheel.position); headframe.add(spokes2);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff3a2a' }));
  beacon.position.set(0, 4.42, -1.55); headframe.add(beacon);
  group.add(headframe);

  // Field office: a trailer with one lit window.
  const office = new THREE.Group();
  const hull = box(3.4, 1.5, 1.7, '#cfd6d8', { roughness: 0.7 }); hull.position.y = 1.15; office.add(hull);
  const band = box(3.42, 0.28, 1.72, '#ff6b1f', { roughness: 0.6 }); band.position.y = 0.72; office.add(band);
  const roof = box(3.6, 0.1, 1.9, '#4a525a', { roughness: 0.7 }); roof.position.y = 1.95; office.add(roof);
  const roofSnow = box(3.5, 0.2, 1.8, '#eef3f5', { roughness: 0.9 }); roofSnow.position.y = 2.0; office.add(roofSnow);
  for (const x of [-1.3, 1.3]) { const leg = box(0.12, 0.42, 1.2, '#3d454d', steel); leg.position.set(x, 0.21, 0); office.add(leg); }
  const windowMat = new THREE.MeshStandardMaterial({ color: '#ffd18a', emissive: '#ffb14a', emissiveIntensity: 1.4, roughness: 0.4 });
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), windowMat); win.position.set(-0.75, 1.3, 0.86); office.add(win);
  const door = box(0.55, 1.0, 0.04, '#59626a'); door.position.set(0.65, 0.95, 0.86); office.add(door);
  const plateTex = signTexture(512, 128, [{ text: 'BUREAU OF PLANETARY MAINTENANCE', size: 34 }, { text: 'FIELD OFFICE 1 OF 1', size: 26, color: '#ff6b1f' }], { pad: 16 });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.42), new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.7 }));
  plate.position.set(-0.35, 1.72, 0.87); office.add(plate);
  const mast = box(0.04, 1.6, 0.04, '#3d454d', steel); mast.position.set(1.45, 2.75, -0.5); office.add(mast);
  const mastLight = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff3a2a' })); mastLight.position.set(1.45, 3.58, -0.5); office.add(mastLight);
  const flue = box(0.14, 0.7, 0.14, '#3d454d', steel); flue.position.set(-1.2, 2.3, -0.3); office.add(flue);
  office.position.set(-3.5, 0, -4.4); office.rotation.y = 0.12;
  group.add(office);

  // The project board.
  const board = new THREE.Group();
  const boardTex = signTexture(768, 512, [
    { text: 'PROJECT COLD START', size: 92, gap: 10 },
    { text: 'EARTH STATUS: CRITICAL', size: 50, color: '#ff6b1f' },
    { text: 'OBJECTIVE: RESTART PLANET', size: 50 },
    { text: 'CORE ACCESS: 6,371 KM ↓', size: 50 },
    { text: 'EST. COMPLETION: BEFORE EVERYONE FREEZES', size: 34, color: '#86d9ea', gap: 6 },
    { text: 'PLEASE FEED THE CORE', size: 50 },
  ], { stripes: true, pad: 26 });
  // the same board once the job is done
  const boardDoneTex = signTexture(768, 512, [
    { text: 'PROJECT COLD START', size: 92, gap: 10 },
    { text: 'EARTH STATUS: RUNNING', size: 50, color: '#7fe0a0' },
    { text: 'OBJECTIVE: PLANET RESTARTED', size: 50 },
    { text: `CORE ACCESS: ${WORLD.coreRow} M ↓`, size: 50 },
    { text: 'COMPLETED: BEFORE EVERYONE FROZE', size: 34, color: '#86d9ea', gap: 6 },
    { text: 'THE CORE HAS BEEN FED', size: 50 },
  ], { stripes: true, pad: 26 });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.2), new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.75 }));
  panel.position.y = 2.25; board.add(panel);
  const panelBack = box(3.36, 2.26, 0.06, '#2a3138'); panelBack.position.set(0, 2.25, -0.04); board.add(panelBack);
  for (const x of [-1.3, 1.3]) { const post = box(0.1, 3.3, 0.1, '#5b4a38'); post.position.set(x, 1.65, -0.1); board.add(post); }
  const boardSnow = box(3.4, 0.14, 0.2, '#eef3f5'); boardSnow.position.set(0, 3.4, -0.04); board.add(boardSnow);
  board.position.set(3.35, 0, -3.1); board.rotation.y = -0.1;
  group.add(board);

  // Festoon: bulbs on a wire from the office to the headframe to the board. The Bureau calls it morale.
  const bulbs = [];
  const swag = (a, b, n, sag) => { for (let i = 0; i <= n; i++) { const t = i / n; bulbs.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t]); } };
  swag([-5.0, 2.35, -3.4], [-0.75, 3.6, -0.9], 7, 0.55); swag([0.75, 3.6, -2.1], [7.6, 3.3, -5.8], 9, 0.3);
  const bulbGeo = new THREE.BufferGeometry(); bulbGeo.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flat(), 3));
  const lampGlow = (size, opacity) => new THREE.PointsMaterial({ map: softDot(), color: size > 1 ? '#ff8226' : '#ffc27a', size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  group.add(new THREE.Points(bulbGeo, lampGlow(0.34, 1)), new THREE.Points(bulbGeo, lampGlow(1.7, 0.55)));
  const wire = (from, to) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.slice(from, to).flat(), 3)); group.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#1a1512' }))); };
  wire(0, 8); wire(8, 18);
  // and what the light does to the snow
  const pools = [];
  for (const [x, z, w, d, k] of [[-4.0, -2.4, 6.4, 3.6, 0.5], [0, -0.9, 5.2, 2.6, 0.42], [3.3, -1.9, 5.4, 3.0, 0.34]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: softDot(), color: '#ff9a48', transparent: true, opacity: k, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); group.add(m); pools.push([m, k]);
  }

  // Props.
  for (const [x, z, s, c] of [[-1.3, -3.2, 0.5, '#8a6a44'], [-0.75, -3.5, 0.38, '#7a5c3a'], [5.9, -2.2, 0.45, '#8a6a44']]) {
    const crate = box(s, s, s, c); crate.position.set(x, s / 2, z); crate.rotation.y = x; group.add(crate);
  }
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 10), new THREE.MeshStandardMaterial({ color: '#2f6f8f', roughness: 0.5, metalness: 0.4 }));
  drum.position.set(-5.9, 0.3, -3.0); group.add(drum);

  // ---- Machines: present only once built ----
  const furnace = new THREE.Group();
  const kiln = box(1.5, 1.5, 1.4, '#7b4a3a', { roughness: 0.95 }); kiln.position.y = 0.75; furnace.add(kiln);
  const kilnTop = box(1.7, 0.16, 1.6, '#3d454d', steel); kilnTop.position.y = 1.55; furnace.add(kilnTop);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 2.3, 8), new THREE.MeshStandardMaterial({ color: '#4a3a34', roughness: 0.9 }));
  stack.position.set(0.4, 2.7, -0.3); furnace.add(stack);
  const mouthMat = new THREE.MeshStandardMaterial({ color: '#ff8a2a', emissive: '#ff5a10', emissiveIntensity: 2.2 });
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), mouthMat); mouth.position.set(-0.2, 0.55, 0.71); furnace.add(mouth);
  const bessie = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.3), new THREE.MeshStandardMaterial({ map: signTexture(256, 80, [{ text: 'FURNACE No. 1', size: 38 }], { pad: 10, align: 'center' }), roughness: 0.7 }));
  bessie.position.set(0.1, 1.2, 0.71); furnace.add(bessie);
  furnace.position.set(5.6, 0, -5.4); furnace.rotation.y = -0.25; furnace.visible = false;
  group.add(furnace);
  furnace.updateMatrixWorld(true);
  const furnaceGlowAt = furnace.localToWorld(new THREE.Vector3(-0.2, 0.7, 1.4));      // in front of the mouth

  const pump = new THREE.Group();
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.2, 12), new THREE.MeshStandardMaterial({ color: '#c0703a', roughness: 0.4, metalness: 0.7 }));
  tank.rotation.z = Math.PI / 2; tank.position.y = 0.6; pump.add(tank);
  const flywheel = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 6, 18), new THREE.MeshStandardMaterial(steel)); flywheel.position.set(0.72, 0.6, 0); flywheel.rotation.y = Math.PI / 2; pump.add(flywheel);
  const flySpoke = box(0.04, 0.78, 0.05, steel.color, steel); flySpoke.position.copy(flywheel.position); pump.add(flySpoke);
  const outlet = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.4, 8), tank.material); outlet.position.set(-0.3, 0.9, 0.3); outlet.rotation.x = 1.1; pump.add(outlet);
  pump.position.set(W / 2 + 0.95, 0, -1.1); pump.visible = false;
  group.add(pump);

  const hopper = new THREE.Group();
  const bin = box(0.9, 0.8, 0.9, '#8a9096', { roughness: 0.5, metalness: 0.6 }); bin.position.y = 0.4; hopper.add(bin);
  const chute = box(0.3, 0.08, 1.2, '#ff6b1f'); chute.position.set(-0.35, 1.2, 0.3); chute.rotation.x = 0.5; hopper.add(chute);
  hopper.position.set(1.45, 0, -1.5); hopper.visible = false;
  group.add(hopper);

  const tap = new THREE.Group();
  const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.2, 8), new THREE.MeshStandardMaterial({ color: '#d9763a', roughness: 0.4, metalness: 0.6, emissive: '#ff5a1a', emissiveIntensity: 0.5 }));
  riser.rotation.x = Math.PI / 2; riser.position.set(-(W / 2) - 0.24, 0.5, -1.5); tap.add(riser);
  for (let i = 0; i < 4; i++) {
    const rad = box(0.5, 0.9, 0.16, '#d9763a', { roughness: 0.5, metalness: 0.5, emissive: '#ff5a1a', emissiveIntensity: 0.35 });
    rad.position.set(-5.3 + i * 0.62, 0.55, -3.3); tap.add(rad);
  }
  tap.visible = false;
  group.add(tap);

  const harbour = createHarbour(group, seaMat, fx);

  // Snow: a far field over the camp and a few large near flakes that cross the lens.
  const dot = softDot();
  const snowLayer = (count, size, zNear, zFar) => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { pos[i * 3] = (Math.random() - 0.5) * 44; pos[i * 3 + 1] = Math.random() * 22 - 2; pos[i * 3 + 2] = zFar + Math.random() * (zNear - zFar); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: dot, color: '#ffffff', size, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    points.frustumCulled = false;
    group.add(points);
    return { points, pos, count };
  };
  const snowLayers = [snowLayer(900, 0.24, 6, -24), snowLayer(260, 0.34, 27, 12)];

  const tmp = new THREE.Color(), sky = dome.material.uniforms;
  const skyColor = (i, freeze, spring, out) => out.set(SKY.warm[i]).lerp(tmp.set(SKY.cold[i]), freeze).lerp(tmp.set(SKY.spring[i]), spring);
  let smokeT = 0, wheelSpin = 0;

  return {
    group, sun, hemi, sunDir: SUN_DIR,
    // keep the disc clear of the title block, which sits left on a phone and a desktop alike
    placeSun(portrait) { sky.uSunAt.value.set(portrait ? 0.075 : -0.16, portrait ? 0.052 : 0.05, -1).normalize(); },
    // freeze 0..1, state for what is built, depth01: 0 at the surface, 1 well underground,
    // spring 0..1: how far a new core has brought the planet past where the dig found it
    update(dt, time, freeze, state, sim, depth01, spring = 0) {
      const built = state.built;
      const visible = depth01 < 0.999;
      group.visible = visible; dome.visible = visible;

      // light and air
      lerpColor(C.fogWarm, C.fogCold, freeze, scene.fog.color);
      scene.fog.color.lerp(C.fogSpring, spring);
      scene.fog.color.lerp(tmp.set('#05070a'), depth01);
      lerpColor(C.sunWarm, C.sunCold, freeze, sun.color);
      sun.intensity = (2.3 - freeze * 1.3 + spring * 0.5) * (1 - depth01);
      hemi.intensity = (1.25 - freeze * 0.45) * (1 - depth01 * 0.86);
      if (!visible) return;
      skyColor(0, freeze, spring, sky.uHigh.value); skyColor(1, freeze, spring, sky.uMid.value); skyColor(2, freeze, spring, sky.uLow.value);
      sky.uSunColor.value.copy(sun.color); sky.uSunPower.value = 1 - freeze * 0.72;
      sky.uTime.value = time; sky.uSnow.value = Math.min(1, freeze * 1.3) * (1 - spring);
      sky.uStars.value = (0.35 + freeze * 0.65) * (1 - spring); sky.uAurora.value = Math.max(0, freeze - 0.35) * 1.1 * (1 - spring);

      // ground, trees, snow cover
      const warmth = built.tap ? Math.min(1, (state.clock - (state.tapClock ?? state.clock)) / 12) : 0;
      lerpColor(C.groundWarm, C.groundCold, Math.min(1, freeze * 1.15), groundMat.color);
      groundMat.color.lerp(C.groundSpring, spring);
      thaw.material.opacity = warmth * 0.95;
      thaw.scale.set(0.01 + warmth * 7.5, 0.01 + warmth * 4.5, 1);
      wood.update(freeze, spring, scene.fog.color);
      roofSnow.scale.y = 0.2 + freeze * 2.4 * (1 - warmth); roofSnow.visible = warmth < 0.95;
      boardSnow.scale.y = 0.3 + freeze * 2.0; boardSnow.visible = spring < 0.3;
      const boardMap = state.flags.started ? boardDoneTex : boardTex;
      if (panel.material.map !== boardMap) { panel.material.map = boardMap; panel.material.needsUpdate = true; }
      for (const [m, k] of pools) m.material.opacity = k * (1 - spring * 0.8);

      harbour.update(dt, time, state, freeze, warmth, groundMat.color);

      // sea
      seaMat.uniforms.uSpring.value = spring;
      seaMat.uniforms.uTime.value = time;
      seaMat.uniforms.uFreeze.value = freeze;
      seaMat.uniforms.uSunColor.value.copy(sun.color);
      for (const s of swells) s.scale.y = 0.5 * Math.max(0.02, 1 - freeze * 1.4);

      // snow fall thickens with the freeze
      const density = (0.42 + freeze * 0.58) * (1 - spring);        // it stops snowing
      const fall = 1.6 + freeze * 2.6, wind = 1.0 + freeze * 5.5;
      snowLayers.forEach(({ points, pos, count }, layer) => {
        points.visible = density > 0.01;
        points.material.opacity = Math.min(1, 0.45 + density * 0.5 + (layer ? 0.25 : 0)) * Math.min(1, density * 4);
        points.geometry.setDrawRange(0, Math.floor(count * density));
        const gust = layer ? 2.2 : 1;                       // near flakes cross the frame faster
        for (let i = 0; i < count; i++) {
          pos[i * 3] += (wind * gust + Math.sin(time + i) * 0.6) * dt;
          pos[i * 3 + 1] -= (fall + (i % 5) * 0.25) * gust * dt;
          if (pos[i * 3 + 1] < -0.5) pos[i * 3 + 1] += 22;
          if (pos[i * 3] > 22) pos[i * 3] -= 44;
        }
        points.geometry.attributes.position.needsUpdate = true;
      });

      // machines
      furnace.visible = built.furnace; pump.visible = built.pump; hopper.visible = built.lift; tap.visible = built.tap;
      const firing = built.furnace && state.furnace.job, draw = firing ? furnaceDraw(state) : 0;      // 1 to 3: how full it is
      mouthMat.emissiveIntensity = firing ? 1.4 + draw * 0.6 + Math.sin(time * 9) * 0.5 : 0.25;
      // up here the two shared lights are the furnace mouth and the lamps, with the heat tap's on top of theirs
      if (visible) {
        aim(rig[0], '#ff7a2a', 7, 1.6, furnaceGlowAt.x, furnaceGlowAt.y, furnaceGlowAt.z, firing ? 3.4 + draw * 1.8 + Math.sin(time * 9) * 1.2 : 0);
        aim(rig[1], '#ffa75a', 13, 1.3, -1.2 - warmth * 1.8, 2.9, 0.9, (13 + warmth * 6) * (1 - spring * 0.6));
      }
      smokeT -= dt;
      if (smokeT <= 0) {
        smokeT = 0.28;
        if (firing) fx.puff(furnace.position.x + 0.35, 4.1, '#3c3a3c', Math.round(draw), 1.3 + draw * 0.3, furnace.position.z);
        fx.puff(office.position.x - 1.2, 2.9, '#9aa2a8', 1, 0.9, office.position.z);
        if (built.tap) for (let i = 0; i < 2; i++) fx.puff(-5.3 + Math.random() * 2, 1.2, '#e9eef0', 1, 1.2, -3.2);
      }
      if (built.pump && !state.flags.drained) { flywheel.rotation.x += dt * 9; flySpoke.rotation.x += dt * 9; }
      const hoisting = sim.rt.mode === 'hoisting' || sim.rt.mode === 'descending' || built.lift;
      wheelSpin += dt * (hoisting ? 10 : 0);
      wheel.rotation.x = wheelSpin; spokes.rotation.x = wheelSpin; spokes2.rotation.x = wheelSpin;
      const blink = Math.sin(time * 3) > 0.6;
      beacon.visible = blink; mastLight.visible = !blink;
      windowMat.emissiveIntensity = 1.2 + freeze * 0.8 + warmth;
    },
  };
}
