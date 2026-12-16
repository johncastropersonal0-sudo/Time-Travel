import * as THREE from 'three';
import { mulberry32 } from '../core/noise';

/**
 * Textures for the ruined city (2126), painted once at start-up: no downloads.
 *  - facade atlas: 8 states of wear (columns) x 4 facade types (rows); one cell = one window bay, 3.6 x 3.3 m
 *  - aux atlas, same layout: normal.xy, glass mask, cavity
 *  - noise (tiling), ivy (tiling) and tree crowns (4 in a row)
 */
export const ATLAS_COLS = 8, ATLAS_ROWS = 4;
const CELL = 256, AUX = 128;

type Ctx = CanvasRenderingContext2D;
const canvas = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
};

/** paints colour and relief/glass together, in cell units of 100 x 100 (y down) */
class Painter {
  constructor(readonly a: Ctx, readonly x: Ctx) {}
  cell(col: number, row: number): void {
    this.a.restore(); this.x.restore(); this.a.save(); this.x.save();
    for (const [c, s] of [[this.a, CELL], [this.x, AUX]] as const) {
      c.setTransform(s / 100, 0, 0, s / 100, col * s, row * s);
      c.beginPath(); c.rect(0, 0, 100, 100); c.clip();
    }
  }
  private aux(h: number, glass: number): string { return `rgb(${Math.round(h * 255)},${Math.round(glass * 255)},0)`; }
  rect(x: number, y: number, w: number, h: number, col: string | CanvasGradient, height: number, glass = 0): void {
    this.a.fillStyle = col; this.a.fillRect(x, y, w, h);
    this.x.fillStyle = this.aux(height, glass); this.x.fillRect(x, y, w, h);
  }
  poly(pts: number[], col: string, height: number, glass = 0): void {
    for (const c of [this.a, this.x]) {
      c.beginPath(); c.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
      c.closePath(); c.fillStyle = c === this.a ? col : this.aux(height, glass); c.fill();
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, w: number, col: string, height: number): void {
    for (const c of [this.a, this.x]) {
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineWidth = w; c.strokeStyle = c === this.a ? col : this.aux(height, 0); c.stroke();
    }
  }
  /** colour-only vertical stain running down from (x, y) */
  stain(x: number, y: number, w: number, len: number, rgb: string, alpha: number): void {
    const g = this.a.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, `rgba(${rgb},${alpha})`); g.addColorStop(1, `rgba(${rgb},0)`);
    this.a.fillStyle = g; this.a.fillRect(x, y, w, len);
  }
}

function pane(p: Painter, x: number, y: number, w: number, h: number, wear: number, rand: () => number, tint: [number, number, number]): void {
  const roll = rand() * 0.75 + wear * 0.5;
  const interior = (): void => {
    const g = p.a.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#1c1e1b'); g.addColorStop(0.2, '#0a0c0b'); g.addColorStop(0.8, '#0d100d'); g.addColorStop(1, '#232820');
    p.rect(x, y, w, h, g, 0.02);
    if (rand() < 0.5) p.rect(x + w * (0.2 + rand() * 0.5), y + h * 0.1, w * 0.12, h * 0.9, '#191b18', 0.05);   // a column inside
    if (rand() < 0.4) p.stain(x + rand() * w * 0.6, y, w * 0.3, h * (0.3 + rand() * 0.5), '96,92,78', 0.35);     // torn blind
  };
  const glass = (): void => {
    const [r, g0, b] = tint, g = p.a.createLinearGradient(x, y, x + w * 0.4, y + h);
    g.addColorStop(0, `rgb(${r + 16},${g0 + 18},${b + 18})`); g.addColorStop(0.55, `rgb(${r},${g0},${b})`); g.addColorStop(1, `rgb(${r + 24},${g0 + 25},${b + 14})`);
    p.rect(x, y, w, h, g, 0.3, 1);
    if (rand() < 0.3) { p.a.fillStyle = 'rgba(150,145,125,0.35)'; p.a.fillRect(x, y, w, h * (0.25 + rand() * 0.5)); }   // blind behind the glass
    p.stain(x, y, w, h, '98,96,78', 0.16 + rand() * 0.2);
    p.a.fillStyle = 'rgba(112,114,88,0.4)'; p.a.fillRect(x, y + h * 0.92, w, h * 0.08);                                // silt along the sill
  };
  if (roll < 0.36) { glass(); return; }
  if (roll < 0.58) {                                                                                                   // cracked
    glass();
    const cx = x + w * (0.25 + rand() * 0.5), cy = y + h * (0.25 + rand() * 0.5);
    for (let i = 0; i < 8; i++) { const an = i * 0.785 + rand() * 0.6, l = Math.max(w, h) * (0.3 + rand() * 0.8); p.line(cx, cy, Math.min(x + w, Math.max(x, cx + Math.cos(an) * l)), Math.min(y + h, Math.max(y, cy + Math.sin(an) * l)), 0.5, '#c2cbc6', 0.45); }
    return;
  }
  if (roll < 0.98) {                                                                                                   // shattered: shards left in the frame
    interior();
    const [r, g0, b] = tint, col = `rgb(${r + 22},${g0 + 26},${b + 26})`, n = 4 + Math.floor(rand() * 5);
    for (let i = 0; i < n; i++) {
      const side = Math.floor(rand() * 4), t = rand(), s = 0.12 + rand() * 0.24, d = (0.14 + rand() * 0.42);
      if (side === 0) p.poly([x + w * t, y, x + w * Math.min(1, t + s), y, x + w * (t + s * 0.4), y + h * d], col, 0.3, 1);
      else if (side === 1) p.poly([x + w * t, y + h, x + w * Math.min(1, t + s), y + h, x + w * (t + s * 0.6), y + h * (1 - d)], col, 0.3, 1);
      else if (side === 2) p.poly([x, y + h * t, x, y + h * Math.min(1, t + s), x + w * d, y + h * (t + s * 0.5)], col, 0.3, 1);
      else p.poly([x + w, y + h * t, x + w, y + h * Math.min(1, t + s), x + w * (1 - d), y + h * (t + s * 0.5)], col, 0.3, 1);
    }
    return;
  }
  if (roll < 1.08) {                                                                                                   // boarded up
    interior();
    for (let i = 0; i < 4; i++) { const yy = y + h * (0.04 + i * 0.25), k = (rand() - 0.5) * h * 0.12; p.poly([x, yy, x + w, yy + k, x + w, yy + k + h * 0.17, x, yy + h * 0.17], ['#5c5040', '#6a5d4a', '#4b4236'][i % 3], 0.5); }
    return;
  }
  interior();                                                                                                          // empty: growth spilling out
  for (let i = 0; i < 46; i++) {
    const t = rand(), px = x + rand() * w, py = y + h * (1 - t * t * 0.75), r = 1.2 + rand() * 2.6;
    p.poly([px - r, py, px, py - r, px + r * 1.2, py, px, py + r * 1.1], `hsl(${82 + rand() * 30},${32 + rand() * 18}%,${14 + rand() * 20}%)`, 0.3 + rand() * 0.4);
  }
}

function facadeCell(p: Painter, col: number, row: number, rand: () => number): void {
  const wear = col / (ATLAS_COLS - 1);
  p.cell(col, row);
  if (row === 0) {                                                                                                     // concrete slab block, ribbon windows
    p.rect(0, 0, 100, 100, '#aaa69b', 0.6);
    p.rect(0, 0, 100, 5, '#8e8a80', 0.75); p.line(0, 5.4, 100, 5.4, 0.9, '#5f5c54', 0.4);
    p.rect(0, 13, 100, 51, '#34393a', 0.42);
    for (let i = 0; i < 3; i++) { p.rect(i * 33.33 + 1, 14, 31.4, 49, '#7d8583', 0.55); pane(p, i * 33.33 + 3, 16.4, 27.4, 34, wear, rand, [38, 50, 54]); pane(p, i * 33.33 + 3, 52.6, 27.4, 8.6, wear * 0.7, rand, [38, 50, 54]); }
    p.rect(0, 64, 100, 4, '#bdb8ac', 0.95); p.rect(0, 68, 100, 2, '#6f6b62', 0.5);
    p.line(50, 70, 50, 100, 0.7, '#77736a', 0.35);
    for (const x of [12, 38, 62, 88]) { p.rect(x, 78, 1.8, 1.8, '#6d6960', 0.4); p.rect(x, 92, 1.8, 1.8, '#6d6960', 0.4); }
    for (let i = 0; i < 7; i++) p.stain(rand() * 96, 68, 1.5 + rand() * 5, 14 + rand() * 18, '52,50,42', 0.25 + rand() * 0.35);
  } else if (row === 1) {                                                                                              // apartment block, recessed balconies
    p.rect(0, 0, 100, 100, '#77736a', 0.22);
    for (let i = 0; i < 4; i++) { p.rect(6 + i * 21, 13, 20, 78, '#8d928e', 0.32); pane(p, 7.6 + i * 21, 15, 17, 74, wear, rand, [34, 44, 46]); }
    const g = p.a.createLinearGradient(0, 0, 0, 34); g.addColorStop(0, 'rgba(8,10,9,0.9)'); g.addColorStop(1, 'rgba(8,10,9,0)'); p.a.fillStyle = g; p.a.fillRect(0, 0, 100, 34);
    if (rand() < 0.65) { p.rect(72, 56, 17, 12, '#b5b3a8', 0.5); p.rect(74, 58, 9, 8, '#4c4f4b', 0.4); }
    if (col % 3 === 1 || rand() < 0.2) {                                                                               // rusted railing
      p.rect(0, 62, 100, 2.4, '#7a5a40', 0.95);
      for (let x = 1.5; x < 100; x += 5) if (rand() > wear * 0.35) p.rect(x, 64, 1.3, 30, '#6c4e38', 0.9);
    } else {
      p.rect(0, 61, 100, 34, '#b8b2a4', 0.9); p.rect(0, 60, 100, 2.4, '#cdc7b9', 1);
      for (let i = 0; i < 8; i++) p.stain(rand() * 96, 62, 1.5 + rand() * 6, 12 + rand() * 22, '58,54,44', 0.22 + rand() * 0.32);
      if (wear > 0.6) { const bx = 10 + rand() * 60; p.poly([bx, 61, bx + 22, 61, bx + 16, 80, bx + 9, 74, bx + 4, 84], '#1a1c1a', 0.2); for (let k = 0; k < 4; k++) p.line(bx + 3 + k * 5, 61, bx + 4 + k * 5, 82, 0.8, '#6a3f27', 0.6); }
    }
    p.rect(0, 94, 100, 6, '#98938a', 1); p.rect(0, 0, 3.4, 100, '#8f8b81', 0.95);
  } else if (row === 2) {                                                                                              // curtain wall
    p.rect(0, 0, 100, 100, '#50595a', 0.62);
    for (let i = 0; i < 2; i++) {
      pane(p, i * 50 + 2, 2, 46, 64, wear, rand, [46, 66, 74]);
      if (rand() > wear * 0.28) { p.rect(i * 50 + 2, 69, 46, 29, '#3f5357', 0.36, 0.85); p.stain(i * 50 + 2, 69, 46, 29, '100,100,82', 0.25); } else { p.rect(i * 50 + 2, 69, 46, 29, '#6a655a', 0.2); p.line(i * 50 + 2, 84, i * 50 + 48, 80, 1.6, '#5f3d28', 0.4); }
    }
    for (const x of [0, 50]) p.rect(x - 0.9, 0, 1.8, 100, '#8b9391', 0.95);
    p.rect(0, 66.4, 100, 2, '#7d8583', 0.85);
  } else {                                                                                                             // tiled walls, punched windows
    p.rect(0, 0, 100, 100, '#8d8478', 0.5);
    for (let j = 0; j < 20; j++) for (let i = 0; i < 12; i++) {
      if (rand() < 0.03 + wear * 0.12) continue;                                                                       // fallen tiles
      const l = 60 + rand() * 12; p.rect(i * 8.333 + 0.4 + (j & 1 ? -4.1 : 0), j * 5 + 0.4, 7.5, 4.2, `hsl(${26 + rand() * 8},${12 + rand() * 6}%,${l * 0.92}%)`, 0.62);
    }
    p.rect(21, 19, 58, 57, '#3c3b36', 0.38); p.rect(23, 21, 54, 53, '#a0a49e', 0.55);
    pane(p, 25, 23, 24, 49, wear, rand, [36, 46, 48]); pane(p, 51, 23, 24, 49, wear, rand, [36, 46, 48]);
    p.rect(18, 76, 64, 4, '#bdb7aa', 0.95);
    p.stain(19, 80, 6, 20, '46,44,36', 0.5); p.stain(75, 80, 5, 20, '46,44,36', 0.5);
    for (let i = 0; i < 4; i++) p.stain(22 + rand() * 54, 80, 2 + rand() * 4, 10 + rand() * 10, '52,50,42', 0.3);
    if (rand() < 0.4) { p.rect(5, 8, 7, 7, '#9a9c96', 0.7); p.stain(5, 15, 7, 50, '104,62,36', 0.45); }
  }
  // grain and dirt over everything that is not glass-smooth
  for (let i = 0; i < 150; i++) { const s = 0.4 + rand() * 2.2; p.a.fillStyle = rand() < 0.6 ? 'rgba(40,38,30,0.10)' : 'rgba(235,230,215,0.08)'; p.a.fillRect(rand() * 100, rand() * 100, s, s * (0.6 + rand())); }
}

const texture = (data: Uint8ClampedArray | Uint8Array, w: number, h: number, srgb: boolean, wrap: boolean): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), w, h, THREE.RGBAFormat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
};

/** colour atlas + (normal.x, normal.y, glass, cavity) atlas */
export function facadeAtlas(): { color: THREE.Texture; aux: THREE.Texture } {
  const [ca, a] = canvas(CELL * ATLAS_COLS, CELL * ATLAS_ROWS), [, x] = canvas(AUX * ATLAS_COLS, AUX * ATLAS_ROWS);
  a.save(); x.save();
  const p = new Painter(a, x);
  for (let r = 0; r < ATLAS_ROWS; r++) for (let c = 0; c < ATLAS_COLS; c++) facadeCell(p, c, r, mulberry32(7000 + r * 100 + c));
  a.restore(); x.restore();
  const color = new THREE.CanvasTexture(ca);
  color.colorSpace = THREE.SRGBColorSpace; color.anisotropy = 4;
  const W = AUX * ATLAS_COLS, H = AUX * ATLAS_ROWS, src = x.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const ci = i - (i % AUX), cj = j - (j % AUX), at = (ii: number, jj: number): number => src[(Math.min(cj + AUX - 1, Math.max(cj, jj)) * W + Math.min(ci + AUX - 1, Math.max(ci, ii))) * 4];
    const nx = (at(i - 1, j) - at(i + 1, j)) / 255 * 1.6, ny = (at(i, j + 1) - at(i, j - 1)) / 255 * 1.6, l = Math.hypot(nx, ny, 1);
    const o = ((H - 1 - j) * W + i) * 4, s = (j * W + i) * 4;                                                          // rows flipped: v runs up, like the canvas texture
    out[o] = 127.5 + 127.5 * nx / l; out[o + 1] = 127.5 + 127.5 * ny / l; out[o + 2] = src[s + 1]; out[o + 3] = 110 + src[s] * 0.57;
  }
  return { color, aux: texture(out, W, H, false, false) };
}

/** four independent tiling noises: two smooth fBm fields, one fine grain, one medium blotch field */
export function noiseTexture(): THREE.Texture {
  const N = 256, out = new Uint8Array(N * N * 4), rand = mulberry32(31337);
  const field = (cells: number, oct: number): Float32Array => {
    const f = new Float32Array(N * N); let amp = 1, sum = 0;
    for (let o = 0; o < oct; o++, cells *= 2, amp *= 0.55) {
      const g = new Float32Array(cells * cells).map(() => rand()), st = cells / N; sum += amp;
      for (let y = 0; y < N; y++) {
        const fy = y * st, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = y0 * cells, r1 = ((y0 + 1) % cells) * cells;
        for (let x = 0; x < N; x++) {
          const fx = x * st, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
          f[y * N + x] += amp * ((g[r0 + x0] * (1 - sx) + g[r0 + x1] * sx) * (1 - sy) + (g[r1 + x0] * (1 - sx) + g[r1 + x1] * sx) * sy);
        }
      }
    }
    for (let i = 0; i < f.length; i++) f[i] = Math.min(1, Math.max(0, (f[i] / sum - 0.5) * 1.5 + 0.5));
    return f;
  };
  [field(4, 6), field(4, 6), field(64, 2), field(12, 4)].forEach((f, k) => { for (let i = 0; i < f.length; i++) out[i * 4 + k] = f[i] * 255; });
  return texture(out, N, N, false, true);
}

/** tiling mat of overlapping ivy leaves; brightness doubles as leaf height (used to break up the edge of the ivy) */
export function ivyTexture(): THREE.Texture {
  const N = 512, [cv, c] = canvas(N, N), rand = mulberry32(404);
  c.fillStyle = '#10180b'; c.fillRect(0, 0, N, N);
  for (let i = 0; i < 2600; i++) {
    const t = i / 2600, x = rand() * N, y = rand() * N, r = 7 + rand() * 11, an = Math.PI / 2 + (rand() - 0.5) * 1.7, hue = 74 + rand() * 34;
    for (const ox of [0, N, -N]) for (const oy of [0, N, -N]) {
      if (x + ox < -20 || x + ox > N + 20 || y + oy < -20 || y + oy > N + 20) continue;
      c.setTransform(Math.cos(an), Math.sin(an), -Math.sin(an), Math.cos(an), x + ox, y + oy);
      const g = c.createLinearGradient(-r, 0, r, 0);
      g.addColorStop(0, `hsl(${hue},${38}%,${12 + t * 20}%)`); g.addColorStop(1, `hsl(${hue - 8},${42}%,${7 + t * 11}%)`);
      c.fillStyle = g;
      c.beginPath(); c.moveTo(-r, 0); c.quadraticCurveTo(-r * 0.7, -r * 0.95, r * 0.1, -r * 0.6); c.quadraticCurveTo(r * 0.7, -r * 0.4, r * 1.1, 0); c.quadraticCurveTo(r * 0.7, r * 0.4, r * 0.1, r * 0.6); c.quadraticCurveTo(-r * 0.7, r * 0.95, -r, 0); c.fill();
    }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

/** four broadleaf crowns side by side, shaded from above; transparent texels carry leaf colour so mip-maps get no dark rim */
export function crownTexture(): THREE.Texture {
  const S = 256, W = S * 4, [, c] = canvas(W, S);
  for (let k = 0; k < 4; k++) {
    const rand = mulberry32(900 + k), ox = k * S;
    c.save(); c.beginPath(); c.rect(ox + 1, 1, S - 2, S - 2); c.clip();
    c.strokeStyle = '#2b241a'; c.lineCap = 'round';
    for (let b = 0; b < 6; b++) { c.lineWidth = b ? 3 : 8; c.beginPath(); c.moveTo(ox + 128, 256); c.quadraticCurveTo(ox + 128 + (rand() - 0.5) * 20, 190, ox + 128 + (b ? (rand() - 0.5) * 130 : 0), 120); c.stroke(); }
    const puffs = Array.from({ length: 9 + k }, () => { const a = rand() * 6.28, d = Math.sqrt(rand()); return { x: ox + 128 + Math.cos(a) * d * (66 + k * 6), y: 112 + Math.sin(a) * d * (64 - k * 5), r: 30 + rand() * 24 }; }).sort((p, q) => q.y - p.y);
    for (const p of puffs) for (let i = 0; i < 210; i++) {
      const a = rand() * 6.28, d = Math.pow(rand(), 0.6) * p.r, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d * 0.85;
      const lit = 0.5 - (y - p.y) / p.r * 0.42 + (120 - p.y) / 260, r = 2.2 + rand() * 3.4;
      c.fillStyle = `hsl(${80 + rand() * 26 - lit * 10},${30 + rand() * 14}%,${Math.max(6, 9 + lit * 25 + rand() * 7)}%)`;
      c.beginPath(); c.ellipse(x, y, r, r * 0.62, rand() * 3.14, 0, 6.28); c.fill();
    }
    c.restore();
  }
  const d = c.getImageData(0, 0, W, S).data, out = new Uint8Array(d.length);
  for (let j = 0; j < S; j++) for (let i = 0; i < W; i++) {
    const s = (j * W + i) * 4, o = ((S - 1 - j) * W + i) * 4, a = d[s + 3];
    out[o] = a > 24 ? d[s] : 46; out[o + 1] = a > 24 ? d[s + 1] : 58; out[o + 2] = a > 24 ? d[s + 2] : 30; out[o + 3] = a;
  }
  return texture(out, W, S, true, false);
}
