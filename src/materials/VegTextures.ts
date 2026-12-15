import * as THREE from 'three';
import { mulberry32 } from '../core/noise';

/**
 * Procedural alpha-card textures for undergrowth (fern frond, leafy sprig, grass clump, moss cushion).
 * Colour and coverage are drawn in two separate canvas passes and merged into an RGBA DataTexture, so the RGB under
 * transparent texels is a plausible leaf colour (no dark halos in the mip chain) and edges stay soft for
 * alpha-to-coverage. Every texture is mipmapped with 16x anisotropy.
 */
type Mode = 'c' | 'a';
type Draw = (g: CanvasRenderingContext2D, mode: Mode, w: number, h: number) => void;

function bake(w: number, h: number, draw: Draw): THREE.DataTexture {
  const pass = (mode: Mode): Uint8ClampedArray => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    draw(g, mode, w, h);
    return g.getImageData(0, 0, w, h).data;
  };
  const col = pass('c'), al = pass('a');
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * w * 4, dst = y * w * 4; // canvas row 0 is the top; texture row 0 is v = 0 (bottom)
    for (let x = 0; x < w; x++) {
      const i = src + x * 4, o = dst + x * 4;
      out[o] = col[i]; out[o + 1] = col[i + 1]; out[o + 2] = col[i + 2]; out[o + 3] = al[i];
    }
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
}

const rgb = (r: number, g: number, b: number) => `rgb(${r | 0},${g | 0},${b | 0})`;

/** one tapered, pointed leaf from (x,y) along angle a (radians, canvas space) */
function leafPath(g: CanvasRenderingContext2D, x: number, y: number, a: number, len: number, wid: number): void {
  const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(x + dx * len * 0.25 + nx * wid, y + dy * len * 0.25 + ny * wid, x + dx * len * 0.75 + nx * wid * 0.7, y + dy * len * 0.75 + ny * wid * 0.7, x + dx * len, y + dy * len);
  g.bezierCurveTo(x + dx * len * 0.75 - nx * wid * 0.7, y + dy * len * 0.75 - ny * wid * 0.7, x + dx * len * 0.25 - nx * wid, y + dy * len * 0.25 - ny * wid, x, y);
  g.closePath();
}

function paintLeaf(g: CanvasRenderingContext2D, mode: Mode, x: number, y: number, a: number, len: number, wid: number, base: [number, number, number], tip: [number, number, number]): void {
  leafPath(g, x, y, a, len, wid);
  if (mode === 'a') { g.fillStyle = '#fff'; g.fill(); return; }
  const gr = g.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
  gr.addColorStop(0, rgb(...base)); gr.addColorStop(1, rgb(...tip));
  g.fillStyle = gr; g.fill();
  g.strokeStyle = rgb(tip[0] * 1.15 + 14, tip[1] * 1.12 + 14, tip[2] * 1.05 + 4); g.lineWidth = Math.max(0.6, wid * 0.08);
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len * 0.94, y + Math.sin(a) * len * 0.94); g.stroke(); // midrib
}

/** pinnate fern frond: curved rachis with paired, lobed pinnae (256x512) */
export const drawFern: Draw = (g, mode, w, h) => {
  const rnd = mulberry32(11);
  g.fillStyle = mode === 'a' ? '#000' : rgb(52, 84, 30); g.fillRect(0, 0, w, h);
  const N = 24;
  const rach = (t: number): [number, number] => [w / 2 + 14 * Math.sin(t * 2.4) * t, h - 8 - t * (h - 26)];
  for (let k = 0; k < N; k++) {
    const t = 0.03 + 0.95 * (k + 0.5) / N, [px, py] = rach(t);
    const L = 118 * Math.min(1, 0.4 + t * 5) * (1 - 0.8 * Math.pow(t, 1.5)) + 8;
    for (const side of [-1, 1]) {
      const ang = -Math.PI / 2 + side * (1.0 - 0.45 * t); // fan outward, sweeping forward toward the tip
      const ax = Math.cos(ang), ay = Math.sin(ang);
      // small pinnules along the pinna
      const P = 8;
      for (let j = 0; j < P; j++) {
        const u = (j + 0.6) / P, sx = px + ax * L * u, sy = py + ay * L * u;
        const sz = L * 0.2 * Math.sin(Math.PI * (0.12 + 0.88 * (1 - u * 0.78))) + 3;
        const base: [number, number, number] = [34 + rnd() * 10, 62 + rnd() * 16, 22 + rnd() * 8];
        const tip: [number, number, number] = [74 + 40 * t + rnd() * 14, 114 + 40 * t + rnd() * 14, 38 + 14 * t];
        paintLeaf(g, mode, sx, sy, ang - 1.25 + rnd() * 0.14, sz * 1.25, sz * 0.55, base, tip);
        paintLeaf(g, mode, sx, sy, ang + 1.25 - rnd() * 0.14, sz * 1.25, sz * 0.55, base, tip);
      }
      paintLeaf(g, mode, px, py, ang, L * 1.02, L * 0.07, [36, 64, 24], [84, 124, 44]);
    }
  }
  // rachis
  g.lineCap = 'round';
  g.strokeStyle = mode === 'a' ? '#fff' : rgb(70, 92, 40); g.lineWidth = 5;
  g.beginPath(); for (let i = 0; i <= 20; i++) { const [x, y] = rach(i / 20); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
};

/** leafy sprig with alternate ovate leaves (256x256) */
export const drawSprig: Draw = (g, mode, w, h) => {
  const rnd = mulberry32(23);
  g.fillStyle = mode === 'a' ? '#000' : rgb(58, 88, 30); g.fillRect(0, 0, w, h);
  const stem = (t: number): [number, number] => [w / 2 + 18 * Math.sin(t * 2.6), h - 6 - t * (h - 20)];
  g.lineCap = 'round'; g.strokeStyle = mode === 'a' ? '#fff' : rgb(74, 62, 34); g.lineWidth = 3.2;
  g.beginPath(); for (let i = 0; i <= 16; i++) { const [x, y] = stem(i / 16); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  for (let k = 0; k < 11; k++) {
    const t = 0.1 + 0.86 * k / 11, [x, y] = stem(t);
    const L = 70 - 34 * t + rnd() * 10, W = L * 0.34;
    const warm = rnd() < 0.18;
    for (const side of [-1, 1]) {
      const ang = -Math.PI / 2 + side * (0.95 - 0.25 * t + (rnd() - 0.5) * 0.3);
      const base: [number, number, number] = warm ? [96, 52, 22] : [36 + rnd() * 10, 66 + rnd() * 14, 22];
      const tip: [number, number, number] = warm ? [176, 104, 34] : [88 + rnd() * 24, 124 + rnd() * 20, 40];
      paintLeaf(g, mode, x, y, ang, L, W, base, tip);
    }
  }
  paintLeaf(g, mode, ...stem(1), -Math.PI / 2, 46, 15, [40, 72, 24], [104, 138, 44]);
};

/** grass clump: 18 curved tapering blades (256x256) */
export const drawGrass: Draw = (g, mode, w, h) => {
  const rnd = mulberry32(37);
  g.fillStyle = mode === 'a' ? '#000' : rgb(46, 66, 22); g.fillRect(0, 0, w, h);
  for (let b = 0; b < 20; b++) {
    const x0 = 28 + rnd() * (w - 56), hh = 120 + rnd() * (h - 140), bend = (rnd() - 0.5) * 90, bw = 5 + rnd() * 5;
    const xt = x0 + bend, yt = h - hh;
    g.beginPath();
    g.moveTo(x0 - bw, h);
    g.quadraticCurveTo(x0 - bw * 0.6 + bend * 0.15, h - hh * 0.55, xt, yt);
    g.quadraticCurveTo(x0 + bw * 0.6 + bend * 0.15, h - hh * 0.55, x0 + bw, h);
    g.closePath();
    if (mode === 'a') g.fillStyle = '#fff';
    else {
      const gr = g.createLinearGradient(0, h, 0, yt);
      const j = rnd() * 22;
      gr.addColorStop(0, rgb(30, 46, 14)); gr.addColorStop(0.5, rgb(66 + j, 98 + j, 30)); gr.addColorStop(1, rgb(150 + j, 168 + j * 0.6, 66));
      g.fillStyle = gr;
    }
    g.fill();
  }
};

/** moss cushion: soft-edged clump of overlapping green mounds (256x256) */
export const drawMoss: Draw = (g, mode, w, h) => {
  const rnd = mulberry32(51);
  g.fillStyle = mode === 'a' ? '#000' : rgb(52, 92, 30); g.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2;
  for (let i = 0; i < 1100; i++) {
    const a = rnd() * 6.2832, r = Math.sqrt(rnd()) * (w * 0.4), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    const rad = 3.5 + rnd() * 9 * (1 - 0.5 * r / (w * 0.4));
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    if (mode === 'a') { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
    else {
      const j = rnd();
      gr.addColorStop(0, rgb(86 + 50 * j, 134 + 50 * j, 40 + 14 * j)); gr.addColorStop(0.65, rgb(46 + 22 * j, 92 + 26 * j, 28)); gr.addColorStop(1, rgb(30, 66, 22));
    }
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.2832); g.fill();
  }
  if (mode === 'c') { // sporophyte-like speckle and small bright tips
    for (let i = 0; i < 2600; i++) {
      const a = rnd() * 6.2832, r = Math.sqrt(rnd()) * (w * 0.38);
      g.fillStyle = rnd() < 0.5 ? rgb(150, 180, 70) : rgb(34, 64, 22);
      g.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.4, 2.2);
    }
  }
};

/** cedar (sugi) twig spray: slender twig densely clothed in short, forward-swept needles (256x512) */
export const drawCedar: Draw = (g, mode, w, h) => {
  const rnd = mulberry32(67);
  g.fillStyle = mode === 'a' ? '#000' : rgb(36, 58, 26); g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  const twig = (t: number): [number, number] => [w / 2 + 10 * Math.sin(t * 2.2), h - 4 - t * (h - 14)];
  for (let layer = 0; layer < 2; layer++) {
    const N = 96;
    for (let k = 0; k < N; k++) {
      const t = (k + rnd()) / N, [px, py] = twig(t);
      const L = (14 + 62 * Math.sin(Math.PI * Math.min(1, 0.28 + t * 0.8)) * (1 - 0.7 * t * t)) * (0.7 + rnd() * 0.5);
      for (const side of [-1, 1]) {
        const ang = -Math.PI / 2 + side * (0.8 + rnd() * 0.5 - 0.3 * t), len = L * (0.8 + rnd() * 0.4);
        const ex = px + Math.cos(ang) * len, ey = py + Math.sin(ang) * len;
        const cxp = px + Math.cos(ang) * len * 0.5 + side * 3, cyp = py + Math.sin(ang) * len * 0.5 - 6;
        g.lineWidth = 2.6 - 1.0 * t;
        if (mode === 'a') g.strokeStyle = '#fff';
        else {
          const gr = g.createLinearGradient(px, py, ex, ey), j = rnd() * 16;
          gr.addColorStop(0, rgb(28 + j * 0.4, 46 + j, 22)); gr.addColorStop(1, rgb(64 + j + 30 * t, 100 + j + 26 * t, 38 + 8 * t));
          g.strokeStyle = gr;
        }
        g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(cxp, cyp, ex, ey); g.stroke();
      }
    }
  }
  g.strokeStyle = mode === 'a' ? '#fff' : rgb(66, 50, 30); g.lineWidth = 3.4;
  g.beginPath(); for (let i = 0; i <= 20; i++) { const [x, y] = twig(i / 20); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
};

/** momiji-style five-lobed maple leaf with serrated edge, stem and veins (128x128, neutral warm tones so tints dominate) */
export const drawMapleLeaf: Draw = (g, mode, w, h) => {
  g.fillStyle = mode === 'a' ? '#000' : rgb(226, 206, 176); g.fillRect(0, 0, w, h);
  const cx = w * 0.5, cy = h * 0.62;
  const lobes: [number, number, number][] = [[-Math.PI / 2, 0.50, 0.17], [-Math.PI / 2 - 0.78, 0.41, 0.14], [-Math.PI / 2 + 0.78, 0.41, 0.14], [-Math.PI / 2 - 1.5, 0.25, 0.1], [-Math.PI / 2 + 1.5, 0.25, 0.1]];
  const fill = mode === 'a' ? '#fff' : rgb(232, 212, 178);
  g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, w * 0.07, 0, 6.2832); g.fill();
  for (const [a, L, W] of lobes) {
    const len = L * w, wid = W * w, dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
    g.beginPath(); g.moveTo(cx, cy);
    const teeth = 4;
    for (const side of [1, -1]) {
      const order = side > 0 ? Array.from({ length: teeth + 1 }, (_, i) => i) : Array.from({ length: teeth + 1 }, (_, i) => teeth - i);
      for (const i of order) {
        const t = i / teeth, wv = wid * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) * (1 + (i % 2 ? 0.18 : -0.1));
        const x = cx + dx * len * t + nx * wv * side, y = cy + dy * len * t + ny * wv * side;
        if (side > 0 && i === 0) continue;
        g.lineTo(i === teeth ? cx + dx * len : x, i === teeth ? cy + dy * len : y);
      }
    }
    g.closePath(); g.fillStyle = fill; g.fill();
    if (mode === 'c') { g.strokeStyle = rgb(150, 118, 84); g.lineWidth = 1.1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + dx * len * 0.95, cy + dy * len * 0.95); g.stroke(); }
  }
  g.lineCap = 'round'; g.lineWidth = 2.4; g.strokeStyle = mode === 'a' ? '#fff' : rgb(120, 92, 64);
  g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx + 3, cy + h * 0.2, cx - 2, h - 2); g.stroke(); // petiole
};

/** five-petal blossom with a yellow centre (256x256). Petals are near-white so per-vertex colours tint each flower. */
export const drawFlower: Draw = (g, mode, w, h) => {
  const cx = w / 2, cy = h / 2;
  g.fillStyle = mode === 'a' ? '#000' : rgb(236, 214, 226); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(14, -34, 74, -52, 104, -4); g.bezierCurveTo(98, 24, 36, 40, 0, 0); g.closePath();
    if (mode === 'a') { g.fillStyle = '#fff'; g.fill(); }
    else {
      const gr = g.createRadialGradient(0, 0, 4, 70, 0, 80); gr.addColorStop(0, rgb(240, 214, 120)); gr.addColorStop(0.25, rgb(255, 250, 250)); gr.addColorStop(1, rgb(238, 210, 224));
      g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(190,150,170,0.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(8, -2); g.lineTo(88, -6); g.stroke();
    }
    g.restore();
  }
  g.beginPath(); g.arc(cx, cy, 15, 0, Math.PI * 2);
  if (mode === 'a') { g.fillStyle = '#fff'; g.fill(); } else { g.fillStyle = rgb(236, 190, 56); g.fill(); g.fillStyle = rgb(176, 112, 28); g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill(); }
};

export interface VegTex { flower: THREE.DataTexture; fern: THREE.DataTexture; sprig: THREE.DataTexture; grass: THREE.DataTexture; moss: THREE.DataTexture; cedar: THREE.DataTexture; leaf: THREE.DataTexture }
export function buildVegTextures(): VegTex {
  return {
    flower: bake(256, 256, drawFlower),
    fern: bake(256, 512, drawFern),
    sprig: bake(256, 256, drawSprig),
    grass: bake(256, 256, drawGrass),
    moss: bake(256, 256, drawMoss),
    cedar: bake(256, 512, drawCedar),
    leaf: bake(128, 128, drawMapleLeaf),
  };
}
