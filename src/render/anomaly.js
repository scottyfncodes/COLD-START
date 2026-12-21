// The three things in the lease that are not rock. At 120 m the return line: a riveted main, eight
// metres through and wider than anything the Bureau has a form for, with a service hatch cut down
// through it. At 230 m the supply line, the isolation valve somebody closed and tagged, and the
// manway that opens with it. At 298 m the core: a wheel 72 m across, spent, until a new one is started.

import * as THREE from 'three';
import { aim } from './rig.js';
import { WORLD, START } from '../game/config.js';
import { platingTexture, signTexture, sideRockTexture, softDot } from './textures.js';
import { wx } from './blocks.js';

const SPAN = 200;                 // metres of main either side of the lease
const FACE_Z = 0.5;               // flush with the rock face
const HANDOVER = (WORLD.mantleRow + WORLD.coreRow) / 2;      // the row where the shared lights pass from the supply line to the core

// A length of plated main seen side-on: brightest a third of the way down, falling away to both edges.
function plating(tex, x0, x1, top, height) {
  const geo = new THREE.PlaneGeometry(x1 - x0, height, 1, 8);
  const pos = geo.attributes.position, uv = geo.attributes.uv, col = [];
  for (let i = 0; i < pos.count; i++) {
    const v = 0.5 - pos.getY(i) / height;                              // 0 at the top edge, 1 at the bottom
    uv.setXY(i, (pos.getX(i) + (x0 + x1) / 2) / 2, (pos.getY(i) - height / 2) / 2);   // one panel every 2 m
    const shade = 0.42 + 0.58 * Math.max(0, Math.cos((v - 0.32) * 2.1));
    col.push(shade, shade, shade);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.42, metalness: 0.85, emissive: '#ff7a2a', emissiveIntensity: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((x0 + x1) / 2, top - height / 2, FACE_Z);
  return mesh;
}

const PLATE_W = 3.3, PLATE_H = PLATE_W * (400 / 640);       // narrow enough to clear the hatch beside it
function nameplate(lines) {
  const tex = signTexture(640, 400, lines, { bg: '#2a2418', fg: '#f1dfb4', border: '#f1dfb4', pad: 22 });
  return new THREE.Mesh(new THREE.PlaneGeometry(PLATE_W, PLATE_H), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0 }));
}

export function createAnomaly(scene, rig) {
  const tex = platingTexture();
  const brass = new THREE.MeshStandardMaterial({ color: '#6a5330', roughness: 0.5, metalness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: '#3a2e1c', roughness: 0.55, metalness: 0.8 });

  // ---- the return line ----
  const line = new THREE.Group();
  const top = -WORLD.anomalyRow, thick = WORLD.deepRow - WORLD.anomalyRow;
  const hx = wx(WORLD.hatchX);
  const faces = [plating(tex, -SPAN, hx - 0.5, top, thick), plating(tex, hx + 0.5, SPAN, top, thick)];
  line.add(...faces);
  for (const y of [top - 0.16, top - thick + 0.16]) {
    for (const [x0, x1] of [[-SPAN, hx - 0.5], [hx + 0.5, SPAN]]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.32, 0.12), brass);
      rim.position.set((x0 + x1) / 2, y, FACE_Z + 0.06);
      line.add(rim);
    }
  }
  for (let x = -63; x <= 63; x += 14) {                 // flanges: one every 14 m, none inside the lease
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.5, thick + 0.3, 0.16), brass);
    rib.position.set(x, top - thick / 2, FACE_Z + 0.08);
    line.add(rib);
  }
  // the service hatch: guide rails down both sides of the cut, and a notice pointing at it
  const railMat = new THREE.MeshStandardMaterial({ color: '#ff6b1f', roughness: 0.6, emissive: '#ff6b1f', emissiveIntensity: 0.25 });
  for (const dir of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, thick, 0.08), railMat);
    rail.position.set(hx + dir * 0.54, top - thick / 2, FACE_Z + 0.05);
    line.add(rail);
  }
  const noticeTex = signTexture(420, 150, [{ text: '◄ SERVICE HATCH', size: 44, color: '#ff6b1f' }, { text: 'AUTHORISED EXCAVATORS ONLY', size: 22, mono: true }], { pad: 18 });
  const notice = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.68), new THREE.MeshStandardMaterial({ map: noticeTex, roughness: 0.7, emissive: '#ffffff', emissiveMap: noticeTex, emissiveIntensity: 0.25 }));
  notice.position.set(hx + 1.62, top - 5.6, FACE_Z + 0.04);
  line.add(notice);

  const plate = nameplate([
    { text: 'RETURN LINE', size: 64, gap: 6 },
    { text: 'MODEL: EARTH', size: 44, mono: true },
    { text: 'SERIAL: 0003', size: 44, mono: true },
    { text: 'SERVICE INTERVAL:', size: 34, mono: true },
    { text: '4.5 BN YEARS', size: 44, mono: true },
    { text: 'STATUS: OVERDUE', size: 46, color: '#ff6b1f', mono: true },
  ]);
  plate.position.set(0.25, top - 2.6, FACE_Z + 0.04);
  line.add(plate);

  const port = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.14, 8, 32), brass);
  port.position.set(-10.4, top - 4.2, FACE_Z + 0.06);
  const portWheel = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 6, 20), brass);
  portWheel.position.set(-10.4, top - 4.2, FACE_Z + 0.14);
  line.add(port, portWheel);

  scene.add(line);

  // ---- the supply line, its valve and its manway ----
  const supply = new THREE.Group();
  const vtop = -WORLD.valveRow, vthick = WORLD.mantleRow - WORLD.valveRow;
  const mx = wx(WORLD.manX);
  const vfaces = [plating(tex, -SPAN, mx - 0.5, vtop, vthick), plating(tex, mx + 0.5, SPAN, vtop, vthick)];
  supply.add(...vfaces);
  for (const y of [vtop - 0.16, vtop - vthick + 0.16]) {
    for (const [x0, x1] of [[-SPAN, mx - 0.5], [mx + 0.5, SPAN]]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.32, 0.12), brass);
      rim.position.set((x0 + x1) / 2, y, FACE_Z + 0.06);
      supply.add(rim);
    }
  }
  for (let x = -63; x <= 63; x += 14) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.5, vthick + 0.3, 0.16), brass);
    rib.position.set(x, vtop - vthick / 2, FACE_Z + 0.08);
    supply.add(rib);
  }
  for (const dir of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, vthick, 0.08), railMat);
    rail.position.set(mx + dir * 0.54, vtop - vthick / 2, FACE_Z + 0.05);
    supply.add(rail);
  }
  // narrow enough to stay on a phone's screen between the manway and the edge of the lease
  const manTex = signTexture(330, 150, [{ text: '◄ MANWAY', size: 44, color: '#ff6b1f' }, { text: 'OPENS WITH VALVE', size: 22, mono: true }], { pad: 16 });
  const manNotice = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.66), new THREE.MeshStandardMaterial({ map: manTex, roughness: 0.7, emissive: '#ffffff', emissiveMap: manTex, emissiveIntensity: 0.25 }));
  manNotice.position.set(mx + 1.36, vtop - 5.7, FACE_Z + 0.04);
  supply.add(manNotice);

  const lines = (position, colour) => [
    { text: 'SUPPLY LINE', size: 64, gap: 6 },
    { text: 'ISOLATION VALVE 0003-B', size: 36, mono: true },
    { text: `POSITION: ${position}`, size: 44, color: colour, mono: true },
    { text: 'TAGGED OUT FOR:', size: 34, mono: true },
    { text: 'CORE REPLACEMENT', size: 44, mono: true },
    { text: 'PARTS ON ORDER', size: 46, color: '#ff6b1f', mono: true },
  ];
  const closed = nameplate(lines('CLOSED', '#ff6b1f')), opened = nameplate(lines('OPEN', '#7fe0a0'));
  for (const p of [closed, opened]) { p.position.set(-0.25, vtop - 2.6, FACE_Z + 0.04); supply.add(p); }

  // the valve: a housing bolted to the main, a square stem, and no handwheel until the Bureau makes one
  const valve = new THREE.Group();
  valve.position.set(-0.25, vtop - 5.7, FACE_Z);
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.3, 8), dark);
  housing.rotation.x = Math.PI / 2; housing.position.z = 0.15;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.3, 16), brass);
  collar.rotation.x = Math.PI / 2; collar.position.z = 0.42;
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.5), new THREE.MeshStandardMaterial({ color: '#c9d0d6', roughness: 0.3, metalness: 0.9 }));
  stem.position.z = 0.72;
  valve.add(housing, collar, stem);
  for (let i = 0; i < 8; i++) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 6), brass);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(Math.cos((i / 8) * Math.PI * 2 + 0.39) * 1.02, Math.sin((i / 8) * Math.PI * 2 + 0.39) * 1.02, 0.33);
    valve.add(bolt);
  }
  const wheel = new THREE.Group();
  wheel.position.z = 0.86;
  const paint = new THREE.MeshStandardMaterial({ color: '#ff6b1f', roughness: 0.55, metalness: 0.3 });
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.085, 8, 32), paint));
  for (let i = 0; i < 2; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 0.08), paint);
    spoke.rotation.z = (i * Math.PI) / 2;
    wheel.add(spoke);
  }
  valve.add(wheel);
  const tagTex = signTexture(200, 300, [{ text: 'DANGER', size: 44, color: '#ffffff' }, { text: 'DO NOT', size: 40 }, { text: 'OPERATE', size: 40 }, { text: 'BACK SOON', size: 26, mono: true }], { bg: '#b3261e', fg: '#ffffff', border: '#ffffff', pad: 16, align: 'center' });
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.93), new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.8, emissive: '#ffffff', emissiveMap: tagTex, emissiveIntensity: 0.3, side: THREE.DoubleSide }));
  tag.position.set(0.62, -0.62, 0.8);
  valve.add(tag);
  supply.add(valve);
  scene.add(supply);

  // ---- the core ----
  // Seen side-on it is a wheel: a plated disc in a brass rim, rings and spokes inside it, a hub at the
  // centre. The lease lands on the top of the rim. Spent, it is dark. Running, it is the brightest
  // thing in the game and the inner wheel turns.
  const core = new THREE.Group();
  const ctop = -WORLD.coreRow, R = 36;
  core.position.set(0, ctop - R, 0);
  // the mantle carries on either side of the rim, behind the wheel
  const rockTex = sideRockTexture().clone(); rockTex.needsUpdate = true; rockTex.repeat.set(SPAN * 2, R * 2 + 30);
  const void_ = new THREE.Mesh(new THREE.PlaneGeometry(SPAN * 2, R * 2 + 30), new THREE.MeshStandardMaterial({ map: rockTex, color: '#9a8fe0', roughness: 1 }));
  void_.position.set(0, R - (R * 2 + 30) / 2, FACE_Z - 0.4);        // its top edge level with the top of the rim
  core.add(void_);
  const discGeo = new THREE.CircleGeometry(R, 96);
  {
    const pos = discGeo.attributes.position, uv = discGeo.attributes.uv, col = [];
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / 2, pos.getY(i) / 2);                     // one panel every 2 m, as on the lines
      const r = Math.hypot(pos.getX(i), pos.getY(i)) / R;
      const shade = 0.5 + 0.5 * Math.cos((r - 0.9) * 2.4);              // brightest just inside the rim, where the lease lands
      col.push(shade, shade, shade);
    }
    discGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  const discMat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.42, metalness: 0.85, emissive: '#ff7a2a', emissiveIntensity: 0 });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.z = FACE_Z;
  core.add(disc);
  const lit = () => new THREE.MeshStandardMaterial({ color: '#6a5330', roughness: 0.5, metalness: 0.8, emissive: '#ffb45a', emissiveIntensity: 0 });
  // rings from the hub outward: each lights in turn when the core catches
  const RINGS = [9, 18, 27, R];
  const ringMats = RINGS.map(lit);
  RINGS.forEach((r, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, i === 3 ? 0.34 : 0.2, 8, 128), ringMats[i]);
    ring.position.z = FACE_Z + 0.08;
    core.add(ring);
  });
  // the inner wheel: spokes between the hub and the third ring
  const rotor = new THREE.Group();
  rotor.position.z = FACE_Z + 0.06;
  const spokeMat = lit();
  for (let i = 0; i < 12; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(27 - 5, 0.36, 0.1), spokeMat);
    const a = (i / 12) * Math.PI * 2;
    spoke.position.set(Math.cos(a) * 16, Math.sin(a) * 16, 0);
    spoke.rotation.z = a;
    rotor.add(spoke);
  }
  core.add(rotor);
  const hubMat = new THREE.MeshStandardMaterial({ color: '#2a2018', roughness: 0.6, metalness: 0.4, emissive: '#ffe2b0', emissiveIntensity: 0 });
  const hub = new THREE.Mesh(new THREE.CircleGeometry(5, 48), hubMat);
  hub.position.z = FACE_Z + 0.1;
  core.add(hub);
  // the light it throws when it runs: without this the lit hub is a flat white disc
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: '#ffdca0', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
  halo.position.z = FACE_Z + 0.6; halo.scale.setScalar(38);
  core.add(halo);
  // indicator lamps round the top of the rim, the only part of it the lease can see
  const lampMat = new THREE.MeshStandardMaterial({ color: '#1c1a16', roughness: 0.4, emissive: '#ffb347', emissiveIntensity: 0 });
  const lamps = [];
  for (let n = -12; n <= 12; n++) {
    const a = Math.PI / 2 - (n * 1.9) / (R - 1.15);
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), lampMat.clone());
    lamp.position.set(Math.cos(a) * (R - 1.15), Math.sin(a) * (R - 1.15), FACE_Z + 0.09);
    core.add(lamp); lamps.push(lamp);
  }
  const corePlate = (state_, colour) => nameplate([
    { text: 'CORE', size: 64, gap: 6 },
    { text: 'TYPE: IRON-NICKEL, 1 OFF', size: 34, mono: true },
    { text: 'SERIAL: 0003-C', size: 44, mono: true },
    { text: `STATE: ${state_}`, size: 46, color: colour, mono: true },
    { text: 'TO START FROM COLD:', size: 34, mono: true },
    { text: 'STRIKE ONCE', size: 46, color: '#ff6b1f', mono: true },
  ]);
  const plates = { spent: corePlate('SPENT', '#ff6b1f'), fitted: corePlate('NEW, NOT RUN', '#f1dfb4'), running: corePlate('RUNNING', '#7fe0a0') };
  for (const p of Object.values(plates)) { p.position.set(0, R - 3.0, FACE_Z + 0.04); core.add(p); }
  scene.add(core);
  let spin = 0;

  // The two shared lights (rig.js) serve the structure in view: a wash over its plating, and a second
  // that is the survey sweep when it is found or, for the core, the blaze when it runs.
  // topY: world height of its top face; share: 0..1, how much of the lights this structure has;
  // reveal: seconds into a reveal of this structure, or -1; known: it has been found
  function light(mats, plates_, topY, share, time, reveal, known, flow) {
    const hum = known ? 0.16 + Math.sin(time * 1.3) * 0.05 : 0.05;
    const k = reveal >= 0 ? Math.min(1, reveal / 2.5) : known ? 0.45 : 0;
    for (const m of mats) m.emissiveIntensity = hum * 0.5 + k * 0.1 + flow * (0.35 + Math.sin(time * 2.2) * 0.1);
    // the close-up on the nameplate dims the wash so the last line can be read
    const close = reveal >= 0 ? Math.min(1, Math.max(0, (reveal - 4.6) / 1.6)) : 1;
    for (const p of plates_) p.material.emissiveIntensity = k * 0.6;
    if (share <= 0) return;
    aim(rig[0], '#ffb060', 60, 1.2, 0, topY - 13, 22, k * (520 - close * 170) * share);
    // one slow sweep of light along the plating: the survey pulse
    if (reveal >= 0) aim(rig[1], '#ffd9a0', 34, 1.3, -42 + (reveal / 4.2) * 84, topY - 4, 7, 500 * Math.sin(Math.min(1, reveal / 4.2) * Math.PI) * share);
  }

  // How far the cold start has got, 0..1 for each part, from seconds since the strike (Infinity once it is history).
  // It turns over twice without catching, then catches: hub, then each ring outward, and the wheel runs up.
  const ramp = (t, from, len) => Math.max(0, Math.min(1, (t - from) / len));
  const OFF = { hub: 0, rings: RINGS.map(() => 0), run: 0, turn: 0, caught: false };
  function ignition(t) {
    const c = START.catch_s;
    const turn = Math.max(0, ...START.turns_s.map((s) => Math.sin(ramp(t, s, 0.5) * Math.PI)));      // each attempt: a lurch and a flicker
    return { hub: Math.max(turn * 0.55, ramp(t, c, 0.5)), rings: RINGS.map((_, i) => ramp(t, c + 0.4 + i * 0.5, 0.45)), run: ramp(t, c, START.cut_s - c), turn, caught: t >= c };
  }

  return {
    update(time, dt, sim, cameraY) {
      const { rt, state } = sim;
      const revealing = (key) => (rt.mode === 'reveal' && rt.revealKey === key ? rt.revealT : -1);
      line.visible = cameraY < -(WORLD.anomalyRow - 40) && cameraY > -(WORLD.deepRow + 40);
      // the supply line and the core are both in range for a few rows of mantle: the lights cross-fade there
      const coreShare = ramp(-cameraY, HANDOVER - 6, 12);
      if (line.visible) light(faces.map((f) => f.material), [plate], top, 1, time, revealing('line'), !!state.flags.anomaly, state.built.valve ? 0.5 : 0);
      supply.visible = cameraY < -(WORLD.valveRow - 40) && cameraY > -(WORLD.mantleRow + 40);
      if (supply.visible) {
        const open = state.built.valve;
        light(vfaces.map((f) => f.material), [closed, opened], vtop, 1 - coreShare, time, revealing('valve'), !!state.flags.valve, open ? 1 : 0);
        closed.visible = !open; opened.visible = open; wheel.visible = open; tag.visible = !open;
        if (open) wheel.rotation.z = -Math.min(7, state.clock - state.valveClock) * 1.4;      // a turn and a half, then it stays put
        else tag.rotation.z = Math.sin(time * 0.9) * 0.06;
      }
      core.visible = cameraY < -(WORLD.coreRow - 50);
      if (core.visible) {
        const started = !!state.flags.started, starting = revealing('start');
        // during the cold start the housing is already known and lit; the survey sweep belongs to finding it
        light([discMat], Object.values(plates), ctop, coreShare, time, revealing('core'), !!state.flags.core, 0);
        const on = started ? ignition(starting >= 0 ? starting : Infinity) : OFF;
        const beat = 0.85 + Math.sin(time * 2.6) * 0.15;
        hubMat.emissiveIntensity = on.hub * 5 * (on.run < 1 ? 1 : beat);
        halo.material.opacity = on.hub * 0.8 * (on.run < 1 ? 1 : beat);
        ringMats.forEach((m, i) => { m.emissiveIntensity = on.rings[i] * 2.6 * beat; });
        spokeMat.emissiveIntensity = on.rings[1] * 1.3;
        // the start is seen from far off and is meant to white the screen out; afterwards the digger stands
        // on the thing, and it is turned down to what can be looked at
        const glare = starting >= 0 ? 1 : 0.07;
        discMat.emissiveIntensity += on.run * glare * (0.55 + Math.sin(time * 2.6) * 0.08);
        if (on.run > 0) aim(rig[1], '#ffe0b0', 140, 1.1, 0, ctop - 16, 30, on.run * glare * 2600 * coreShare);      // the running core, lighting the rock above it
        if (starting >= 0) for (const p of Object.values(plates)) p.material.emissiveIntensity = 0.5;
        // each attempt jerks the wheel round a few degrees; once it has caught it runs up to speed and stays there
        spin += dt * (on.turn * 0.9 + on.run * on.run * 1.5);
        rotor.rotation.z = -spin;
        plates.spent.visible = !state.built.core; plates.fitted.visible = state.built.core && !on.caught; plates.running.visible = on.caught;
        // lamps: dark while spent, an amber chase while the new core waits, steady green once it runs
        const waiting = state.built.core && !started;
        lamps.forEach((lamp, i) => {
          const m = lamp.material;
          if (started) { m.emissive.set('#7fe0a0'); m.emissiveIntensity = (starting >= 0 ? 2.2 : 1.1) * Math.max(on.rings[3], 0.15); }
          else if (waiting) { m.emissive.set('#ffb347'); m.emissiveIntensity = (Math.floor(time * 6) % 5 === i % 5) ? 2.6 : 0.25; }
          else m.emissiveIntensity = 0;
        });
      }
    },
  };
}
