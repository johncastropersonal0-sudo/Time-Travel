import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, mulberry32, smooth } from '../core/noise';
import { patchEraOnly } from '../materials/Weathering';
import { ATLAS_COLS, ATLAS_ROWS, crownTexture, facadeAtlas, ivyTexture, noiseTexture } from './RuinedCityTextures';

/**
 * Kyoto in ~2126, as seen from the mountain: a street grid of abandoned blocks with the forest growing back through it.
 *
 * Every building is a handful of instances of ONE unit box. All detail lives in one shader: window bays picked per bay from a
 * facade atlas (8 states of wear x 4 facade types), glass that mirrors the sky, water stains, rust, moss, ivy climbing from the
 * street and hanging from the roofs, and a "bite" that carves a collapsed corner open so the bare floors behind it show.
 * LOD: the blocks facing the mountain get floors, columns, balconies, roof plant and rubble; the rest use a reduced shader.
 * Nothing here casts or receives shadows, and all of it is drawn in the Reclaimed Future only.
 */
export interface CityHost {
  futureHeight(x: number, z: number): number;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  /** spots on the slopes behind the walkable rim (FutureEdge) to clothe with broadleaf growth */
  woodland: { x: number; z: number; h: number }[];
}

const BAY_W = 3.6, BAY_H = 3.3;
const PITCH = 66, STREET = 12;                                    // block grid
const CITY = { x0: -1130, x1: 1060, z0: 376, z1: 1900 };
/** blocks close enough to the walkable rim (z ~ 300) to need real geometry detail */
const NEAR = { x0: -560, x1: 560, z1: 640 };
/** surface kinds: 0-3 are the atlas rows */
const enum S { Ribbon, Balcony, Curtain, Punched, Concrete, Rust, WhiteSteel, Timber }

interface Box { m: THREE.Matrix4; info: [number, number, number, number]; bite: [number, number, number, number]; tint: THREE.Color }
const NO_BITE: [number, number, number, number] = [0, 0, 0, 0];

const VERT_PARS = /* glsl */`
attribute vec4 aInfo;            // kind, seed, building height, height of this volume above the building's base
attribute vec4 aBite;            // collapsed corner: world centre, radius (0 = none)
attribute vec3 aTint;
#ifndef USE_INSTANCING
attribute vec2 aMuv;
#endif
varying vec3 vMuv;               // metres along the wall, metres above the base, metres below this volume's top
varying vec3 vCW;
varying vec3 vCT;
flat varying vec4 vInfo;
flat varying vec4 vBite;
flat varying vec3 vTint;
flat varying float vUp;`;
const VERT_MAIN = /* glsl */`
{
  vInfo = aInfo; vBite = aBite; vTint = aTint; vUp = abs(normal.y) > 0.7 ? 1.0 : 0.0;
  #ifdef USE_INSTANCING
    vec3 cs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)), lp = position * cs, ct = vec3(1.0, 0.0, 0.0);
    if (vUp > 0.5) vMuv = vec3(lp.xz, 0.0);
    else if (abs(normal.x) > 0.5) { vMuv = vec3(lp.z + cs.z * 0.5, lp.y + aInfo.w, cs.y - lp.y); ct = vec3(0.0, 0.0, 1.0); }
    else vMuv = vec3(lp.x + cs.x * 0.5, lp.y + aInfo.w, cs.y - lp.y);
    mat4 cm = modelMatrix * instanceMatrix;
  #else
    vec3 ct = normalize(vec3(normal.z, 0.0, -normal.x) + vec3(1e-4, 0.0, 0.0));
    vMuv = vec3(aMuv, aInfo.z - aMuv.y);
    mat4 cm = modelMatrix;
  #endif
  vCT = mat3(cm) * ct; vCW = (cm * vec4(position, 1.0)).xyz;
}`;

const FRAG_PARS = /* glsl */`
uniform sampler2D uAtlas, uAux, uNoise, uIvy;
varying vec3 vMuv;
varying vec3 vCW;
varying vec3 vCT;
flat varying vec4 vInfo;
flat varying vec4 vBite;
flat varying vec3 vTint;
flat varying float vUp;
float cHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }`;

const FRAG_SURFACE = /* glsl */`
float cRough = 0.93, cMetal = 0.0; vec3 cN = vec3(0.0, 0.0, 1.0);
{
  float kind = floor(vInfo.x + 0.5), seed = vInfo.y, u = vMuv.x, v = vMuv.y;
  vec2 fc = vec2(u / ${BAY_W}, v / ${BAY_H}), fdx = dFdx(fc), fdy = dFdy(fc);
  vec4 nz = texture2D(uNoise, (vUp > 0.5 ? vCW.xz : vec2(u, v)) * 0.031 + seed * 3.7);
  // --- collapsed corner, terraced floor by floor ---
  float rim = 99.0;
  if (vBite.w > 0.0) {
    vec3 bd = vCW - vBite.xyz; bd.y = mix(bd.y, (floor(bd.y / ${BAY_H}) + 0.5) * ${BAY_H}, 0.6) * 0.8;
    float bn = texture2D(uNoise, vec2(vCW.x + vCW.z * 0.6, vCW.y) * 0.017).r + texture2D(uNoise, vec2(vCW.z - vCW.x * 0.6, vCW.y) * 0.029).g;
    rim = length(bd) - vBite.w * (0.6 + 0.4 * bn);
    if (rim < 0.0) discard;
  }
  vec3 base; float glass = 0.0, ao = 1.0;
  bool wall = vUp < 0.5;
  if (!gl_FrontFacing && kind < 3.5) {                                             // seen through a hole: bare rooms, floor edges
    vec2 q = fract(fc); float open = wall ? smoothstep(0.02, 0.06, min(min(q.x - 0.14, 0.86 - q.x), min(q.y - 0.3, 0.84 - q.y))) : 0.0;
    base = mix(vec3(0.10, 0.10, 0.092), vec3(0.24, 0.235, 0.215), step(q.y, 0.12)) * (0.6 + 0.7 * nz.r);
    base = mix(base, vec3(0.42, 0.45, 0.43), 0.8 * open * step(0.25, cHash(floor(fc) + seed)));          // daylight through the far windows
  } else if (kind < 3.5 && wall && vMuv.z > 1.1) {                                 // window bays
    vec2 id = floor(fc), q = fract(fc);
    float h1 = cHash(id + seed * vec2(371.0, 173.0)), h2 = cHash(id.yx * 1.7 + seed * 531.0), wear = fract(seed * 7.31);
    float col = clamp(floor((wear * 0.7 + (h1 - 0.35) * 0.95) * ${ATLAS_COLS}.0), 0.0, ${ATLAS_COLS - 1}.0), flip = h2 > 0.5 ? -1.0 : 1.0;
    if (flip < 0.0) q.x = 1.0 - q.x;
    vec2 cells = vec2(${ATLAS_COLS}.0, ${ATLAS_ROWS}.0), cuv = (vec2(col, ${ATLAS_ROWS - 1}.0 - kind) + clamp(q, 0.006, 0.994)) / cells;
    vec2 k = min(1.0, 0.2 / max(max(length(fdx), length(fdy)), 1e-5)) / cells;     // never blur past the cell's own mip
    base = textureGrad(uAtlas, cuv, fdx * k * vec2(flip, 1.0), fdy * k * vec2(flip, 1.0)).rgb;
    vec4 aux = textureGrad(uAux, cuv, fdx * k * vec2(flip, 1.0), fdy * k * vec2(flip, 1.0));
    glass = aux.b; ao = aux.a;
    base *= mix(vTint * 1.3, vec3(1.0), glass);
    cN.xy = (aux.rg * 2.0 - 1.0) * vec2(flip, 1.0) + glass * (vec2(h1, h2) - 0.5) * 0.07;   // every pane sits a little differently, so reflections break up
    float grime = smoothstep(0.35, 0.75, nz.g + 0.1 * h2);
    cRough = mix(0.92, mix(0.1, 0.5, grime), glass);
    cMetal = glass * (kind > 1.5 && kind < 2.5 ? 0.8 : 0.5) * (1.0 - 0.55 * grime);
    base = mix(base, vec3(0.50, 0.58, 0.60), cMetal * 0.85);
  } else if (kind < 4.5) base = (vUp > 0.5 ? vec3(0.15, 0.15, 0.135) : vec3(0.34, 0.33, 0.30)) * (kind < 3.5 ? vTint : vec3(1.0)) * (0.7 + 0.6 * nz.r);
  else if (kind < 5.5) { base = mix(vec3(0.21, 0.095, 0.045), vec3(0.28, 0.30, 0.28), smoothstep(0.45, 0.7, nz.r)); cRough = 0.75; }
  else if (kind < 6.5) { base = mix(vec3(0.66, 0.65, 0.60), vec3(0.27, 0.12, 0.06), smoothstep(0.52, 0.72, nz.r * 0.6 + texture2D(uNoise, vec2(u * 0.09, v * 0.006)).g * 0.45)); cRough = 0.7; }
  else base = vec3(0.115, 0.095, 0.075) * (0.6 + 0.9 * nz.b) * vTint;
  float solid = 1.0 - glass;
  // --- weather: blotches, rain streaks under the roof line, rust runs, hairline cracks ---
  if (wall) {
    vec4 st = texture2D(uNoise, vec2(u * 0.061 + seed * 9.0, v * 0.0045 + seed));
    float under = smoothstep(17.0, 0.0, vMuv.z);
    base *= 1.0 - solid * (0.62 * smoothstep(0.47, 0.75, st.r) * (0.3 + 0.7 * under));
    base = mix(base, base * vec3(0.74, 0.46, 0.28), solid * 0.6 * smoothstep(0.60, 0.8, st.g));
  }
  base *= mix(1.0, 0.62 + 0.75 * nz.g, solid);
  #ifndef CITY_LITE
    base *= 1.0 - 0.6 * solid * smoothstep(0.016, 0.0, abs(nz.a - 0.5)) * step(0.45, nz.r);
    cN.xy += solid * (vec2(nz.b, nz.a) - 0.5) * 0.22;
    base *= 0.88 + 0.24 * nz.b;
  #endif
  base = mix(base, vec3(0.20, 0.185, 0.165) * (0.45 + nz.b), smoothstep(0.7, 0.1, rim) * (1.0 - 0.7 * vUp));                  // broken edge
  glass *= smoothstep(0.1, 1.1, rim);
  // --- green: moss on every ledge and roof, ivy from the street up and from the roof down ---
  float grow = 0.0;
  if (vUp > 0.5) grow = gl_FrontFacing ? smoothstep(0.22, 0.46, nz.r + 0.16 * nz.a) : 0.0;
  else if (gl_FrontFacing || kind > 3.5) {
    float reach = vInfo.z * mix(0.10, 0.85, fract(seed * 13.7) * fract(seed * 5.3 + 0.2)) + 4.0;
    float climb = reach * (0.25 + 1.3 * texture2D(uNoise, vec2(u * 0.012 + seed * 5.0, 0.31)).r) - v;
    float hang = (texture2D(uNoise, vec2(u * 0.03 + seed * 11.0, 0.73)).g - 0.44) * 46.0 - vMuv.z;
    grow = smoothstep(-2.0, 2.0, max(climb, hang) + (nz.g - 0.5) * 15.0 + (nz.a - 0.5) * 7.0);
    grow *= mix(0.25, 1.0, smoothstep(0.34, 0.5, texture2D(uNoise, vec2(u * 0.045 + seed * 2.0, v * 0.05)).a + 0.25 * (nz.b - 0.5)));   // bare patches where windows still show
    grow *= 1.0 - 0.55 * glass; if (kind > 4.5) grow *= 0.75;
  }
  #ifdef CITY_LITE
    vec3 leaf = vec3(0.052, 0.078, 0.026) * (0.55 + 1.1 * nz.b);
  #else
    vec3 leaf = texture2D(uIvy, (vUp > 0.5 ? vCW.xz : vec2(u, v)) / 3.4).rgb;
    grow = smoothstep(0.3, 0.6, grow * 0.78 + (leaf.g * 5.0 - 0.35) * 0.42);
    cN.xy = mix(cN.xy, (vec2(leaf.g * 9.0, nz.b) - 0.5) * 0.8, grow);
  #endif
  leaf *= mix(vec3(1.25, 1.12, 0.75), vec3(0.8, 1.02, 0.9), nz.a) * (0.75 + 0.6 * nz.r);
  base = mix(base, leaf, grow);
  cRough = mix(cRough, 0.9, grow); cMetal *= 1.0 - grow; ao = mix(ao, 1.0, grow);
  if (wall) ao *= mix(0.5, 1.0, smoothstep(0.0, 22.0, v));                         // streets are dim: no shadows are cast here
  diffuseColor.rgb = base * ao;
}`;
const FRAG_NORMAL = /* glsl */`#include <normal_fragment_maps>
{
  vec3 ct = normalize((viewMatrix * vec4(vCT, 0.0)).xyz), cb = normalize(cross(normal, ct)); cb *= sign(dot(cb, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) + 1e-4);
  normal = normalize(normal * cN.z + ct * cN.x + cb * cN.y);
}`;

export class RuinedCity {
  readonly group = new THREE.Group();
  readonly counts = { buildings: 0, boxes: 0, trees: 0 };
  private disposables: { dispose(): void }[] = [];
  private near: Box[] = [];
  private far: Box[] = [];
  private crowns: { x: number; y: number; z: number; w: number; h: number; yaw: number; c: THREE.Color }[] = [];
  private rand = mulberry32(21260);
  private ivy: THREE.Texture;
  private gy: (x: number, z: number) => number;

  constructor(private host: CityHost) {
    this.group.name = 'ruined-city';
    this.gy = (x, z) => host.futureHeight(x, z);
    const { color, aux } = facadeAtlas(), noise = noiseTexture();
    this.ivy = ivyTexture();
    this.disposables.push(color, aux, noise, this.ivy);
    const uniforms = { uAtlas: { value: color }, uAux: { value: aux }, uNoise: { value: noise }, uIvy: { value: this.ivy } };

    this.layoutBlocks();
    this.viaduct();
    const full = this.material(uniforms, false), lite = this.material(uniforms, true);
    this.emit(this.near, full, 'ruin-near', 560);
    this.emit(this.far, lite, 'ruin-far', 760);
    this.landmarks(full);
    for (const s of host.woodland) this.crown(s.x, this.gy(s.x, s.z) - 0.8, s.z, s.h * 1.15, s.h);
    this.emitCrowns();
    this.hills();
    this.group.traverse((o) => { o.castShadow = false; o.receiveShadow = false; o.matrixAutoUpdate = false; o.renderOrder = o.name === 'ruin-hills' ? 3 : o.name === 'ruin-near' ? 1 : 2; });   // after the forest, nearest first: hidden pixels are rejected before shading
    this.near = []; this.far = []; this.crowns = [];
  }

  private material(uniforms: Record<string, THREE.IUniform>, lite: boolean): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
    if (lite) m.defines = { ...m.defines, CITY_LITE: '' };
    m.customProgramCacheKey = () => 'ruined-city';
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_MAIN}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
        .replace('#include <map_fragment>', FRAG_SURFACE)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cMetal;')
        .replace('#include <normal_fragment_maps>', FRAG_NORMAL);
    };
    patchEraOnly(m, 8);
    this.disposables.push(m);
    return m;
  }

  // ---------------------------------------------------------------- layout
  private layoutBlocks(): void {
    const r = this.rand;
    for (let bz = CITY.z0; bz < CITY.z1 - PITCH; bz += PITCH) for (let bx = CITY.x0; bx < CITY.x1 - PITCH; bx += PITCH) {
      const near = bz < NEAR.z1 && bx > NEAR.x0 && bx < NEAR.x1, L = PITCH - STREET;
      const landmark = bx > 0 && bx < 250 && bz > 570 && bz < 760;                                   // station and tower stand here
      if (!landmark && r() > 0.07) {
        const roll = r(), gap = 2.5 + r() * 3;
        const lots: [number, number, number, number][] = roll < 0.16 ? [[0, 0, L, L]]
          : roll < 0.42 ? [[0, 0, L / 2, L], [L / 2, 0, L / 2, L]]
          : roll < 0.66 ? [[0, 0, L, L / 2], [0, L / 2, L * 0.6, L / 2], [L * 0.6, L / 2, L * 0.4, L / 2]]
          : [[0, 0, L / 2, L / 2], [L / 2, 0, L / 2, L / 2], [0, L / 2, L / 2, L / 2], [L / 2, L / 2, L / 2, L / 2]];
        for (const [lx, lz, lw, ld] of lots) {
          if (r() < 0.06) continue;
          this.building(bx + lx + lw / 2, bz + lz + ld / 2, lw - gap, ld - gap, near);
        }
      }
      this.greenBlock(bx, bz, near);
    }
  }

  private building(x: number, z: number, w: number, d: number, near: boolean): void {
    const r = this.rand, core = Math.exp(-(((x - 90) / 520) ** 2) - ((z - 700) / 430) ** 2);
    let floors = 3 + Math.floor(r() * r() * 7 + core * Math.pow(r(), 1.6) * 23);
    const small = Math.min(w, d) < 14; if (small) floors = Math.min(floors, 9);
    const nw = Math.max(2, Math.round(w * (0.78 + r() * 0.22) / BAY_W)), nd = Math.max(2, Math.round(d * (0.78 + r() * 0.22) / BAY_W));
    w = nw * BAY_W; d = nd * BAY_W;
    const H = floors * BAY_H + 1.2, roll = r(), seed = r(), base = this.gy(x, z) - 1.2;
    const kind: S = floors > 12 ? (roll < 0.45 ? S.Curtain : roll < 0.8 ? S.Ribbon : S.Balcony) : floors > 5 ? (roll < 0.38 ? S.Ribbon : roll < 0.72 ? S.Balcony : roll < 0.84 ? S.Curtain : S.Punched) : (roll < 0.55 ? S.Punched : roll < 0.85 ? S.Balcony : S.Ribbon);
    const tint = new THREE.Color().setHSL(0.07 + r() * 0.1, 0.02 + r() * 0.1, 0.6).multiplyScalar(1 + r() * 0.9);
    if (r() < 0.2) tint.setRGB(0.62, 0.72, 0.78);
    // a few have settled on their foundations and lean
    const lean = r() < 0.07 ? 0.05 + r() * 0.07 : (r() - 0.5) * 0.008, frame = new THREE.Matrix4().compose(new THREE.Vector3(x, base, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, (r() - 0.5) * 0.03, (r() - 0.5) * lean)), new THREE.Vector3(1, 1, 1));
    let bite = NO_BITE;
    const sx = r() < 0.5 ? -1 : 1, sz = r() < 0.75 ? -1 : 1;                                                    // mostly on the side facing the mountain
    if (r() < (near ? 0.68 : 0.5)) {
      const br = Math.min(H * 0.8, 7 + r() * 13), c = new THREE.Vector3(sx * w * (0.3 + r() * 0.2), H - Math.floor(r() * floors * 0.35) * BAY_H, sz * d * 0.5).applyMatrix4(frame);
      bite = [c.x, c.y, c.z, br];
    }
    const out = near ? this.near : this.far;
    const box = (ox: number, oy: number, oz: number, bw: number, bh: number, bd: number, k: S = kind, b = bite, rot?: THREE.Euler, top = H): void => {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(ox, oy, oz), new THREE.Quaternion().setFromEuler(rot ?? new THREE.Euler()), new THREE.Vector3(bw, bh, bd)).premultiply(frame);
      out.push({ m, info: [k, seed, top, oy], bite: b, tint });
    };
    this.counts.buildings++;

    // --- massing: plain, podium + tower, stepped, or L-shaped ---
    const shape = r();
    let tw = w, td = d, tx = 0, tz = 0, ty = 0;                                                                   // the volume that reaches the roof
    if (floors > 8 && shape < 0.5 && nw > 4 && nd > 4) {
      const pf = 2 + Math.floor(r() * 3), cut = r() < 0.5 ? 1 : 2;
      tw = (nw - cut) * BAY_W; td = (nd - cut) * BAY_W; ty = pf * BAY_H; tx = (r() - 0.5) * cut * BAY_W; tz = (r() - 0.5) * cut * BAY_W;
      box(0, 0, 0, w, ty + 1.2, d, S.Ribbon, NO_BITE);
    } else if (floors > 6 && shape < 0.75 && nw > 3) {
      const sf = Math.floor(floors * (0.5 + r() * 0.3)), n2 = Math.ceil(nw * 0.55);
      box(0, 0, 0, w, sf * BAY_H + 1.2, d, kind, NO_BITE);
      tw = n2 * BAY_W; tx = -sx * (w - tw) / 2; td = d - 0.5; ty = 0;
      if (bite !== NO_BITE) { const c = new THREE.Vector3(tx + sx * tw * 0.4, H, sz * td * 0.5).applyMatrix4(frame); bite = [c.x, c.y, c.z, bite[3] * 0.8]; }
    } else if (nw > 5 && nd > 5 && shape < 0.9) {
      tw = Math.ceil(nw / 2) * BAY_W; tx = -(w - tw) / 2;
      const d2 = Math.ceil(nd / 2) * BAY_W; box((w - BAY_W * (nw - Math.ceil(nw / 2))) / 2, 0, (d - d2) / 2, BAY_W * (nw - Math.ceil(nw / 2)), H - BAY_H, d2);
    }
    box(tx, ty, tz, tw, H - ty, td);

    const roofFree = bite === NO_BITE;
    if (near) {
      // floors and columns left standing inside the broken corner
      if (!roofFree) {
        const inner: [number, number, number, number] = [bite[0], bite[1], bite[2], bite[3] * 0.9], bare: [number, number, number, number] = [bite[0], bite[1], bite[2], bite[3] * 0.45];
        const from = Math.max(1, Math.floor((bite[1] - base - bite[3] * 1.3 - ty) / BAY_H)), to = Math.floor((H - ty) / BAY_H) - 1;
        for (let f = from; f <= to; f++) box(tx, ty + f * BAY_H - 0.32, tz, tw - 0.7, 0.32, td - 0.7, S.Concrete, inner);
        const y0 = ty + from * BAY_H - BAY_H, ch = H - y0 - 1.4;
        for (const cx of [-0.46, -0.16, 0.16, 0.46]) for (const cz of [-0.46, 0, 0.46]) if (cx * sx > -0.2 || cz * sz > 0) box(tx + cx * tw * 0.96, y0, tz + cz * td * 0.96, 0.6, ch, 0.6, S.Concrete, bare);
        for (let i = 0; i < 5; i++) box(sx * (w * 0.2 + r() * w * 0.35), r() * 1.5, sz * (d * 0.5 + 1 + r() * 4), 2 + r() * 5, 0.35, 2 + r() * 4, S.Concrete, NO_BITE, new THREE.Euler((r() - 0.5) * 1.1, r() * 3, (r() - 0.5) * 1.1));
      }
      // balcony slabs and party walls that really stand out from the facade
      if (kind === S.Balcony) for (let f = 1; f < 14 && ty + f * BAY_H < H - 2; f++) {
        if (r() < 0.12) continue;
        box(tx, ty + f * BAY_H - 0.1, tz + sz * (td / 2 + 0.55), tw * (r() < 0.2 ? 0.6 : 1), 0.22, 1.1, S.Concrete);
      }
      // roof plant: stair head, water tank, air handlers, mast
      box(tx - sx * tw * 0.25, H - 0.2, tz - sz * td * 0.22, 4.2, 3.1, 5, S.Concrete, bite, undefined, H + 3);
      if (r() < 0.7) box(tx - sx * tw * 0.05, H + 0.5, tz - sz * td * 0.3, 2.6, 2.3, 2.6, S.Rust, bite, new THREE.Euler(0, r(), r() < 0.3 ? 0.35 : 0), H + 4);
      for (let i = 0; i < 3; i++) if (r() < 0.6) box(tx + (r() - 0.5) * tw * 0.7, H - 0.1, tz + (r() - 0.5) * td * 0.7, 1.4 + r() * 1.6, 1.3, 1.2, S.Rust, bite, new THREE.Euler(0, r() * 3, 0), H + 2);
      if (r() < 0.35) box(tx - sx * tw * 0.3, H + 2, tz - sz * td * 0.2, 0.25, 8 + r() * 6, 0.25, S.Rust, NO_BITE, new THREE.Euler((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5), H + 14);
    } else if (r() < 0.5) box(tx - sx * tw * 0.2, H - 0.2, tz, 5, 3.4, 6, S.Concrete, bite, undefined, H + 3);
    // trees that seeded themselves on the roof
    const n = r() < 0.55 ? 1 + Math.floor(r() * (near ? 4 : 2)) : 0;
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3(tx - sx * tw * r() * 0.42, H - 0.3, tz - sz * td * (r() * 0.8 - 0.35)).applyMatrix4(frame), h = 3.5 + r() * 5;
      this.crown(p.x, p.y, p.z, h * (0.9 + r() * 0.4), h);
    }
  }

  private crown(x: number, y: number, z: number, w: number, h: number): void {
    const r = this.rand, k = 0.42 + r() * 0.34;
    this.crowns.push({ x, y, z, w, h, yaw: r() * Math.PI, c: new THREE.Color(k * (0.9 + r() * 0.25), k, k * (0.85 + r() * 0.35)) });
  }

  /** woodland taking over the streets and empty lots around one block */
  private greenBlock(bx: number, bz: number, near: boolean): void {
    const r = this.rand, L = PITCH - STREET, n = near ? 17 : 6;
    for (let i = 0; i < n; i++) {
      const along = r() * PITCH, off = -STREET * r(), side = r() < 0.5, x = bx + (side ? along : off), z = bz + (side ? off : along);
      const shrub = near && i > 10, h = shrub ? 2.5 + r() * 3 : near ? 8 + r() * 11 : 11 + r() * 11;
      this.crown(x, this.gy(x, z) - 0.6, z, h * (shrub ? 1.7 : near ? 0.95 : 1.35 + r() * 0.5), h);
    }
    if (near) for (let i = 0; i < 3; i++) { const x = bx + r() * L, z = bz + r() * L, h = 6 + r() * 9; this.crown(x, this.gy(x, z) - 0.6, z, h, h); }
  }

  /** the old elevated railway in front of the city: broken spans on concrete piers */
  private viaduct(): void {
    const r = this.rand, z = 366, span = 22, deck = 8.6, tint = new THREE.Color(1, 1, 1);
    const push = (x: number, y: number, zz: number, w: number, h: number, d: number, rot = new THREE.Euler(), k = S.Concrete, top = 12): void => {
      this.near.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, zz), new THREE.Quaternion().setFromEuler(rot), new THREE.Vector3(w, h, d)), info: [k, r(), top, 0], bite: NO_BITE, tint });
    };
    for (let x = NEAR.x0 - 180; x < NEAR.x1 + 180; x += span) {
      const g = this.gy(x, z) - 1.5, y = -13 + 13.5 + deck;                                                      // level deck, piers follow the ground
      push(x - span / 2, g, z, 1.6, y - g, 6.4); push(x - span / 2, y - 0.9, z, 2.2, 0.9, 8.6);
      const roll = r();
      if (roll < 0.17) { if (r() < 0.6) push(x + (r() - 0.5) * 4, g + 0.8, z + (r() - 0.5) * 3, span - 4, 1.2, 7.6, new THREE.Euler((r() - 0.5) * 0.3, (r() - 0.5) * 0.3, (r() - 0.5) * 0.25)); continue; }
      const drop = roll < 0.27 ? (r() < 0.5 ? -1 : 1) * Math.atan2(y - g - 2.2, span) : 0, rot = new THREE.Euler(0, 0, drop), yy = drop ? (y + g) / 2 : y;
      push(x, yy, z, span - 0.25, 1.2, 8, rot);
      if (drop) continue;
      for (const s of [-1, 1]) if (r() < 0.85) push(x, y + 1.2, z + s * 3.8, span - 0.25, 1.1, 0.25);
      if (r() < 0.45) { push(x - 6, y + 1.2, z + 3.4, 0.35, 6.5, 0.35, new THREE.Euler((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.4), S.Rust, 22); push(x - 6, y + 7, z + 1.4, 0.2, 0.2, 4.4, undefined, S.Rust, 22); }
    }
  }

  // ---------------------------------------------------------------- meshes
  private emit(list: Box[], mat: THREE.Material, name: string, cell: number): void {
    const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); unit.deleteAttribute('uv');
    const cells = new Map<string, Box[]>();
    for (const b of list) { const e = b.m.elements, k = `${Math.floor(e[12] / cell)}|${Math.floor(e[14] / cell)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(b); }
    for (const part of cells.values()) {
      const geo = new THREE.BufferGeometry();                                                                      // shares the box's buffers, adds its own instance data
      geo.setIndex(unit.index); geo.setAttribute('position', unit.attributes.position); geo.setAttribute('normal', unit.attributes.normal);
      const info = new Float32Array(part.length * 4), bite = new Float32Array(part.length * 4), tint = new Float32Array(part.length * 3);
      const mesh = new THREE.InstancedMesh(geo, mat, part.length);
      part.forEach((b, i) => { mesh.setMatrixAt(i, b.m); info.set(b.info, i * 4); bite.set(b.bite, i * 4); b.tint.toArray(tint, i * 3); });
      geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4)); geo.setAttribute('aBite', new THREE.InstancedBufferAttribute(bite, 4)); geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
      mesh.computeBoundingSphere(); mesh.name = name;
      this.group.add(mesh); this.disposables.push(geo, mesh);
    }
    this.counts.boxes += list.length;
  }

  /** Kyoto Tower with its spire snapped, the station hall and a five-storey pagoda losing its roofs */
  private landmarks(mat: THREE.Material): void {
    const parts: THREE.BufferGeometry[] = [], r = mulberry32(88);
    const add = (g: THREE.BufferGeometry, kind: S, circ: number, y0: number, h: number, top: number, at: THREE.Matrix4, bite = NO_BITE, tint = new THREE.Color(1, 1, 1)): void => {
      const geo = g.index ? g.toNonIndexed() : g, n = geo.attributes.position.count, uv = geo.attributes.uv, seed = r();
      const muv = new Float32Array(n * 2), info = new Float32Array(n * 4), bt = new Float32Array(n * 4), tn = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { muv.set([uv.getX(i) * circ, y0 + uv.getY(i) * h], i * 2); info.set([kind, seed, top, 0], i * 4); bt.set(bite, i * 4); tint.toArray(tn, i * 3); }
      geo.deleteAttribute('uv'); geo.applyMatrix4(at);
      geo.setAttribute('aMuv', new THREE.BufferAttribute(muv, 2)); geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 4)); geo.setAttribute('aBite', new THREE.BufferAttribute(bt, 4)); geo.setAttribute('aTint', new THREE.BufferAttribute(tn, 3));
      parts.push(geo);
    };
    const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);

    // tower: hotel block, tapering shaft, observation decks, broken spire
    const tx = 240, tz = 700, ty = this.gy(tx, tz) - 1;
    const biteT: [number, number, number, number] = [tx - 5, ty + 103, tz - 8, 7];
    add(box(BAY_W * 13, 31, BAY_W * 10), S.Ribbon, BAY_W * 13, 0, 31, 31, at(tx, ty, tz), [tx - 20, ty + 31, tz - 18, 14]);
    const shaft = [[6.6, 0], [4.6, 12], [3.7, 30], [3.3, 55], [3.5, 66]].map(([a, b]) => new THREE.Vector2(a, b));
    add(new THREE.LatheGeometry(shaft, 20), S.WhiteSteel, 24, 31, 66, 120, at(tx, ty + 31, tz));
    const deck = [[3.5, 0], [8.6, 3], [9.2, 4], [9.2, 5]].map(([a, b]) => new THREE.Vector2(a, b));
    add(new THREE.LatheGeometry(deck, 24), S.WhiteSteel, 50, 97, 5, 120, at(tx, ty + 97, tz), biteT, new THREE.Color(1, 1, 1));
    add(new THREE.CylinderGeometry(8.9, 8.9, 6.6, 24, 1, true).translate(0, 3.3, 0), S.Curtain, BAY_W * 16, 99, 6.6, 120, at(tx, ty + 102, tz), biteT);
    add(new THREE.LatheGeometry([[9.6, 0], [9.6, 0.8], [5.4, 3.4], [4.4, 6.5], [2.4, 8]].map(([a, b]) => new THREE.Vector2(a, b)), 24), S.WhiteSteel, 50, 108, 8, 122, at(tx, ty + 108.4, tz), biteT);
    add(new THREE.CylinderGeometry(0.7, 1.7, 13, 8).translate(0, 6.5, 0), S.Rust, 8, 112, 13, 132, at(tx, ty + 115, tz, 0, 0, -0.12));
    add(new THREE.CylinderGeometry(0.25, 0.7, 13, 6).translate(0, 6.5, 0), S.Rust, 4, 112, 13, 132, at(tx + 1.5, ty + 127, tz, 0.2, 0, -1.9));

    // station hall: long glass front, a deep collapse in the middle, the roof frame standing
    const sx = 110, sz = 640, sy = this.gy(sx, sz) - 1, sb: [number, number, number, number] = [sx - 18, sy + 44, sz - 30, 30];
    add(box(BAY_W * 50, 40, BAY_W * 14), S.Curtain, BAY_W * 50, 0, 40, 40, at(sx, sy, sz), sb, new THREE.Color(0.9, 0.95, 1));
    add(box(BAY_W * 14, 56, BAY_W * 12), S.Ribbon, BAY_W * 14, 0, 56, 56, at(sx - 66, sy, sz + 2), [sx - 84, sy + 58, sz - 22, 18]);
    for (let f = 1; f < 12; f++) add(box(BAY_W * 50 - 1, 0.5, BAY_W * 14 - 1), S.Concrete, 100, f * BAY_H, 0.5, 40, at(sx, sy + f * BAY_H, sz), [sb[0], sb[1], sb[2], 25]);
    for (let i = 0; i < 13; i++) add(box(0.7, 45, 0.7), S.Rust, 2, 0, 45, 60, at(sx - 84 + i * 14, sy, sz - 24.2, (r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.06), [sb[0], sb[1], sb[2], 17]);

    // pagoda (Tō-ji), mossy, upper roofs slipping
    const px = -260, pz = 980, py = this.gy(px, pz) - 0.6, wood = new THREE.Color(1.5, 0.95, 0.75);
    for (let t = 0; t < 5; t++) {
      const w = 10.5 - t * 1.25, y = py + t * 8.6, k = t > 2 ? 0.05 * (t - 2) : 0.01, lean = at(px + k * t * 8, y, pz, k * 0.6, 0, -k);
      add(box(w, 6.4, w), S.Timber, w * 4, t * 8.6, 6.4, 46, lean, t === 4 ? [px + 5, y + 8, pz - 5, 6] : NO_BITE, wood);
      const roof = new THREE.CylinderGeometry(w * 0.42, w * 1.22, 2.6, 4, 1).rotateY(Math.PI / 4).translate(0, 7.2, 0);
      add(roof, S.Timber, w * 6, t * 8.6 + 6, 3, 46, lean, t === 4 ? [px + 8, y + 8, pz - 8, 8] : NO_BITE);
    }
    const g = mergeGeometries(parts, false)!; parts.forEach((p) => p.dispose());
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'ruin-landmarks';
    this.group.add(mesh); this.disposables.push(g);
  }

  private emitCrowns(): void {
    const tex = crownTexture(), card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), geo = mergeGeometries([card, card.clone().rotateY(Math.PI / 2)], false)!;
    const m = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide });
    m.customProgramCacheKey = () => 'ruined-crowns';
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrownN;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
  vec3 cp = instanceMatrix[3].xyz; float pick = fract(sin(dot(cp.xz, vec2(12.9898, 78.233))) * 43758.5453);
  vMapUv.x = (clamp(vMapUv.x, 0.01, 0.99) + floor(pick * 4.0)) * 0.25;
  vCrownN = normalize(normalize(mat3(instanceMatrix) * vec3(position.x, 0.0, position.z) + 1e-4) * abs(position.x + position.z) * 1.7 + vec3(0.0, 0.35 + 0.75 * position.y, 0.0));   // rounded, up-lit crown`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrownN;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(vCrownN, 0.0)).xyz);');
    };
    patchEraOnly(m, 8);
    const cells = new Map<string, typeof this.crowns>(), CELL = 760;
    for (const c of this.crowns) { const k = `${Math.floor(c.x / CELL)}|${Math.floor(c.z / CELL)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(c); }
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const list of cells.values()) {
      const mesh = new THREE.InstancedMesh(geo, m, list.length);
      list.forEach((c, i) => { mesh.setMatrixAt(i, mm.compose(p.set(c.x, c.y, c.z), q.setFromAxisAngle(Y, c.yaw), s.set(c.w, c.h, c.w))); mesh.setColorAt(i, c.c); });
      mesh.computeBoundingSphere(); mesh.name = 'ruin-crowns'; this.group.add(mesh); this.disposables.push(mesh);
    }
    this.counts.trees = this.crowns.length;
    this.disposables.push(tex, geo, m);
  }

  /** wooded ridges all around, starting under the rim of the walkable terrain mesh, so no direction ends in an empty plain */
  private hills(): void {
    const b = this.host.bounds, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, hx = (b.x1 - b.x0) / 2 + 1330, hz = (b.z1 - b.z0) / 2 + 1330;
    const A = 240, R = 15, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i <= A; i++) {
      const a = i / A * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), r0 = Math.min(hx / Math.max(Math.abs(dx), 1e-4), hz / Math.max(Math.abs(dz), 1e-4));
      const south = smooth(0.35, 0.75, dz), inner = this.gy(cx + dx * r0, cz + dz * r0) - 3;
      for (let j = 0; j <= R; j++) {
        const t = j / R, r = r0 + (3350 - r0) * Math.pow(t, 1.15), x = cx + dx * r, z = cz + dz * r, o = r - r0;
        const ridge = 1 - Math.abs(fbm(x * 0.0016 + 9, z * 0.0016 - 4, 4)) * 3.1, start = 520 * south;
        const rise = smooth(start, start + 900, o), h = inner + rise * ((120 - 25 * south) + 210 * Math.max(0, ridge) + 60 * fbm(x * 0.006, z * 0.006, 3)) + 12 * smooth(0, 200, o) * fbm(x * 0.02, z * 0.02, 3);
        pos.push(x, h, z); uv.push(x / 46, z / 46);
        const k = 1.5 + 0.9 * fbm(x * 0.004, z * 0.004, 3); col.push(k * 1.02, k * 1.05, k * 0.95);
        if (i < A && j < R) { const p = i * (R + 1) + j; idx.push(p, p + R + 1, p + 1, p + 1, p + R + 1, p + R + 2); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(5) < 0) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); } g.computeVertexNormals(); }
    const m = new THREE.MeshLambertMaterial({ map: this.ivy, vertexColors: true });
    patchEraOnly(m, 8);
    const mesh = new THREE.Mesh(g, m); mesh.name = 'ruin-hills';
    this.group.add(mesh); this.disposables.push(g, m);
  }

  dispose(): void { this.disposables.forEach((d) => d.dispose()); this.disposables.length = 0; }
}
