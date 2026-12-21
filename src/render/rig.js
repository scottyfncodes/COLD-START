// Two point lights that the whole game shares. The surface uses them for the furnace mouth and the
// heat tap; underground they belong to whichever buried structure is in view. They are never added
// or removed: a change in the number of lights makes the renderer rebuild every material on screen,
// which on a phone is a dropped half second in the middle of a dig.

import * as THREE from 'three';

export function createRig(scene) {
  const rig = [new THREE.PointLight('#ffffff', 0), new THREE.PointLight('#ffffff', 0)];
  scene.add(...rig);
  return rig;
}

// Point one of them at a job for this frame.
export function aim(light, color, distance, decay, x, y, z, intensity) {
  light.color.set(color); light.distance = distance; light.decay = decay;
  light.position.set(x, y, z); light.intensity = intensity;
}
