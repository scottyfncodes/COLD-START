// The thing at 120 m that is not rock: the top of something round, riveted and far wider than the lease.

import * as THREE from 'three';
import { WORLD } from '../game/config.js';
import { platingTexture, signTexture } from './textures.js';

const R = 70;

export function createAnomaly(scene) {
  const group = new THREE.Group();
  const top = -WORLD.anomalyRow;
  const tex = platingTexture();
  const geo = new THREE.CircleGeometry(R, 128);
  // texture in metres: one panel every 2 m
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 2, pos.getY(i) / 2);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.85, emissive: '#ff7a2a', emissiveIntensity: 0.0 });
  const disc = new THREE.Mesh(geo, mat);
  disc.position.set(0, top - R, 0.46);
  group.add(disc);

  // flange: a raised band following the rim
  const rim = new THREE.Mesh(new THREE.RingGeometry(R - 1.1, R - 0.25, 128), new THREE.MeshStandardMaterial({ color: '#6a5330', roughness: 0.5, metalness: 0.8 }));
  rim.position.set(0, top - R, 0.5);
  group.add(rim);

  const plateTex = signTexture(640, 400, [
    { text: 'RETURN LINE', size: 64, gap: 6 },
    { text: 'MODEL: EARTH', size: 44, mono: true },
    { text: 'SERIAL: 0003', size: 44, mono: true },
    { text: 'SERVICE INTERVAL:', size: 34, mono: true },
    { text: '4.5 BN YEARS', size: 44, mono: true },
    { text: 'STATUS: OVERDUE', size: 46, color: '#ff6b1f', mono: true },
  ], { bg: '#2a2418', fg: '#f1dfb4', border: '#f1dfb4', pad: 22 });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.25), new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.8, metalness: 0, emissive: '#ffffff', emissiveMap: plateTex, emissiveIntensity: 0.0 }));
  plate.position.set(0, top - 2.6, 0.54);
  group.add(plate);

  const hatch = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.14, 8, 32), new THREE.MeshStandardMaterial({ color: '#6a5330', roughness: 0.4, metalness: 0.9 }));
  hatch.position.set(-6.4, top - 4.2, 0.52);
  group.add(hatch);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 6, 20), hatch.material);
  wheel.position.copy(hatch.position); wheel.position.z = 0.6;
  group.add(wheel);

  const glow = new THREE.PointLight('#ffb060', 0, 60, 1.2);
  glow.position.set(0, top - 13, 22);
  group.add(glow);
  const sweep = new THREE.PointLight('#ffd9a0', 0, 34, 1.3);
  sweep.position.set(-40, top - 8, 7);
  group.add(sweep);

  scene.add(group);

  return {
    group,
    // reveal: seconds into the reveal, or -1 when not revealing; known: the anomaly has been found
    update(time, reveal, known, cameraY) {
      group.visible = cameraY < -(WORLD.anomalyRow - 40);
      if (!group.visible) return;
      const hum = known ? 0.16 + Math.sin(time * 1.3) * 0.05 : 0.05;
      const k = reveal >= 0 ? Math.min(1, reveal / 2.5) : known ? 0.45 : 0;
      mat.emissiveIntensity = hum * 0.5 + k * 0.1;
      // the close-up on the nameplate dims the wash so the last line can be read
      const close = reveal >= 0 ? Math.min(1, Math.max(0, (reveal - 4.6) / 1.6)) : 1;
      glow.intensity = k * (520 - close * 170);
      plate.material.emissiveIntensity = k * 0.6;
      // one slow sweep of light along the plating: the survey pulse
      if (reveal >= 0) { sweep.intensity = 500 * Math.sin(Math.min(1, reveal / 4.2) * Math.PI); sweep.position.x = -42 + (reveal / 4.2) * 84; }
      else sweep.intensity = 0;
    },
  };
}
