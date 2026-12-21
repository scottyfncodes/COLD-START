// Particles and camera kick: debris, dust, sparks. Pooled and CPU-simulated; nothing allocates per hit.

import * as THREE from 'three';
import { FEEL } from '../game/config.js';
import { softDot } from './textures.js';

const DEBRIS = 260, DUST = 40;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

export function createFx(scene) {
  const debrisMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), DEBRIS);
  debrisMesh.frustumCulled = false; debrisMesh.count = DEBRIS;
  debrisMesh.setColorAt(0, _c.set('#fff'));
  scene.add(debrisMesh);
  const debris = Array.from({ length: DEBRIS }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, size: 1, glow: false }));
  let nextDebris = 0;

  const dustTex = softDot();
  const dust = Array.from({ length: DUST }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, depthWrite: false, opacity: 0 }));
    sprite.visible = false; scene.add(sprite);
    return { sprite, life: 0, max: 1, vx: 0, vy: 0, grow: 1 };
  });
  let nextDust = 0;

  const shake = { x: 0, y: 0, amp: 0 };

  function chips(x, y, color, count, { speed = 3, dir = null, glow = false, size = 1, z = 0.5 } = {}) {
    for (let i = 0; i < count; i++) {
      const di = nextDebris; const d = debris[di]; nextDebris = (nextDebris + 1) % DEBRIS;
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
      d.x = x + (Math.random() - 0.5) * 0.5; d.y = y + (Math.random() - 0.5) * 0.5; d.z = z + Math.random() * 0.2;
      d.vx = Math.cos(a) * v + (dir ? -dir.x * speed * 0.7 : 0);
      d.vy = Math.sin(a) * v + 1.5 + (dir ? dir.y * speed * 0.7 : 0);
      d.vz = 0.5 + Math.random() * 2.2;
      d.max = d.life = FEEL.debris_life_s * (0.6 + Math.random() * 0.6);
      d.spin = (Math.random() - 0.5) * 20; d.size = size * (0.5 + Math.random() * 0.9); d.glow = glow;
      _c.set(color);
      if (glow) _c.multiplyScalar(3); else _c.multiplyScalar(0.75 + Math.random() * 0.5);
      debrisMesh.setColorAt(di, _c);
    }
    debrisMesh.instanceColor.needsUpdate = true;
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
    kick(amount) { shake.amp = Math.max(shake.amp, amount); },
    update(dt) {
      for (let i = 0; i < DEBRIS; i++) {
        const d = debris[i];
        if (d.life <= 0) { _m.makeScale(0, 0, 0); debrisMesh.setMatrixAt(i, _m); continue; }
        d.life -= dt;
        d.vy -= 22 * dt;
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        const k = Math.max(0, d.life / d.max);
        _p.set(d.x, d.y, d.z); _e.set(d.spin * d.life, d.spin * 0.7 * d.life, 0); _q.setFromEuler(_e);
        _s.setScalar(d.size * (0.35 + k * 0.65));
        _m.compose(_p, _q, _s); debrisMesh.setMatrixAt(i, _m);
      }
      debrisMesh.instanceMatrix.needsUpdate = true;
      for (const d of dust) {
        if (d.life <= 0) { if (d.sprite.visible) d.sprite.visible = false; continue; }
        d.life -= dt;
        const k = Math.max(0, d.life / d.max);
        d.sprite.position.x += d.vx * dt; d.sprite.position.y += d.vy * dt;
        d.sprite.scale.addScalar(d.grow * dt);
        d.sprite.material.opacity = k * 0.42;
      }
      shake.amp *= Math.exp(-dt * 14);
      if (shake.amp < 0.001) shake.amp = 0;
      // a frame with no time in it is the game paused: the picture holds still
      if (dt > 0) { shake.x = (Math.random() - 0.5) * 2 * shake.amp; shake.y = (Math.random() - 0.5) * 2 * shake.amp; }
    },
  };
}
