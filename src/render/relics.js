// What else is down there: things set in the rock that nobody is paid to find. Drawn once into an
// atlas and laid into the strata by the shader, so they are lit, dug into and broken like the rock is.
// Two of them were alive. Two were left by whoever had this job before.

import * as THREE from 'three';
import { canvasTexture } from './textures.js';

const SW = 768, SH = 512, HIGH = 5.6;                  // one slot of the atlas, and how many metres deep it is
const TOPS = [34.2, 65.4, 101.6, 203.4];               // the row each one starts at

function rough(g, seed) {
  let a = seed;
  const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  // wear: nothing has been down here this long without losing some of itself
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 420; i++) { g.globalAlpha = 0.25 + rnd() * 0.6; g.beginPath(); g.arc(rnd() * SW, rnd() * SH, 0.6 + rnd() * rnd() * 7, 0, 7); g.fill(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

const BONE = '#e6d3a6', BONE_DARK = '#a98c5c';
function bone(g, x0, y0, x1, y1, w0, w1 = w0) {
  const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a);
  g.beginPath();
  g.moveTo(x0 + nx * w0, y0 + ny * w0); g.lineTo(x1 + nx * w1, y1 + ny * w1);
  g.arc(x1, y1, w1, a + Math.PI / 2, a - Math.PI / 2, true); g.lineTo(x0 - nx * w0, y0 - ny * w0);
  g.arc(x0, y0, w0, a - Math.PI / 2, a + Math.PI / 2, true); g.fill();
}

// An ichthyosaur, eight metres of it, mid-turn.
function ichthyosaur(g) {
  const spine = (t) => [150 + t * 545, 236 - Math.sin(t * 2.7 + 0.2) * 66 + t * t * 92];
  g.fillStyle = BONE_DARK;
  for (let i = 3; i < 25; i++) {                                          // ribs, behind
    const t = 0.06 + i * 0.0235, [x, y] = spine(t), len = 118 * Math.sin(Math.min(1, (i + 2) / 25) * Math.PI) ** 0.7;
    g.lineWidth = 5.5; g.lineCap = 'round'; g.strokeStyle = i % 2 ? BONE : BONE_DARK;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6 + len * 0.42, y + len * 0.5, x + len * 0.2, y + len); g.stroke();
  }
  for (let i = 0; i < 46; i++) {                                          // the spine
    const t = i / 45, [x, y] = spine(t), [x2, y2] = spine(t + 0.02), a = Math.atan2(y2 - y, x2 - x), s = 12.5 * (1 - t * 0.68);
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = i % 2 ? BONE : '#d3bd8c';
    g.fillRect(-s * 0.46, -s, s * 0.86, s * 2); g.fillRect(-s * 0.16, -s * 2.1, s * 0.34, s * 1.3); g.restore();
  }
  g.fillStyle = BONE;                                                      // the skull, and a great deal of jaw
  g.beginPath(); g.moveTo(14, 250); g.quadraticCurveTo(92, 214, 122, 190); g.quadraticCurveTo(152, 172, 176, 204); g.quadraticCurveTo(182, 240, 152, 252); g.lineTo(16, 256); g.fill();
  g.fillStyle = '#d3bd8c'; g.beginPath(); g.moveTo(16, 264); g.lineTo(158, 260); g.quadraticCurveTo(166, 274, 140, 280); g.lineTo(18, 270); g.fill();
  g.strokeStyle = BONE_DARK; g.lineWidth = 2;
  for (let x = 24; x < 126; x += 7) { g.beginPath(); g.moveTo(x, 255); g.lineTo(x + 2, 263); g.stroke(); }
  g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(139, 214, 20, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
  g.strokeStyle = BONE; g.lineWidth = 5; for (let a = 0; a < 6.2; a += 0.52) { g.beginPath(); g.arc(139, 214, 15, a, a + 0.38); g.stroke(); }
  const paddle = (x, y, ang, k) => {                                       // paddles: rows of small round bones
    g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = BONE; bone(g, 0, 0, 0, 26 * k, 9 * k, 7 * k);
    for (let r = 0; r < 8; r++) for (let c = -2; c <= 2; c++) { if (Math.abs(c) > 2.6 - r * 0.25) continue; g.beginPath(); g.ellipse(c * 11 * k, (38 + r * 12) * k, 5 * k, 4.6 * k * (1 - r * 0.05), 0, 0, 7); g.fill(); }
    g.restore();
  };
  paddle(206, 268, 0.5, 1.15); paddle(498, 286, 0.35, 0.72);
  const [tx, ty] = spine(1); g.fillStyle = BONE;                           // the tail
  for (let i = 0; i < 9; i++) { bone(g, tx + i * 4, ty - i * 11, tx + 8 + i * 4.6, ty - i * 11 - 3, 4.4 - i * 0.3); bone(g, tx + i * 3, ty + i * 9, tx + 7 + i * 3.6, ty + i * 9 + 4, 4.4 - i * 0.3); }
}

// An ammonite you could park in, and the shoal that was passing.
function ammonite(g) {
  const cx = 500, cy = 262;
  for (let a = 34; a > 3.2; a -= 0.055) {
    const r = 3.4 * Math.exp(a * 0.1215), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r, w = r * 0.27;
    g.fillStyle = Math.floor(a * 3.2) % 2 ? '#d8c7a0' : '#8f7f63';
    g.beginPath(); g.arc(x, y, w, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(40,34,30,0.85)'; g.lineWidth = 5; g.beginPath();
  for (let a = 34; a > 3.2; a -= 0.05) { const r = 3.4 * Math.exp(a * 0.1215) * 0.755; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  g.stroke();
  for (const [x, y, s, a] of [[70, 120, 1, 0.2], [150, 190, 0.8, 0.1], [96, 270, 1.15, -0.1], [196, 96, 0.7, 0.3], [40, 380, 0.9, -0.3], [178, 400, 1, -0.2], [240, 300, 0.7, 0.05]]) {
    g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.fillStyle = '#cdbb92'; g.strokeStyle = '#cdbb92'; g.lineWidth = 2.4;
    g.beginPath(); g.ellipse(-26, 0, 13, 9, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(-20, 0); g.lineTo(34, 0); g.stroke();
    for (let i = 0; i < 9; i++) { const h = 11 * Math.sin((i + 1.4) / 10.6 * Math.PI); g.beginPath(); g.moveTo(-12 + i * 5, 0); g.lineTo(-8 + i * 5, -h); g.moveTo(-12 + i * 5, 0); g.lineTo(-8 + i * 5, h); g.stroke(); }
    g.beginPath(); g.moveTo(32, 0); g.lineTo(46, -12); g.lineTo(41, 0); g.lineTo(46, 12); g.fill(); g.restore();
  }
}

// Site paint, by hand, by somebody who had been down here a while.
const PAINT = '#e0672a';
function paint(g, text, x, y, size, turn = 0) {
  g.save(); g.translate(x, y); g.rotate(turn); g.fillStyle = PAINT; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.font = `700 ${size}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`; g.fillText(text, 0, 0); g.restore();
}
function arrow(g, x, y, len) {
  g.strokeStyle = PAINT; g.lineWidth = 17; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + 5, y + len); g.moveTo(x - 38, y + len - 42); g.lineTo(x + 5, y + len); g.lineTo(x + 44, y + len - 46); g.stroke();
}
function tally(g) {
  paint(g, 'DAYS ON SITE', 92, 84, 60, -0.03);
  g.strokeStyle = PAINT; g.lineWidth = 8; g.lineCap = 'round';
  for (let n = 0; n < 11; n++) {
    const x = 100 + (n % 4) * 112, y = 142 + Math.floor(n / 4) * 92, w = ((n * 37) % 9) - 4;
    for (let i = 0; i < (n === 10 ? 3 : 4); i++) { g.beginPath(); g.moveTo(x + i * 19 + w * 0.5, y); g.lineTo(x + i * 19, y + 62 + ((n + i) % 3) * 4); g.stroke(); }
    if (n < 10) { g.beginPath(); g.moveTo(x - 15, y + 50 + w); g.lineTo(x + 74, y + 12); g.stroke(); }
  }
  arrow(g, 632, 150, 250);
}
function notFar(g) {
  paint(g, 'NOT FAR NOW', 84, 128, 132, -0.035);
  g.strokeStyle = PAINT; g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.moveTo(70, 146); g.lineTo(612, 104); g.stroke();
  paint(g, 'SORRY', 128, 292, 104, 0.03); paint(g, 'IT IS QUITE FAR', 128, 392, 72, 0.02);
  arrow(g, 652, 196, 226);
}

export function createRelics() {
  const draw = [ichthyosaur, ammonite, tally, notFar];
  const texture = canvasTexture(SW, SH * 4, (g) => {
    draw.forEach((one, i) => {
      const c = document.createElement('canvas'); c.width = SW; c.height = SH;
      const cg = c.getContext('2d'); one(cg); rough(cg, 77 + i * 13); g.drawImage(c, 0, i * SH);
    });
  });
  // where each sits: top row, height in metres, and its slice of the atlas
  return { texture, rows: TOPS.map((top, i) => new THREE.Vector4(top, HIGH, 1 - (i + 0.004) / 4, 1 - (i + 0.996) / 4)) };
}
