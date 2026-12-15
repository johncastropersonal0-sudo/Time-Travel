// Procedural texture generator. No dependencies: writes PNGs to public/textures/.
// Run: npm run textures   (deterministic, same output every run)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT = path.resolve('public/textures');
fs.mkdirSync(OUT, { recursive: true });
const S = 512; // tileable texture size

// ---------- PNG writer ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function writePNG(name, w, h, ch, px) { // px: Uint8Array w*h*ch
  const type = ch === 1 ? 0 : ch === 3 ? 2 : 6;
  const raw = Buffer.alloc((w * ch + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * ch + 1)] = 0; Buffer.from(px.buffer, px.byteOffset + y * w * ch, w * ch).copy(raw, y * (w * ch + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = type;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(path.join(OUT, name), png);
  console.log('  wrote', name, `${w}x${h}`, `${(png.length / 1024).toFixed(0)} KB`);
}

// ---------- noise ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const mixC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(ix, iy, seed) { let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, px, py, seed) { // periodic value noise
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const mx = (a) => ((a % px) + px) % px, my = (a) => ((a % py) + py) % py;
  const a = hash(mx(x0), my(y0), seed), b = hash(mx(x0 + 1), my(y0), seed), c = hash(mx(x0), my(y0 + 1), seed), d = hash(mx(x0 + 1), my(y0 + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(u, v, bx, by, oct, seed, gain = 0.5) { // u,v in [0,1), tileable
  let s = 0, amp = 1, tot = 0, px = bx, py = by;
  for (let o = 0; o < oct; o++) { s += amp * vnoise(u * px, v * py, px, py, seed + o * 17); tot += amp; amp *= gain; px *= 2; py *= 2; }
  return s / tot;
}
function voronoi(u, v, N, seed) { // returns [F1, F2, cellId] tileable
  const x = u * N, y = v * N, ix = Math.floor(x), iy = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, wx = ((cx % N) + N) % N, wy = ((cy % N) + N) % N;
    const px = cx + hash(wx, wy, seed), py = cy + hash(wx, wy, seed + 99);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = hash(wx, wy, seed + 7); } else if (d < f2) f2 = d;
  }
  return [f1, f2, id];
}

// ---------- PBR set maker ----------
// sample(u,v) -> { c:[r,g,b] 0-255, h:0-1 height, r:0-1 roughness }
function makeSet(name, sample, { normal = 3, rough = true, size = S } = {}) {
  const n = size * size, col = new Uint8Array(n * 3), rgh = new Uint8Array(n), hgt = new Float32Array(n);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = sample((x + 0.5) / size, (y + 0.5) / size), i = y * size + x;
    col[i * 3] = clamp(s.c[0], 0, 255); col[i * 3 + 1] = clamp(s.c[1], 0, 255); col[i * 3 + 2] = clamp(s.c[2], 0, 255);
    rgh[i] = clamp(s.r ?? 0.8) * 255; hgt[i] = s.h ?? 0.5;
  }
  const nrm = new Uint8Array(n * 3), W = (a) => (a + size) % size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = hgt[y * size + W(x + 1)] - hgt[y * size + W(x - 1)], dy = hgt[W(y + 1) * size + x] - hgt[W(y - 1) * size + x];
    let nx = -dx * normal * 8, ny = dy * normal * 8, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * size + x) * 3; nrm[i] = (nx * 0.5 + 0.5) * 255; nrm[i + 1] = (ny * 0.5 + 0.5) * 255; nrm[i + 2] = (nz * 0.5 + 0.5) * 255;
  }
  writePNG(`${name}_color.png`, size, size, 3, col);
  writePNG(`${name}_normal.png`, size, size, 3, nrm);
  if (rough) writePNG(`${name}_rough.png`, size, size, 1, rgh);
}

// ---------- the surface textures ----------
function stone(u, v) {
  const f = fbm(u, v, 6, 6, 6, 11), g = fbm(u, v, 24, 24, 3, 23), [f1, f2] = voronoi(u, v, 6, 31);
  const edge = smooth(0.0, 0.08, f2 - f1), lichen = smooth(0.62, 0.72, fbm(u, v, 5, 5, 4, 41));
  let c = mixC([118, 118, 112], [168, 166, 158], f); c = mixC(c, [186, 190, 170], lichen * 0.5);
  const sp = (hash((u * 512) | 0, (v * 512) | 0, 5) - 0.5) * 22; c = c.map((k) => k + sp - (1 - edge) * 30);
  return { c, h: f * 0.5 + g * 0.2 + edge * 0.3, r: 0.78 + g * 0.18 - lichen * 0.1 };
}
function moss(u, v) {
  const clump = fbm(u, v, 14, 14, 5, 51), fine = fbm(u, v, 60, 60, 2, 53), t = smooth(0.25, 0.75, clump);
  const c = mixC([26, 46, 20], [104, 148, 52], t * 0.85 + fine * 0.15);
  return { c, h: Math.pow(t, 1.4) * 0.8 + fine * 0.2, r: 0.93 + fine * 0.05 };
}
function woodAt(u, v, seed) { // grain runs along x
  const warp = fbm(u, v, 3, 6, 3, seed), ring = 0.5 + 0.5 * Math.sin((v * 14 + warp * 3.2) * Math.PI * 2), fib = vnoise(u * 3, v * 96, 3, 96, seed + 3);
  return { ring, fib, warp };
}
function wood(u, v) {
  const { ring, fib } = woodAt(u, v, 61);
  const c = mixC([96, 66, 40], [150, 108, 68], ring * 0.7 + fib * 0.3);
  return { c, h: ring * 0.4 + fib * 0.4, r: 0.62 + fib * 0.2 };
}
function paintPeel(u, v) {
  const w = woodAt(u, v, 71), peel = fbm(u, v, 4, 4, 5, 73), wear = fbm(u, v, 8, 8, 4, 79);
  const bare = smooth(0.54, 0.585, peel), rim = smooth(0.50, 0.54, peel) * (1 - bare), faded = smooth(0.35, 0.8, wear);
  let paint = mixC([196, 60, 32], [214, 112, 78], faded * 0.55); paint = mixC(paint, [236, 150, 110], rim * 0.55);
  const wd = mixC([72, 56, 44], [112, 90, 66], w.ring * 0.6 + w.fib * 0.4);
  return { c: mixC(paint, wd, bare), h: (1 - bare) * 0.7 + rim * 0.1 + w.fib * 0.15, r: mix(0.4 + faded * 0.3, 0.88, bare) };
}
function roofTiles(u, v) {
  const R = 8, row = Math.floor(v * R), lx = (u * R + (row % 2) * 0.5) % 1, ly = (v * R) % 1;
  const id = hash(Math.floor(u * R + (row % 2) * 0.5), row, 87), n = fbm(u, v, 10, 10, 4, 89);
  const prof = Math.sin(lx * Math.PI), h = (1 - ly) * 0.45 + prof * 0.55, shade = mix(0.55, 1, prof) * mix(0.6, 1, 1 - ly * 0.7);
  const c = mixC([46, 50, 54], [88, 92, 90], id * 0.6 + n * 0.4).map((k) => k * shade);
  const m = smooth(0.55, 0.8, n) * (1 - ly);
  return { c: mixC(c, [60, 84, 40], m * 0.6), h, r: 0.6 + n * 0.25 };
}
function crackedGround(u, v) {
  const [f1, f2, id] = voronoi(u, v, 9, 97), crack = 1 - smooth(0.0, 0.09, f2 - f1), n = fbm(u, v, 12, 12, 5, 99);
  let c = mixC([96, 84, 68], [134, 120, 98], id * 0.5 + n * 0.5); c = mixC(c, [26, 22, 18], crack * 0.9);
  const grit = (hash((u * 512) | 0, (v * 512) | 0, 8) - 0.5) * 26;
  return { c: c.map((k) => k + grit), h: (1 - crack) * (0.55 + (0.5 - f1) * 0.25 + n * 0.2), r: 0.78 + n * 0.14 + crack * 0.08 + (id - 0.5) * 0.06 };
}
function rust(u, v) {
  const m = fbm(u, v, 5, 5, 6, 103), s = fbm(u, v, 30, 30, 3, 105), r = smooth(0.42, 0.62, m + (s - 0.5) * 0.3);
  const metal = mixC([64, 66, 70], [98, 100, 104], s), ox = mixC([92, 44, 20], [168, 82, 30], s);
  return { c: mixC(metal, ox, r), h: s * 0.6 + r * 0.3, r: mix(0.42, 0.92, r) };
}
function clothRed(u, v) {
  const N = 64, cx = Math.floor(u * N), cy = Math.floor(v * N), over = (cx + cy) % 2 === 0;
  const hu = 0.5 + 0.5 * Math.sin(Math.PI * ((u * N) % 1)), hv = 0.5 + 0.5 * Math.sin(Math.PI * ((v * N) % 1));
  const weave = over ? hu : hv, fold = Math.sin((u * 3 + fbm(u, v, 3, 3, 2, 113) * 0.5) * Math.PI * 2), shade = 0.78 + 0.22 * weave + fold * 0.08;
  const c = [186, 38, 30].map((k) => k * shade);
  return { c, h: weave * 0.5 + 0.25 + fold * 0.12, r: 0.9 };
}

// ---------- raster helpers (alpha atlases, silhouettes) ----------
class Canvas {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Float32Array(w * h * 4); }
  plot(x, y, c, a) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const i = (y * this.w + x) * 4, d = this.d, ao = d[i + 3], oa = a + ao * (1 - a);
    for (let k = 0; k < 3; k++) d[i + k] = (c[k] * a + d[i + k] * ao * (1 - a)) / oa;
    d[i + 3] = oa;
  }
  erase(x, y, a) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = (y * this.w + x) * 4; this.d[i + 3] *= 1 - a; }
  region(x0, y0, x1, y1, fn) { for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(this.w - 1, Math.ceil(x1)); x++) fn(x, y); }
  capsule(ax, ay, bx, by, r0, r1, col) {
    const m = Math.max(r0, r1) + 1, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    this.region(Math.min(ax, bx) - m, Math.min(ay, by) - m, Math.max(ax, bx) + m, Math.max(ay, by) + m, (x, y) => {
      const t = clamp(((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / l2), d = Math.hypot(x + 0.5 - ax - dx * t, y + 0.5 - ay - dy * t), r = mix(r0, r1, t);
      const cov = clamp(r + 0.5 - d); if (cov > 0) this.plot(x, y, typeof col === 'function' ? col(t, d / Math.max(r, 0.01)) : col, cov);
    });
  }
  curve(p0, p1, p2, r0, r1, col, seg = 16) { // quadratic bezier made of tapered capsules
    let prev = p0;
    for (let i = 1; i <= seg; i++) {
      const t = i / seg, a = 1 - t, p = [a * a * p0[0] + 2 * a * t * p1[0] + t * t * p2[0], a * a * p0[1] + 2 * a * t * p1[1] + t * t * p2[1]];
      const t0 = (i - 1) / seg; this.capsule(prev[0], prev[1], p[0], p[1], mix(r0, r1, t0), mix(r0, r1, t), typeof col === 'function' ? (tt, e) => col(mix(t0, t, tt), e) : col); prev = p;
    }
  }
  leaf(x0, y0, ang, L, W, c1, c2, vein = true, blunt = 0.8) { // pointed leaf from base (x0,y0) along ang
    const ca = Math.cos(ang), sa = Math.sin(ang), m = L + W + 2;
    this.region(x0 - m, y0 - m, x0 + m, y0 + m, (x, y) => {
      const px = x + 0.5 - x0, py = y + 0.5 - y0, s = px * ca + py * sa, n = -px * sa + py * ca, t = s / L;
      if (t < 0 || t > 1) return;
      const hw = W * Math.pow(Math.sin(Math.PI * Math.pow(t, blunt)), 0.85), cov = clamp(hw - Math.abs(n) + 0.5); if (cov <= 0) return;
      const side = Math.abs(n) / Math.max(hw, 0.01); let k = mixC(c1, c2, side * 0.8 + t * 0.2);
      if (vein) { const mid = Math.abs(n) < 0.9, lat = Math.abs(((t * 7 + Math.abs(n) / W * 1.6) % 1) - 0.5) < 0.06 && side < 0.9; if (mid || lat) k = mixC(k, [220, 235, 170], 0.3); }
      this.plot(x, y, k, cov);
    });
  }
  disc(cx, cy, r, col, soft = 1) { this.region(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, (x, y) => { const cov = clamp((r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy)) / soft + 0.5); if (cov > 0) this.plot(x, y, col, cov * (col[3] ?? 1)); }); }
  rect(x0, y0, x1, y1, col) { this.region(x0, y0, x1 - 1, y1 - 1, (x, y) => this.plot(x, y, col, 1)); }
  poly(pts, col) {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    this.region(a, b, c, d, (x, y) => { let ins = false; const px = x + 0.5, py = y + 0.5; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) ins = !ins; } if (ins) this.plot(x, y, col, 1); });
  }
  bleed(passes = 6) { // spread colour into transparent pixels so alpha-tested edges don't halo
    const { w, h, d } = this;
    for (let p = 0; p < passes; p++) { const src = d.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (src[i + 3] > 0.001) continue; let r = 0, g = 0, b = 0, n = 0; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const xx = x + k, yy = y + j; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const ii = (yy * w + xx) * 4; if (src[ii + 3] > 0.001 || src[ii] + src[ii + 1] + src[ii + 2] > 0) { r += src[ii]; g += src[ii + 1]; b += src[ii + 2]; n++; } } if (n) { d[i] = r / n; d[i + 1] = g / n; d[i + 2] = b / n; } } }
  }
  save(name) { const px = new Uint8Array(this.w * this.h * 4); for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? clamp(this.d[i]) * 255 : clamp(this.d[i], 0, 255); writePNG(name, this.w, this.h, 4, px); }
}

// ---------- leaf / vine atlas (512, 2x2 cells of 256) ----------
function vineLeafAtlas() {
  const c = new Canvas(512, 512), rnd = mulberry(201), G1 = [40, 84, 34], G2 = [112, 156, 62];
  // cell (0,0): single broad leaf
  c.leaf(128, 236, -Math.PI / 2, 200, 70, [34, 78, 30], [120, 164, 66], true, 0.7);
  // cell (1,0): vine sprig with alternating leaves along a curved stem
  const ox = 256, stem = (t) => { const a = 1 - t; return [ox + a * a * 120 + 2 * a * t * 60 + t * t * 150, 250 * a * a + 2 * a * t * 110 + t * t * 14]; };
  c.curve([ox + 120, 250], [ox + 60, 110], [ox + 150, 14], 3.2, 1.2, (t) => mixC([70, 52, 30], [90, 100, 40], t));
  for (let i = 1; i < 9; i++) { const t = i / 9.5, p = stem(t), side = i % 2 ? -1 : 1; c.leaf(p[0], p[1], -Math.PI / 2 + side * (0.9 + rnd() * 0.4), 52 - i * 2.5, 17 - i * 0.8, G1, G2); }
  c.leaf(...stem(1), -Math.PI / 2, 30, 10, G1, G2);
  // cell (0,1): maple-like leaf (5 lobes) with stem
  const mx = 128, my = 256 + 120, R = 100;
  c.region(mx - R - 2, my - R - 2, mx + R + 2, my + R + 2, (x, y) => {
    const dx = x + 0.5 - mx, dy = y + 0.5 - my, a = Math.atan2(dy, dx) + Math.PI / 2, d = Math.hypot(dx, dy);
    const lobe = Math.pow(Math.abs(Math.cos(2.5 * a)), 0.7), r = R * (0.28 + 0.72 * lobe) * (1 - 0.08 * Math.cos(a));
    const cov = clamp(r - d + 0.5); if (cov <= 0) return;
    const vein = Math.abs(((a * 5 / (2 * Math.PI)) % 1) - 0.5) > 0.47 || d < 3; const k = mixC([150, 44, 24], [226, 120, 40], d / R); c.plot(x, y, vein ? mixC(k, [250, 210, 120], 0.35) : k, cov);
  });
  c.capsule(mx, my + 4, mx, my + 118, 2.4, 1.6, [96, 60, 34]);
  // cell (1,1): small five-petal flower with centre
  const fx = 256 + 128, fy = 256 + 128;
  for (let i = 0; i < 5; i++) c.leaf(fx, fy, (i / 5) * Math.PI * 2, 58, 24, [230, 200, 220], [255, 250, 250], false, 0.55);
  c.disc(fx, fy, 11, [236, 190, 60]); c.disc(fx, fy, 6, [190, 120, 30]);
  c.bleed(); c.save('vine_leaf_atlas.png');
}

// ---------- grass / fern atlas (512, 2x2 cells) ----------
function grassFernAtlas() {
  const c = new Canvas(512, 512), rnd = mulberry(301);
  const blade = (bx, by, ang, len, w, bend, dark, light) => { const tx = bx + Math.sin(ang) * len, ty = by - Math.cos(ang) * len; c.curve([bx, by], [bx + Math.sin(ang) * len * 0.45 + bend, by - Math.cos(ang) * len * 0.55], [tx + bend * 1.6, ty], w, 0.4, (t) => mixC(dark, light, Math.pow(t, 0.8))); };
  // cell (0,0): grass blade fan
  for (let i = 0; i < 13; i++) blade(128 + (rnd() - 0.5) * 30, 250, (i / 12 - 0.5) * 1.5 + (rnd() - 0.5) * 0.2, 150 + rnd() * 80, 3.6 + rnd() * 1.6, (rnd() - 0.5) * 50, [34, 60, 22], [138, 172, 70]);
  // cell (1,0): fern frond, pinnae shrink toward the tip
  const bx = 256 + 128, by = 250, p = (t) => { const a = 1 - t; return [a * a * bx + 2 * a * t * (bx - 50) + t * t * (bx - 20), a * a * by + 2 * a * t * 120 + t * t * 12]; };
  c.curve([bx, by], [bx - 50, 120], [bx - 20, 12], 2.6, 0.8, [60, 70, 34], 20);
  for (let i = 1; i < 22; i++) { const t = i / 22.5, q = p(t), s = 1 - t * 0.78; for (const side of [-1, 1]) c.leaf(q[0], q[1], -Math.PI / 2 + side * (1.1 - t * 0.25) - 0.15, 64 * s, 11 * s, [30, 74, 28], [112, 164, 60], false, 0.85); }
  // cell (0,1): tall grass with seed heads
  for (let i = 0; i < 16; i++) { const ang = (i / 15 - 0.5) * 0.9 + (rnd() - 0.5) * 0.15, len = 170 + rnd() * 76, bend = (rnd() - 0.5) * 30; blade(128 + (rnd() - 0.5) * 20, 506, ang, len, 2.4, bend, [58, 78, 30], [188, 196, 110]); if (i % 3 === 0) { const tx = 128 + Math.sin(ang) * len + bend * 1.6, ty = 506 - Math.cos(ang) * len; c.capsule(tx, ty, tx + bend * 0.1, ty - 24, 2.6, 0.8, [190, 170, 100]); } }
  // cell (1,1): broad-leaf shrub cluster on short stems
  for (let i = 0; i < 15; i++) { const a = (i / 14 - 0.5) * 2.5 + (rnd() - 0.5) * 0.3, len = 60 + rnd() * 50, x1 = 384 + Math.sin(a) * len * 0.8, y1 = 500 - Math.cos(a) * len; c.capsule(384, 504, x1, y1, 1.8, 1.2, [70, 60, 34]); c.leaf(x1, y1, a - Math.PI / 2, 52 + rnd() * 24, 20 + rnd() * 8, [30, 70, 30], [116, 160, 66]); }
  c.bleed(); c.save('grass_fern_atlas.png');
}

// ---------- contact shadow / fake AO blobs ----------
function contactBlobs() {
  const N = 128, px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const d = Math.hypot((x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) * 2, a = Math.pow(1 - smooth(0.0, 1.0, d), 1.6); const i = (y * N + x) * 4; px[i] = 8; px[i + 1] = 6; px[i + 2] = 4; px[i + 3] = a * 255; }
  writePNG('contact_blob.png', N, N, 4, px);
  // elongated pillar-foot variant: square-ish falloff
  const q = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = Math.abs((x + 0.5) / N - 0.5) * 2, dy = Math.abs((y + 0.5) / N - 0.5) * 2, d = Math.pow(Math.pow(dx, 3) + Math.pow(dy, 3), 1 / 3), a = Math.pow(1 - smooth(0.15, 1.0, d), 1.4); const i = (y * N + x) * 4; q[i] = 8; q[i + 1] = 6; q[i + 2] = 4; q[i + 3] = a * 255; }
  writePNG('contact_blob_square.png', N, N, 4, q);
}

// ---------- distant skyline silhouettes (1024x256, wrap horizontally) ----------
function skyline(era, layer) {
  const W = 1024, H = 256, c = new Canvas(W, H), far = layer === 'far', hs = far ? 0.72 : 1;
  const base = far ? [88, 104, 116] : [46, 58, 68], dark = far ? [74, 90, 102] : [34, 44, 52];
  const seed = { edo: 400, meiji: 500, modern: 600, future: 700 }[era] + (far ? 1 : 0);
  const smoke = (x, y, n, rnd) => { for (let i = 0; i < n; i++) c.disc(x + i * 3 + (rnd() - 0.5) * 4, y - i * 9, 5 + i * 1.8, [190, 190, 192, 0.18]); };
  const tree = (x, y, r, col) => { for (let i = 0; i < 6; i++) c.disc(x + (i - 2.5) * r * 0.6, y - Math.sin(i * 1.3) * r * 0.3, r * (0.7 + ((i * 37) % 5) / 12), col); };
  const wire = (x0, y0, x1, y1, sag) => { let px = x0, py = y0; for (let i = 1; i <= 14; i++) { const t = i / 14, x = mix(x0, x1, t), y = mix(y0, y1, t) + Math.sin(t * Math.PI) * sag; c.capsule(px, py, x, y, 0.7, 0.7, dark); px = x; py = y; } };
  const draw = (off) => {
    const rnd = mulberry(seed), X = (x) => x + off;
    if (era === 'edo') {
      for (let x = 0; x < W;) { const w = 36 + rnd() * 34, h = (22 + rnd() * 22) * hs, by = H - h; c.rect(X(x), by, X(x + w), H, dark); c.poly([[X(x - 7), by + 2], [X(x + w * 0.5), by - 12 - rnd() * 6], [X(x + w + 7), by + 2]], base); if (rnd() < 0.12) smoke(X(x + w * 0.7), by - 8, 5, rnd); x += w + 2 + rnd() * 6; }
      for (let k = 0; k < 2; k++) { const px = 180 + k * 520, tw = 36; for (let t = 0; t < 5; t++) { const y = H - 30 - t * 24 * hs, w2 = tw - t * 5; c.rect(X(px - w2 / 2 + 3), y - 14, X(px + w2 / 2 - 3), y, dark); c.poly([[X(px - w2 / 2 - 9), y - 12], [X(px), y - 26], [X(px + w2 / 2 + 9), y - 12]], base); } c.capsule(X(px), H - 30 - 5 * 24 * hs, X(px), H - 30 - 5 * 24 * hs - 22, 1.2, 0.5, dark); }
      for (let i = 0; i < 26; i++) tree(X(rnd() * W), H - 6, 9 + rnd() * 8, [36, 58, 48]);
    } else if (era === 'meiji') {
      const poles = [];
      for (let x = 0; x < W;) { const w = 34 + rnd() * 52, h = (34 + rnd() * 54) * hs, by = H - h; c.rect(X(x), by, X(x + w), H, base); if (rnd() < 0.5) c.poly([[X(x - 3), by], [X(x + w / 2), by - 14], [X(x + w + 3), by]], dark); if (rnd() < 0.55) { const cx = X(x + w * (0.2 + rnd() * 0.6)), ch = 26 + rnd() * 26; c.rect(cx - 3.5, by - ch, cx + 3.5, by, dark); if (rnd() < 0.7) smoke(cx, by - ch - 2, 6, rnd); } x += w + 3 + rnd() * 8; }
      for (let x = 60; x < W; x += 170 + ((x * 7) % 40)) { const t = 96 * hs; c.rect(X(x) - 1.5, H - t, X(x) + 1.5, H, dark); c.rect(X(x) - 13, H - t + 4, X(x) + 13, H - t + 7, dark); poles.push(x); }
      for (let i = 0; i + 1 < poles.length; i++) for (const dy of [5, 12]) wire(X(poles[i]) - 11 + dy * 0.2, H - 96 * hs + dy, X(poles[i + 1]) - 11 + dy * 0.2, H - 96 * hs + dy, 9);
    } else if (era === 'modern') {
      for (let x = 0; x < W;) { const w = 22 + rnd() * 40, h = (50 + rnd() * 110) * hs, by = H - h; c.rect(X(x), by, X(x + w), H, base); if (rnd() < 0.3) c.rect(X(x + w * 0.45), by - 18, X(x + w * 0.45) + 2, by, dark); if (!far) for (let wy = by + 6; wy < H - 4; wy += 8) for (let wx = x + 4; wx < x + w - 4; wx += 7) if (hash(wx | 0, wy | 0, seed) < 0.28) c.rect(X(wx), wy, X(wx) + 3, wy + 4, [70, 88, 100]); x += w + 1 + rnd() * 4; }
      const tx = X(612); // Kyoto Tower style: slim white-ish tapering shaft on a building, observation deck
      c.rect(tx - 26, H - 34 * hs, tx + 26, H, dark); c.capsule(tx, H - 30 * hs, tx, H - 176 * hs, 7, 3.2, base); c.capsule(tx, H - 176 * hs, tx, H - 188 * hs, 11, 11, dark);
      c.poly([[tx - 15, H - 186 * hs], [tx + 15, H - 186 * hs], [tx + 9, H - 194 * hs], [tx - 9, H - 194 * hs]], dark); c.capsule(tx, H - 194 * hs, tx, H - 228 * hs, 1.6, 0.5, dark);
      const poles = []; for (let x = 40; x < W; x += 200) { const t = 118 * hs; c.rect(X(x) - 2, H - t, X(x) + 2, H, dark); c.rect(X(x) - 16, H - t + 6, X(x) + 16, H - t + 9, dark); poles.push(x); }
      for (let i = 0; i + 1 < poles.length; i++) for (const dy of [8, 14]) wire(X(poles[i]) - 14 + dy, H - 118 * hs + dy, X(poles[i + 1]) - 14 + dy, H - 118 * hs + dy, 12);
    } else { // future: ruined skyscrapers covered in vegetation
      for (let x = 0; x < W;) {
        const w = 30 + rnd() * 46, h = (80 + rnd() * 130) * hs, by = H - h, lean = (rnd() - 0.5) * 16, top = [];
        top.push([X(x), H], [X(x + lean), by + rnd() * 14]); const n = 4 + ((rnd() * 4) | 0); for (let i = 1; i <= n; i++) top.push([X(x + lean + (w * i) / n), by + rnd() * 34 * (i === n ? 1.4 : 1)]); top.push([X(x + w), H]);
        c.poly(top, base);
        const wins = far ? 0 : 1; if (wins) for (let wy = by + 18; wy < H - 6; wy += 9) for (let wx = x + 5; wx < x + w - 5; wx += 8) if (hash(wx | 0, wy | 0, seed) < 0.32) for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) c.erase(X(wx) + a, wy + b, 1);
        tree(X(x + lean + w * 0.5), by + 4, 9 + rnd() * 8, [34, 64, 40]); if (rnd() < 0.6) tree(X(x + lean + w * (0.2 + rnd() * 0.6)), by + 16 + rnd() * 20, 6 + rnd() * 5, [40, 74, 44]);
        for (let v = 0; v < 3; v++) { const vx = X(x + lean + rnd() * w), vy = by + 8, len = 24 + rnd() * 70; c.capsule(vx, vy, vx + (rnd() - 0.5) * 4, vy + len, 1.3, 0.6, [38, 72, 40]); if (len > 40) c.disc(vx, vy + len, 2.2, [44, 82, 46]); }
        x += w + rnd() * 10 - 2;
      }
      for (let i = 0; i < 30; i++) tree(X(rnd() * W), H - 5, 8 + rnd() * 10, [34, 62, 40]);
    }
  };
  draw(0); draw(-W); draw(W);
  c.save(`skyline_${era}_${layer}.png`);
}


// ---------- extra surface sets: flagstone path, polished granite, bark, faded cloth ----------
function stonePath(u, v) { // dressed flagstones of varied size laid in rows with mortar gaps and worn centres
  const rows = 6, row = Math.floor(v * rows), ly = (v * rows) % 1, off = hash(row, 0, 131) * 0.5;
  const cols = 3 + (row % 2), cu = (u * cols + off) , cell = Math.floor(cu), lx = cu - cell;
  const id = hash(((cell % cols) + cols) % cols, row, 133), n = fbm(u, v, 10, 10, 5, 135), g = fbm(u, v, 48, 48, 2, 137);
  const gap = 1 - smooth(0.0, 0.05, Math.min(lx, 1 - lx, ly * 0.6, (1 - ly) * 0.6)), wear = smooth(0.3, 0.8, fbm(u, v, 3, 3, 3, 139));
  let c = mixC([122, 122, 116], [170, 168, 160], id * 0.5 + n * 0.5); c = mixC(c, [150, 148, 140], wear * 0.3);
  c = c.map((k) => k + (g - 0.5) * 24); c = mixC(c, [44, 42, 36], gap * 0.92);
  return { c, h: (1 - gap) * (0.62 + id * 0.12 + n * 0.12) - wear * 0.04, r: 0.82 + n * 0.12 + gap * 0.1 };
}
function graniteFine(u, v) { // fine polished granite: very smooth, tiny speckles of black / pink / white mica
  const base = fbm(u, v, 3, 3, 3, 141), sp = hash((u * 1024) | 0, (v * 1024) | 0, 143), sp2 = hash((u * 512) | 0, (v * 512) | 0, 145);
  let c = mixC([150, 148, 146], [188, 186, 182], base); if (sp > 0.93) c = [34, 34, 36]; else if (sp2 > 0.94) c = [212, 176, 170]; else if (sp < 0.04) c = [232, 232, 228];
  return { c, h: base * 0.1 + 0.5, r: 0.16 + base * 0.1 + (sp > 0.93 ? 0.1 : 0) };
}
function bark(u, v) { // vertical fibrous cedar bark (ridges run along y)
  const warp = fbm(u, v, 4, 2, 3, 151), ridge = 0.5 + 0.5 * Math.sin((u * 18 + warp * 4) * Math.PI * 2), fib = vnoise(u * 80, v * 3, 80, 3, 153), crack = smooth(0.2, 0.05, ridge) * fbm(u, v, 12, 4, 3, 155);
  const c = mixC([58, 38, 26], [128, 82, 52], ridge * 0.6 + fib * 0.4).map((k, i) => k * (1 - crack * 0.6));
  return { c, h: ridge * 0.6 + fib * 0.3 - crack * 0.3, r: 0.9 + fib * 0.08 };
}
function clothFaded(u, v) { // the same weave sun-bleached and stained green-grey
  const b = clothRed(u, v), st = fbm(u, v, 5, 5, 4, 161), m = smooth(0.5, 0.75, st);
  const faded = mixC(b.c, [150, 120, 112], 0.55), c = mixC(faded, [86, 110, 70], m * 0.55);
  return { c, h: b.h, r: 0.95 };
}

// ---------- effect sprites and masks ----------
function splinterAtlas() { // 4x2 cells of wood splinters / chips / bark flakes (alpha cutouts)
  const N = 256, px = new Uint8Array(N * N * 4), rnd = mulberry(171), cell = N / 4;
  const put = (x, y, col, a) => { if (x < 0 || y < 0 || x >= N || y >= N) return; const i = (y * N + x) * 4; px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; px[i + 3] = Math.max(px[i + 3], a); };
  for (let k = 0; k < 8; k++) {
    const cx = (k % 4) * cell + cell / 2, cy = Math.floor(k / 4) * (N / 2) + N / 4, len = cell * (0.3 + rnd() * 0.18), wid = 3 + rnd() * 5, ang = rnd() * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let t = -len; t <= len; t += 0.5) {
      const taper = 1 - Math.abs(t) / len, w = wid * taper * (0.6 + 0.4 * Math.sin(t * 0.3 + k));
      for (let o = -w; o <= w; o += 0.5) { const x = Math.round(cx + t * ca - o * sa), y = Math.round(cy + t * sa + o * ca), sh = 0.7 + 0.3 * (1 - Math.abs(o) / (w + 0.01)); put(x, y, [Math.round(150 * sh), Math.round(112 * sh), Math.round(72 * sh)], 255); }
    }
  }
  writePNG('wood_splinters.png', N, N, 4, px);
}
function dustPuff() { // soft round puff with a billowy edge (white, alpha falloff)
  const N = 128, px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N, d = Math.hypot(u - 0.5, v - 0.5) * 2, n = fbm(u, v, 4, 4, 4, 181), a = smooth(1.0, 0.15, d + (n - 0.5) * 0.55);
    const i = (y * N + x) * 4; px[i] = 226; px[i + 1] = 218; px[i + 2] = 204; px[i + 3] = a * 255;
  }
  writePNG('dust_puff.png', N, N, 4, px);
}
function canopyDapple() { // tileable grey mask: bright light patches between dark leaf shadows (1 = lit)
  const N = 256, px = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N, a = fbm(u, v, 6, 6, 4, 191), b = fbm(u, v, 14, 14, 3, 193), [f1] = voronoi(u, v, 9, 195);
    const lit = smooth(0.46, 0.6, a * 0.7 + b * 0.3) * 0.6 + (1 - smooth(0.0, 0.32, f1)) * 0.4;
    px[y * N + x] = clamp(lit) * 255;
  }
  writePNG('canopy_dapple_mask.png', N, N, 1, px);
}
function cloudShadow() { // tileable, large soft cloud shapes (1 = open sky, 0 = cloud shadow)
  const N = 256, px = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N, c = fbm(u, v, 3, 3, 5, 201, 0.55);
    px[y * N + x] = clamp(1 - smooth(0.46, 0.68, c)) * 255;
  }
  writePNG('cloud_shadow_mask.png', N, N, 1, px);
}

// ---------- run ----------
console.log('Generating textures into', OUT);
makeSet('stone', stone, { normal: 3 });
makeSet('moss', moss, { normal: 4 });
makeSet('paint_peel', paintPeel, { normal: 2.5 });
makeSet('wood', wood, { normal: 2 });
makeSet('roof_tiles', roofTiles, { normal: 4 });
makeSet('cracked_ground', crackedGround, { normal: 4 });
makeSet('rust', rust, { normal: 3 });
makeSet('cloth_red', clothRed, { normal: 3, rough: false });
makeSet('stone_path', stonePath, { normal: 4 });
makeSet('granite_polished', graniteFine, { normal: 0.4 });
makeSet('bark', bark, { normal: 4 });
makeSet('cloth_faded', clothFaded, { normal: 3, rough: false });
splinterAtlas();
dustPuff();
canopyDapple();
cloudShadow();
vineLeafAtlas();
grassFernAtlas();
contactBlobs();
for (const era of ['edo', 'meiji', 'modern', 'future']) for (const layer of ['far', 'near']) skyline(era, layer);
console.log('Done.');
