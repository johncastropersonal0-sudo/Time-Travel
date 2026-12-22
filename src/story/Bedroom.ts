import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Text } from '../packs/schema';
import * as Art from './HomeArt';
import { homeLight, homeMat, Mesher } from './HomeMat';

/**
 * The small warm Japanese bedroom of the ending: eight tatami mats, plaster walls with wooden trim, a sliding shoji door, papered cupboard doors,
 * a futon with its covers thrown back, a low table, a shelf with a photograph, a fox figurine and a lantern, a paper lamp, curtains and a window.
 * Everything that stands still is merged by material into a handful of meshes with baked corner darkening; the light is the shared cheap light of
 * HomeMat.ts, so there are no real lights. The room is 3.6 x 3.6 m, 2.5 m high; its origin is the middle of the floor and the window looks north (-z).
 * Only the door, the glass of the window and the lamp move. `dispose()` throws everything away.
 */
const S = 1.8, H = 2.5;                                                                  // half the room, its height
export const WIN = { x0: -0.6, x1: 1.0, y0: 0.8, y1: 2.1, z: -S };                   // the window opening in the north wall
export const SPOT = { bed: [-0.95, 0.14, 0.05], window: [0.2, 0, -0.95], table: [0.2, 0.32, 0.55], door: [2.1, 0, 1.05], lamp: [-1.62, 0.5, -0.72] } as const;

const wallAO = (x: number, y: number, z: number): number => (1 - 0.32 * Math.exp(-y / 0.22)) * (1 - 0.28 * Math.exp(-(H - y) / 0.3)) * (1 - 0.25 * Math.exp(-Math.max(Math.min(S - Math.abs(x), S - Math.abs(z)), 0) / 0.25));
const floorAO = (x: number, _y: number, z: number): number => 1 - 0.4 * Math.exp(-Math.max(Math.min(S - Math.abs(x), S - Math.abs(z)), 0) / 0.3);
const ceilAO = (x: number, _y: number, z: number): number => 0.84 - 0.3 * Math.exp(-Math.max(Math.min(S - Math.abs(x), S - Math.abs(z)), 0) / 0.3);

/** the glass of the window: clear until the guardian breathes on it, then misted over, with letters wiped into it. Repainted only when something changed. */
export class Mist {
  readonly mesh: THREE.Mesh;
  private c = document.createElement('canvas'); private g = this.c.getContext('2d')!; private tex = new THREE.CanvasTexture(this.c); private mat: THREE.MeshBasicMaterial;
  private key = ''; private blobs: number[] = [];
  constructor() {
    this.c.width = 768; this.c.height = 624; this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIN.x1 - WIN.x0, WIN.y1 - WIN.y0), this.mat);
    this.mesh.position.set((WIN.x0 + WIN.x1) / 2, (WIN.y0 + WIN.y1) / 2, WIN.z - 0.04); this.mesh.renderOrder = 9;     // after the guardian, so that it is seen through the mist
    let a = 7; for (let i = 0; i < 90; i++) { a = (a * 16807) % 2147483647; this.blobs.push(a / 2147483647); }
    this.paint(0, 0, 0, true, { en: '', ja: '' });
  }
  /** the whole glass fades out (1 as it was .. 0 gone) */
  fade(k: number): void { this.mat.opacity = k; this.mesh.visible = k > 0.01; }
  /** where on the glass (0..1 across, 0..1 up from the bottom) a point of the room is, for the breath */
  static uv(x: number, y: number): [number, number] { return [(x - WIN.x0) / (WIN.x1 - WIN.x0), (y - WIN.y0) / (WIN.y1 - WIN.y0)]; }
  /** `breath` 0..1 how far the mist has spread from (`cx`,`cy`); `p1`, `p2` how much of the English and of the Japanese line is written */
  set(breath: number, p1: number, p2: number, bi: boolean, text: Text, cx = 0.5, cy = 0.5): void {
    const k = `${(breath * 80) | 0}|${(p1 * 120) | 0}|${(p2 * 120) | 0}|${bi}|${text.en}|${cx.toFixed(2)}`;
    if (k === this.key) return; this.key = k; this.paint(breath, p1, p2, bi, text, cx, cy);
  }
  private paint(breath: number, p1: number, p2: number, bi: boolean, text: Text, cx = 0.5, cy = 0.5): void {
    const g = this.g, W = this.c.width, Hh = this.c.height; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, Hh);
    const sheen = g.createLinearGradient(0, 0, W, Hh); sheen.addColorStop(0.2, 'rgba(255,255,255,0)'); sheen.addColorStop(0.3, 'rgba(255,255,255,0.07)'); sheen.addColorStop(0.36, 'rgba(255,255,255,0)'); g.fillStyle = sheen; g.fillRect(0, 0, W, Hh);   // clear glass still shows a little light
    if (breath > 0) {
      const x = cx * W, y = (1 - cy) * Hh, R = breath * Math.hypot(W, Hh) * 0.62, f = g.createRadialGradient(x, y, R * 0.05, x, y, R);
      f.addColorStop(0, 'rgba(176,194,208,0.8)'); f.addColorStop(0.7, 'rgba(176,194,208,0.7)'); f.addColorStop(1, 'rgba(176,194,208,0)'); g.fillStyle = f; g.fillRect(0, 0, W, Hh);
      for (let i = 0; i < this.blobs.length; i += 3) {                                   // uneven, cloudy: a few blobs of thicker and thinner mist
        const bx = this.blobs[i] * W, by = this.blobs[i + 1] * Hh, r = 40 + this.blobs[i + 2] * 90; if (Math.hypot(bx - x, by - y) > R * 0.95) continue;
        const b = g.createRadialGradient(bx, by, 0, bx, by, r); b.addColorStop(0, `rgba(${this.blobs[i + 2] > 0.5 ? '210,222,232' : '120,140,158'},0.2)`); b.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = b; g.fillRect(bx - r, by - r, r * 2, r * 2);
      }
    }
    if (p1 <= 0 || !text.en) { this.tex.needsUpdate = true; return; }
    g.globalCompositeOperation = 'destination-out'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineCap = 'round'; g.fillStyle = g.strokeStyle = '#000';
    const line = (s: string, y0: number, font: string, size: number, p: number): void => {
      let px = size; g.font = `${font.replace('#', String(px))}`; while (g.measureText(s).width > W * 0.86 && px > 18) { px -= 2; g.font = font.replace('#', String(px)); }
      const w = g.measureText(s).width, left = W / 2 - w / 2; g.save(); g.beginPath(); g.rect(left - 24, y0 - px, (w + 48) * Math.min(1, p), px * 2); g.clip();      // wiped from the left to where the finger is
      g.lineWidth = Math.max(5, px * 0.12); g.shadowColor = '#000'; g.shadowBlur = 6; g.strokeText(s, W / 2, y0); g.fillText(s, W / 2, y0); g.restore();
    };
    line(text.en, Hh * 0.4, `italic 700 #px "Bradley Hand","Segoe Script","Snell Roundhand","Apple Chancery",cursive`, 62, p1);
    if (bi && p2 > 0) line(text.ja, Hh * 0.58, `700 #px "Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",sans-serif`, 50, p2);
    g.globalCompositeOperation = 'source-over'; this.tex.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); this.tex.dispose(); }
}

/** the heaped bedding: a soft heightfield with rounded edges, folds across it and a rolled lip where it was thrown back */
function duvet(): THREE.BufferGeometry {
  const nx = 20, nz = 30, w = 1.0, d = 1.4, p: number[] = [], u: number[] = [], idx: number[] = [], sm = (t: number): number => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = (i / nx - 0.5) * w, z = (j / nz - 0.5) * d, e = sm((w / 2 - Math.abs(x)) / 0.14) * sm((d / 2 - Math.abs(z)) / 0.16);
    const h = e * (0.1 + 0.025 * Math.sin(z * 9 + x * 4) + 0.015 * Math.sin(x * 17 - z * 5)) + 0.085 * Math.exp(-(((z + 0.46) / 0.1) ** 2)) * sm((w / 2 - Math.abs(x)) / 0.1) + 0.05 * sm((z - 0.1) * 3) * sm((w / 2 - Math.abs(x)) / 0.3);
    p.push(x, h, z); u.push(x / 0.6, z / 0.6);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 2, e = a + nx + 1; idx.push(a, e, c, a, c, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** a curtain: a flat panel gathered into folds */
function curtain(w: number, h: number): THREE.BufferGeometry {
  const nx = 24, nz = 12, p: number[] = [], u: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = (i / nx - 0.5) * w, y = (j / nz) * h; p.push(x, y, 0.045 * Math.sin(i * 1.3) * (0.6 + 0.4 * (1 - j / nz)) * (1 + 0.15 * Math.sin(j))); u.push(i / nx * w / 0.5, j / nz * h / 0.5); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 2, e = a + nx + 1; idx.push(a, b, c, a, c, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export class Bedroom {
  readonly group = new THREE.Group();
  readonly mist = new Mist();
  private door = new THREE.Group(); private owned: THREE.Material[] = []; private textures: THREE.Texture[] = [];
  private flick = 0; private lamp = 1; private lampK = 1; private paperMat: THREE.MeshBasicMaterial | null = null;

  constructor(opts: { open?: boolean; short?: boolean } = {}) {   // `short`: no passage beyond the east wall (the tree house's nook is there)   // `open`: the house in the world, whose passage leads outside
    const tx = <T extends THREE.Texture>(t: T): T => { this.textures.push(t); return t; }, mat = (m: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial => { this.owned.push(m); return m; };
    const vc = { vertexColors: true }, woodT = tx(Art.wood(30, 44, 13)), woodDark = tx(Art.wood(22, 27, 31)), shojiT = tx(Art.shoji());
    const M = {
      floor: mat(homeMat(tx(Art.tatami()), vc)), plaster: mat(homeMat(tx(Art.plaster()), vc)), wood: mat(homeMat(woodT, vc)), woodD: mat(homeMat(woodDark, vc)), ceil: mat(homeMat(woodT, { ...vc, tint: 0xf4e4c8 })),
      shoji: mat(homeMat(shojiT, vc)), fusuma: mat(homeMat(tx(Art.fusuma()), vc)), futon: mat(homeMat(tx(Art.futon()), { ...vc, wrap: 0.7 })), cotton: mat(homeMat(tx(Art.cotton()), { ...vc, wrap: 0.7 })),
      linen: mat(homeMat(tx(Art.linen()), { ...vc, side: THREE.DoubleSide, wrap: 0.8 })), white: mat(homeMat(null, { ...vc, tint: 0xece8de })), red: mat(homeMat(null, { ...vc, tint: 0xb8392b })), dark: mat(homeMat(null, { ...vc, tint: 0x2a2420 })),
      green: mat(homeMat(null, { ...vc, tint: 0x4f7a45, wrap: 0.6 })), glow: mat(homeMat(null, { ...vc, tint: 0xffd890, emit: 1.3 })), paper: mat(homeMat(tx(Art.lampGlow()), { ...vc, emit: 1.1 })),
      photo: mat(homeMat(tx(Art.photo()), { ...vc, emit: 0.15 })),
    };
    this.paperMat = M.paper;
    const R = new Mesher();
    // floor and ceiling, then the walls (each one faces into the room)
    R.quad('floor', [-S, 0, S], [2 * S, 0, 0], [0, 0, -2 * S], 18, 18, 3.6, floorAO).quad('ceil', [-S, H, -S], [2 * S, 0, 0], [0, 0, 2 * S], 9, 9, 0.9, ceilAO);
    const wall = (o: [number, number, number], u: [number, number, number], v: [number, number, number], su = 8, sv = 6): void => { R.quad('plaster', o, u, v, su, sv, 1.2, wallAO); };
    wall([-S, 0, -S], [WIN.x0 + S, 0, 0], [0, H, 0], 3);                                                                                // north: left of the window, right of it, below and above it
    wall([WIN.x1, 0, -S], [S - WIN.x1, 0, 0], [0, H, 0], 4); wall([WIN.x0, 0, -S], [WIN.x1 - WIN.x0, 0, 0], [0, WIN.y0, 0], 8, 3); wall([WIN.x0, WIN.y1, -S], [WIN.x1 - WIN.x0, 0, 0], [0, H - WIN.y1, 0], 8, 2);
    R.quad('plaster', [WIN.x0, WIN.y0, -S], [0, 0, -0.12], [0, WIN.y1 - WIN.y0, 0], 1, 4, 1).quad('plaster', [WIN.x1, WIN.y0, -S - 0.12], [0, 0, 0.12], [0, WIN.y1 - WIN.y0, 0], 1, 4, 1).quad('plaster', [WIN.x0, WIN.y1, -S - 0.12], [WIN.x1 - WIN.x0, 0, 0], [0, 0, 0.12], 4, 1, 1);
    R.box('wood', 0.2, WIN.y0 - 0.02, -S + 0.09, WIN.x1 - WIN.x0 + 0.24, 0.05, 0.26, 0.5);                                              // the sill, wider than the opening
    for (const [x, w] of [[WIN.x0 - 0.03, 0.06], [WIN.x1 + 0.03, 0.06]] as const) R.box('wood', x, (WIN.y0 + WIN.y1) / 2, -S + 0.03, w, WIN.y1 - WIN.y0 + 0.08, 0.07, 0.4);   // frame
    R.box('wood', 0.2, WIN.y1 + 0.03, -S + 0.03, WIN.x1 - WIN.x0 + 0.12, 0.06, 0.07, 0.4); R.box('wood', 0.2, 1.0, -S - 0.02, WIN.x1 - WIN.x0, 0.045, 0.05, 0.4);   // head and the rail of the lower sash
    wall([S, 0, S], [-2 * S, 0, 0], [0, H, 0]); wall([-S, 0, S], [0, 0, -2 * S], [0, H, 0]);                                           // south, west
    wall([S, 0, -S], [0, 0, S - 0.3], [0, H, 0], 5); wall([S, 0, 1.5], [0, 0, S - 1.5], [0, H, 0], 2); wall([S, 2.0, -0.3], [0, 0, 1.8], [0, H - 2.0, 0], 6, 2);   // east, round the door
    // the door: the fixed shoji panel (z -0.3..0.6), the one that slides (0.6..1.5, made below), and the dark passage behind it with a lit window at its end
    R.quad('shoji', [S - 0.02, 0.02, -0.3], [0, 0, 0.9], [0, 1.98, 0], 1, 1, [0.9, 1.98], (_x, y) => 0.92 - 0.1 * Math.exp(-y / 0.2));
    const dim = (): number => opts.open ? 0.84 : 0.5;
    if (!opts.short) {
    R.quad('woodD', [S, 0, 1.5], [1.4, 0, 0], [0, 0, -0.9], 4, 3, 0.5, dim).quad('plaster', [S, 0, 0.6], [1.4, 0, 0], [0, 2.0, 0], 4, 6, 1.2, dim)
      .quad('plaster', [S + 1.4, 0, 1.5], [-1.4, 0, 0], [0, 2.0, 0], 4, 6, 1.2, dim).quad('plaster', [S, 2.0, 0.6], [1.4, 0, 0], [0, 0, 0.9], 3, 3, 1.2, dim);
    if (!opts.open) R.quad('plaster', [S + 1.4, 0, 0.6], [0, 0, 0.9], [0, 2.0, 0], 3, 6, 1.2, dim).quad('glow', [S + 1.39, 0.6, 0.75], [0, 0, 0.6], [0, 1.2, 0]);   // in the world the passage is the way in: no end wall
    }
    R.box('wood', S - 0.02, 2.04, 0.6, 0.06, 0.1, 1.9, 0.5); R.box('wood', S - 0.03, 0.04, 0.6, 0.07, 0.07, 1.9, 0.5);                    // the lintel and the sill rail
    // cupboard doors in the south wall
    for (let i = 0; i < 2; i++) R.quad('fusuma', [0.6 + i * 1.0, 0.06, S - 0.03 - i * 0.012], [-1.0, 0, 0], [0, 1.9, 0], 1, 1, [1.0, 1.9], (_x, y) => 0.95 - 0.12 * Math.exp(-y / 0.25));
    for (const x of [-0.4, 0.6, 1.6]) R.box('woodD', x, 1.0, S - 0.04, 0.05, 2.0, 0.06, 0.5); R.box('woodD', 0.6, 1.98, S - 0.04, 2.05, 0.06, 0.06, 0.5); R.box('woodD', 0.6, 0.04, S - 0.04, 2.05, 0.06, 0.06, 0.5);
    // trim: the beam along the top of the walls, the skirting, two ceiling beams
    R.box('woodD', 0, 2.38, -S + 0.02, 2 * S, 0.1, 0.04, 0.5).box('woodD', 0, 2.38, S - 0.02, 2 * S, 0.1, 0.04, 0.5).box('woodD', -S + 0.02, 2.38, 0, 0.04, 0.1, 2 * S, 0.5);
    for (const z of [-0.7, 0.9]) R.box('woodD', 0, H - 0.07, z, 2 * S, 0.14, 0.12, 0.6);
    R.box('wood', 0.2, 0.05, -S + 0.015, 2.4, 0.1, 0.03, 0.5).box('wood', -S + 0.015, 0.05, 0.1, 0.03, 0.1, 3.4, 0.5);
    // the futon: mattress, pillow, the bedding thrown back
    R.geo('cotton', new RoundedBoxGeometry(1.0, 0.13, 2.0, 3, 0.05), [-0.95, 0.065, 0.5]).geo('cotton', new RoundedBoxGeometry(0.46, 0.1, 0.3, 3, 0.04), [-0.95, 0.18, -0.36], [1, 1, 1], 1, 0.06);
    R.geo('futon', duvet(), [-0.95, 0.13, 0.98]);
    // the low table, a tea cup and a pot
    R.box('wood', 0.2, 0.3, 0.55, 1.0, 0.04, 0.6, 0.5).box('woodD', 0.2, 0.15, 0.55, 0.9, 0.04, 0.5, 0.5, 0.8); for (const x of [-0.25, 0.65]) for (const z of [0.3, 0.8]) R.box('woodD', x, 0.15, z, 0.05, 0.3, 0.05, 0.4);
    R.geo('white', new THREE.CylinderGeometry(0.034, 0.025, 0.05, 14), [0.5, 0.345, 0.4]).geo('dark', new THREE.SphereGeometry(0.06, 14, 10), [0.35, 0.37, 0.7], [1, 0.8, 1]).geo('dark', new THREE.CylinderGeometry(0.008, 0.014, 0.07, 8), [0.41, 0.38, 0.7], [1, 1, 1], 1, 0);
    // the shelf with the photograph, the fox, the lantern and books
    const sx = -1.37, sz = -S + 0.16; for (const k of [-1, 1]) R.box('woodD', sx + k * 0.36, 0.45, sz, 0.03, 0.9, 0.3, 0.5); for (const y of [0.02, 0.3, 0.6, 0.9]) R.box('wood', sx, y, sz, 0.75, 0.025, 0.3, 0.5); R.box('woodD', sx, 0.45, -S + 0.025, 0.7, 0.9, 0.02, 0.5);
    R.box('wood', sx - 0.2, 0.63 + 0.075, sz + 0.06, 0.2, 0.15, 0.012, 0.3).quad('photo', [sx - 0.29, 0.628, sz + 0.0679], [0.18, 0, 0], [0, 0.13, 0.0], 1, 1, [0.18, 0.13]);
    R.geo('white', new THREE.SphereGeometry(0.034, 12, 10), [sx + 0.07, 0.66, sz], [1, 1.1, 1.3]).geo('white', new THREE.SphereGeometry(0.024, 12, 10), [sx + 0.07, 0.715, sz + 0.03]).geo('white', new THREE.ConeGeometry(0.011, 0.035, 8), [sx + 0.056, 0.745, sz + 0.03]).geo('white', new THREE.ConeGeometry(0.011, 0.035, 8), [sx + 0.084, 0.745, sz + 0.03])
      .geo('white', new THREE.SphereGeometry(0.03, 10, 8), [sx + 0.07, 0.655, sz - 0.05], [0.7, 0.8, 1.7]).geo('red', new THREE.TorusGeometry(0.02, 0.006, 6, 12), [sx + 0.07, 0.69, sz + 0.02], [1, 1, 1], 1, 0);
    R.box('woodD', sx - 0.2, 0.935, sz, 0.1, 0.045, 0.1, 0.3).box('glow', sx - 0.2, 0.99, sz, 0.07, 0.07, 0.07, 0.3).geo('woodD', new THREE.ConeGeometry(0.07, 0.05, 4), [sx - 0.2, 1.05, sz], [1, 1, 1], 1, Math.PI / 4);
    R.box('red', sx + 0.24, 0.64, sz, 0.14, 0.03, 0.1, 0.3).box('green', sx + 0.24, 0.665, sz, 0.12, 0.025, 0.09, 0.3).box('white', sx + 0.24, 0.69, sz, 0.1, 0.025, 0.09, 0.3);
    R.box('cotton', sx - 0.1, 0.347, sz, 0.4, 0.06, 0.24, 0.3).box('futon', sx - 0.1, 0.405, sz, 0.36, 0.05, 0.22, 0.3);
    // a hanging scroll on the west wall, over the futon: ink bamboo on paper between two wooden rods
    R.quad('fusuma', [-S + 0.02, 1.0, 0.52], [0, 0, -0.42], [0, 1.1, 0], 1, 1, [0.42, 1.1], () => 0.95).box('woodD', -S + 0.03, 2.11, 0.31, 0.03, 0.03, 0.5, 0.3).box('woodD', -S + 0.03, 0.99, 0.31, 0.04, 0.04, 0.5, 0.3);
    // the paper lamp (andon): a wooden foot and frame round a glowing paper box
    const [lx, , lz] = SPOT.lamp; R.box('woodD', lx, 0.02, lz, 0.26, 0.04, 0.26, 0.4); for (const a of [-1, 1]) for (const b of [-1, 1]) R.box('woodD', lx + a * 0.115, 0.27, lz + b * 0.115, 0.025, 0.5, 0.025, 0.4); R.box('woodD', lx, 0.54, lz, 0.28, 0.035, 0.28, 0.4);
    R.box('paper', lx, 0.285, lz, 0.22, 0.46, 0.22, [0.22, 0.46]);
    const curt = (x: number, w: number): void => { R.geo('linen', curtain(w, 1.75), [x, 0.52, WIN.z + 0.12]); R.box('woodD', x, 2.28, WIN.z + 0.11, w + 0.06, 0.03, 0.03, 0.3); };
    curt(-0.78, 0.36); curt(1.2, 0.36);
    this.group.add(R.build(M));
    // the sun on the floor and the futon, a soft light patch (additive)
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: tx(Art.sunPatch()), color: 0xffe2a8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    patch.rotation.set(-Math.PI / 2, 0, 0.18); patch.position.set(0.1, 0.006, -0.15); this.owned.push(patch.material as THREE.Material); this.group.add(patch); 
    // the door that slides: a second panel on its own, with its rails
    const d = new Mesher(); d.quad('shoji', [-0.045, -0.99, -0.45], [0, 0, 0.9], [0, 1.98, 0], 1, 1, [0.9, 1.98]).quad('shoji', [0.005, -0.99, 0.45], [0, 0, -0.9], [0, 1.98, 0], 1, 1, [0.9, 1.98]).box('wood', -0.02, 0.96, 0, 0.05, 0.06, 0.9, 0.4).box('wood', -0.02, -0.96, 0, 0.05, 0.06, 0.9, 0.4);
    this.door.add(...d.build(M).children); this.group.add(this.door); this.setDoor(opts.open ? 1 : 0);
    this.group.add(this.mist.mesh);
    homeLight.uLamp.value.set(0, 0, 0);
  }
  /** 0 shut .. 1 open: the panel slides along the other one */
  setDoor(k: number): void { this.door.position.set(S - 0.03 - 0.07 * k, 1.0, 1.05 - 0.9 * k); }

  /** puts the room into the world: its middle of the floor at (x, y, z); the lamp and the window light follow */
  place(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z); this.group.updateMatrixWorld(true);
    homeLight.uLamp.value.set(x + SPOT.lamp[0] + 0.1, y + 0.4, z + SPOT.lamp[2] + 0.1); homeLight.uWinPos.value.set(x + 0.2, y + 1.45, z - S);
  }
  /** the lamp's glow breathes a little */
  /** the paper lamp on or off (its glow and its light ease to it) */
  setLamp(on: boolean): void { this.lamp = on ? 1 : 0; }
  lampOn(): boolean { return this.lamp > 0.5; }
  update(t: number): void {
    this.lampK += (this.lamp - this.lampK) * 0.12; this.paperMat?.color.setScalar(0.2 + 0.8 * this.lampK);
    this.flick = (1 + 0.035 * Math.sin(t * 5.1) + 0.02 * Math.sin(t * 13.7)) * this.lampK; homeLight.uLampCol.value.setRGB(1.0 * this.flick, 0.62 * this.flick, 0.3 * this.flick);
  }
  dispose(): void {
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    this.mist.dispose(); for (const m of this.owned) m.dispose(); for (const t of this.textures) t.dispose(); this.group.removeFromParent();
  }
}
