// The glow round whatever gives out its own light: melt, burning seams, hot basalt, the lance, sparks.
//
// Those things are drawn a second time, alone and on black, into a picture a quarter of the size each way;
// that is spread by halving it four times and adding the halves back up, and laid over the frame as it is
// drawn. Rock that is only lit, the camp and the notices are never in it, so they are never washed out, and
// the frame itself goes straight to the screen as it always did. With nothing alight in view it costs nothing.

import * as THREE from 'three';

const SHARE = 4, STEPS = 4;           // a quarter of the frame each way, then halved this many times
const STRENGTH = 0.5, REACH = 0.62;  // how bright the glow is; how much of it is the wide part

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// Thirteen reads to a pixel: enough that a spark one pixel wide does not flicker as it crosses the grid.
const HALVE = `
uniform sampler2D uFrom; uniform vec2 uPx; varying vec2 vUv;
vec3 at(float x, float y){ return min(texture2D(uFrom, vUv + vec2(x, y) * uPx).rgb, vec3(8.0)); }
void main(){
  vec3 c = (at(0.0, 0.0) + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) * 0.125;
  c += (at(0.0, -2.0) + at(0.0, 2.0) + at(-2.0, 0.0) + at(2.0, 0.0)) * 0.0625;
  c += (at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0)) * 0.03125;
  gl_FragColor = vec4(c, 1.0);
}`;
const SPREAD = `
uniform sampler2D uFine, uFrom; uniform vec2 uPx; varying vec2 vUv;
vec3 at(float x, float y){ return texture2D(uFrom, vUv + vec2(x, y) * uPx).rgb; }
void main(){
  vec3 c = at(0.0, 0.0) * 0.25 + (at(1.0, 0.0) + at(-1.0, 0.0) + at(0.0, 1.0) + at(0.0, -1.0)) * 0.125
    + (at(1.0, 1.0) + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0)) * 0.0625;
  gl_FragColor = vec4(mix(texture2D(uFine, vUv).rgb, c, ${REACH}), 1.0);
}`;
// Rolled off so it never clips, and broken up by less than one step of the screen so it does not band in the dark.
const LAY = `
uniform sampler2D uFrom; uniform float uAmount; varying vec2 vUv;
void main(){
  vec3 c = texture2D(uFrom, vUv).rgb * uAmount;
  c = pow(c / (1.0 + max(c.r, max(c.g, c.b))), vec3(1.0 / 2.2));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * step(0.002, max(c.r, c.b));
  gl_FragColor = vec4(c, 1.0);
}`;

export function createGlow(renderer, scene) {
  const able = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const source = target(), halves = Array.from({ length: STEPS }, target), sums = Array.from({ length: STEPS - 1 }, target);
  const material = (fragmentShader, uniforms, more) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more });
  const halve = material(HALVE, { uFrom: { value: null }, uPx: { value: new THREE.Vector2() } });
  const spread = material(SPREAD, { uFine: { value: null }, uFrom: { value: null }, uPx: { value: new THREE.Vector2() } });

  const alight = new THREE.Scene();       // what glows: whoever has something alight adds it here
  const flat = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), halve), eye = new THREE.Camera();
  quad.frustumCulled = false; flat.add(quad);
  // laid over the finished frame as a screen: it lifts what is dark and leaves what is already bright
  const over = new THREE.Mesh(quad.geometry, material(LAY, { uFrom: { value: sums[0].texture }, uAmount: { value: 0 } },
    { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor }));
  over.frustumCulled = false; over.renderOrder = 100; over.visible = false;
  scene.add(over);

  let built = false;                      // drawn once at the start whatever is in view, so nothing is built mid-dig
  function pass(mat, from, to) {
    mat.uniforms.uFrom.value = from.texture; mat.uniforms.uPx.value.set(1 / from.width, 1 / from.height);
    quad.material = mat; renderer.setRenderTarget(to); renderer.render(flat, eye);
  }

  return {
    alight,
    precompile(camera) {
      if (!able) return null;
      renderer.setRenderTarget(source);           // what a shader is built for includes where it draws
      const ready = renderer.compileAsync(alight, camera);
      renderer.setRenderTarget(null);
      return ready;
    },
    resize() {
      const { x, y } = renderer.getDrawingBufferSize(new THREE.Vector2());
      const fit = (t, k) => t.setSize(Math.max(2, Math.ceil(x / k)), Math.max(2, Math.ceil(y / k)));
      fit(source, SHARE);
      halves.forEach((t, i) => fit(t, SHARE * 2 ** (i + 1)));
      sums.forEach((t, i) => fit(t, SHARE * 2 ** (i + 1)));
    },
    // amount: 0 for none of it, and none of the work
    render(camera, amount) {
      over.visible = able && (amount > 0.01 || !built);
      if (!over.visible) return;
      built = true;
      over.material.uniforms.uAmount.value = amount * STRENGTH;
      renderer.setRenderTarget(source); renderer.render(alight, camera);
      let from = source;
      for (const t of halves) { pass(halve, from, t); from = t; }
      for (let i = sums.length - 1; i >= 0; i--) { spread.uniforms.uFine.value = halves[i].texture; pass(spread, from, sums[i]); from = sums[i]; }
      renderer.setRenderTarget(null);
    },
  };
}
