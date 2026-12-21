// The two things in the lease that are not rock. At 120 m the return line: a riveted main, eight
// metres through and wider than anything the Bureau has a form for, with a service hatch cut down
// through it. At 230 m the supply line, and the isolation valve somebody closed and tagged.

import * as THREE from 'three';
import { WORLD } from '../game/config.js';
import { platingTexture, signTexture } from './textures.js';
import { wx } from './blocks.js';

const SPAN = 200;                 // metres of main either side of the lease
const FACE_Z = 0.5;               // flush with the rock face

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

export function createAnomaly(scene) {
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

  const glow = new THREE.PointLight('#ffb060', 0, 60, 1.2);
  glow.position.set(0, top - 13, 22);
  const sweep = new THREE.PointLight('#ffd9a0', 0, 34, 1.3);
  sweep.position.set(-40, top - 4, 7);
  line.add(glow, sweep);
  scene.add(line);

  // ---- the supply line and its valve ----
  const supply = new THREE.Group();
  const vtop = -WORLD.valveRow;
  const face = plating(tex, -SPAN, SPAN, vtop, 34);
  supply.add(face);
  const vrim = new THREE.Mesh(new THREE.BoxGeometry(SPAN * 2, 0.32, 0.12), brass);
  vrim.position.set(0, vtop - 0.16, FACE_Z + 0.06);
  supply.add(vrim);
  for (let x = -63; x <= 63; x += 14) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.5, 34, 0.16), brass);
    rib.position.set(x, vtop - 17, FACE_Z + 0.08);
    supply.add(rib);
  }
  const lines = (position, colour) => [
    { text: 'SUPPLY LINE', size: 64, gap: 6 },
    { text: 'ISOLATION VALVE 0003-B', size: 36, mono: true },
    { text: `POSITION: ${position}`, size: 44, color: colour, mono: true },
    { text: 'TAGGED OUT FOR:', size: 34, mono: true },
    { text: 'CORE REPLACEMENT', size: 44, mono: true },
    { text: 'PARTS ON ORDER', size: 46, color: '#ff6b1f', mono: true },
  ];
  const closed = nameplate(lines('CLOSED', '#ff6b1f')), opened = nameplate(lines('OPEN', '#7fe0a0'));
  for (const p of [closed, opened]) { p.position.set(0, vtop - 2.6, FACE_Z + 0.04); supply.add(p); }

  // the valve: a housing bolted to the main, a square stem, and no handwheel until the Bureau makes one
  const valve = new THREE.Group();
  valve.position.set(0, vtop - 5.7, FACE_Z);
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
  const vglow = new THREE.PointLight('#ffb060', 0, 60, 1.2);
  vglow.position.set(0, vtop - 13, 22);
  const vsweep = new THREE.PointLight('#ffd9a0', 0, 34, 1.3);
  vsweep.position.set(-40, vtop - 4, 7);
  supply.add(vglow, vsweep);
  scene.add(supply);

  // reveal: seconds into a reveal of this structure, or -1; known: it has been found
  function light(mats, plates, glowLight, sweepLight, time, reveal, known, flow) {
    const hum = known ? 0.16 + Math.sin(time * 1.3) * 0.05 : 0.05;
    const k = reveal >= 0 ? Math.min(1, reveal / 2.5) : known ? 0.45 : 0;
    for (const m of mats) m.emissiveIntensity = hum * 0.5 + k * 0.1 + flow * (0.35 + Math.sin(time * 2.2) * 0.1);
    // the close-up on the nameplate dims the wash so the last line can be read
    const close = reveal >= 0 ? Math.min(1, Math.max(0, (reveal - 4.6) / 1.6)) : 1;
    glowLight.intensity = k * (520 - close * 170);
    for (const p of plates) p.material.emissiveIntensity = k * 0.6;
    // one slow sweep of light along the plating: the survey pulse
    if (reveal >= 0) { sweepLight.intensity = 500 * Math.sin(Math.min(1, reveal / 4.2) * Math.PI); sweepLight.position.x = -42 + (reveal / 4.2) * 84; }
    else sweepLight.intensity = 0;
  }

  return {
    update(time, sim, cameraY) {
      const { rt, state } = sim;
      const revealing = (row) => (rt.mode === 'reveal' && rt.revealRow === row ? rt.revealT : -1);
      line.visible = cameraY < -(WORLD.anomalyRow - 40) && cameraY > -(WORLD.deepRow + 40);
      if (line.visible) light(faces.map((f) => f.material), [plate], glow, sweep, time, revealing(WORLD.anomalyRow), !!state.flags.anomaly, state.built.valve ? 0.5 : 0);
      supply.visible = cameraY < -(WORLD.valveRow - 40);
      if (supply.visible) {
        const open = state.built.valve;
        light([face.material], [closed, opened], vglow, vsweep, time, revealing(WORLD.valveRow), !!state.flags.valve, open ? 1 : 0);
        closed.visible = !open; opened.visible = open; wheel.visible = open; tag.visible = !open;
        if (open) wheel.rotation.z = -Math.min(7, state.clock - state.valveClock) * 1.4;      // a turn and a half, then it stays put
        else tag.rotation.z = Math.sin(time * 0.9) * 0.06;
      }
    },
  };
}
