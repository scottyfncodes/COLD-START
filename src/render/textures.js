// Texture loading and the small procedural textures (cracks, soft particles, stencilled signs).

import * as THREE from 'three';

const loader = new THREE.TextureLoader();

export function loadTexture(url, { srgb = false, repeat = true } = {}) {
  return new Promise((resolve, reject) => {
    loader.load(url, (tex) => {
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
      if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      resolve(tex);
    }, undefined, () => reject(new Error(`Could not load ${url}`)));
  });
}

export function canvasTexture(width, height, draw, { srgb = true, repeat = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function seeded(seed) {
  let a = seed;
  return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
}

// Three stages of fracture in one strip: stage n occupies the nth third.
export function crackTexture() {
  return canvasTexture(384, 128, (g) => {
    for (let stage = 0; stage < 3; stage++) {
      const rnd = seeded(11 + stage * 7);
      g.save();
      g.translate(stage * 128, 0);
      g.beginPath(); g.rect(0, 0, 128, 128); g.clip();
      g.lineCap = 'round'; g.lineJoin = 'round';
      const arms = 3 + stage * 2;
      for (let a = 0; a < arms; a++) {
        let x = 64 + (rnd() - 0.5) * 16, y = 64 + (rnd() - 0.5) * 16;
        let ang = (a / arms) * Math.PI * 2 + rnd() * 0.8;
        const len = 5 + stage * 3;
        g.beginPath(); g.moveTo(x, y);
        for (let i = 0; i < len; i++) {
          ang += (rnd() - 0.5) * 1.1;
          x += Math.cos(ang) * 9; y += Math.sin(ang) * 9;
          g.lineTo(x, y);
          if (rnd() < 0.25 && stage > 0) {
            const bx = x + Math.cos(ang + 1.2) * 10, by = y + Math.sin(ang + 1.2) * 10;
            g.lineTo(bx, by); g.moveTo(x, y);
          }
        }
        g.strokeStyle = 'rgba(8,6,5,0.9)'; g.lineWidth = 2.6 + stage * 0.7; g.stroke();
        g.strokeStyle = 'rgba(255,240,220,0.22)'; g.lineWidth = 1; g.stroke();
      }
      g.restore();
    }
  });
}

export function softDot() {
  return canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  });
}

const DISPLAY = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

// A stencilled plate. lines: [{ text, size, color?, mono?, gap? }]
export function signTexture(width, height, lines, { bg = '#1b252e', fg = '#eef3f1', border = '#eef3f1', stripes = false, align = 'left', pad = 28 } = {}) {
  return canvasTexture(width, height, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (stripes) {
      g.save(); g.beginPath(); g.rect(0, 0, w, 22); g.clip();
      for (let x = -40; x < w + 40; x += 44) {
        g.fillStyle = '#ff6b1f'; g.beginPath();
        g.moveTo(x, 22); g.lineTo(x + 22, 22); g.lineTo(x + 44, 0); g.lineTo(x + 22, 0); g.fill();
      }
      g.restore();
    }
    g.strokeStyle = border; g.lineWidth = 5; g.strokeRect(8, stripes ? 30 : 8, w - 16, h - (stripes ? 38 : 16));
    let y = (stripes ? 30 : 8) + pad;
    g.textBaseline = 'top';
    for (const line of lines) {
      // a line never runs off its plate: it is set smaller until it fits
      let size = line.size;
      const fit = w - 2 * (pad + 8);
      for (;;) {
        g.font = `${line.mono ? '600' : '700'} ${size}px ${line.mono ? MONO : DISPLAY}`;
        if ('letterSpacing' in g) g.letterSpacing = line.mono ? '0px' : `${Math.round(size * 0.04)}px`;
        if (g.measureText(line.text).width <= fit || size <= 10) break;
        size -= 2;
      }
      g.fillStyle = line.color || fg;
      g.textAlign = align;
      const x = align === 'center' ? w / 2 : pad + 8;
      g.fillText(line.text, x, y);
      y += line.size * 1.08 + (line.gap || 0);
    }
  });
}

// Riveted plating for the thing that is not rock: one 2 m panel, tiled.
export function platingTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#9a7a45'; g.fillRect(0, 0, w, h);
    const rnd = seeded(5);
    for (let i = 0; i < 900; i++) {
      const v = 120 + rnd() * 70;
      g.fillStyle = `rgba(${v + 30},${v},${v * 0.55},0.08)`;
      g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 26, 1 + rnd() * 2);
    }
    g.strokeStyle = 'rgba(30,18,6,0.85)'; g.lineWidth = 5; g.strokeRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,225,160,0.25)'; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10);
    for (let i = 0; i < 6; i++) {
      for (const [x, y] of [[20 + i * 43, 20], [20 + i * 43, h - 20], [20, 20 + i * 43], [w - 20, 20 + i * 43]]) {
        const grad = g.createRadialGradient(x - 2, y - 2, 1, x, y, 8);
        grad.addColorStop(0, '#e9c98a'); grad.addColorStop(0.6, '#8d6c36'); grad.addColorStop(1, 'rgba(30,18,6,0.8)');
        g.fillStyle = grad; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill();
      }
    }
  }, { repeat: true });
}

// Unsurveyed rock outside the lease: dark courses, one per metre.
export function sideRockTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#12161a'; g.fillRect(0, 0, w, h);
    const rnd = seeded(23);
    for (let i = 0; i < 260; i++) {
      const v = 16 + rnd() * 16;
      g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 22, 1 + rnd() * 3);
    }
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
  }, { repeat: true });
}
