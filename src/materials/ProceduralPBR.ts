import * as THREE from 'three';

/** Tier-3 procedural PBR generator: 1024x1024 tileable Albedo / Roughness / Sobel-Normal / AO. */
export type SurfaceKind = 'granite' | 'earth' | 'forest' | 'bark' | 'hiwada';
export const TEX_SIZE = 1024;

export class PBRSet {
  constructor(
    public map: THREE.Texture,
    public roughnessMap: THREE.Texture,
    public normalMap: THREE.Texture,
    public aoMap: THREE.Texture,
  ) {}
  dispose(): void {
    this.map.dispose();
    this.roughnessMap.dispose();
    this.normalMap.dispose();
    this.aoMap.dispose();
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise on a wrapped lattice (period = grid size). */
class TileNoise {
  private lat: Float32Array[] = [];
  private sizes: number[] = [];
  constructor(seed: number, maxLog2 = 8) {
    const r = mulberry32(seed);
    for (let k = 0; k <= maxLog2; k++) {
      const g = 1 << k;
      const a = new Float32Array(g * g);
      for (let i = 0; i < a.length; i++) a[i] = r();
      this.lat.push(a);
      this.sizes.push(g);
    }
  }
  /** u,v in [0,1) tile space; gx,gy lattice cells per tile (powers of two). */
  sample(u: number, v: number, kx: number, ky: number): number {
    const gx = 1 << kx, gy = 1 << ky;
    const k = Math.max(kx, ky);
    const a = this.lat[k], g = this.sizes[k];
    const x = u * gx, y = v * gy;
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const sx = g / gx, sy = g / gy; // map coarse cell to lattice of size g
    const x0 = ((xi % gx) * sx) % g, x1 = (((xi + 1) % gx) * sx) % g;
    const y0 = ((yi % gy) * sy) % g, y1 = (((yi + 1) % gy) * sy) % g;
    const a00 = a[y0 * g + x0], a10 = a[y0 * g + x1];
    const a01 = a[y1 * g + x0], a11 = a[y1 * g + x1];
    return (a00 + (a10 - a00) * fx) * (1 - fy) + (a01 + (a11 - a01) * fx) * fy;
  }
  fbm(u: number, v: number, baseLog2x: number, baseLog2y: number, octaves: number): number {
    let sum = 0, amp = 0.5, norm = 0;
    for (let o = 0; o < octaves; o++) {
      const kx = Math.min(8, baseLog2x + o), ky = Math.min(8, baseLog2y + o);
      sum += amp * this.sample(u, v, kx, ky);
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  }
}

interface Recipe {
  seed: number;
  fx: number; fy: number; oct: number; // base lattice log2 per axis + octaves
  detailW: number;                      // weight of high-frequency detail in height
  speckle: number;                      // granite-like mineral speckle strength
  pal: [number[], number[], number[]];  // low, high, tint (sRGB 0..255)
  rough: [number, number];
  normalStrength: number;
}

const RECIPES: Record<SurfaceKind, Recipe> = {
  granite: { seed: 11, fx: 2, fy: 2, oct: 6, detailW: 0.35, speckle: 0.5,
    pal: [[86, 80, 84], [158, 148, 152], [122, 124, 84]], rough: [0.72, 0.92], normalStrength: 2.4 },   // Materials_02_Stone: purple-grey, lichen-yellow tint
  earth: { seed: 23, fx: 2, fy: 2, oct: 7, detailW: 0.45, speckle: 0.15,
    pal: [[70, 52, 36], [128, 98, 66], [92, 78, 52]], rough: [0.88, 1.0], normalStrength: 2.8 },
  forest: { seed: 37, fx: 2, fy: 2, oct: 7, detailW: 0.3, speckle: 0.1,
    pal: [[62, 40, 26], [142, 92, 50], [98, 92, 40]], rough: [0.85, 1.0], normalStrength: 0.8 },   // leaf litter: warmer brown and rust, a little yellow-green
  hiwada: { seed: 53, fx: 1, fy: 5, oct: 6, detailW: 0.4, speckle: 0.05,
    pal: [[26, 20, 17], [84, 64, 48], [50, 46, 40]], rough: [0.85, 1.0], normalStrength: 2.0 },
  bark: { seed: 41, fx: 5, fy: 1, oct: 6, detailW: 0.3, speckle: 0.05,
    pal: [[34, 22, 16], [92, 62, 44], [60, 52, 40]], rough: [0.8, 0.98], normalStrength: 3.5 },
};

function boxBlurWrapped(src: Float32Array, n: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const w = 2 * r + 1;
  for (let y = 0; y < n; y++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[y * n + ((k + n) % n)];
    for (let x = 0; x < n; x++) {
      tmp[y * n + x] = s / w;
      s += src[y * n + ((x + r + 1) % n)] - src[y * n + ((x - r + n) % n)];
    }
  }
  for (let x = 0; x < n; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[((k + n) % n) * n + x];
    for (let y = 0; y < n; y++) {
      out[y * n + x] = s / w;
      s += tmp[((y + r + 1) % n) * n + x] - tmp[((y - r + n) % n) * n + x];
    }
  }
  return out;
}

const srgbToLin = (c: number) => Math.pow(c / 255, 2.2);
void srgbToLin;

function toTexture(data: Uint8Array, srgb: boolean, n: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 16;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export function generatePBRSet(kind: SurfaceKind, n: number = TEX_SIZE): PBRSet {
  const R = RECIPES[kind];
  const noise = new TileNoise(R.seed);
  const tint = new TileNoise(R.seed + 100);
  const spk = new TileNoise(R.seed + 200);
  const H = new Float32Array(n * n);
  const D = new Float32Array(n * n);
  const T = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      const low = noise.fbm(u, v, R.fx, R.fy, R.oct);
      let det = noise.fbm(u, v, 6, kind === 'bark' ? 4 : 6, 2);
      if (R.speckle > 0) det = det * (1 - R.speckle) + spk.sample(u, v, 8, 8) * R.speckle;
      const i = y * n + x;
      D[i] = det;
      H[i] = low * (1 - R.detailW) + det * R.detailW;
      T[i] = tint.fbm(u, v, 2, 2, 4);
    }
  }
  // Albedo + roughness
  const alb = new Uint8Array(n * n * 4);
  const rou = new Uint8Array(n * n * 4);
  const [c0, c1, c2] = R.pal;
  for (let i = 0; i < n * n; i++) {
    const h = Math.min(1, Math.max(0, (H[i] - 0.25) * 2));
    const tt = Math.min(1, Math.max(0, (T[i] - 0.45) * 3));
    const shade = 0.88 + 0.24 * D[i];
    for (let c = 0; c < 3; c++) {
      let v = c0[c] + (c1[c] - c0[c]) * h;
      v = v + (c2[c] - v) * tt * 0.45;
      alb[i * 4 + c] = Math.max(0, Math.min(255, v * shade));
    }
    alb[i * 4 + 3] = 255;
    const r = R.rough[0] + (R.rough[1] - R.rough[0]) * (1 - h * 0.6 - D[i] * 0.4 + 0.2);
    const rb = Math.max(0, Math.min(255, Math.min(R.rough[1], Math.max(R.rough[0], r)) * 255));
    rou[i * 4] = rou[i * 4 + 1] = rou[i * 4 + 2] = rb;
    rou[i * 4 + 3] = 255;
  }
  // Sobel-derived normal map (wrapped, OpenGL +Y)
  const nor = new Uint8Array(n * n * 4);
  const s = R.normalStrength * 4;
  const at = (x: number, y: number) => H[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      let nx = -dx * s, ny = -dy * s, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const i = (y * n + x) * 4;
      nor[i] = (nx * 0.5 + 0.5) * 255;
      nor[i + 1] = (ny * 0.5 + 0.5) * 255;
      nor[i + 2] = (nz * 0.5 + 0.5) * 255;
      nor[i + 3] = 255;
    }
  }
  // Cavity AO from blurred height difference
  const blur = boxBlurWrapped(H, n, 7);
  const ao = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const a = Math.max(0.35, Math.min(1, 1 - (blur[i] - H[i]) * 4.5));
    const b = a * 255;
    ao[i * 4] = ao[i * 4 + 1] = ao[i * 4 + 2] = b;
    ao[i * 4 + 3] = 255;
  }
  return new PBRSet(toTexture(alb, true, n), toTexture(rou, false, n), toTexture(nor, false, n), toTexture(ao, false, n));
}
