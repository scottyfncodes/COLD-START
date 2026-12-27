// The Earth, cut open: one surface that draws every metre of rock, everything carved out of it and
// everything liquid in it. The simulation is a grid; nothing on screen should look like one.
//
// Four small textures feed one shader:
//   field   8 texels a metre: how solid, how much ore, how liquid and how surveyed each spot is, softened
//           so tunnels have worn corners, and eased over time so rock gives way instead of vanishing
//   cells   what each metre is made of
//   light   4 texels a metre, worked out here on the CPU each frame: the head-lamp, cast through the tunnels
//           and stopped by rock, and the glow of melt, seams, relays and shaft lamps creeping round corners
//   noise   the grain everything is made from

import * as THREE from 'three';
import { WORLD } from '../game/config.js';
import { M, MATERIALS, hostOf } from '../game/materials.js';
import { cooled } from '../game/deep.js';

const W = WORLD.width, ROWS = WORLD.coreRow;
const S = 8, GX = W + 2, FW = GX * S, FH = ROWS * S;           // the field: one metre of margin either side
const LS = 4, LW = GX * LS, LROWS = 64, LH = LROWS * LS;        // the light window: 64 m of it, following the camera
const LIGHT_MAX = 4;
const HOT_ROW = 92;                                              // basalt starts to glow between its columns from here down

// ---- grain ----

function noiseTexture(size = 256) {
  let a = 90210;
  const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  const data = new Uint16Array(size * size * 4), half = THREE.DataUtils.toHalfFloat;
  const lattice = (n) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rnd(); return g; };
  const octave = (g, n, x, y) => {
    const fx = (x / size) * n, fy = (y / size) * n, x0 = Math.floor(fx), y0 = Math.floor(fy);
    let u = fx - x0, v = fy - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const at = (i, j) => g[((j + n) % n) * n + ((i + n) % n)];
    return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
  };
  const broad = [4, 8, 16, 32].map((n) => [n, lattice(n)]), fine = [32, 64, 128].map((n) => [n, lattice(n)]);
  const N = 16, px = lattice(N), py = lattice(N), id = lattice(N);        // N x N grains, jittered, wrapping
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, f = 0, amp = 0.5;
      for (const [n, g] of broad) { r += octave(g, n, x, y) * amp; amp *= 0.55; }
      amp = 0.55;
      for (const [n, g] of fine) { f += octave(g, n, x, y) * amp; amp *= 0.55; }
      const gx = (x / size) * N, gy = (y / size) * N, cx = Math.floor(gx), cy = Math.floor(gy);
      let d1 = 9, d2 = 9, who = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const k = ((cy + j + N) % N) * N + ((cx + i + N) % N);
        const d = Math.hypot(cx + i + 0.03 + px[k] * 0.94 - gx, cy + j + 0.03 + py[k] * 0.94 - gy);
        if (d < d1) { d2 = d1; d1 = d; who = id[k]; } else if (d < d2) d2 = d;
      }
      const o = (y * size + x) * 4;
      data[o] = half(r); data[o + 1] = half(d2 - d1); data[o + 2] = half(who); data[o + 3] = half(f);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ---- what each rock looks like: [kind, dark, mid, accent, gloss] ----
// kind: 0 soil and stones, 1 laid down in bands, 2 bedded blocks with shells in, 3 grains, 4 columns, 5 crystal, 6 plate
const LOOK = {
  [M.TOPSOIL]: [0, '#3d3527', '#6b5f49', '#a9a190', 0.05],
  [M.SOIL]: [0, '#4a3222', '#7c583a', '#b0a08a', 0.05],
  [M.CLAY]: [1, '#7c3f26', '#b56a42', '#d58f5e', 0.12],
  [M.SAND]: [1, '#a98149', '#d9b878', '#f0d9a2', 0.05],
  [M.GRAVEL]: [0, '#544c42', '#857b6d', '#c2b9aa', 0.15],
  [M.LIMESTONE]: [2, '#8d8672', '#cfc7ae', '#f3ecd6', 0.1],
  [M.SANDSTONE]: [1, '#8c4f2c', '#c98a52', '#e9b87e', 0.06],
  [M.SHALE]: [1, '#28384c', '#4d6580', '#7f9cb4', 0.3],
  [M.GRANITE]: [3, '#5b4a50', '#c79a98', '#f0e2dc', 0.4],
  [M.BASALT]: [4, '#1d1a24', '#46404f', '#6d6675', 0.25],
  [M.GABBRO]: [3, '#172a27', '#3f6257', '#9fbfae', 0.45],
  [M.PERIDOTITE]: [5, '#4b5c14', '#93a838', '#dcec7e', 0.9],
  [M.GRANULITE]: [3, '#3b1512', '#8c4335', '#e39a78', 0.35],
  [M.ECLOGITE]: [5, '#2c1c5c', '#6b4fc0', '#d6325c', 0.8],
  [M.BRIDGMANITE]: [5, '#0f2358', '#2f5cb4', '#7fd0ff', 0.95],
  [M.ALLOY]: [6, '#2a2013', '#5a4526', '#8a6c3c', 0.5],
};
// kind of ore: 1 coal, 2 iron, 3 copper, 4 tungsten, 5 nickel, 6 volatile
const ORE = {
  [M.COAL]: [1, '#14161f', '#3a4152', '#a9bfe6', 1], [M.IRON]: [2, '#6d1f0d', '#d2562a', '#ffb489', 0.8],
  [M.COPPER]: [3, '#0c5a50', '#2fc4a4', '#ff9a5e', 0.8], [M.TUNGSTEN]: [4, '#3f52a8', '#b6c6ff', '#ffffff', 1],
  [M.NICKEL]: [5, '#8a6312', '#f0c544', '#fff4c0', 1], [M.VOLATILE]: [6, '#3a1206', '#ff7a1c', '#fff0b0', 0.3],
};
const isOreLike = (m) => ORE[m] !== undefined;
const isFluid = (m) => m === M.WATER || m === M.MELT;
// a boulder sits in a hollow of its own; a hatch or a manway is a piece of kit in one
const isHollow = (m) => m === M.AIR || m === M.WATER || m === M.MELT || m === M.BOULDER || m === M.HATCH || m === M.MANWAY;

const VERT = `
varying vec3 vP;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const FRAG = `
precision highp float;
#define N_MAT ${MATERIALS.length}
uniform sampler2D uField, uCells, uLight, uNoise, uStone, uStoneN, uRelic;
uniform vec3 uA[N_MAT], uB[N_MAT], uC[N_MAT];
uniform vec2 uKind[N_MAT];
uniform float uTime, uFreeze, uLightTop, uDay, uHalf, uShow;
uniform vec3 uDayColor, uAmb, uEye, uTool, uToolColor;
uniform vec4 uRelics[4], uJolt;
uniform float uJoltT;
varying vec3 vP;
const float ROWS = ${ROWS}.0, HALF = ${(W / 2).toFixed(1)};

// How fine a mip to read is worked out once, not left to the hardware: that works it out by comparing
// neighbouring pixels, which is only defined while they all take the same branch. f: repeats per metre.
float gPx;                                        // metres to a pixel
vec4 grain(vec2 p, float f){ return textureLod(uNoise, p, max(0.0, log2(gPx * f * 256.0))); }
float hash(float n){ return fract(sin(n * 91.345) * 47453.5453); }
int cellAt(vec2 q){
  int x = int(clamp(floor(q.x + HALF + 1.0), 0.0, ${GX - 1}.0)), y = int(clamp(floor(-q.y), 0.0, ROWS - 1.0));
  return int(texelFetch(uCells, ivec2(x, y), 0).r * 255.0 + 0.5);
}
int hostAt(vec2 q){ return int(texelFetch(uCells, ivec2(0, int(clamp(floor(-q.y), 0.0, ROWS - 1.0))), 0).r * 255.0 + 0.5); }
// Which rock, and which ore: the four nearest cells vote, each by how close it is, so a patch of clay is
// a patch and not a square. Ore, holes and kit vote for the rock they sit in.
void vote(vec2 q, int host, out int rockId, out int oreId){
  vec2 c = q + vec2(0.0, 0.0), f = fract(c - 0.5), b = floor(c - 0.5) + 0.5;
  int id[4]; float w[4];
  id[0] = cellAt(b); id[1] = cellAt(b + vec2(1.0, 0.0)); id[2] = cellAt(b + vec2(0.0, 1.0)); id[3] = cellAt(b + vec2(1.0, 1.0));
  w[0] = (1.0 - f.x) * (1.0 - f.y); w[1] = f.x * (1.0 - f.y); w[2] = (1.0 - f.x) * f.y; w[3] = f.x * f.y;
  float best = 0.0, bestOre = 0.0; rockId = host; oreId = 0;
  for (int i = 0; i < 4; i++) {
    bool isOre = uKind[id[i]].x < -1.5;
    int mine = uKind[id[i]].x < 0.0 ? host : id[i];
    float a = 0.0, o = 0.0;
    for (int j = 0; j < 4; j++) {
      int other = uKind[id[j]].x < 0.0 ? host : id[j];
      if (other == mine) a += w[j];
      if (id[j] == id[i]) o += w[j];
    }
    if (a > best) { best = a; rockId = mine; }
    if (isOre && o > bestOre) { bestOre = o; oreId = id[i]; }
  }
}
vec3 lightAt(vec2 p){
  vec2 uv = vec2((p.x + HALF + 1.0) / ${GX}.0, (-p.y - uLightTop) / ${LROWS}.0);
  vec3 l = texture2D(uLight, uv).rgb;
  float in01 = step(0.0, uv.y) * step(uv.y, 1.0);
  return l * l * ${LIGHT_MAX}.0 * in01;
}

// One kind of rock at one spot: colour, relief, gloss and its own light.
void rock(int m, vec2 p, float row, vec4 g1, vec4 g2, float micro, out vec3 alb, out float h, out float gloss, out vec3 emi, out vec2 facet){
  vec3 A = uA[m], B = uB[m], C = uC[m];
  int k = int(uKind[m].x + 0.5);
  gloss = uKind[m].y; emi = vec3(0.0); facet = vec2(0.0);
  if (k == 0) {                                   // soil: clods, stones, and roots at the very top
    vec4 st = grain(p * vec2(0.19, 0.24) + 0.37, 0.24), big = grain(p * vec2(0.075, 0.1) + 0.11, 0.1);
    // stones lie in drifts, a few of them large, and are mostly the colour of the ground they came out of
    float few = 0.86 - 0.30 * smoothstep(0.46, 0.66, g1.r);
    float stone = max(smoothstep(few, few + 0.05, st.b) * smoothstep(0.12, 0.2, st.g), smoothstep(0.87, 0.9, big.b) * smoothstep(0.09, 0.13, big.g));
    alb = mix(A, B, clamp(g1.r * 0.9 + g2.a * 0.5 - 0.1, 0.0, 1.0));
    alb = mix(alb, mix(B, C, 0.25 + 0.6 * fract(st.b * 7.0)) * 0.72, stone);
    alb *= mix(0.5, 1.0, smoothstep(0.1, 1.1, row + (g1.r - 0.5)));           // black at the top, where things used to grow
    h = g2.a * 0.5 + stone * 0.55 + g1.r * 0.3;
    float root = smoothstep(0.022, 0.006, abs(grain(p * vec2(0.16, 0.05) + 0.7, 0.16).r - 0.5)) * smoothstep(3.6, 0.4, row);
    alb = mix(alb, vec3(0.42, 0.29, 0.17), root * 0.8); h += root * 0.3;
  } else if (k == 1) {                            // bands: each a different thickness, none of them straight
    float y = p.y + (g1.r - 0.45) * 1.1 + (g2.r - 0.5) * 0.12;
    float band = grain(vec2(p.x * 0.006, y * 0.19), 0.19).r, thin = grain(vec2(p.x * 0.012 + 0.3, y * 0.83), 0.83).a;
    alb = mix(A, B, smoothstep(0.28, 0.62, band * 0.75 + thin * 0.3));
    alb = mix(alb, C, smoothstep(0.62, 0.78, thin) * 0.75);
    h = thin * 0.75 + g2.a * 0.22;
    alb *= 0.86 + 0.28 * g2.a;
  } else if (k == 2) {                            // limestone: beds, joints, and what was living in it
    float bed = p.y * 1.7 + (g1.r - 0.5) * 1.0;
    float fb = abs(fract(bed) - 0.5) * 2.0;
    vec4 jt = grain(vec2(p.x * 0.085 + floor(bed) * 0.31, floor(bed) * 0.137), 0.085);
    float joint = min(smoothstep(0.99, 0.86, fb), 1.0);
    alb = mix(A, B, clamp(0.25 + jt.r * 0.8 + g2.a * 0.35 - 0.1, 0.0, 1.0));
    alb = mix(alb, C, smoothstep(0.55, 0.8, g2.r) * 0.6);
    alb *= mix(0.55, 1.0, joint);
    h = joint * 0.7 + g2.a * 0.3 + g1.r * 0.2;
    vec2 q = p * vec2(0.72, 0.72); vec2 id = floor(q); float r1 = hash(id.x * 3.1 + id.y * 17.7);
    if (r1 > 0.80) {                              // an ammonite: a coil of ribs
      vec2 c = (fract(q) - vec2(0.3 + 0.4 * hash(r1 * 51.0), 0.3 + 0.4 * hash(r1 * 87.0))) / 0.72;
      float R = 0.13 + 0.12 * hash(r1 * 33.0), d = length(c), a = atan(c.y, c.x) + r1 * 40.0;
      float coil = sin(log(max(d, 0.004) / R) * 7.0 - a), rib = sin(a * 13.0 + d * 20.0);
      float on = smoothstep(R, R * 0.86, d);
      alb = mix(alb, mix(A * 0.5, C, 0.45 + 0.35 * coil + 0.14 * rib), on * 0.9); h = mix(h, 0.75 + coil * 0.12, on);
    }
  } else if (k == 3) {                            // grains: three minerals, each catching the lamp its own way
    vec4 v = grain(p * 0.30 + (g2.r - 0.5) * 0.03, 0.30), w = grain(p * 0.79 + 0.21, 0.79);
    float pick = v.b;
    alb = pick < 0.36 ? A : pick < 0.8 ? B : C;
    alb = mix(alb, w.b < 0.3 ? A : B, 0.35);
    alb *= (0.62 + 0.62 * g1.r + 0.16 * w.a) * mix(0.62, 1.0, smoothstep(0.0, 0.10, v.g));
    h = smoothstep(0.0, 0.2, v.g) * 0.35 + w.a * 0.12; facet = (vec2(hash(pick * 13.0), hash(pick * 29.0)) - 0.5) * 1.0;
    gloss *= 0.4 + 1.4 * step(0.8, pick);
  } else if (k == 4) {                            // basalt: standing columns, and heat between them the deeper it gets
    vec2 q = vec2(p.x + (g1.r - 0.5) * 0.5, p.y * 0.22 + g1.a * 0.03);
    vec4 v = grain(q * 0.105 + 0.11, 0.105);
    float seam = smoothstep(0.02, 0.13, v.g);
    float ves = smoothstep(0.62, 0.7, grain(p * 0.9, 0.9).a);
    alb = mix(A, B, clamp(0.2 + v.b * 0.75 + g2.a * 0.25 - ves * 0.4, 0.0, 1.0)); alb = mix(alb, C, smoothstep(0.75, 1.0, g2.r + g2.a * 0.3) * 0.5);
    alb *= mix(0.35, 1.0, seam);
    h = seam * 0.9 + g2.a * 0.25 - ves * 0.3; facet = vec2((hash(v.b * 9.0) - 0.5) * 1.1, 0.0);
    float warm = smoothstep(${HOT_ROW}.0, 119.0, row) * step(row, 125.0) + step(125.0, row) * 0.8;
    float glow = smoothstep(0.075, 0.0, v.g) * smoothstep(0.42, 0.7, g1.r + 0.12 * sin(uTime * 0.7 + p.y * 0.8));
    emi = vec3(1.0, 0.22, 0.03) * glow * warm * 1.1;
  } else if (k == 5) {                            // crystal: big flat facets
    vec4 v = grain(p * 0.155 + (g2.r - 0.5) * 0.012, 0.155), w = grain(p * 0.41 + 0.6, 0.41);
    alb = mix(A, B, v.b * 0.85 + 0.15 * w.b);
    float gem = step(0.94, w.b) * smoothstep(0.03, 0.14, w.g);
    alb = mix(alb, C, gem * 0.9);
    alb *= mix(0.45, 1.0, smoothstep(0.0, 0.10, v.g));
    h = smoothstep(0.0, 0.16, v.g) * 0.4 + gem * 0.5;
    facet = (vec2(hash(v.b * 71.0), hash(v.b * 37.0)) - 0.5) * 1.5 + (vec2(hash(w.b * 41.0), hash(w.b * 97.0)) - 0.5) * 0.7;
    gloss *= 0.55 + gem * 0.6;
  } else {                                        // plate
    alb = mix(A, B, 0.4 + 0.5 * g2.a); h = g2.a * 0.2;
  }
  alb *= 0.72 + 0.56 * micro;
}

// Melt: plates of skin riding on it, thin where it moves, with the heat showing between them.
vec3 molten(vec2 p, float fl, vec4 g1, vec4 g2, out float skin){
  vec2 mp = p + (vec2(g1.r, g2.r) - 0.5) * 0.7 + vec2(0.0, uTime * 0.05);
  vec4 c1 = grain(mp * 0.10, 0.10), c2 = grain(mp * 0.33 + vec2(uTime * 0.01, 0.0), 0.33);
  skin = smoothstep(0.03, 0.22, c1.g + (c2.r - 0.5) * 0.28) * smoothstep(0.02, 0.30, fl + (g2.r - 0.5) * 0.3);
  vec3 lava = mix(vec3(2.9, 0.82, 0.07), vec3(0.30, 0.022, 0.004), skin * (0.72 + 0.28 * c1.b));
  lava += vec3(1.5, 0.30, 0.02) * smoothstep(0.62, 0.80, c2.r + 0.1 * sin(uTime * 1.3 + c1.b * 20.0)) * 0.6;
  return lava + vec3(1.9, 0.75, 0.10) * smoothstep(0.13, 0.0, fl);
}

void main(){
  vec2 p = vP.xy;
  float row = -p.y, out01 = max(0.0, abs(p.x) - HALF);
  gPx = max(abs(dFdx(p.x)), 1e-5);
  vec4 g1 = grain(p * 0.113, 0.113), g2 = grain(p * 0.47 + 0.13, 0.47);
  vec3 stone = texture2D(uStone, p * 0.31).rgb;
  vec3 sn = texture2D(uStoneN, p * 0.31).xyz * 2.0 - 1.0;
  float micro = clamp(dot(stone, vec3(0.7)) * 1.25, 0.0, 1.3);

  vec2 fuv = vec2((p.x + HALF + 1.0) / ${GX}.0, row / ROWS), e = vec2(1.0 / ${FW}.0, 1.0 / ${FH}.0);
  vec4 f = texture2D(uField, fuv);
  if (out01 > 0.0) { f.r = mix(f.r, 1.0, smoothstep(0.0, 0.25, out01)); f.g *= 1.0 - smoothstep(0.0, 0.3, out01); f.b *= 1.0 - smoothstep(0.0, 0.25, out01); }
  vec2 gr = vec2(texture2D(uField, fuv + vec2(e.x, 0.0)).r - texture2D(uField, fuv - vec2(e.x, 0.0)).r,
                 texture2D(uField, fuv - vec2(0.0, e.y)).r - texture2D(uField, fuv + vec2(0.0, e.y)).r);
  float seen = max(smoothstep(0.25, 0.75, f.a + (g2.a - 0.5) * 0.25), uShow);
#ifdef ALIGHT
  if (seen < 0.01 || out01 > 8.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
#endif
  // most of the picture is rock nobody has surveyed, in the dark: it costs next to nothing
  vec3 L = lightAt(p);
  if (seen < 0.01 && uDay < 0.02 && f.b < 0.02 && max(L.r, L.b) < 0.004) {
    int dark = hostAt(p);
    vec3 dull = mix(uA[dark], uB[dark], g1.r) * uAmb * (0.16 + 0.22 * g2.a);
    dull += vec3(0.010, 0.016, 0.019) * smoothstep(0.46, 0.5, abs(fract((p.x + p.y) * 1.6) - 0.5)) * smoothstep(0.35, 0.0, out01);
    gl_FragColor = vec4(dull * mix(1.0, 0.55, smoothstep(0.0, 1.2, out01)) * mix(1.0, 0.25, smoothstep(4.0, 26.0, out01)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  // the metre just struck jumps back under the tool and settles
  vec2 jd = p - uJolt.xy; float jk = uJoltT * smoothstep(0.62, 0.25, max(abs(jd.x), abs(jd.y)));
  p -= uJolt.zw * jk * 0.07;
  // rough edges, held to a hand's width so a metre still reads as a metre
  float rough = (g2.r - 0.47) * 0.34 + (g2.a - 0.5) * 0.16;
  float d = (f.r - 0.5) + rough * (1.0 - abs(f.r - 0.5) * 1.2);
  d = mix(0.5, d, seen);                          // a cave nobody has surveyed is just more dark rock

  // which rock: the grid, read through a wobble that grows once nobody is digging there
  vec2 q = p + vec2((g1.r - 0.47) * 0.9 + (g2.r - 0.47) * 0.5, (g1.b - 0.5) * 0.0 + (g2.r - 0.47) * 0.45 + (g2.a - 0.5) * 0.22) * 0.8;
  float roll = (grain(vec2(p.x * 0.011, 0.31), 0.011).r - grain(vec2(HALF * sign(p.x) * 0.011, 0.31), 0.011).r) * min(out01 * 0.8, 9.0);
  q.y += roll;
  int host = hostAt(q);
  int m = host, om = 0;
  if (seen > 0.5) vote(q, host, m, om);

  vec3 alb, emi; float h, gloss; vec2 facet;
  vec3 V = normalize(uEye - vec3(p, 0.5));
  float hole = smoothstep(0.03, -0.03, d);
  float back = smoothstep(-0.02, -0.30, d);       // 0 at the lip, 1 on the flat of the back wall
  // the back wall is a metre further off: it slides against the face as the camera moves
  vec2 bp = p - V.xy / max(V.z, 0.3) * 0.95 * hole;
  if (hole > 0.5) {
    g1 = grain(bp * 0.113 + 0.21, 0.113); g2 = grain(bp * 0.47 + 0.4, 0.47);
    rock(hostAt(vec2(bp.x, bp.y + (g1.r - 0.47) * 0.5)), bp, -bp.y, g1, g2, micro, alb, h, gloss, emi, facet);
  } else rock(m, p + vec2(0.0, roll), row, g1, g2, micro, alb, h, gloss, emi, facet);

  // ore: a body in the rock, running from cell to cell, not a sticker on each
  float ore = 0.0, spark = 0.0;
  if (f.g > 0.02 && hole < 0.5 && seen > 0.02) {
    vec2 og = vec2(texture2D(uField, fuv + vec2(e.x * 2.0, 0.0)).g - texture2D(uField, fuv - vec2(e.x * 2.0, 0.0)).g,
                   texture2D(uField, fuv - vec2(0.0, e.y * 2.0)).g - texture2D(uField, fuv + vec2(0.0, e.y * 2.0)).g);
    if (om == 0) om = cellAt(p + normalize(og + 1e-5) * 0.34);
    int ok = int(-uKind[om].x + 0.5) - 1;          // 1.. for ores
    float od = (f.g - 0.5) + (g2.r - 0.47) * 0.75 + (g1.a - 0.5) * 0.35;
    if (ok >= 1 && ok <= 5) {
      vec4 c1 = grain(p * 0.33 + 0.17, 0.33), c2 = grain(p * 0.83 + 0.5, 0.83);
      // solid in the middle, broken into nodules at the edge
      float body = smoothstep(-0.02, 0.03, od - 0.10 + (c1.g - 0.18) * 0.55);
      ore = body * seen;
      vec3 A = uA[om], B = uB[om], C = uC[om];
      vec3 oc = mix(A, B, c1.b);
      vec2 of = (vec2(hash(c1.b * 53.0), hash(c1.b * 19.0)) - 0.5) * 1.8 + (vec2(hash(c2.b * 31.0), hash(c2.b * 77.0)) - 0.5) * 0.8;
      oc = mix(oc, C, step(0.86, c2.b) * (ok == 1 ? 0.3 : 0.75));
      if (ok == 3) oc = mix(oc, C * 0.9, smoothstep(0.62, 0.7, c1.b) * step(c1.b, 0.8));       // native metal in the green
      if (ok == 2) oc *= 0.75 + 0.5 * smoothstep(0.3, 0.7, grain(vec2(p.x * 0.05, p.y * 0.8), 0.8).a);
      oc *= mix(0.3, 1.0, smoothstep(0.0, 0.09, c1.g));
      alb = mix(alb * mix(1.0, 0.55, smoothstep(-0.22, 0.0, od)), oc, ore);
      facet = mix(facet, of, ore); gloss = mix(gloss, uKind[om].y * 1.5, ore); h = mix(h, smoothstep(0.0, 0.2, c1.g) + 0.5, ore);
      spark = ore * step(0.8, c2.b) * (0.5 + 0.5 * sin(uTime * 1.6 + c2.b * 160.0));
      emi += oc * ore * (ok >= 4 ? 0.22 : ok == 1 ? 0.0 : 0.035);
    } else if (ok == 6) {
      float in01 = smoothstep(0.1, 0.45, f.g) * seen;
      vec4 c = grain(p * 0.135 + (g2.r - 0.5) * 0.05 + 0.27, 0.135);
      float vein = smoothstep(0.085, 0.0, c.g) * in01, wide = smoothstep(0.3, 0.0, c.g) * in01;
      float beat = 0.72 + 0.28 * sin(uTime * 6.5 + p.y * 2.0);
      alb = mix(alb, uA[om], wide * 0.7);
      emi += mix(uB[om], uC[om], vein) * (vein * 3.4 + wide * 0.35) * beat;
    }
  }

  // what is not rock, set in it
  for (int i = 0; i < 4; i++) {
    vec4 R = uRelics[i];                           // top row, height in metres, atlas top and bottom
    float v = (row - R.x) / R.y;
    if (v > 0.0 && v < 1.0 && abs(p.x) < 4.2) {
      vec4 r = textureGrad(uRelic, vec2(((hole > 0.5 ? bp.x : p.x) + 4.2) / 8.4, mix(R.z, R.w, v)), vec2(gPx / 8.4, 0.0), vec2(0.0, gPx / R.y * (R.w - R.z)));
      float a = r.a * seen * (1.0 - ore) * (hole > 0.5 ? 1.0 : 0.9);
      alb = mix(alb, r.rgb * (0.7 + 0.5 * g2.a), a); h += a * 0.45; gloss = mix(gloss, 0.12, a); facet *= 1.0 - a; emi *= 1.0 - a;
    }
  }

#ifdef ALIGHT
  // glow.js wants only what gives out light of its own, and only the part of it that is really burning
  float melt = f.b - 0.5 + (g2.r - 0.47) * 0.16, skin, hit = length(p - uTool.xy);
  vec3 own = emi * mix(1.0, 0.3, hole);
  if (f.b > 0.02 && row >= 128.0) own = mix(own, molten(p, melt, g1, g2, skin), smoothstep(-0.03, 0.05, melt));
  own += uToolColor * uTool.z * exp(-hit * hit * 26.0) * 1.6;
  gl_FragColor = vec4(max(own * seen - 0.3, 0.0), 1.0);
#else
  // relief
  vec2 dp = vec2(max(abs(dFdx(p.x)), 1e-5), max(abs(dFdy(p.y)), 1e-5));
  vec2 slope = clamp(vec2(dFdx(h) * sign(dFdx(p.x)), dFdy(h) * sign(dFdy(p.y))) / dp * 0.055, -0.9, 0.9);
  float lip = smoothstep(0.34, 0.0, abs(d + 0.05));
  vec2 bevel = -gr * 4.6 * lip;
  if (hole > 0.5) bevel = -gr * 5.5 * (1.0 - back);
  // beside pixels that left early there is nothing to compare with
  if (seen < 0.15 && uDay < 0.05 && f.b < 0.15 && max(L.r, L.b) < 0.02) slope = vec2(0.0);
  vec3 N = normalize(vec3(-slope + sn.xy * 0.55 + facet * 0.75 + bevel, 1.0));

  // light: which way it comes from is which way it gets brighter
  float lx = 0.0, ly = 0.0;
  if (max(L.r, L.b) > 0.002) {
    lx = dot(lightAt(p + vec2(0.3, 0.0)) - lightAt(p - vec2(0.3, 0.0)), vec3(0.33));
    ly = dot(lightAt(p + vec2(0.0, 0.3)) - lightAt(p - vec2(0.0, 0.3)), vec3(0.33));
  }
  float lum = dot(L, vec3(0.33)) + 0.02;
  vec3 Ld = normalize(vec3(clamp(vec2(lx, ly) / lum * 1.7, -1.8, 1.8), 0.85));
  float diff = max(dot(N, Ld), 0.0) * 1.15 + 0.12;
  // down a hole: the wall turns away, its foot is in its own shadow, and the back of the cut is a metre from the lamp
  float occ = hole > 0.5 ? mix(0.55, 0.16, smoothstep(0.0, 0.5, back)) * mix(0.55, 1.35, smoothstep(-0.12, -0.46, d)) : mix(0.8, 1.0, smoothstep(0.0, 0.22, d));
  // rock freshly broken is paler than rock that has been looked at for a billion years
  if (hole < 0.5) alb = mix(alb, alb * 1.75 + 0.05, smoothstep(0.15, 0.03, d) * seen);

  vec3 amb = uAmb * mix(0.30, 1.0, seen);
  // daylight on the cut, for as long as the camera is up there to see it
  float day = uDay * exp(-row * 0.10);
  vec3 sunny = uDayColor * day * (0.34 + 0.75 * max(dot(N, normalize(vec3(0.5, 0.75, 0.6))), 0.0));
  // on the title the ground is lit from below, by what is left down there
  float under = uShow * smoothstep(0.5, 11.0, row);
  vec3 ember = vec3(1.5, 0.42, 0.10) * under * under * (0.8 + 0.2 * sin(uTime * 0.7 + p.x * 0.5)) * (0.25 + max(dot(N, normalize(vec3(-p.x * 0.05, -0.9, 0.5))), 0.0) * 1.6);
  vec3 col = alb * occ * (amb + L * diff + sunny * (hole > 0.5 ? 0.35 : 1.0) + ember);

  vec3 H = normalize(Ld + V);
  float sp = pow(max(dot(N, H), 0.0), mix(14.0, 70.0, clamp(gloss, 0.0, 1.0)));
  col += (L * (0.25 + 0.75 * alb) + sunny * 0.3) * sp * gloss * 1.5 * (1.0 - hole * 0.7) * mix(0.0, 1.0, seen);
  col += L * spark * 1.6 * alb + emi * mix(0.0, 1.0, seen) * occ;

  // frost comes down the hole after the digger, as far as the planet has cooled
  float reach = uFreeze * 15.0;
  float frost = smoothstep(reach, reach * 0.25, row) * step(0.02, uFreeze) * seen;
  float up = clamp(N.y * 0.9 + 0.15, 0.0, 1.0) * smoothstep(0.25, 0.0, abs(d));
  frost *= clamp(up * 1.5 + smoothstep(0.42, 0.74, g1.r * 0.7 + g2.a * 0.35) * 0.1, 0.0, 1.0);
  col = mix(col, vec3(0.72, 0.86, 0.95) * (amb * 1.4 + L * 1.1 + sunny), frost * 0.8);

  // under the return line the cut shows what the rock is doing to you: blue where something cools it, red where not
  if (hole > 0.5) col += texelFetch(uCells, ivec2(${GX - 1}, int(clamp(floor(row), 0.0, ROWS - 1.0))), 0).g * vec3(0.055, 0.006, 0.001) * back * (0.5 + 0.9 * g1.r) * seen
                      + texelFetch(uCells, ivec2(${GX - 1}, int(clamp(floor(row), 0.0, ROWS - 1.0))), 0).b * vec3(0.002, 0.020, 0.034) * back * seen;
  // the lamp in dusty air
  col += L * 0.02 * hole * back;
  col *= 1.0 + jk * 0.35;

  // liquid
  float fl = f.b - 0.5 + (g2.r - 0.47) * 0.16;
  if (f.b > 0.02) {
    if (row < 128.0) {
      fl += 0.035 * sin(p.x * 5.0 + uTime * 1.8) + 0.02 * sin(p.x * 11.0 - uTime * 2.6);
      float wet = smoothstep(-0.02, 0.03, fl) * seen;
      vec4 c1 = grain(p * 0.21 + vec2(uTime * 0.012, uTime * 0.02), 0.21), c2 = grain(p * 0.29 - vec2(uTime * 0.016, 0.0), 0.29);
      float caustic = pow(1.0 - clamp(abs(c1.g - c2.g) * 2.6, 0.0, 1.0), 5.0);
      vec3 water = col * vec3(0.25, 0.62, 0.72) + vec3(0.006, 0.045, 0.06) + L * vec3(0.10, 0.34, 0.40) * (0.35 + caustic * 1.1);
      water += vec3(0.5, 0.85, 0.95) * smoothstep(0.07, 0.0, abs(fl - 0.02)) * (0.10 + dot(L, vec3(0.3)));
      col = mix(col, water, wet * 0.94);
    } else {
      float hot = smoothstep(-0.03, 0.05, fl), crust;
      vec3 lava = molten(p, fl, g1, g2, crust);
      // unsurveyed, it is only a dull ember in the dark: enough to know not to dig there
      col = mix(col, mix(vec3(0.16, 0.022, 0.003) * (1.3 - crust), lava, seen), hot);
    }
  }

  // where the lance is working, the rock knows about it
  float td = length(p - uTool.xy);
  col += uToolColor * uTool.z * (exp(-td * td * 26.0) * 1.6 + exp(-td * 3.4) * 0.16) * (0.6 + 0.4 * (1.0 - hole));

  // rock nobody has surveyed: the Bureau's hatching, and not much else
  float hatch = smoothstep(0.46, 0.5, abs(fract((p.x + p.y) * 1.6) - 0.5)) * (1.0 - seen) * (1.0 - uDay);
  col += vec3(0.010, 0.016, 0.019) * hatch * smoothstep(0.35, 0.0, out01);
  // outside the lease it falls away into the dark
  col *= mix(1.0, mix(0.55, 0.85, uDay), smoothstep(0.0, 1.2, out01)) * mix(1.0, 0.25, smoothstep(4.0, 26.0, out01) * (1.0 - uDay));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#endif
}`;

export function createStrata(renderer, scene, assets, state, relics, alight) {
  const noise = noiseTexture();
  const field = new Uint8Array(FW * FH * 4), target = new Uint8Array(FW * FH * 4), live = new Float32Array(FW * FH * 4);
  const fieldTex = new THREE.DataTexture(field, FW, FH, THREE.RGBAFormat);
  fieldTex.magFilter = fieldTex.minFilter = THREE.LinearFilter;
  const cellData = new Uint8Array(GX * ROWS * 4);
  const cellTex = new THREE.DataTexture(cellData, GX, ROWS, THREE.RGBAFormat);
  const lightData = new Uint8Array(LW * LH * 4);
  const lightTex = new THREE.DataTexture(lightData, LW, LH, THREE.RGBAFormat);
  lightTex.magFilter = lightTex.minFilter = THREE.LinearFilter;

  const lin = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
  const A = [], B = [], C = [], kind = [];
  for (let m = 0; m < MATERIALS.length; m++) {
    const l = LOOK[m], o = ORE[m], use = l || o;
    A.push(lin(use ? use[1] : '#000')); B.push(lin(use ? use[2] : '#000')); C.push(lin(use ? use[3] : '#000'));
    // rock 0.., nothing of its own -1, ore -2.. (minus one, minus its number)
    kind.push(new THREE.Vector2(l ? l[0] : o ? -1 - o[0] : -1, use ? use[4] : 0));
  }

  const uniforms = {
    uField: { value: fieldTex }, uCells: { value: cellTex }, uLight: { value: lightTex }, uNoise: { value: noise },
    uStone: { value: assets.stoneColor }, uStoneN: { value: assets.stoneNormal }, uRelic: { value: relics.texture },
    uA: { value: A }, uB: { value: B }, uC: { value: C }, uKind: { value: kind },
    uRelics: { value: relics.rows },
    uTime: { value: 0 }, uFreeze: { value: 0 }, uLightTop: { value: 0 }, uDay: { value: 1 }, uShow: { value: 0 }, uHalf: { value: 8 },
    uDayColor: { value: new THREE.Color('#ffffff') }, uAmb: { value: new THREE.Color() }, uEye: { value: new THREE.Vector3() },
    uJolt: { value: new THREE.Vector4() }, uJoltT: { value: 0 },
    uTool: { value: new THREE.Vector3() }, uToolColor: { value: new THREE.Color('#ffb060') },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, depthWrite: false, depthTest: false });
  // Everything in the cut stands in front of it, so it is drawn first and leaves no depth behind.
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(300, ROWS), mat);
  mesh.position.set(0, -ROWS / 2, 0.5); mesh.renderOrder = -5; mesh.frustumCulled = false;
  scene.add(mesh);
  // the same cut with everything but its own light left out, for the glow round it
  const own = new THREE.Mesh(mesh.geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, defines: { ALIGHT: 1 }, depthWrite: false, depthTest: false, toneMapped: false }));
  own.position.copy(mesh.position); own.renderOrder = -5; own.frustumCulled = false;
  alight.add(own);

  // ---- the field ----
  let carve = null;                      // the cell being worked: { i, p, dx, dy }
  const known = new Uint8Array(W * ROWS), knownSeen = new Uint8Array(W * ROWS);      // the grid as last drawn
  known.fill(255);
  let from = Infinity, to = -1;          // field rows still easing toward their target
  const tmp = [0, 1, 2, 3].map(() => new Float32Array(FW * (16 + ROWS) * S));

  // How a texel starts out, before it is softened: solid, ore, liquid, surveyed.
  function rebake(row0, row1) {
    row0 = Math.max(0, row0); row1 = Math.min(ROWS - 1, row1);
    const R = 3, y0 = row0 * S - R, y1 = (row1 + 1) * S + R, rows = y1 - y0;
    const [sol, ore, liq, see] = tmp;
    for (let ty = 0; ty < rows; ty++) {
      const y = Math.max(0, Math.min(FH - 1, y0 + ty)), row = (y / S) | 0, fy = (y % S + 0.5) / S - 0.5;
      for (let x = 0; x < FW; x++) {
        const cx = ((x / S) | 0) - 1, o = ty * FW + x;
        if (cx < 0 || cx >= W) { sol[o] = 1; ore[o] = 0; liq[o] = 0; see[o] = state.seen[row * W + (cx < 0 ? 0 : W - 1)]; continue; }
        const i = row * W + cx, m = state.cells[i];
        let solid = isHollow(m) ? 0 : 1;
        if (carve && carve.i === i && solid) {
          // a bite out of the side the tool is on, growing until there is nothing left to bite
          const fx = (x % S + 0.5) / S - 0.5, r = carve.p * 0.95;
          if (Math.hypot((fx + carve.dx * 0.5) * (carve.dx ? 1 : 0.8), (fy + carve.dy * 0.5) * (carve.dy ? 1 : 0.8)) < r) solid = 0;
        }
        sol[o] = solid; ore[o] = isOreLike(m) ? 1 : 0; liq[o] = isFluid(m) ? 1 : 0; see[o] = state.seen[i];
      }
    }
    // one box blur each way: corners wear off, and the value half-way through is the edge
    const span = R * 2 + 1, col = new Float32Array(rows);
    for (let c = 0; c < 4; c++) {
      const g = tmp[c];
      for (let y = 0; y < rows; y++) {
        const o = y * FW; let sum = g[o] * R;
        const line = g.slice(o, o + FW);
        for (let x = 0; x < R; x++) sum += line[x];
        for (let x = 0; x < FW; x++) { sum += line[Math.min(FW - 1, x + R)]; g[o + x] = sum / span; sum -= line[Math.max(0, x - R)]; }
      }
      for (let x = 0; x < FW; x++) {
        for (let y = 0; y < rows; y++) col[y] = g[y * FW + x];
        let sum = 0;
        for (let y = 0; y < R * 2; y++) sum += col[y];
        for (let y = R; y < rows - R; y++) { sum += col[y + R]; target[((y0 + y) * FW + x) * 4 + c] = Math.round((sum / span) * 255); sum -= col[y - R]; }
      }
    }
    from = Math.min(from, row0 * S); to = Math.max(to, (row1 + 1) * S - 1);
  }

  function ease(dt, snap) {
    if (to < 0) return;
    const quick = snap ? 1 : 1 - Math.exp(-dt * 20), slow = snap ? 1 : 1 - Math.exp(-dt * 7);
    let a = Infinity, b = -1;
    for (let y = from; y <= to; y++) {
      let moving = false;
      for (let o = y * FW * 4, end = o + FW * 4; o < end; o++) {
        const t = target[o], v = live[o];
        if (v === t) continue;
        let n = v + (t - v) * ((o & 3) === 3 ? slow : quick);
        if (Math.abs(t - n) < 1.2) n = t; else moving = true;
        live[o] = n; field[o] = n;
      }
      if (moving) { if (y < a) a = y; b = y; }
    }
    upload(fieldTex, FW, from, to);
    from = a; to = b;
  }

  // Only the rows that changed go to the GPU: the whole field is most of a megabyte.
  const gl = renderer.getContext();
  function upload(tex, width, y0, y1) {
    const slot = renderer.properties.get(tex);
    if (!slot.__webglTexture) { tex.needsUpdate = true; return; }
    renderer.state.bindTexture(gl.TEXTURE_2D, slot.__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y0, width, y1 - y0 + 1, gl.RGBA, gl.UNSIGNED_BYTE, tex.image.data, y0 * width * 4);
  }

  // Compare the grid with what was last drawn, and rebuild only what is different.
  let relayCount = -1;
  function sync(top, bottom) {
    let a = Infinity, b = -1, changes = 0;
    for (let row = 0; row < ROWS; row++) {
      for (let x = 0; x < W; x++) {
        const i = row * W + x;
        if (known[i] === state.cells[i] && knownSeen[i] === state.seen[i]) continue;
        known[i] = state.cells[i]; knownSeen[i] = state.seen[i]; changes++;
        cellData[(row * GX + x + 1) * 4] = known[i];
        if (row < a) a = row; b = row;
      }
    }
    if (relayCount !== state.relays.length) {
      relayCount = state.relays.length;
      for (let row = WORLD.deepRow; row < ROWS; row++) {
        const o = (row * GX + GX - 1) * 4, cool = cooled(state, row);
        cellData[o + 1] = cool ? 0 : 255; cellData[o + 2] = cool ? 255 : 0;
      }
      cellTex.needsUpdate = true;
    }
    if (b < 0) return;
    cellTex.needsUpdate = true;
    rebake(a - 1, b + 1);
    if (changes > 60 || b < top || a > bottom) ease(0, true);      // somewhere else entirely, or nowhere anyone is looking
  }
  for (let row = 0; row < ROWS; row++) for (const x of [0, GX - 1]) cellData[(row * GX + x) * 4] = hostOf(row);

  // ---- light ----
  const glow = new Float32Array(LW * LH * 3), glowSrc = [];
  const clearOf = new Float32Array(GX * (LROWS + 2));        // 1 where light passes, 0 where rock stops it
  let lightTop = 0, glowT = 0, burning = false;      // burning: melt, a seam or hot basalt is in view
  const cellOpen = (x, row) => {
    if (row < 0) return 1;
    if (x < 0 || x >= W || row >= ROWS) return 0;
    const m = state.cells[row * W + x];
    return isHollow(m) && m !== M.BOULDER ? 1 : 0;
  };

  // Glow: each source is stamped, then swept across the window four ways, losing a little in air and a lot in rock.
  function spreadGlow(y0, y1) {
    glow.fill(0);
    burning = lightTop + y1 / LS > HOT_ROW;
    for (let y = y0; y < y1; y++) {
      const row = lightTop + ((y / LS) | 0);
      for (let x = LS; x < LW - LS; x++) {
        const cx = ((x / LS) | 0) - 1;
        if (row < 0 || row >= ROWS) continue;
        const i = row * W + cx, m = state.cells[i];
        if (!state.seen[i]) continue;
        const o = (y * LW + x) * 3;
        if (m === M.MELT) { glow[o] = 2.3; glow[o + 1] = 0.62; glow[o + 2] = 0.07; burning = true; }
        else if (m === M.VOLATILE) { glow[o] = 0.62; glow[o + 1] = 0.2; glow[o + 2] = 0.03; burning = true; }
        else if (m === M.TUNGSTEN) { glow[o] = 0.09; glow[o + 1] = 0.14; glow[o + 2] = 0.36; }
        else if (m === M.NICKEL) { glow[o] = 0.30; glow[o + 1] = 0.20; glow[o + 2] = 0.03; }
        else if (m === M.CURIO) { glow[o] = 0.50; glow[o + 1] = 0.40; glow[o + 2] = 0.24; }
      }
    }
    for (const s of glowSrc) {
      const x = Math.round((s.x + W / 2 + 1) * LS), y = Math.round((s.row - lightTop) * LS);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        if (y + j < y0 || y + j >= y1 || x + i < 0 || x + i >= LW) continue;
        const o = ((y + j) * LW + x + i) * 3;
        glow[o] = Math.max(glow[o], s.r); glow[o + 1] = Math.max(glow[o + 1], s.g); glow[o + 2] = Math.max(glow[o + 2], s.b);
      }
    }
    const pass = (x, y) => (clearOf[((y / LS) | 0) * GX + ((x / LS) | 0)] ? 0.90 : 0.66);
    const take = (o, k, n) => { for (let c = 0; c < 3; c++) { const v = glow[n + c] * k; if (v > glow[o + c]) glow[o + c] = v; } };
    for (let turn = 0; turn < 2; turn++) {
      for (let y = y0; y < y1; y++) for (let x = 0; x < LW; x++) {
        const o = (y * LW + x) * 3, k = pass(x, y), kd = k * (k > 0.8 ? 0.957 : 0.84);
        if (x > 0) take(o, k, o - 3);
        if (y > y0) { take(o, k, o - LW * 3); if (x > 0) take(o, kd, o - LW * 3 - 3); if (x < LW - 1) take(o, kd, o - LW * 3 + 3); }
      }
      for (let y = y1 - 1; y >= y0; y--) for (let x = LW - 1; x >= 0; x--) {
        const o = (y * LW + x) * 3, k = pass(x, y), kd = k * (k > 0.8 ? 0.957 : 0.84);
        if (x < LW - 1) take(o, k, o + 3);
        if (y < y1 - 1) { take(o, k, o + LW * 3); if (x < LW - 1) take(o, kd, o + LW * 3 + 3); if (x > 0) take(o, kd, o + LW * 3 - 3); }
      }
    }
  }

  // The head-lamp: from the lens to every spot in reach, stopped by the rock in between.
  // lamp: { x, row, r, power, ax, ay, color }: ax, ay is where the digger is looking
  function castLamp(lamp, y0, y1, out) {
    if (lamp.power <= 0.01) return;
    const lx = (lamp.x + W / 2 + 1), ly = lamp.row - lightTop, reach = lamp.r * 1.55;
    const ya = Math.max(y0, Math.floor((ly - reach) * LS)), yb = Math.min(y1 - 1, Math.ceil((ly + reach) * LS));
    for (let y = ya; y <= yb; y++) {
      const py = (y + 0.5) / LS, dy = py - ly;
      for (let x = 0; x < LW; x++) {
        const px = (x + 0.5) / LS, dx = px - lx, d = Math.hypot(dx, dy);
        if (d > reach) continue;
        const steps = Math.max(1, Math.ceil(d / 0.22));
        let rock = 0;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps, sx = (lx + dx * t) | 0, sy = (ly + dy * t) | 0;
          if (sy < 0) continue;
          if (sy >= LROWS || !clearOf[sy * GX + sx]) rock += d / steps;
        }
        const fall = 1 - d / reach, look = d > 0.4 ? (dx * lamp.ax + dy * lamp.ay) / d : 0.6;
        const v = lamp.power * fall * fall * (0.62 + 0.5 * Math.max(0, look)) * Math.exp(-rock * 1.05) / (0.75 + d * 0.22);
        const o = (y * LW + x) * 4;
        out[o] += v * lamp.color.r; out[o + 1] += v * lamp.color.g; out[o + 2] += v * lamp.color.b;
      }
    }
  }

  const sum = new Float32Array(LW * LH * 4);
  function lights(dt, top, bottom, lamps) {
    const want = Math.max(-2, Math.floor((top + bottom) / 2 - LROWS / 2));
    const moved = want !== lightTop; lightTop = want;
    const y0 = Math.max(0, (Math.floor(top) - 6 - lightTop) * LS), y1 = Math.min(LH, (Math.ceil(bottom) + 6 - lightTop) * LS);
    for (let j = 0; j < LROWS; j++) for (let x = 0; x < GX; x++) clearOf[j * GX + x] = cellOpen(x - 1, lightTop + j);
    glowT -= dt;
    if (moved || glowT <= 0 || dirtyGlow) { glowT = 0.05; dirtyGlow = false; spreadGlow(y0, y1); }
    for (let y = y0, o = y0 * LW * 4, g = y0 * LW * 3; y < y1; y++) for (let x = 0; x < LW; x++, o += 4, g += 3) { sum[o] = glow[g]; sum[o + 1] = glow[g + 1]; sum[o + 2] = glow[g + 2]; }
    for (const l of lamps) castLamp(l, y0, y1, sum);
    for (let o = y0 * LW * 4, end = y1 * LW * 4; o < end; o++) lightData[o] = Math.min(255, Math.sqrt(sum[o] / LIGHT_MAX) * 255);
    if (y1 > y0) upload(lightTex, LW, y0, y1 - 1);
    uniforms.uLightTop.value = lightTop;
  }
  let dirtyGlow = true;

  // The light at a spot, for the things that are not part of the rock.
  function sample(x, row, out) {
    const ix = Math.max(0, Math.min(LW - 1, Math.floor((x + W / 2 + 1) * LS))), iy = Math.floor((row - lightTop) * LS);
    if (iy < 0 || iy >= LH) return out.setRGB(0, 0, 0);
    const o = (iy * LW + ix) * 4;
    return out.setRGB(sum[o], sum[o + 1], sum[o + 2]);
  }

  return {
    mesh, uniforms, sample, glowSrc,
    get alight() { return burning || uniforms.uTool.value.z > 0.05; },
    markDirty() { dirtyGlow = true; },
    // work: the cell being dug, how far through it is and which side the tool is on; null when nothing is
    setCarve(work) {
      const was = carve;
      const p = work ? Math.round(work.p * 14) / 14 : 0;
      if (work && was && was.i === work.i && was.p === p && was.dx === work.dx && was.dy === work.dy) return;
      if (!work && !was) return;
      carve = work ? { ...work, p } : null;
      for (const w of [was, carve]) if (w) { const row = (w.i / W) | 0; if (row < ROWS) rebake(row - 1, row + 1); }
    },
    update(dt, { top, bottom, dirty, lamps }) {
      if (dirty) { sync(top, bottom); dirtyGlow = true; }
      ease(dt, false);
      lights(dt, top, bottom, lamps);
    },
  };
}
