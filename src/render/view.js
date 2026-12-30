// The view: owns the renderer, the scene and the camera, and turns simulation events into what you see.

import * as THREE from 'three';
import { WORLD, FEEL, START, FLOW } from '../game/config.js';
import { MATERIALS, hostOf, M } from '../game/materials.js';
import { globalTemp, freeze01, spring01 } from '../game/climate.js';
import { createBlocks, wx, wy } from './blocks.js';
import { createDigger } from './digger.js';
import { createFx } from './fx.js';
import { createSurface } from './surface.js';
import { createAnomaly } from './anomaly.js';
import { createRig } from './rig.js';
import { createGlow } from './glow.js';

const W = WORLD.width;
const FOV = 38;
const EYE_M = 4.3;                   // how high the camera stands at the surface: over the office roof, to the water
const LEASE_VIEW = W + 1.3;          // metres of width the camera always keeps in frame underground

export function createView(canvas, assets, sim) {
  const { state } = sim;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05070a');
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 1400);

  if (assets.skyCube) { scene.environment = assets.skyCube; scene.environmentIntensity = 0.35; }

  const glow = createGlow(renderer, scene);
  const fx = createFx(scene, glow.alight);
  const rig = createRig(scene);
  const surface = createSurface(scene, assets, fx, rig);
  const blocks = createBlocks(renderer, scene, assets, state, glow.alight);
  const digger = createDigger(scene);
  const anomaly = createAnomaly(scene, rig);

  // charges waiting on their fuse
  const chargeGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.3, 8);
  const chargeMat = new THREE.MeshStandardMaterial({ color: '#c8322a', roughness: 0.6, emissive: '#ff2a10', emissiveIntensity: 0 });
  const chargeMeshes = [];
  const flash = new THREE.PointLight('#ffd08a', 0, 16, 1.4);
  scene.add(flash);

  // the discharge where the tool meets the thing that is not rock: a 6 x 6 flipbook, 32 frames
  const EN = { cols: 6, rows: 6, frames: 32, fps: 24, ...(assets.energyInfo || {}) };
  let energyTex = null;                     // arrives after the title; until then there is no discharge to show
  const energy = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#ffcf9a', blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0 }));
  energy.visible = false; energy.renderOrder = 5;
  scene.add(energy);
  let energyT = -1;
  assets.energyLater.then((tex) => {
    if (!tex) return;
    tex.repeat.set(1 / EN.cols, 1 / EN.rows);
    energyTex = tex; energy.material.map = tex; energy.material.needsUpdate = true;
  });

  const cam = { x: 0, y: 2, dist: 24, lookY: 2, rise: 0, aspect: 1, halfH: 8 };
  const rockAt = (x, y) => y < 0 && sim.solidAt(Math.floor(x + W / 2), Math.floor(-y));
  let breathT = 1;
  let time = 0, quality = 1, wasEnding = false, startWas = -1;
  // the last seconds of the cold start are watched from the surface
  const ending = () => sim.rt.mode === 'reveal' && sim.rt.revealKey === 'start' && sim.rt.revealT >= START.cut_s;

  function distanceFor(width) {
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const byWidth = width / 2 / (t * cam.aspect);
    const byHeight = 11.5 / 2 / t;                    // never fewer than ~11 rows
    return Math.max(byWidth, byHeight);
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * quality);
    renderer.setSize(w, h, false);
    glow.resize();
    cam.aspect = w / h;
    camera.aspect = cam.aspect;
    camera.updateProjectionMatrix();
    surface.placeSun(cam.aspect < 1);
    blocks.setPortrait(cam.aspect < 1);
  }

  function onEvents(events) {
    for (const e of events) {
      switch (e.type) {
        case 'hit': {
          const col = MATERIALS[e.mat].color;
          blocks.strike(e.x, e.y, sim.rt.aim);
          fx.chips(wx(e.x), wy(e.y), col, e.tool === 'drill' ? 2 : 4, { speed: 2.6, dir: sim.rt.aim });
          if (MATERIALS[e.mat].family === 'soft') fx.puff(wx(e.x), wy(e.y), col, 1, 0.7);
          digger.struck(e.tool === 'shovel' || e.tool === 'pickaxe' ? 1 : 0.15);
          fx.kick(e.tool === 'drill' ? FEEL.hit_shake_m * 0.5 : FEEL.hit_shake_m);
          break;
        }
        case 'clank':
          blocks.strike(e.x, e.y, sim.rt.aim);
          fx.chips(wx(e.x) - sim.rt.aim.x * 0.4, wy(e.y) + sim.rt.aim.y * 0.4, '#fff1c8', 6, { speed: 4.5, glow: true, size: 0.45 });
          fx.kick(FEEL.hit_shake_m * 0.8);
          break;
        case 'break': {
          const col = MATERIALS[e.mat].color;
          if (e.cause === 'plunge') fx.chips(wx(e.x), wy(e.y) + 0.5, col, 8, { speed: 6.5, size: 1.4 });
          fx.chips(wx(e.x), wy(e.y), col, e.cause === 'blast' ? 7 : 13, { speed: e.cause === 'blast' ? 7 : 4.2, size: 1.25 });
          fx.puff(wx(e.x), wy(e.y), MATERIALS[hostOf(e.y)].color, e.cause === 'blast' ? 1 : 3);
          fx.kick(FEEL.break_shake_m);
          blocks.markDirty();
          break;
        }
        case 'collect':
          fx.chips(wx(e.x), wy(e.y), MATERIALS[{ coal: M.COAL, iron: M.IRON, copper: M.COPPER, tungsten: M.TUNGSTEN, nickel: M.NICKEL }[e.item]].color, 5, { speed: 3, glow: e.item !== 'coal', size: 0.8 });
          break;
        case 'land':
          digger.land(e.speed);
          if (e.speed > 6) { fx.puff(wx(e.x), wy(e.y) - 0.4, MATERIALS[hostOf(e.y)].color, 3); fx.kick(Math.min(0.14, e.speed / 120)); }
          break;
        case 'plunge': {
          // straight through the floor: dust up the hole behind, sparks where it stopped
          fx.kick(Math.min(0.5, 0.16 + e.n * 0.07));
          const col = MATERIALS[hostOf(Math.max(0, e.y))].color;
          fx.puff(wx(e.x), wy(e.y), col, 4 + e.n * 2, 1.5);
          fx.chips(wx(e.x), wy(e.y), '#ffd9a0', 6 + e.n * 3, { speed: 6, glow: true, size: 0.45 });
          blocks.flash(e.x, e.y, 2 + Math.min(4, e.n));
          break;
        }
        case 'run': if (e.began) { fx.chips(wx(sim.rt.cx), wy(sim.rt.cy), '#ff9a4a', 22, { speed: 6, glow: true, size: 0.5 }); blocks.flash(sim.rt.cx, sim.rt.cy, 3); } break;
        case 'vein': {
          const col = MATERIALS[{ coal: M.COAL, iron: M.IRON, copper: M.COPPER, tungsten: M.TUNGSTEN, nickel: M.NICKEL }[e.item]].color;
          fx.chips(wx(e.x), wy(e.y), e.item === 'coal' ? '#d8e2ea' : col, 24, { speed: 7, glow: true, size: 0.6 });
          blocks.flash(e.x, e.y, 4); fx.kick(0.1);
          break;
        }
        case 'boulderWarn': fx.puff(wx(e.x), wy(e.y) - 0.45, '#8e8a86', 2, 0.7); break;
        case 'boulderDrop': blocks.markDirty(); break;
        case 'boulderLand':
          blocks.markDirty(); fx.kick(0.22);
          fx.puff(wx(e.x), wy(e.y) - 0.4, '#8e8a86', 5, 1.3);
          fx.chips(wx(e.x), wy(e.y) - 0.3, '#8e8a86', 10, { speed: 4 });
          break;
        case 'explode':
          fx.kick(0.45);
          fx.puff(wx(e.x), wy(e.y), '#d8cfc0', 10, 2.2);
          fx.chips(wx(e.x), wy(e.y), '#ffd08a', 26, { speed: 9, glow: true, size: 0.7 });
          flash.position.set(wx(e.x), wy(e.y), 1.5); flash.intensity = 260; blocks.flash(e.x, e.y, 9);
          blocks.markDirty();
          break;
        case 'water': fx.chips(wx(e.x), wy(e.y) + 0.3, '#7fc4e0', 6, { speed: 3, size: 0.6 }); break;
        case 'drain': case 'reveal': case 'heal': case 'arrived': case 'camp': blocks.markDirty(); break;
        case 'incident': fx.kick(0.5); break;
        case 'pulse': fx.kick(0.05 + e.near * 0.12); break;
        case 'seamLit': fx.chips(wx(e.x), wy(e.y), '#ffb347', 14, { speed: 5, glow: true, size: 0.6 }); break;
        case 'relayPlaced':
          blocks.markDirty();
          fx.chips(wx(e.x) - 0.26, wy(e.y) + 0.12, '#8fe0ff', 16, { speed: 3.5, glow: true, size: 0.5 });
          break;
        case 'heatWarn': fx.kick(0.06 * e.level); break;
        case 'meltFlow':
          blocks.markDirty();
          fx.chips(wx(e.x), wy(e.y) + 0.3, '#ffb347', Math.min(10, 3 + e.n * 2), { speed: 3.2, glow: true, size: 0.5 });
          if (e.wake) fx.kick(0.1);
          break;
        case 'meltSet': blocks.markDirty(); fx.puff(wx(e.x), wy(e.y), '#4a4350', 3, 0.9); break;
        case 'anomaly':
          fx.kick(e.key === 'start' ? 0.5 : 0.3);
          energy.position.set(wx(e.x), wy(e.y) + 0.45, 1.2); energyT = 0;
          blocks.markDirty();
          break;
        default: break;
      }
    }
  }

  function updateCamera(dt, snap) {
    const { rt } = sim;
    const mode = rt.mode;
    const py = -(rt.py + 0.5);
    const surfaceK = THREE.MathUtils.clamp(1 - (rt.py + 1) / 7, 0, 1);       // 1 at the surface, 0 by 6 m down
    const portrait = cam.aspect < 1;

    // rise: metres the camera stands above where it is pointed, taken out again by sliding the lens and not by
    // tilting it. On a phone the camp is framed from under the ground, and without this there is no harbour.
    let lookX = 0, lookY, dist, lift, rise = 0;
    // in overtime the picture leans in a little
    const follow = distanceFor(LEASE_VIEW) * (mode === 'playing' && rt.run >= FLOW.overtime ? 0.94 : 1);
    if (mode === 'title') {
      dist = distanceFor(portrait ? 12.5 : 22) * (portrait ? 1 : 0.92);
      lookY = portrait ? 3.5 : 1.4; lift = 2.4; rise = EYE_M - lookY - lift;
      lookX = Math.sin(time * 0.12) * 0.25 - (portrait ? 0 : 4.2);        // clear of the title, which stands on the left
    } else if (ending()) {
      // the camp, framed as the title has it: this is where the dig started. Then, slowly, in on the
      // project board, which by the time the report arrives can be read.
      const push = THREE.MathUtils.smootherstep((rt.revealT - START.cut_s) / (START.report_s - START.cut_s), 0, 1);
      dist = distanceFor(portrait ? 12.5 : 22) * (portrait ? 1 : 0.92) * (1 - push * (portrait ? 0.42 : 0.36));
      lookX = push * (portrait ? 2.1 : 2.6);
      lookY = THREE.MathUtils.lerp(portrait ? 4.4 : 2.4, portrait ? 2.9 : 2.2, push); lift = 2.4;
    } else if (mode === 'reveal' && rt.revealKey === 'start') {
      // the whole wheel, or as much of it as the screen will hold, while it catches
      const out = THREE.MathUtils.smootherstep(Math.min(1, rt.revealT / 3.2), 0, 1);
      dist = THREE.MathUtils.lerp(follow, distanceFor(portrait ? 40 : 84), out);
      lookY = THREE.MathUtils.lerp(py - 0.6, -WORLD.coreRow - (portrait ? 30 : 19), out);
      lift = 1.6;
    } else if (mode === 'reveal') {
      const t = rt.revealT;
      const out = THREE.MathUtils.smootherstep(Math.min(1, t / 3.4), 0, 1);
      const back = THREE.MathUtils.smootherstep(THREE.MathUtils.clamp((t - 4.6) / 1.6, 0, 1), 0, 1);
      const wide = distanceFor(portrait ? 30 : 64);
      const plate = distanceFor(portrait ? 5.2 : 9);
      dist = THREE.MathUtils.lerp(THREE.MathUtils.lerp(follow, wide, out), plate, back);
      lookY = THREE.MathUtils.lerp(THREE.MathUtils.lerp(py - 0.6, -rt.revealRow - (portrait ? 9 : 6), out), -rt.revealRow - 2.6, back);
      lift = THREE.MathUtils.lerp(1.6, 0.4, back);
    } else {
      const camp = distanceFor(portrait ? 12.5 : 22) * (portrait ? 1 : 0.92);
      dist = THREE.MathUtils.lerp(follow, camp, surfaceK);
      const ahead = mode === 'hoisting' ? 2.5 : mode === 'descending' ? -2.5 : 0;
      const surfaceY = !portrait ? 1.6 : mode === 'camp' ? -3.9 : 2.4;      // on a phone the camp sits above the requisitions sheet
      // near the bottom of the lease the camera looks ahead, at what is under the last of the rock
      const near = (row) => (rt.py < row ? THREE.MathUtils.clamp((rt.py - (row - 9)) / 7, 0, 1) : 0);
      // less of it on a phone, where the objective plate would otherwise sit on the digger
      const peer = Math.max(near(WORLD.valveRow), near(WORLD.coreRow)) * (portrait ? 1.5 : 2.6);
      // what is under the digger matters more than what is over them
      lookY = THREE.MathUtils.lerp(py - (portrait ? 1.9 : 1.2) + ahead - peer, surfaceY, surfaceK);
      lift = THREE.MathUtils.lerp(1.7, 2.4, surfaceK);
      rise = (EYE_M - surfaceY - lift) * THREE.MathUtils.smoothstep(surfaceK, 0.4, 1);
      if (mode === 'camp' && !portrait) lookX = 3.2;        // leave room for the requisitions panel on the right
    }

    // the cut to the surface, and the cut back, are cuts
    if (ending() !== wasEnding) { wasEnding = ending(); snap = true; }
    const rate = snap ? 1 : 1 - Math.exp(-dt * (mode === 'hoisting' || mode === 'descending' ? 14 : mode === 'reveal' ? 3 : FEEL.camera_follow_per_s));
    cam.x += (lookX - cam.x) * rate;
    cam.lookY += (lookY - cam.lookY) * rate;
    cam.rise += (rise - cam.rise) * rate;
    cam.dist += (dist - cam.dist) * (snap ? 1 : 1 - Math.exp(-dt * 4));
    cam.y = cam.lookY;

    camera.position.set(cam.x + fx.shake.x, cam.lookY + cam.rise + lift + fx.shake.y, 0.5 + cam.dist);
    camera.lookAt(cam.x + fx.shake.x, cam.lookY + cam.rise + fx.shake.y, 0.5);
    cam.halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * cam.dist;
    if (Math.abs(cam.rise) > 0.002) camera.setViewOffset(cam.aspect, 1, 0, cam.rise / (2 * cam.halfH), cam.aspect, 1);
    else if (camera.view?.enabled) camera.clearViewOffset();
    camera.far = 1400;
  }

  const _v = new THREE.Vector3();

  return {
    renderer, scene, camera, fx,
    resize, onEvents,
    // Where the browser can build shaders off the main thread, build every one behind the loading bar and
    // say when they are done. Where it cannot, building them early would only hold the page still sooner:
    // there is nothing to wait for, and they are built as they are first drawn.
    precompile() {
      if (!renderer.extensions.has('KHR_parallel_shader_compile')) return null;
      return Promise.race([Promise.all([renderer.compileAsync(scene, camera), glow.precompile(camera)]), new Promise((ok) => setTimeout(ok, 8000))]);
    },
    setQuality(q) { quality = q; resize(); },
    markDirty() { blocks.markDirty(); },
    snapCamera() { updateCamera(0, true); },
    // world cell -> CSS pixels, for flying collectibles to the HUD
    project(x, y) {
      _v.set(wx(x), wy(y), 0.5).project(camera);
      return { x: (_v.x * 0.5 + 0.5) * canvas.clientWidth, y: (-_v.y * 0.5 + 0.5) * canvas.clientHeight };
    },
    render(dt) {
      time += dt;
      const temp = globalTemp(state);
      const freeze = freeze01(temp);
      updateCamera(dt, false);

      const depth01 = THREE.MathUtils.clamp((-cam.lookY - 2) / 9, 0, 1);
      blocks.setWindow(-(cam.lookY + cam.halfH + 3), -(cam.lookY - cam.halfH - 2));
      blocks.setFreeze(freeze); blocks.setSpring(spring01(temp));
      const top = ending();
      for (const l of rig) l.intensity = 0;          // whoever is in view claims them below
      digger.update(dt, sim, time);
      surface.update(dt, time, freeze, state, sim, top ? 0 : depth01, spring01(temp));
      blocks.update(dt, sim, time, camera, top ? 0 : depth01, surface.sun);
      anomaly.update(time, dt, sim, cam.lookY);
      // each time the new core turns over, and when it catches, the picture feels it, however far back the camera is
      const startT = sim.rt.mode === 'reveal' && sim.rt.revealKey === 'start' ? sim.rt.revealT : -1;
      if (startT > startWas) {
        const scale = cam.dist / distanceFor(LEASE_VIEW);
        for (const t of START.turns_s) if (startWas < t && startT >= t) fx.kick(0.12 * scale);
        if (startWas < START.catch_s && startT >= START.catch_s) fx.kick(0.3 * scale);
      }
      startWas = startT;
      const under = sim.rt.mode !== 'title' && !top && depth01 > 0.05;
      fx.update(dt, rockAt);
      fx.drift(dt, time, digger.root.position.x, digger.root.position.y, under ? blocks.strata.sample : null);
      // breath, for as long as it is cold enough down there to see it
      breathT -= dt;
      if (breathT <= 0) { breathT = 2.1; if (sim.rt.mode === 'playing' && sim.rt.cy < 40 && dt > 0) fx.puff(digger.root.position.x + sim.rt.facing * 0.42, digger.root.position.y + 0.2, '#cfe0ea', 1, 0.42, 0.75); }

      // charges
      while (chargeMeshes.length < sim.rt.charges.length) { const m = new THREE.Mesh(chargeGeo, chargeMat); scene.add(m); chargeMeshes.push(m); }
      chargeMeshes.forEach((m, i) => {
        const c = sim.rt.charges[i];
        m.visible = !!c;
        if (c) { m.position.set(wx(c.x) + 0.25, wy(c.y) - 0.33, 0.3); }
      });
      const fuse = sim.rt.charges[0];
      chargeMat.emissiveIntensity = fuse ? (Math.sin(time * (10 + (1.4 - fuse.t) * 26)) > 0 ? 2.5 : 0) : 0;
      // a lit seam is sparks, not a stick of anything
      chargeMeshes.forEach((m, i) => {
        const c = sim.rt.charges[i];
        if (!c?.seam) return;
        m.visible = false;
        if (dt > 0 && Math.random() < 0.6) fx.chips(wx(c.x), wy(c.y), '#ffb347', 2, { speed: 4, glow: true, size: 0.5 });
      });
      flash.intensity *= Math.exp(-dt * 12);

      if (energyT >= 0 && energyTex) {
        energyT += dt;
        const life = 3.2, frame = Math.floor(energyT * EN.fps) % EN.frames;
        energyTex.offset.set((frame % EN.cols) / EN.cols, 1 - (Math.floor(frame / EN.cols) + 1) / EN.rows);
        energy.material.opacity = Math.min(1, energyT * 6) * Math.max(0, 1 - energyT / life);
        energy.scale.setScalar(3.2 + energyT * 1.6);
        energy.visible = true;
        if (energyT >= life) { energyT = -1; energy.visible = false; }
      }

      // underground, while something in view is alight, and not on a machine that is already short of time
      glow.render(camera, under && quality === 1 && (blocks.strata.alight || fx.alight) ? Math.min(1, depth01 * 2) : 0);
      renderer.render(scene, camera);
    },
  };
}
