// Particles and camera kick: debris that bounces off the rock it came out of, dust, sparks, and the motes
// that hang in the lamp. Pooled and CPU-simulated; nothing allocates per hit.

import * as THREE from 'three';
import { FEEL } from '../game/config.js';
import { softDot } from './textures.js';

const DEBRIS = 260, DUST = 40, MOTES = 90;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

export function createFx(scene, alight) {
  const debrisMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.085, 0).scale(1, 0.72, 0.85), new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), DEBRIS);
  debrisMesh.frustumCulled = false; debrisMesh.count = DEBRIS;
  debrisMesh.setColorAt(0, _c.set('#fff'));
  scene.add(debrisMesh);
  // what glows is not a chip but a spark: a streak as long as it is fast, drawn once in the picture and once in the glow
  const sparkMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.034, 0), new THREE.MeshBasicMaterial(), DEBRIS);
  sparkMesh.setColorAt(0, _c.set('#fff')); sparkMesh.frustumCulled = false; sparkMesh.count = 0;
  const sparkGlow = new THREE.InstancedMesh(sparkMesh.geometry, new THREE.MeshBasicMaterial({ toneMapped: false }), DEBRIS);
  sparkGlow.instanceMatrix = sparkMesh.instanceMatrix; sparkGlow.instanceColor = sparkMesh.instanceColor; sparkGlow.frustumCulled = false; sparkGlow.count = 0;
  scene.add(sparkMesh); alight.add(sparkGlow);
  const debris = Array.from({ length: DEBRIS }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, size: 1, glow: false }));
  let nextDebris = 0;

  const dustTex = softDot();
  const dust = Array.from({ length: DUST }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, depthWrite: false, opacity: 0 }));
    sprite.visible = false; scene.add(sprite);
    return { sprite, life: 0, max: 1, vx: 0, vy: 0, grow: 1 };
  });
  let nextDust = 0;

  const moteAt = new Float32Array(MOTES * 3), moteColor = new Float32Array(MOTES * 3), moteGeo = new THREE.BufferGeometry();
  for (let i = 0; i < MOTES; i++) { moteAt[i * 3] = (Math.random() - 0.5) * 8; moteAt[i * 3 + 1] = (Math.random() - 0.5) * 12; moteAt[i * 3 + 2] = Math.random() * 0.9 - 0.2; }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(moteAt, 3)); moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColor, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ map: dustTex, size: 0.085, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  motes.frustumCulled = false; motes.visible = false; scene.add(motes);

  const shake = { x: 0, y: 0, amp: 0 };

  function chips(x, y, color, count, { speed = 3, dir = null, glow = false, size = 1, z = 0.5 } = {}) {
    for (let i = 0; i < count; i++) {
      const di = nextDebris; const d = debris[di]; nextDebris = (nextDebris + 1) % DEBRIS;
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
      d.x = x + (Math.random() - 0.5) * 0.5; d.y = y + (Math.random() - 0.5) * 0.5; d.z = z + Math.random() * 0.2;
      d.vx = Math.cos(a) * v + (dir ? -dir.x * speed * 0.7 : 0);
      d.vy = Math.sin(a) * v + 1.5 + (dir ? dir.y * speed * 0.7 : 0);
      d.vz = 0.5 + Math.random() * 2.2;
      d.max = d.life = FEEL.debris_life_s * (0.7 + Math.random() * 1.1) * (glow ? 0.6 : 1);
      d.spin = (Math.random() - 0.5) * 20; d.size = size * (0.5 + Math.random() * 0.9); d.glow = glow;
      _c.set(color);
      if (glow) _c.multiplyScalar(3); else _c.multiplyScalar(0.75 + Math.random() * 0.5);
      (glow ? sparkMesh : debrisMesh).setColorAt(di, _c);
    }
    (glow ? sparkMesh : debrisMesh).instanceColor.needsUpdate = true;
  }

  function puff(x, y, color, count = 3, scale = 1, z = 0.7) {
    for (let i = 0; i < count; i++) {
      const d = dust[nextDust]; nextDust = (nextDust + 1) % DUST;
      d.sprite.position.set(x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.5) * 0.4, z);
      d.sprite.material.color.set(color);
      d.sprite.scale.setScalar(0.5 * scale);
      d.sprite.visible = true;
      d.max = d.life = 0.5 + Math.random() * 0.4;
      d.vx = (Math.random() - 0.5) * 1.2; d.vy = 0.3 + Math.random() * 0.8; d.grow = (1.2 + Math.random()) * scale;
    }
  }

  return {
    shake,
    chips, puff,
    get alight() { return sparkMesh.count > 0; },
    kick(amount) { shake.amp = Math.max(shake.amp, amount); },
    // Motes drift about the digger, and only show where there is light to show them in.
    drift(dt, time, x, y, light) {
      motes.visible = !!light;
      if (!light) return;
      for (let i = 0; i < MOTES; i++) {
        const o = i * 3;
        moteAt[o] += Math.sin(time * 0.5 + i * 1.7) * 0.16 * dt; moteAt[o + 1] += (Math.cos(time * 0.4 + i * 2.3) * 0.16 - 0.05) * dt;
        if (moteAt[o] < -3.6) moteAt[o] += 7.2; else if (moteAt[o] > 3.6) moteAt[o] -= 7.2;
        while (moteAt[o + 1] < y - 6) moteAt[o + 1] += 12;
        while (moteAt[o + 1] > y + 6) moteAt[o + 1] -= 12;
        light(moteAt[o], -moteAt[o + 1], _c);
        const k = 0.28 * (0.55 + 0.45 * Math.sin(time * 1.1 + i));
        moteColor[o] = Math.min(1, _c.r * k); moteColor[o + 1] = Math.min(1, _c.g * k); moteColor[o + 2] = Math.min(1, _c.b * k);
      }
      moteGeo.attributes.position.needsUpdate = true; moteGeo.attributes.color.needsUpdate = true;
    },
    // solid(x, row): is that metre rock? Debris that meets it bounces, and most of it ends up on the floor.
    update(dt, solid) {
      let sparks = 0;
      for (let i = 0; i < DEBRIS; i++) {
        const d = debris[i];
        _m.makeScale(0, 0, 0); debrisMesh.setMatrixAt(i, _m); sparkMesh.setMatrixAt(i, _m);
        if (d.life <= 0) continue;
        d.life -= dt;
        d.vy -= 22 * dt;
        d.z += d.vz * dt; if (d.z > 1.4) d.vz = 0;
        const nx = d.x + d.vx * dt, ny = d.y + d.vy * dt, was = solid(d.x, d.y);
        if (!was && solid(nx, d.y)) d.vx *= -0.45; else d.x = nx;
        if (!was && solid(d.x, ny)) { d.vy *= -0.38; d.vx *= 0.7; d.spin *= 0.6; } else d.y = ny;
        const k = Math.max(0, d.life / d.max);
        _p.set(d.x, d.y, d.z);
        if (d.glow) {
          const w = Math.min(1, k * 2.2) * (0.5 + d.size);
          _e.set(0, 0, Math.atan2(d.vy, d.vx)); _s.set(w + Math.hypot(d.vx, d.vy) * 0.5 * Math.min(1, k * 2.2), w * 0.55, w * 0.55);
          _m.compose(_p, _q.setFromEuler(_e), _s); sparkMesh.setMatrixAt(i, _m); sparks = i + 1;
          continue;
        }
        _e.set(d.spin * d.life, d.spin * 0.7 * d.life, d.spin); _q.setFromEuler(_e);
        _s.setScalar(d.size * Math.min(1, k * 4));
        _m.compose(_p, _q, _s); debrisMesh.setMatrixAt(i, _m);
      }
      debrisMesh.instanceMatrix.needsUpdate = true;
      if (sparks || sparkMesh.count) sparkMesh.instanceMatrix.needsUpdate = true;
      sparkMesh.count = sparkGlow.count = sparks;
      for (const d of dust) {
        if (d.life <= 0) { if (d.sprite.visible) d.sprite.visible = false; continue; }
        d.life -= dt;
        const k = Math.max(0, d.life / d.max);
        d.sprite.position.x += d.vx * dt; d.sprite.position.y += d.vy * dt;
        d.sprite.scale.addScalar(d.grow * dt);
        d.sprite.material.opacity = k * k * 0.5;
      }
      shake.amp *= Math.exp(-dt * 14);
      if (shake.amp < 0.001) shake.amp = 0;
      // a frame with no time in it is the game paused: the picture holds still
      if (dt > 0) { shake.x = (Math.random() - 0.5) * 2 * shake.amp; shake.y = (Math.random() - 0.5) * 2 * shake.amp; }
    },
  };
}
