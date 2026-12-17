import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { patchEraOnly } from '../materials/Weathering';

/** the surfaces of the countryside, one layer each of a single texture array, so a whole village is one draw call */
export const L = { thatch: 0, wood: 1, plaster: 2, tile: 3, stone: 4, shoji: 5, brick: 6, metal: 7, glass: 8, lattice: 9, rows: 10, crop: 11, leaf: 12, clap: 13, paddy: 14, earth: 15 } as const;
export type Layer = (typeof L)[keyof typeof L];
/** metres covered by one repeat (shoji, glass: one panel, laid out by the caller) */
export const REPEAT = [2, 1.6, 4, 2.2, 2.4, 1, 1.5, 1.6, 1, 1.2, 2.4, 2.4, 2, 1.6, 3, 2.6];
/** the tint in the geometry is stored divided by this, so a surface can also be brightened */
export const TINT_MAX = 2.5;
const ROUGH = [1, 0.92, 0.95, 0.5, 0.95, 0.85, 0.95, 0.42, 0.12, 0.85, 1, 1, 0.9, 0.8, 0.07, 1], BUMP = [0.03, 0.012, 0.004, 0.03, 0.035, 0.006, 0.008, 0.014, 0.004, 0.02, 0.05, 0.05, 0.05, 0.014, 0.004, 0.02];
/** mean colour of each layer, for the far valley, which is drawn without textures */
export const MEAN: [number, number, number][] = [[0.68, 0.66, 0.6], [0.66, 0.64, 0.6], [0.86, 0.86, 0.85], [0.62, 0.63, 0.65], [0.6, 0.6, 0.58], [0.78, 0.74, 0.62], [0.5, 0.26, 0.19], [0.74, 0.75, 0.76], [0.28, 0.34, 0.4], [0.3, 0.24, 0.18], [0.5, 0.42, 0.32], [0.4, 0.5, 0.2], [0.6, 0.66, 0.5], [0.8, 0.8, 0.8], [0.3, 0.36, 0.34], [0.66, 0.62, 0.56]];
/** 0 by day .. 1 after dark: the windows light up (set by main.ts) */
export const hutNight = { value: 0 };

const S = 512;
type Draw = (c: CanvasRenderingContext2D, r: () => number) => void;
const grey = (v: number, a = 1): string => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
const fill = (c: CanvasRenderingContext2D, s: string): void => { c.fillStyle = s; c.fillRect(0, 0, S, S); };
/** a shape drawn at (x, y) and again on the other side where it crosses the edge, so the surface repeats without a seam */
const wrap = (x: number, y: number, m: number, f: (x: number, y: number) => void): void => { for (const dx of new Set([0, x < m ? S : x > S - m ? -S : 0])) for (const dy of new Set([0, y < m ? S : y > S - m ? -S : 0])) f(x + dx, y + dy); };
const blots = (c: CanvasRenderingContext2D, r: () => number, n: number, size: number, dark: number, light: number, a: number): void => { for (let i = 0; i < n; i++) wrap(r() * S, r() * S, size * 2, (x, y) => { const q = size * (0.5 + r()), g = c.createRadialGradient(x, y, 0, x, y, q), v = r() < 0.5 ? dark : light; g.addColorStop(0, grey(v, a)); g.addColorStop(1, grey(v, 0)); c.fillStyle = g; c.fillRect(x - q, y - q, 2 * q, 2 * q); }); };
const planks = (c: CanvasRenderingContext2D, r: () => number, n: number, level: boolean): void => {
  const w = S / n;
  for (let i = 0; i < n; i++) {
    const v = 160 + r() * 55; c.save(); if (level) { c.translate(0, S); c.rotate(-Math.PI / 2); }
    c.fillStyle = `rgb(${v | 0},${(v * 0.97) | 0},${(v * 0.92) | 0})`; c.fillRect(i * w, 0, w, S);
    for (let k = 0; k < 26; k++) { const x = i * w + 3 + r() * (w - 6), y = r() * S; c.strokeStyle = grey(r() < 0.6 ? 90 : 225, 0.12 + r() * 0.2); c.lineWidth = 0.7 + r() * 1.5; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + r() * 5 - 2, y + 60, x + r() * 5 - 2, y + 120, x + r() * 4 - 2, y + 130 + r() * 150); c.stroke(); }
    const e = c.createLinearGradient(i * w, 0, (i + 1) * w, 0); e.addColorStop(0, 'rgba(20,16,12,.75)'); e.addColorStop(0.07, 'rgba(255,255,255,.12)'); e.addColorStop(0.9, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(20,16,12,.6)'); c.fillStyle = e; c.fillRect(i * w, 0, w, S); c.restore();
  }
};
const DRAW: Draw[] = [
  // thatch: thousands of stalks running down the roof, in rough courses
  (c, r) => { fill(c, '#a59f92'); for (let i = 0; i < 7200; i++) { const x = r() * S, y = r() * S, v = 80 + r() * 160, l = 24 + r() * 62; c.strokeStyle = `rgba(${v | 0},${(v * 0.96) | 0},${(v * 0.86) | 0},${0.35 + r() * 0.4})`; c.lineWidth = 0.8 + r() * 1.5; for (const dy of [0, -S]) { c.beginPath(); c.moveTo(x, y + dy); c.lineTo(x + (r() - 0.5) * 9, y + dy + l); c.stroke(); } } for (let k = 0; k < 4; k++) { const g = c.createLinearGradient(0, k * 128, 0, k * 128 + 26); g.addColorStop(0, 'rgba(30,26,20,.42)'); g.addColorStop(1, 'rgba(30,26,20,0)'); c.fillStyle = g; c.fillRect(0, k * 128, S, 26); } },
  (c, r) => planks(c, r, 7, false),
  (c, r) => { fill(c, '#dddcd8'); blots(c, r, 90, 60, 170, 250, 0.1); blots(c, r, 400, 5, 120, 255, 0.12); for (let i = 0; i < 26; i++) { const x = r() * S, g = c.createLinearGradient(0, 0, 0, S); g.addColorStop(0, 'rgba(110,104,92,.0)'); g.addColorStop(0.5, 'rgba(110,104,92,.10)'); g.addColorStop(1, 'rgba(110,104,92,0)'); c.fillStyle = g; c.fillRect(x, 0, 3 + r() * 12, S); } },
  // kawara: round ridges with flat pans between them, in overlapping rows
  (c, r) => { fill(c, '#8d9096'); const n = 8, q = S / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = 130 + r() * 46, x = i * q, y = j * q; c.fillStyle = `rgb(${v | 0},${(v * 1.01) | 0},${(v * 1.05) | 0})`; c.fillRect(x, y, q, q); let g = c.createLinearGradient(x, 0, x + q, 0); g.addColorStop(0, 'rgba(12,13,16,.75)'); g.addColorStop(0.1, 'rgba(0,0,0,.25)'); g.addColorStop(0.24, 'rgba(255,255,255,.4)'); g.addColorStop(0.42, 'rgba(0,0,0,.3)'); g.addColorStop(0.7, 'rgba(0,0,0,.12)'); g.addColorStop(1, 'rgba(12,13,16,.45)'); c.fillStyle = g; c.fillRect(x, y, q, q); g = c.createLinearGradient(0, y, 0, y + q); g.addColorStop(0, 'rgba(10,10,14,.7)'); g.addColorStop(0.2, 'rgba(0,0,0,0)'); g.addColorStop(0.9, 'rgba(255,255,255,.16)'); c.fillStyle = g; c.fillRect(x, y, q, q); } },
  // dry stone: rounded blocks pushed against each other
  (c, r) => { fill(c, '#565249'); const n = 6, q = S / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) wrap((i + (j % 2) * 0.5 + 0.5 + (r() - 0.5) * 0.2) * q % S, (j + 0.5 + (r() - 0.5) * 0.16) * q, q, ((k, t, u, v) => (x: number, y: number) => { const a = q * (0.5 + 0.08 * k), b = q * (0.42 + 0.08 * t); c.beginPath(); for (let s = 0; s < 9; s++) { const h = (s / 9) * 6.283, e = 0.9 + 0.1 * Math.sin(s * 5 + k * 20), px = x + Math.sign(Math.cos(h)) * Math.pow(Math.abs(Math.cos(h)), 0.55) * a * e, py = y + Math.sign(Math.sin(h)) * Math.pow(Math.abs(Math.sin(h)), 0.55) * b * e; if (s) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath(); const g = c.createLinearGradient(x, y - b, x, y + b), m = 142 + u * 78; g.addColorStop(0, `rgb(${(m + 34) | 0},${(m + 32) | 0},${(m + 24 + v * 8) | 0})`); g.addColorStop(1, `rgb(${(m - 24) | 0},${(m - 26) | 0},${(m - 30) | 0})`); c.fillStyle = g; c.fill(); })(r(), r(), r(), r())); blots(c, r, 500, 7, 40, 240, 0.12); },
  // one shōji panel: paper behind a wooden grid, a board at the foot
  (c) => { fill(c, '#efe6cf'); c.fillStyle = '#5c432c'; for (const x of [0, S - 26]) c.fillRect(x, 0, 26, S); for (const y of [0, S - 26]) c.fillRect(0, y, S, 26); c.fillRect(0, 380, S, 18); c.fillStyle = '#8a6a48'; c.fillRect(26, 398, S - 52, S - 424); c.fillStyle = '#6b5038'; for (const x of [140, 254, 368]) c.fillRect(x, 26, 8, 354); for (let y = 90; y < 370; y += 72) c.fillRect(26, y, S - 52, 8); },
  (c, r) => { fill(c, '#b7aa9c'); const h = S / 20, w = S / 7; for (let j = 0; j < 20; j++) for (let i = -1; i < 7; i++) { const x = (i + (j % 2) * 0.5) * w, k = 0.75 + (((i + 7) % 7) * 37 + j * 91) % 17 / 34; c.fillStyle = `rgb(${(158 * k) | 0},${(76 * k) | 0},${(54 * k) | 0})`; for (const d of [0, S]) c.fillRect(x + d + 2, j * h + 2, w - 4, h - 4); } blots(c, r, 60, 40, 40, 200, 0.1); },
  (c, r) => { fill(c, '#c4c6c8'); blots(c, r, 70, 50, 130, 250, 0.1); for (let i = 0; i < 8; i++) { const x = i * 64; c.fillStyle = 'rgba(255,255,255,.65)'; c.fillRect(x, 0, 5, S); c.fillStyle = 'rgba(20,22,26,.55)'; c.fillRect(x + 5, 0, 7, S); } },
  // a window: frame, two panes, sky above and a curtain behind
  (c) => { const g = c.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#7f97ab'); g.addColorStop(0.45, '#3d4d5b'); g.addColorStop(1, '#232b33'); c.fillStyle = g; c.fillRect(0, 0, S, S); c.fillStyle = 'rgba(224,216,198,.35)'; c.fillRect(40, 40, 110, 440); c.fillStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.moveTo(300, 30); c.lineTo(400, 30); c.lineTo(220, 480); c.lineTo(120, 480); c.fill(); c.fillStyle = '#d9d9d6'; for (const x of [0, S / 2 - 13, S - 26]) c.fillRect(x, 0, 26, S); for (const y of [0, S - 30]) c.fillRect(0, y, S, 30); },
  (c) => { fill(c, '#1d1510'); for (let i = 0; i < 12; i++) { const x = i * (S / 12); const g = c.createLinearGradient(x, 0, x + 24, 0); g.addColorStop(0, '#59422e'); g.addColorStop(0.5, '#8d6d4d'); g.addColorStop(1, '#4a3626'); c.fillStyle = g; c.fillRect(x, 0, 24, S); } c.fillStyle = '#6b5038'; for (const y of [0, 170, 340]) c.fillRect(0, y, S, 20); },
  (c, r) => { fill(c, '#8a7457'); for (let i = 0; i < 4; i++) { const g = c.createLinearGradient(i * 128, 0, i * 128 + 128, 0); g.addColorStop(0, 'rgba(40,28,16,.7)'); g.addColorStop(0.5, 'rgba(255,236,200,.22)'); g.addColorStop(1, 'rgba(40,28,16,.7)'); c.fillStyle = g; c.fillRect(i * 128, 0, 128, S); } blots(c, r, 900, 7, 30, 230, 0.2); },
  (c, r) => { fill(c, '#4a4a2a'); for (let i = 0; i < 5200; i++) { const x = (Math.floor(r() * 8) + 0.5) * 64 + (r() - 0.5) * 34, y = r() * S, v = 0.6 + r() * 0.8; c.strokeStyle = `rgb(${(118 * v) | 0},${(142 * v) | 0},${(56 * v) | 0})`; c.lineWidth = 1.4 + r() * 1.6; for (const dy of [0, S]) { c.beginPath(); c.moveTo(x, y + dy); c.lineTo(x + (r() - 0.5) * 26, y + dy - 14 - r() * 22); c.stroke(); } } },
  (c, r) => { fill(c, '#3e4434'); for (let i = 0; i < 4600; i++) { const v = 0.35 + (i / 4600) * 0.75 + r() * 0.2; wrap(r() * S, r() * S, 16, ((a, l) => (x: number, y: number) => { c.fillStyle = `rgb(${(172 * v) | 0},${(186 * v) | 0},${(146 * v) | 0})`; c.beginPath(); c.ellipse(x, y, l, l * 0.5, a, 0, 6.283); c.fill(); })(r() * 3.14, 5 + r() * 5)); } },
  (c, r) => planks(c, r, 8, true),
  // a flooded paddy: dark water with rows of young rice
  (c, r) => { fill(c, '#39443f'); blots(c, r, 40, 80, 30, 120, 0.12); for (let j = 0; j < 8; j++) for (let i = 0; i < 12; i++) { const x = (i + 0.5) * S / 12 + (r() - 0.5) * 9, y = (j + 0.5) * 64; for (let k = 0; k < 11; k++) { const v = 0.75 + r() * 0.55; c.strokeStyle = `rgb(${(124 * v) | 0},${(156 * v) | 0},${(66 * v) | 0})`; c.lineWidth = 1.6 + r() * 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 26, y + (r() - 0.5) * 30); c.stroke(); } } },
  // trodden earth with grit in it
  (c, r) => { fill(c, '#b3aa9c'); blots(c, r, 60, 70, 90, 235, 0.13); blots(c, r, 1500, 5, 60, 245, 0.28); for (let i = 0; i < 900; i++) { const v = 120 + r() * 120; wrap(r() * S, r() * S, 6, ((q) => (x: number, y: number) => { c.fillStyle = grey(v * 0.55, 0.5); c.beginPath(); c.arc(x + 1, y + 1.4, q, 0, 6.283); c.fill(); c.fillStyle = grey(v, 0.85); c.beginPath(); c.arc(x, y, q, 0, 6.283); c.fill(); })(1 + r() * 2.6)); } },
];

let textures: THREE.DataArrayTexture | null = null;
/** colour in rgb, height (for the surface relief) in alpha */
function layers(): THREE.DataArrayTexture {
  if (textures) return textures;
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d', { willReadFrequently: true })!, N = DRAW.length, data = new Uint8Array(S * S * 4 * N);
  DRAW.forEach((draw, k) => {
    c.setTransform(1, 0, 0, 1, 0, 0); c.lineCap = 'round'; draw(c, mulberry32(700 + k)); const d = c.getImageData(0, 0, S, S).data, o = k * S * S * 4;
    for (let y = 0; y < S; y++) { const row = o + (S - 1 - y) * S * 4, from = y * S * 4; for (let x = 0; x < S * 4; x += 4) { const i = from + x; data[row + x] = d[i]; data[row + x + 1] = d[i + 1]; data[row + x + 2] = d[i + 2]; data[row + x + 3] = (d[i] * 0.4 + d[i + 1] * 0.5 + d[i + 2] * 0.1) | 0; } }
  });
  const t = new THREE.DataArrayTexture(data, S, S, N); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (textures = t);
}

/** the one countryside material, showing in the eras of `mask`. Geometry: position, normal, color (tint), aHut = (u, v, layer + which window lights up). */
export function hutMaterial(mask: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }), f = (a: number[]): string => a.map((v) => v.toFixed(3)).join(',');
  m.customProgramCacheKey = () => 'hut';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHut = { value: layers() }; sh.uniforms.uHutNight = hutNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aHut; varying vec3 vHut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHut = aHut;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uHut; uniform float uHutNight; varying vec3 vHut;
const float HUT_ROUGH[${ROUGH.length}] = float[](${f(ROUGH)});
const float HUT_BUMP[${BUMP.length}] = float[](${f(BUMP)});`)
      .replace('#include <map_fragment>', `
int hutL = int(vHut.z + 0.001); float hutLit = fract(vHut.z);
vec4 hutT = texture(uHut, vec3(vHut.xy, float(hutL)));
diffuseColor.rgb *= hutT.rgb * ${TINT_MAX.toFixed(2)};`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = HUT_ROUGH[hutL]; if (hutL == ${L.paddy}) roughnessFactor = mix(roughnessFactor, 0.9, smoothstep(0.3, 0.42, hutT.a));`)
      .replace('#include <normal_fragment_maps>', `{
  vec3 hp = -vViewPosition, sx = dFdx(hp), sy = dFdy(hp), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
  vec2 dh = vec2(dFdx(hutT.a), dFdy(hutT.a)) * HUT_BUMP[hutL] * 3.0;
  vec3 gr = sign(det) * (dh.x * r1 + dh.y * r2); normal = normalize(abs(det) * normal - gr);
}`)
      .replace('#include <emissivemap_fragment>', `
if (hutL == ${L.shoji} || hutL == ${L.glass}) totalEmissiveRadiance += step(0.42, hutLit) * uHutNight * (hutL == ${L.shoji} ? hutT.rgb * vec3(1.5, 0.82, 0.36) : vec3(1.15, 0.78, 0.42) * (0.35 + hutT.a));`);
  };
  patchEraOnly(m, mask);
  return m;
}
