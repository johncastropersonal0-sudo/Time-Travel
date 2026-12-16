import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, mulberry32, vnoise } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';

/**
 * Smooth sculpted forms and procedural surfaces for the Zen garden (see Garden.ts). Everything is in garden-local metres.
 * Geometry carries `color` (linear base tint) and `aMoss` (0 bare stone .. 1 moss); the stone material adds grain, mottling,
 * moss and relief from 3D noise in garden space, so there are no UVs and therefore no texture seams on any form.
 */

const ss = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ss5 = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (t * 6 - 15) + 10); };
/** smooth maximum: joins two heights with a fillet about `k` wide */
const smax = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
/** signed fbm, about -1..1 */
const n2 = (x: number, y: number, o = 3): number => fbm(x + 137.2, y + 59.7, o) * 2 - 1;

const STONE = new THREE.Color(0xa19d92), STONE_DARK = new THREE.Color(0x5f6060), FLOOR = new THREE.Color(0x1d211c), MOSS = new THREE.Color(0x4d6a2c);

// ---------------------------------------------------------------- seamless stone / moss material
export function gardenStoneMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0 });
  m.name = 'garden-stone';
  m.customProgramCacheKey = () => 'garden-stone-1';
  m.onBeforeCompile = (sh) => {
    const u = sharedUniforms;
    Object.assign(sh.uniforms, { uWetness: u.uWetness, uEraMix: u.uEraMix, uEraA: u.uEraA, uEraB: u.uEraB });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMoss; varying vec3 vGp; varying vec3 vGn; varying float vMs;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGp = position; vGn = normal; vMs = aMoss;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform mat3 normalMatrix; uniform float uWetness; uniform float uEraMix; uniform float uEraA; uniform float uEraB;
varying vec3 vGp; varying vec3 vGn; varying float vMs;
float gsH(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec4 gsN(vec3 x){                                  // value noise (-1..1) in .x with its analytic gradient in .yzw
  vec3 i = floor(x), w = fract(x), u = w*w*w*(w*(w*6.0-15.0)+10.0), du = 30.0*w*w*(w*(w-2.0)+1.0);
  float a=gsH(i), b=gsH(i+vec3(1,0,0)), c=gsH(i+vec3(0,1,0)), d=gsH(i+vec3(1,1,0)), e=gsH(i+vec3(0,0,1)), f=gsH(i+vec3(1,0,1)), g=gsH(i+vec3(0,1,1)), h=gsH(i+vec3(1,1,1));
  float k1=b-a, k2=c-a, k3=e-a, k4=a-b-c+d, k5=a-c-e+g, k6=a-b-e+f, k7=-a+b+c-d+e-f-g+h;
  return vec4(-1.0+2.0*(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z),
    2.0*du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z, k2+k5*u.z+k4*u.x+k7*u.z*u.x, k3+k6*u.x+k5*u.y+k7*u.x*u.y));
}
float gsMoss; vec3 gsGrad;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 gp = vGp + 64.0; float px = length(fwidth(vGp));
  vec4 a1 = gsN(gp * 1.7), a2 = gsN(gp * 6.3), a3 = gsN(gp * 23.0), a4 = gsN(gp * 88.0);
  float f3 = 1.0 - smoothstep(0.012, 0.04, px), f4 = 1.0 - smoothstep(0.003, 0.011, px);       // drop detail finer than a pixel: no shimmer
  float ruin = mix(step(2.5, uEraA), step(2.5, uEraB), uEraMix);
  float up = smoothstep(0.15, 0.85, normalize(vGn).y);
  float ms = vMs * 1.5 - 0.25 + (a1.x * 0.30 + a2.x * 0.22 + a3.x * 0.10 * f3) * smoothstep(0.0, 0.15, vMs) + ruin * (0.35 * up + 0.25 * a1.x);
  gsMoss = smoothstep(0.30, 0.62, ms);
  vec3 stone = diffuseColor.rgb * (1.0 + 0.16 * a1.x + 0.13 * a2.x + 0.10 * a3.x * f3 + 0.16 * a4.x * f4);
  vec3 mossC = mix(vec3(0.030, 0.062, 0.013), vec3(0.135, 0.195, 0.040), clamp(0.5 + 0.30 * a1.x + 0.28 * a2.x + 0.22 * a3.x * f3 + 0.22 * a4.x * f4, 0.0, 1.0));
  diffuseColor.rgb = mix(stone, mossC, gsMoss) * (1.0 - 0.38 * uWetness * (1.0 - gsMoss * 0.5));
  gsGrad = mix(a2.yzw * 0.007 + a3.yzw * 0.012 * f3 + a4.yzw * 0.018 * f4, a2.yzw * 0.030 + a3.yzw * 0.065 * f3 + a4.yzw * 0.075 * f4, gsMoss);
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.30, uWetness * 0.8), 0.97, gsMoss);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 nl = normalize(vGn); vec3 t = gsGrad - dot(gsGrad, nl) * nl; normal = normalize(normal - normalMatrix * t * 2.2); }`);
  };
  return m;
}

/** flat per-vertex tint + moss amount for a geometry that has neither */
function tintAll(g: THREE.BufferGeometry, f: (x: number, y: number, z: number, ny: number, c: THREE.Color) => number): THREE.BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), ms = new Float32Array(p.count), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { ms[i] = f(p.getX(i), p.getY(i), p.getZ(i), n.getY(i), c); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMoss', new THREE.BufferAttribute(ms, 1));
  g.deleteAttribute('uv'); return g;
}
/** merge tinted forms (position, normal, color, aMoss, index) into one draw */
export const mergeForms = (gs: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(gs, false)!;

// ---------------------------------------------------------------- the pond: one continuous stone surface
/** distance from a pond-relative point to the yin-yang S (two half circles of radius R/2); past each end it thins out along the rim, so the tail melts into the curb */
export function sDistance(x: number, z: number, R: number): number {
  const q = R / 2, end = Math.min(Math.hypot(x, z), x < 0 ? Math.hypot(x * 0.22, z - R) : Infinity, x > 0 ? Math.hypot(x * 0.22, z + R) : Infinity);
  const a = x >= 0 ? Math.abs(Math.hypot(x, z - q) - q) : Infinity, b = x <= 0 ? Math.abs(Math.hypot(x, z + q) - q) : Infinity;
  return Math.min(a, b, end);
}

/**
 * Basin floor, S-ridge, the two "eye" islets and the curb as ONE welded surface: a polar height field in which the parts are joined
 * with smooth maxima, so the ridge swells out of the floor and flows into the rim with a fillet instead of cutting through it.
 */
export function pondBasinGeometry(R: number, waterY: number, curbY: number, cx: number, cz: number): THREE.BufferGeometry {
  const ridgeTop = waterY + 0.10, q = R / 2;
  const islet = (x: number, z: number): number => {
    let h = -1;
    for (const s of [1, -1]) {
      const dx = x, dz = z - s * q, d = Math.hypot(dx, dz); if (d > 1.3) continue;
      const a = Math.atan2(dz, dx), rad = 0.78 * (1 + 0.10 * Math.sin(2 * a + s) + 0.05 * Math.sin(3 * a + 1.3 * s));
      const t = d / rad; h = Math.max(h, 0.60 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(t, 1), 2.6))) * (1 + 0.10 * n2(x * 1.6, z * 1.6, 2)));
    }
    return h;
  };
  const H = (x: number, z: number): number => {
    const r = Math.hypot(x, z), d = sDistance(x, z, R);
    const floor = 0.04 + 0.05 * ss(0.4, 1, r / R) + 0.012 * n2(x * 0.9, z * 0.9, 2);
    const w = 0.29;
    const ridge = floor + (ridgeTop - floor) * Math.exp(-Math.pow(d / w, 2.6));
    const curb = floor + (curbY - floor) * ss5(R - 0.20, R + 0.10, r);
    return smax(smax(ridge, curb, 0.13 * (1 - ss(R + 0.02, R + 0.14, r)) + 1e-4), islet(x, z), 0.10);
  };
  const radii: number[] = [];
  for (let r = 0; r < R - 0.35; r += 0.045) radii.push(r);
  for (let r = R - 0.35; r < R + 0.14; r += 0.028) radii.push(r);
  radii.push(R + 0.2, R + 0.3);
  const inner = radii.length;
  // rounded outer lip and wall, as (radius, height, normal radial, normal up)
  const lip: [number, number, number, number][] = [[R + 0.42, curbY, 0, 1]];
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; lip.push([R + 0.46 + 0.13 * Math.sin(a), curbY - 0.13 * (1 - Math.cos(a)), Math.sin(a), Math.cos(a)]); }
  lip.push([R + 0.60, curbY - 0.24, 1, 0.04], [R + 0.62, 0.08, 1, 0.1], [R + 0.66, -0.06, 1, 0.3]);
  const N = 440, rows = inner + lip.length, pos = new Float32Array(rows * (N + 1) * 3), nrm = new Float32Array(pos.length), col = new Float32Array(pos.length), ms = new Float32Array(rows * (N + 1));
  const c = new THREE.Color(), v = new THREE.Vector3(), E = 0.012;
  for (let k = 0, o = 0; k < rows; k++) for (let j = 0; j <= N; j++, o++) {
    const a = ((j % N) / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), out = k >= inner, r = out ? lip[k - inner][0] : radii[k], x = ca * r, z = sa * r;
    let y: number;
    if (out) { const l = lip[k - inner]; y = l[1]; v.set(ca * l[2], l[3], sa * l[2]).normalize(); }
    else { y = H(x, z); v.set(H(x - E, z) - H(x + E, z), 2 * E, H(x, z - E) - H(x, z + E)).normalize(); }
    pos.set([x + cx, y, z + cz], o * 3); nrm.set([v.x, v.y, v.z], o * 3);
    // dark floor under the water, a damp band at the water line, pale stone above it
    c.copy(FLOOR).lerp(STONE_DARK, ss(0.10, waterY, y)).lerp(STONE, ss(waterY + 0.01, waterY + 0.085, y));
    if (out) c.copy(STONE).lerp(STONE_DARK, ss(0.2, 0, y) * 0.8);
    col.set([c.r, c.g, c.b], o * 3);
    const eye = Math.min(Math.hypot(x, z - q), Math.hypot(x, z + q));
    ms[o] = out ? 0.62 * ss(0.22, 0.0, y) : y > waterY + 0.02 ? Math.max(ss(0.85, 0.5, eye) * ss(waterY + 0.03, waterY + 0.16, y), r < R - 0.1 ? 0.30 : 0.16) : 0;
  }
  const idx: number[] = [], W = N + 1;
  for (let k = 0; k < rows - 1; k++) for (let j = 0; j < N; j++) { const a = k * W + j, b = a + 1, d = a + W, e = d + 1;
    // split each quad along its flatter diagonal, so triangle edges follow the ridge instead of saw-toothing across it
    if (k === 0) idx.push(b, e, d); else if (Math.abs(pos[a * 3 + 1] - pos[e * 3 + 1]) < Math.abs(pos[b * 3 + 1] - pos[d * 3 + 1])) idx.push(a, b, e, a, e, d); else idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMoss', new THREE.BufferAttribute(ms, 1)); g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- rocks, stepping stones, edging, moss
/** a weathered boulder: a sphere planed by rounded cuts, then worn smooth; `y` is the ground it is bedded in */
export function rockGeometry(x: number, y: number, z: number, w: number, h: number, d: number, seed: number, moss = 0.4, detail = 11): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const rnd = mulberry32(seed), cuts: [THREE.Vector3, number][] = [], p = g.attributes.position, v = new THREE.Vector3(), yaw = rnd() * 6.28, lean = (rnd() - 0.5) * 0.3;
  for (let i = 0; i < 9; i++) cuts.push([new THREE.Vector3(rnd() - 0.5, (rnd() - 0.35) * 0.9, rnd() - 0.5).normalize(), 0.62 + rnd() * 0.24]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [n, k] of cuts) { const over = v.dot(n) - k, s = 0.16, e = over > s ? over - s * 0.25 : over > -s ? ((over + s) ** 2) / (4 * s) * 0.94 : 0; if (e > 0) v.addScaledVector(n, -e); }
    v.multiplyScalar(1 + 0.05 * n2(v.x * 2.2 + seed, v.z * 2.2 + v.y * 1.7, 3));
    v.set(v.x * w + v.y * lean * h, v.y * h, v.z * d);
    const c = Math.cos(yaw), s = Math.sin(yaw); p.setXYZ(i, x + v.x * c + v.z * s, y + v.y + h * 0.42, z - v.x * s + v.z * c);
  }
  g.computeVertexNormals();
  const shade = 0.75 + rnd() * 0.35;
  return tintAll(g, (px, py, pz, ny, c) => { c.copy(STONE_DARK).lerp(STONE, 0.25 + 0.3 * vnoise(px * 2 + seed, pz * 2 + py)).multiplyScalar(shade); return Math.max(moss * ss(0.3, 0.95, ny), 0.8 * ss(y + 0.14, y, py) * Math.min(1, moss * 2)); });
}

/** a flat, round-edged stepping stone with an organic outline */
export function stepStoneGeometry(x: number, y: number, z: number, w: number, d: number, seed: number): THREE.BufferGeometry {
  const N = 40, prof: [number, number][] = [[0, 0], [0.45, 0.002], [0.8, 0], [0.9, -0.006], [0.96, -0.02], [1, -0.05], [1, -0.16]], pos: number[] = [], idx: number[] = [], T = 0.065, yaw = seed * 2.399;
  prof.forEach(([r, h]) => { for (let j = 0; j < N; j++) { const a = (j / N) * Math.PI * 2, k = r * (1 + 0.11 * Math.sin(2 * a + seed) + 0.07 * Math.sin(3 * a + seed * 1.7)), lx = Math.cos(a) * k * w, lz = Math.sin(a) * k * d; pos.push(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), y + T + h, z - lx * Math.sin(yaw) + lz * Math.cos(yaw)); } });
  for (let k = 0; k < prof.length - 1; k++) for (let j = 0; j < N; j++) { const a = k * N + j, b = k * N + ((j + 1) % N), c = a + N, e = b + N; if (k > 0) idx.push(a, b, c); idx.push(b, e, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  for (let j = 0; j < N; j++) g.attributes.normal.setXYZ(j, 0, 1, 0);
  return tintAll(g, (px, py, pz, _ny, c) => { c.copy(STONE_DARK).lerp(STONE, 0.55 + 0.3 * vnoise(px * 3, pz * 3)); return 0.22 + 0.5 * ss(y + T - 0.008, y + T - 0.05, py); });
}

/** points of a rounded rectangle (counter-clockwise seen from +y), with outward normals */
function roundedRect(hw: number, hd: number, rad: number, n: number): { x: number; z: number; nx: number; nz: number }[] {
  const o: { x: number; z: number; nx: number; nz: number }[] = [];
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2; o.push({ x: sx * (hw - rad) + Math.cos(a) * rad, z: sz * (hd - rad) + Math.sin(a) * rad, nx: Math.cos(a), nz: Math.sin(a) }); }
  return o;
}
/** a single swept kerb around a rounded rectangle: no corner joints */
export function kerbGeometry(cx: number, cz: number, w: number, d: number, rad: number, width: number, height: number): THREE.BufferGeometry {
  const path = roundedRect(w / 2, d / 2, rad, 14), P = path.length, prof: [number, number][] = [[0, -0.08], [0, height - 0.05]];
  for (let i = 1; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; prof.push([0.05 - 0.05 * Math.cos(a), height - 0.05 + 0.05 * Math.sin(a)]); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; prof.push([width - 0.05 + 0.05 * Math.sin(a), height - 0.05 + 0.05 * Math.cos(a)]); }
  prof.push([width, -0.08]);
  const pos: number[] = [], idx: number[] = [];
  for (const [o, y] of prof) for (const q of path) pos.push(cx + q.x + q.nx * o, y, cz + q.z + q.nz * o);
  for (let k = 0; k < prof.length - 1; k++) for (let j = 0; j < P; j++) { const a = k * P + j, b = k * P + ((j + 1) % P), c = a + P, e = b + P; idx.push(a, b, c, b, e, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return tintAll(g, (x, y, z, _n, c) => { c.copy(STONE_DARK).lerp(STONE, 0.62 + 0.25 * vnoise(x * 1.4, z * 1.4)); return 0.5 * ss(height - 0.02, 0.0, y) + 0.14; });
}

export interface Island { x: number; z: number; a: number; b: number; rot: number }
/** distance-like value to an island's outline (metres, negative inside) */
export const islandDistance = (i: Island, x: number, z: number): number => {
  const c = Math.cos(i.rot), s = Math.sin(i.rot), dx = x - i.x, dz = z - i.z, u = dx * c - dz * s, v = dx * s + dz * c, l = Math.hypot(u, v);
  if (l < 1e-5) return -Math.min(i.a, i.b);
  const k = Math.hypot(u / i.a, v / i.b); return (l * (k - 1)) / k;
};
/** a soft moss mound filling an island outline */
export function mossMoundGeometry(i: Island, cx: number, cz: number, y0: number, h: number): THREE.BufferGeometry {
  const N = 72, M = 14, pos: number[] = [], idx: number[] = [], c = Math.cos(i.rot), s = Math.sin(i.rot);
  for (let k = 0; k <= M; k++) for (let j = 0; j < N; j++) {
    const t = k / M, a = (j / N) * Math.PI * 2, u = Math.cos(a) * i.a * t, v = Math.sin(a) * i.b * t, x = cx + i.x + u * c + v * s, z = cz + i.z - u * s + v * c;
    pos.push(x, y0 - 0.03 + (h + 0.03) * Math.pow(Math.max(0, 1 - t * t), 0.62) * (1 + 0.22 * n2(x * 1.3, z * 1.3, 2)), z);
  }
  for (let k = 0; k < M; k++) for (let j = 0; j < N; j++) { const a = k * N + j, b = k * N + ((j + 1) % N), d = a + N, e = b + N; if (k > 0) idx.push(a, b, d); idx.push(b, e, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  for (let j = 0; j < N; j++) g.attributes.normal.setXYZ(j, 0, 1, 0);
  return tintAll(g, (_x, _y, _z, _n, col) => { col.copy(MOSS); return 1; });
}

/** the courtyard's moss lawn: gently rolling, laid over the real ground, sunk out of sight under the pond and the gravel bed */
export function mossLawnGeometry(x0: number, z0: number, x1: number, z1: number, ground: (x: number, z: number) => number, hole: (x: number, z: number) => number): THREE.BufferGeometry {
  const st = 0.3, nx = Math.ceil((x1 - x0) / st), nz = Math.ceil((z1 - z0) / st), pos: number[] = [], idx: number[] = [], bare: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz, d = hole(x, z);
    pos.push(x, ground(x, z) + 0.03 + 0.07 * fbm(x * 0.35 + 40, z * 0.35 + 40, 2) * ss(0.0, 1.6, d) - 0.25 * ss(-0.02, -0.30, d), z); bare.push(d);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; if (bare[a] < -0.6 && bare[b] < -0.6 && bare[c] < -0.6 && bare[d] < -0.6) continue; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return tintAll(g, (_x, _y, _z, _n, c) => { c.copy(MOSS).multiplyScalar(0.8); return 1; });
}

// ---------------------------------------------------------------- raked gravel
/**
 * The karesansui surface: a height field of rake furrows (long straight strokes, rings that ripple out from every island, a border
 * stroke along the kerb) baked to colour + normal maps. (x, z) are bed-local metres from the bed's corner.
 */
export function rakedGravel(w: number, d: number, rad: number, islands: Island[]): THREE.Mesh {
  const PX = 150, W = Math.round(w * PX), H = Math.round(d * PX), h = new Float32Array(W * H), SP = 0.115, RING = SP * 6, rnd = mulberry32(2024);
  const furrow = (p: number): number => { const t = Math.abs(p - Math.floor(p) - 0.5) * 2; return 1 - Math.pow(1 - t, 1.7); };   // rounded ridge, crisper valley
  const warp = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) warp[y * W + x] = (x & 3) === 0 && (y & 3) === 0 ? 0.016 * n2(x / PX * 0.8, y / PX * 0.8, 2) : warp[(y & ~3) * W + (x & ~3)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const mx = (x + 0.5) / PX, mz = (y + 0.5) / PX;
    let di = Infinity; for (const i of islands) di = Math.min(di, islandDistance(i, mx, mz));
    const qx = Math.abs(mx - w / 2) - (w / 2 - rad), qz = Math.abs(mz - d / 2) - (d / 2 - rad), db = -(Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rad);
    const border = SP * 3; let p: number, edge: number;
    if (di < RING) { p = di / SP; edge = RING - di; }
    else if (db < border) { p = db / SP; edge = Math.min(border - db, di - RING); }
    else { p = (mx + warp[y * W + x]) / SP; edge = Math.min(di - RING, db - border); }
    h[y * W + x] = furrow(p) * ss(0, 0.035, edge) + (rnd() - 0.5) * 0.26 + (rnd() < 0.02 ? 0.25 : 0);
  }
  const col = new Uint8Array(W * H * 4), nor = new Uint8Array(W * H * 4), at = (x: number, y: number): number => h[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, dx = (at(x + 1, y) - at(x - 1, y)) * 1.5, dy = (at(x, y + 1) - at(x, y - 1)) * 1.5, l = 1 / Math.hypot(dx, dy, 1);
    nor[o] = (-dx * l * 0.5 + 0.5) * 255; nor[o + 1] = (-dy * l * 0.5 + 0.5) * 255; nor[o + 2] = (l * 0.5 + 0.5) * 255; nor[o + 3] = 255;
    const k = Math.min(1, 0.70 + 0.30 * Math.min(1, Math.max(0, at(x, y)))) * (0.95 + 0.07 * rnd());
    col[o] = 226 * k; col[o + 1] = 220 * k; col[o + 2] = 206 * k; col[o + 3] = 255;
  }
  const tex = (a: Uint8Array<ArrayBuffer>, srgb: boolean): THREE.DataTexture => { const t = new THREE.DataTexture(a, W, H, THREE.RGBAFormat); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 16; t.needsUpdate = true; return t; };
  // a rounded-rectangle sheet tucked under the kerb; uv = bed-local position (v grows with +z, like the rows of the maps)
  const path = roundedRect(w / 2, d / 2, rad, 14), P = path.length, pos: number[] = [0, 0, 0], uv: number[] = [0.5, 0.5], nrm: number[] = [0, 1, 0], idx: number[] = [];
  for (const q of path) { pos.push(q.x, 0, q.z); uv.push(q.x / w + 0.5, q.z / d + 0.5); nrm.push(0, 1, 0); }
  for (let j = 0; j < P; j++) idx.push(0, 1 + ((j + 1) % P), 1 + j);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: tex(col, true), normalMap: tex(nor, false), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.95 });
  return new THREE.Mesh(g, mat);
}

// ---------------------------------------------------------------- planting
/** clipped azaleas (karikomi): dark domes under a shell of small leaves, merged into one mesh */
export function karikomi(spots: { x: number; y: number; z: number; w: number; h: number }[]): THREE.Mesh {
  const rnd = mulberry32(4107), pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color(), n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), e = new THREE.Vector3();
  for (const s of spots) {
    const cards = Math.round(620 * s.w * (s.w + s.h));
    for (let i = 0; i < cards; i++) {
      const y = 1 - 1.08 * ((i + 0.5) / cards), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
      n.set(Math.cos(a) * r, y, Math.sin(a) * r); const bump = 1 + 0.07 * n2(n.x * 2.2 + s.x, n.z * 2.2 + n.y * 2 + s.z, 2), k = bump * (0.93 + rnd() * 0.08);
      p.set(s.x + n.x * s.w * k, s.y + n.y * s.h * k, s.z + n.z * s.w * k);
      t.crossVectors(up, n); if (t.lengthSq() < 1e-4) t.set(1, 0, 0); t.normalize(); b.crossVectors(n, t);
      const q = rnd() * 6.28, cq = Math.cos(q), sq = Math.sin(q), sz = 0.075 + rnd() * 0.035, lift = (rnd() - 0.3) * 0.9, o = pos.length / 3;
      c.setHSL(0.245 + rnd() * 0.05, 0.42 + rnd() * 0.12, 0.13 + 0.10 * ss(-0.2, 1, n.y) + rnd() * 0.05);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        e.copy(p).addScaledVector(t, (u * cq - v * sq) * sz).addScaledVector(b, (u * sq + v * cq) * sz).addScaledVector(n, v * lift * sz);
        pos.push(e.x, e.y, e.z); nrm.push(n.x, n.y, n.z); uv.push((u + 1) / 2, (v + 1) / 2); col.push(c.r, c.g, c.b);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d')!; x.translate(S / 2, S / 2);
  for (let i = 0; i < 7; i++) { x.save(); x.rotate((i / 7) * 6.283 + 0.2); const v = 190 + (i % 3) * 30; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.moveTo(0, 2); x.quadraticCurveTo(17, -22, 0, -60); x.quadraticCurveTo(-17, -22, 0, 2); x.fill(); x.strokeStyle = 'rgba(110,110,110,0.7)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -54); x.stroke(); x.restore(); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75 })); m.name = 'karikomi'; return m;
}
/** the dark inner dome that stops you seeing through a clipped shrub */
export function shrubCore(s: { x: number; y: number; z: number; w: number; h: number }): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 24, 14).scale(s.w * 0.9, s.h * 0.9, s.w * 0.9).translate(s.x, s.y, s.z);
  return tintAll(g, (_x, _y, _z, _n, c) => { c.setRGB(0.012, 0.022, 0.008); return 0; });
}

/** a lotus blossom: three whorls of pointed, cupped petals blushing pink at the tips around a golden heart */
export function lotusGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], base = new THREE.Color(0xfbeef0), tip = new THREE.Color(0xe77fa6), c = new THREE.Color();
  const petal = (yaw: number, open: number, len: number, wid: number): void => {
    const A = 7, B = 4, o = pos.length / 3;
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
      const t = i / A, s = (j / B) * 2 - 1, w = wid * Math.pow(Math.sin(Math.PI * Math.min(0.985, 0.10 + 0.88 * t)), 0.8) * (1 - 0.25 * t), ang = open * (1 - 0.55 * t), cup = 0.35 * w * s * s;
      let r = 0.015, y = 0.02; const st = 8; for (let q = 0; q < st * t; q++) { const a = open * (1 - 0.55 * (q / st)); r += (Math.sin(a) * len) / st; y += (Math.cos(a) * len) / st; }
      const rr = r - cup * Math.cos(ang), yy = y + cup * Math.sin(ang), x = s * w;
      pos.push(rr * Math.sin(yaw) + x * Math.cos(yaw), yy, rr * Math.cos(yaw) - x * Math.sin(yaw)); c.copy(base).lerp(tip, ss(0.25, 1, t)); col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = o + i * (B + 1) + j, b = a + 1, d = a + B + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
  };
  for (let k = 0; k < 8; k++) petal((k / 8) * 6.283, 1.45, 0.20, 0.055);
  for (let k = 0; k < 8; k++) petal(((k + 0.5) / 8) * 6.283, 0.95, 0.19, 0.052);
  for (let k = 0; k < 6; k++) petal((k / 6) * 6.283 + 0.2, 0.45, 0.16, 0.046);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const h = new THREE.SphereGeometry(0.032, 12, 8).scale(1, 0.8, 1).translate(0, 0.06, 0); h.deleteAttribute('uv'); const hc = new Float32Array(h.attributes.position.count * 3), y = new THREE.Color(0xe8b938); for (let i = 0; i < hc.length; i += 3) { hc[i] = y.r; hc[i + 1] = y.g; hc[i + 2] = y.b; } h.setAttribute('color', new THREE.BufferAttribute(hc, 3));
  return mergeGeometries([g, h], false)!;
}

/** lily pad: slightly dished round leaf with a narrow notch; uv maps the vein texture */
export function lilyPadGeometry(): THREE.BufferGeometry {
  const N = 40, M = 5, gap = 0.13, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0; k <= M; k++) for (let j = 0; j <= N; j++) { const t = k / M, a = gap + (j / N) * (Math.PI * 2 - gap * 2), notch = 1 - 0.14 * Math.pow(Math.abs((j / N) * 2 - 1), 14), r = 0.3 * t * notch; pos.push(Math.cos(a) * r, 0.016 * t ** 5 * (1 + 0.6 * Math.sin(a * 5)) , Math.sin(a) * r); uv.push(0.5 + Math.cos(a) * t * 0.5, 0.5 + Math.sin(a) * t * 0.5); }
  for (let k = 0; k < M; k++) for (let j = 0; j < N; j++) { const a = k * (N + 1) + j, b = a + 1, d = a + N + 1, e = d + 1; if (k > 0) idx.push(a, b, d); idx.push(b, e, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export function lilyPadTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, r = g.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  r.addColorStop(0, '#d8e0a8'); r.addColorStop(0.25, '#b4c690'); r.addColorStop(0.86, '#9fb780'); r.addColorStop(0.97, '#8c8a62'); r.addColorStop(1, '#7c5c48'); g.fillStyle = r; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2); g.lineCap = 'round';
  for (let i = 0; i < 17; i++) { const a = (i / 17) * 6.283; g.strokeStyle = 'rgba(226,236,180,0.55)'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 92, Math.sin(a) * 92); g.stroke(); g.lineWidth = 1; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(Math.cos(a) * 80, Math.sin(a) * 80); g.lineTo(Math.cos(a + s * 0.11) * 120, Math.sin(a + s * 0.11) * 120); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
