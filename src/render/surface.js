// The surface: the camp, the sea and the sky. This is the scoreboard. Everything here blends on
// one number, freeze (0 = the day the dig starts, 1 = deep freeze), plus what the operation has built.

import * as THREE from 'three';
import { WORLD } from '../game/config.js';
import { signTexture, softDot } from './textures.js';
import { aim } from './rig.js';

const W = WORLD.width;
const SUN_DIR = new THREE.Vector3(0.55, 0.2, -0.8).normalize();
const lerpColor = (a, b, t, out) => out.copy(a).lerp(b, t);

const C = {
  groundWarm: new THREE.Color('#7c8064'), groundCold: new THREE.Color('#dde6ea'),
  leafWarm: new THREE.Color('#5d7046'), leafDead: new THREE.Color('#6b5a42'),
  fogWarm: new THREE.Color('#aab6c4'), fogCold: new THREE.Color('#77808c'),
  sunWarm: new THREE.Color('#ffe9cf'), sunCold: new THREE.Color('#b9c6d6'),
  // with a new core running: what the place looks like when a planet is warm
  groundSpring: new THREE.Color('#6f9a4e'), leafSpring: new THREE.Color('#5fa040'), fogSpring: new THREE.Color('#bcd3e6'),
  thaw: new THREE.Color('#6f7a52'),
};

function box(w, h, d, color, opts = {}) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts }));
}

function skyDome(tex) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { map: { value: tex }, uDesat: { value: 0 }, uDim: { value: 1 }, uRot: { value: 0.416 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform float uDesat, uDim, uRot; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5 + uRot, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5);
        vec3 c = texture2D(map, uv).rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(c, vec3(l) * vec3(0.82, 0.88, 0.97), uDesat) * uDim;
        // pull the top of the sky down toward the horizon haze so it never reads as a summer blue
        c = mix(c, vec3(l) * vec3(0.9, 0.94, 1.0) * uDim, 0.35 * smoothstep(0.05, 0.6, d.y));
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
      uTime: { value: 0 }, uFreeze: { value: 0 }, uSun: { value: SUN_DIR },
      uFogColor: { value: fog.color }, uFogNear: { value: 60 }, uFogFar: { value: 520 }, uSunColor: { value: new THREE.Color() },
    },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform sampler2D uNormals, uFloes; uniform float uTime, uFreeze, uFogNear, uFogFar, uTile, uFps, uFrames; uniform vec3 uSun, uFogColor, uSunColor;
      varying vec3 vWorld;
      vec3 frameAt(sampler2D t, vec2 uv, float f){ float col = mod(f, 6.0), row = floor(f / 6.0); return texture2D(t, (fract(uv) * 0.96 + 0.02 + vec2(col, 5.0 - row)) / 6.0).rgb; }
      void main(){
        vec2 uv = vWorld.xz / uTile;
        float f = uTime * uFps; float f0 = mod(floor(f), uFrames), f1 = mod(f0 + 1.0, uFrames);
        vec3 n = mix(frameAt(uNormals, uv, f0), frameAt(uNormals, uv, f1), fract(f)) * 2.0 - 1.0;
        n = normalize(vec3(n.x, n.z * 0.6, n.y));
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(view, vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
        vec3 water = mix(vec3(0.045, 0.11, 0.15), uFogColor * 0.9, 0.25 + fres * 0.6);
        float glint = pow(max(dot(reflect(-uSun, n), view), 0.0), 90.0);
        water += uSunColor * glint * 1.6 * (1.0 - uFreeze * 0.7);
        water += (n.x + n.z) * 0.03;
        // ice grows from floes into a sheet as the freeze advances
        float floe = frameAt(uFloes, vWorld.xz / 70.0, 3.0).r * 0.6 + frameAt(uFloes, vWorld.xz / 23.0 + 0.3, 11.0).r * 0.4;
        float cover = smoothstep(1.02 - uFreeze * 1.25, 1.1 - uFreeze * 1.25, floe + 0.12);
        vec3 ice = mix(vec3(0.70, 0.80, 0.86), vec3(0.93, 0.96, 0.98), floe);
        float edge = smoothstep(0.0, 0.5, cover) * (1.0 - smoothstep(0.5, 1.0, cover));
        vec3 c = mix(water, ice, cover) + edge * 0.12;
        float dist = length(cameraPosition - vWorld);
        c = mix(c, uFogColor, smoothstep(uFogNear, uFogFar, dist));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function tree(scale) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.4, 6), new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: 1 }));
  trunk.position.y = 0.7;
  g.add(trunk);
  const leaves = [], caps = [];
  for (let i = 0; i < 3; i++) {
    const r = 0.85 - i * 0.22, y = 1.1 + i * 0.62;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, 1.05, 7), new THREE.MeshStandardMaterial({ color: '#5d7046', roughness: 1, flatShading: true }));
    cone.position.y = y;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.78, 0.5, 7), new THREE.MeshStandardMaterial({ color: '#e9eff2', roughness: 0.9, flatShading: true }));
    cap.position.y = y + 0.3;
    g.add(cone, cap); leaves.push(cone); caps.push(cap);
  }
  const branches = [];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 0.7, 4), trunk.material);
    b.position.y = 1.1 + i * 0.4; b.rotation.z = (i % 2 ? 1 : -1) * 1.1; b.position.x = (i % 2 ? -1 : 1) * 0.25;
    g.add(b); branches.push(b);
  }
  g.scale.setScalar(scale);
  g.userData = { leaves, caps, branches };
  return g;
}

export function createSurface(scene, assets, fx, rig) {
  const group = new THREE.Group();
  scene.add(group);
  scene.fog = new THREE.Fog('#aab6c4', 70, 520);

  const dome = skyDome(assets.sky);
  scene.add(dome);

  const sun = new THREE.DirectionalLight('#ffe9cf', 2.2);
  sun.position.copy(SUN_DIR).multiplyScalar(100);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight('#b7c7dc', '#4c4438', 1.2);
  scene.add(hemi);

  // Ground: behind the cut, and the two shoulders either side of the lease.
  const groundMat = new THREE.MeshStandardMaterial({ color: '#7c8064', roughness: 1, normalMap: assets.sandNormal });
  groundMat.normalMap.repeat.set(1, 1);
  groundMat.normalScale.set(0.18, 0.18);
  const groundUv = (geo, sx, sz) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sz); return geo; };
  const backGround = new THREE.Mesh(groundUv(new THREE.PlaneGeometry(700, 40), 35, 2), groundMat);
  backGround.rotation.x = -Math.PI / 2; backGround.position.set(0, 0, -20.5);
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
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.6, -490);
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
  shore.rotation.x = -Math.PI / 2 + 0.2; shore.position.set(0, -0.3, -41.9);
  group.add(shore);

  // The far island: the generated terrain, snowed in as the freeze advances.
  const islandUniform = { value: 0 };
  let island = null;
  const islandTrees = [];
  if (assets.terrain) {
    island = assets.terrain;
    island.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name === 'water') { o.visible = false; return; }
      o.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
      o.material.onBeforeCompile = (shader) => {
        shader.uniforms.uSnow = islandUniform;
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(lum) * vec3(0.9, 0.85, 0.7), 0.55 + uSnow * 0.3), vec3(0.86, 0.9, 0.93), uSnow);`);
      };
    });
    island.position.set(-150, -1.5, -420); island.scale.set(0.75, 1.35, 0.5);
    group.add(island);
    if (assets.scatter) {
      const picks = assets.scatter.vegetation.filter((_, i) => i % Math.max(1, Math.floor(assets.scatter.vegetation.length / 220)) === 0).slice(0, 220);
      const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(3.2, 11, 5), new THREE.MeshStandardMaterial({ color: '#4d5a40', roughness: 1, flatShading: true }), picks.length);
      const m = new THREE.Matrix4();
      picks.forEach((v, i) => { m.makeTranslation(v.position[0], v.position[1] + 4.5, v.position[2]); cones.setMatrixAt(i, m); });
      island.add(cones); islandTrees.push(cones);
    }
  }

  // Trees near the camp.
  const trees = [[-9.5, -7, 1.5], [-7.2, -10, 1.9], [-12, -12, 2.2], [8.6, -8, 1.7], [11, -11, 2.1], [6.4, -12.5, 1.6], [-4.5, -13, 1.8], [13.5, -6.5, 1.4], [-15, -5.5, 1.5], [2.4, -14, 2.0]]
    .map(([x, z, s]) => { const t = tree(s); t.position.set(x, 0, z); t.rotation.y = x * 1.7; group.add(t); return t; });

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

  // The low sun the snow crosses: a pale disc and its haze, just above the sea.
  const sunTex = dot;
  const sunDisc = (size, opacity) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, color: '#fff1dc', transparent: true, opacity, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    m.position.set(-62, 10, -400); m.scale.setScalar(size); m.renderOrder = -1;
    group.add(m); return m;
  };
  const sunHaze = sunDisc(150, 0.42), sunCore = sunDisc(40, 1);

  const tmp = new THREE.Color();
  let smokeT = 0, wheelSpin = 0;

  return {
    group, sun, hemi, sunDir: SUN_DIR,
    // keep the disc clear of the title block, which sits left on a phone and a desktop alike
    placeSun(portrait) {
      for (const m of [sunCore, sunHaze]) m.position.set(portrait ? 88 : -62, portrait ? 1 : 10, -400);
      sunHaze.scale.setScalar(portrait ? 80 : 150);
    },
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
      dome.material.uniforms.uDesat.value = 0.45 + freeze * 0.5 - spring * 0.4;
      dome.material.uniforms.uDim.value = 1.0 - freeze * 0.42 + spring * 0.1;
      lerpColor(C.sunWarm, C.sunCold, freeze, sun.color);
      sun.intensity = (2.3 - freeze * 1.3 + spring * 0.5) * (1 - depth01);
      hemi.intensity = (1.25 - freeze * 0.45) * (1 - depth01 * 0.86);
      if (!visible) return;
      sunCore.material.color.copy(sun.color); sunHaze.material.color.copy(sun.color);
      sunCore.material.opacity = 1 - freeze * 0.55; sunHaze.material.opacity = 0.42 - freeze * 0.25;

      // ground, trees, snow cover
      const warmth = built.tap ? Math.min(1, (state.clock - (state.tapClock ?? state.clock)) / 12) : 0;
      lerpColor(C.groundWarm, C.groundCold, Math.min(1, freeze * 1.15), groundMat.color);
      groundMat.color.lerp(C.groundSpring, spring);
      thaw.material.opacity = warmth * 0.95;
      thaw.scale.setScalar(0.01 + warmth * 7.5);
      for (const t of trees) {
        const { leaves, caps } = t.userData;
        const bare = Math.max(0, Math.min(1, (freeze - 0.25) / 0.5));
        for (let i = 0; i < leaves.length; i++) {
          lerpColor(C.leafWarm, C.leafDead, Math.min(1, freeze * 2.2), leaves[i].material.color);
          leaves[i].material.color.lerp(C.leafSpring, spring);
          leaves[i].scale.setScalar(1 - bare * 0.82); leaves[i].visible = bare < 0.98;
          caps[i].scale.setScalar(Math.max(0.001, Math.min(1, freeze * 1.6) * (1 - bare * 0.7)));
        }
      }
      roofSnow.scale.y = 0.2 + freeze * 2.4 * (1 - warmth); roofSnow.visible = warmth < 0.95;
      boardSnow.scale.y = 0.3 + freeze * 2.0; boardSnow.visible = spring < 0.3;
      const boardMap = state.flags.started ? boardDoneTex : boardTex;
      if (panel.material.map !== boardMap) { panel.material.map = boardMap; panel.material.needsUpdate = true; }
      islandUniform.value = Math.min(1, freeze * 1.3);
      for (const cones of islandTrees) lerpColor(tmp.set('#4d5a40'), C.groundCold, Math.min(1, freeze * 1.2), cones.material.color);

      // sea
      seaMat.uniforms.uTime.value = time * (1 - freeze * 0.8);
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
      const firing = built.furnace && state.furnace.job;
      mouthMat.emissiveIntensity = firing ? 2.0 + Math.sin(time * 9) * 0.5 : 0.25;
      // up here the two shared lights are the furnace mouth and the heat tap
      if (visible) {
        aim(rig[0], '#ff7a2a', 7, 1.6, furnaceGlowAt.x, furnaceGlowAt.y, furnaceGlowAt.z, firing ? 5 + Math.sin(time * 9) * 1.2 : 0);
        aim(rig[1], '#ff9a4a', 12, 1.4, -4, 1.4, -2.6, warmth * 9);
      }
      smokeT -= dt;
      if (smokeT <= 0) {
        smokeT = 0.28;
        if (firing) fx.puff(furnace.position.x + 0.35, 4.1, '#3c3a3c', 1, 1.6, furnace.position.z);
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
