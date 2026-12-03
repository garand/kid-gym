import * as THREE from 'three';
import { rng } from './units.js';

// Procedural canvas textures, generated once and cloned per use (clones share the image).

let cmu = null;
/** 8x16 CMU in running bond. One tile = 32" wide x 16" tall (2 blocks x 2 courses). */
export function cmuTextures() {
  if (cmu) return cmu;
  const S = 32; // px per inch
  const W = 32 * S, H = 16 * S;
  const joint = 0.375 * S;
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  color.width = bump.width = W;
  color.height = bump.height = H;
  const g = color.getContext('2d');
  const b = bump.getContext('2d');
  const r = rng(42);

  g.fillStyle = '#cfccc4';
  g.fillRect(0, 0, W, H);
  b.fillStyle = '#4a4a4a';
  b.fillRect(0, 0, W, H);

  for (let row = 0; row < 2; row++) {
    const offset = row ? 8 : 0;
    const tones = [228 + r() * 16 - 8, 228 + r() * 16 - 8];
    for (let col = -1; col < 3; col++) {
      const x = (col * 16 + offset) * S + joint / 2;
      const y = row * 8 * S + joint / 2;
      const w = 16 * S - joint;
      const h = 8 * S - joint;
      const l = tones[((col % 2) + 2) % 2];
      g.fillStyle = `rgb(${l | 0},${l | 0},${(l - 5) | 0})`;
      g.fillRect(x, y, w, h);
      b.fillStyle = '#ffffff';
      b.fillRect(x, y, w, h);
      for (let k = 0; k < 1400; k++) {
        const px = x + r() * w, py = y + r() * h;
        const q = (l + (r() - 0.5) * 60) | 0;
        g.fillStyle = `rgba(${q},${q},${q},0.6)`;
        g.fillRect(px, py, 2 + r() * 2, 2 + r() * 2);
        if (k % 3 === 0) {
          const bq = (200 + r() * 55) | 0;
          b.fillStyle = `rgb(${bq},${bq},${bq})`;
          b.fillRect(px, py, 3, 3);
        }
      }
    }
  }
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bump);
  for (const t of [map, bumpMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  cmu = { map, bumpMap, tileW: 32 / 12, tileH: 16 / 12 };
  return cmu;
}

let wood = null;
/** Long-grain lumber texture; the grain runs along U. */
export function woodTexture() {
  if (wood) return wood;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d');
  const r = rng(7);
  g.fillStyle = '#d9b27c';
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 90; i++) {
    const y = r() * c.height;
    const amp = 2 + r() * 6;
    const freq = 0.002 + r() * 0.01;
    const phase = r() * 10;
    g.strokeStyle = `rgba(${120 + r() * 40},${80 + r() * 30},${40 + r() * 20},${0.08 + r() * 0.2})`;
    g.lineWidth = 0.5 + r() * 2.5;
    g.beginPath();
    for (let x = 0; x <= c.width; x += 16) {
      const yy = y + Math.sin(x * freq + phase) * amp;
      x === 0 ? g.moveTo(x, yy) : g.lineTo(x, yy);
    }
    g.stroke();
  }
  wood = new THREE.CanvasTexture(c);
  wood.colorSpace = THREE.SRGBColorSpace;
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  wood.anisotropy = 8;
  return wood;
}

export function repeated(tex, rx, ry) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}
