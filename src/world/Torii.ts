import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../core/Geo';
import type { Mats } from '../materials/Materials';
import { PART } from '../materials/GateBuild';
import { gateShadowMaterial, patchGatePresence } from '../materials/Weathering';
import type { GateRuins } from './GateRuins';
import { GateBuildFX, type GateSpot } from './GateBuildFX';

export interface ToriiParts { red: THREE.BufferGeometry; black: THREE.BufferGeometry; inscr: THREE.BufferGeometry | null }

/**
 * Myōjin torii. Unit u=1 is the Senbon size (pillar centres ±1.45 m, nuki underside 3.3 m so even the
 * 0.97x height variant keeps >= 3.2 m clearance; inner width >= 2.5 m). u scales the Ōtorii.
 * Local axes: x across, y up, z along the path (+z = uphill-facing reverse side, carries the inscription).
 * Every vertex carries `aPart`, the building step it belongs to (materials/GateBuild.ts).
 */
export function buildToriiParts(u = 1, withInscr = true): ToriiParts {
  const half = 1.45 * u, rb = 0.15 * u, rt = 0.133 * u, H = 3.94 * u;
  const tilt = Math.atan(0.067 / 3.94); // ~1° kōbai (inward lean)
  const tan = Math.tan(tilt);
  const axisX = (y: number) => half - y * tan;
  const rAt = (y: number) => rb + (rt - rb) * ((y + 0.15 * u) / (H + 0.15 * u));
  const red = new GeoBuilder(), black = new GeoBuilder(), ins = new GeoBuilder();

  for (const sg of [-1, 1]) {
    const y0 = -0.15 * u; // buried below the stone so nothing floats
    const len = (H - y0) / Math.cos(tilt), cy = (H + y0) / 2;
    red.add('pillar', new THREE.CylinderGeometry(rt, rb, len, 12, 1), [sg * axisX(cy), cy, 0], [0, 0, sg * tilt]);
    // nemaki: black lacquered base, bottom 0.45 m (scaled)
    const nh = 0.45 * u - y0, ny = y0 + nh / 2;
    black.add('pillar', new THREE.CylinderGeometry(rAt(0.45 * u) * 1.05, rAt(y0) * 1.06, nh / Math.cos(tilt), 12, 1), [sg * axisX(ny), ny, 0], [0, 0, sg * tilt]);
    // kusabi wedge on the pillar's outer side, in line with the nuki
    const wy = 3.4 * u, wx = axisX(wy) + rAt(wy) + 0.09 * u;
    const sh = new THREE.Shape();
    sh.moveTo(-0.09 * u, -0.13 * u); sh.lineTo(0.1 * u, -0.085 * u); sh.lineTo(0.1 * u, 0.085 * u); sh.lineTo(-0.09 * u, 0.13 * u); sh.closePath();
    const wg = new THREE.ExtrudeGeometry(sh, { depth: 0.2 * u, bevelEnabled: true, bevelSize: 0.008 * u, bevelThickness: 0.008 * u, bevelSegments: 1 });
    wg.translate(0, 0, -0.1 * u);
    black.add('nuki', wg, [sg * wx, wy, 0], [0, sg < 0 ? Math.PI : 0, 0]);
    if (withInscr) {
      const yc = 1.7 * u;
      const patch = new THREE.CylinderGeometry(rAt(2.7 * u) + 0.004 * u, rAt(0.7 * u) + 0.004 * u, 2.0 * u, 8, 1, true, -0.62, 1.24);
      ins.add('pillar', patch, [sg * axisX(yc), yc, 0], [0, 0, sg * tilt]);
    }
  }
  // nuki tie beam, protruding past both pillars
  const nL = 2 * (axisX(3.4 * u) + rb + 0.55 * u);
  red.box('nuki', nL, 0.2 * u, 0.24 * u, [0, 3.4 * u, 0], [0, 0, 0], 0.012 * u);
  // gakuzuka strut + black plaque
  red.box('shimaki', 0.16 * u, 0.3 * u, 0.2 * u, [0, 3.65 * u, 0], [0, 0, 0], 0.01 * u);
  black.box('shimaki', 0.34 * u, 0.3 * u, 0.04 * u, [0, 3.65 * u, 0.12 * u], [0, 0, 0], 0.008 * u);
  black.box('shimaki', 0.34 * u, 0.3 * u, 0.04 * u, [0, 3.65 * u, -0.12 * u], [0, 0, 0], 0.008 * u);
  // shimaki
  red.box('shimaki', 2 * axisX(3.87 * u) + 1.4 * u, 0.14 * u, 0.27 * u, [0, 3.87 * u, 0], [0, 0, 0], 0.012 * u);
  // kasagi: curved-up lintel, extruded silhouette with bevel; black end caps
  const Lh = half + 1.0 * u, y0 = 3.94 * u;
  const lift = (x: number) => 0.34 * u * Math.pow(Math.abs(x) / Lh, 2.2);
  const thick = (x: number) => 0.3 * u + 0.06 * u * (Math.abs(x) / Lh);
  const kasagi = (xa: number, xb: number, grow: number, depth: number): THREE.ExtrudeGeometry => {
    const n = 10, s = new THREE.Shape();
    for (let i = 0; i <= n; i++) { const x = xa + ((xb - xa) * i) / n; const y = y0 + lift(x) - grow; i ? s.lineTo(x, y) : s.moveTo(x, y); }
    for (let i = n; i >= 0; i--) { const x = xa + ((xb - xa) * i) / n; s.lineTo(x, y0 + lift(x) + thick(x) + grow); }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.02 * u, bevelThickness: 0.02 * u, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -depth / 2);
    return g;
  };
  red.add('kasagi', kasagi(-Lh, Lh, 0, 0.44 * u));
  black.add('kasagi', kasagi(Lh - 0.24 * u, Lh + 0.012 * u, 0.014 * u, 0.462 * u));
  black.add('kasagi', kasagi(-Lh - 0.012 * u, -Lh + 0.24 * u, 0.014 * u, 0.462 * u));
  const join = (b: GeoBuilder): THREE.BufferGeometry => {
    const list = b.keys().map((k) => { const g = b.merge(k)!; g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(PART[k as keyof typeof PART]), 1)); return g; });
    b.dispose(); return mergeGeometries(list)!;
  };
  return { red: join(red), black: join(black), inscr: withInscr ? join(ins) : null };
}

// ---------- donor inscription atlas ----------
const DONORS = ['山田商店', '稲荷講', '京都製菓', '伏見酒造', '松本工業', '田中建設', '木村運送', '中村医院', '小林呉服店', '佐藤鉄工所',
  '高橋製麺', '渡辺薬局', '吉田電機', '加藤青果', '清水木材', '山本畳店', '井上食品', '森田印刷', '岡田園', '西村屋'];
const KANJI = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
export const ATLAS_COLS = 8, ATLAS_ROWS = 2, ATLAS_CELLS = ATLAS_COLS * ATLAS_ROWS;

/** Crisp procedural kanji (fictional donor names) – vertical columns on 16 cells of a 1024² atlas. */
export function makeInscriptionAtlas(): THREE.CanvasTexture {
  const W = 1024, cw = W / ATLAS_COLS, ch = W / ATLAS_ROWS;
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, W);
  g.fillStyle = '#000';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < ATLAS_CELLS; i++) {
    const shaderRow = Math.floor(i / ATLAS_COLS), canvasRow = ATLAS_ROWS - 1 - shaderRow;
    const x0 = (i % ATLAS_COLS) * cw, y0 = canvasRow * ch;
    const name = '奉納' + DONORS[(i * 7 + 3) % DONORS.length];
    g.font = '700 46px "Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","MS Mincho",serif';
    [...name].forEach((chr, k) => g.fillText(chr, x0 + cw * 0.62, y0 + 44 + k * 52));
    g.font = '500 24px "Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","MS Mincho",serif';
    const date = '令和' + KANJI[1 + (i % 6)] + '年' + KANJI[1 + ((i * 3) % 9)] + '月吉日';
    [...date].forEach((chr, k) => g.fillText(chr, x0 + cw * 0.2, y0 + 70 + k * 30));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function inscriptionMaterial(atlas: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: atlas, color: 0x000000, roughness: 0.55, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aInscr;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
vMapUv = (vMapUv + vec2(mod(aInscr, ${ATLAS_COLS}.0), floor(aInscr / ${ATLAS_COLS}.0))) * vec2(${(1 / ATLAS_COLS).toFixed(5)}, ${(1 / ATLAS_ROWS).toFixed(5)});
#endif`);
  };
  m.customProgramCacheKey = () => 'inscr';
  patchGatePresence(m, 0.97, 0.99);
  return m;
}

export interface ToriiInstance {
  x: number; y: number; z: number; yaw: number;
  w?: number; h?: number; roll?: number; pitch?: number;
  weather?: number; moss?: number; inscr?: number;
  /** era presence bits (1 Modern, 2 Edo, 4 Meiji, 8 Reclaimed Future) */
  mask?: number;
}

/** InstancedMesh set (red / black / inscription) sharing one instance matrix + per-instance attributes. */
export class ToriiSet {
  readonly group = new THREE.Group();
  readonly count: number;
  private geos: THREE.BufferGeometry[] = [];
  private meshes: THREE.InstancedMesh[] = [];
  private attrs: THREE.InstancedBufferAttribute[] = [];
  private src: { mat: Float32Array; masks: Float32Array; vals: Float32Array[] };

  constructor(private list: ToriiInstance[], mats: Mats, atlas: THREE.Texture | null, rand: () => number, shadow: THREE.Material) {
    const n = (this.count = list.length);
    const parts = buildToriiParts(1, !!atlas);
    this.geos.push(parts.red, parts.black);
    const aW = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    const aM = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    const aS = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    const aT = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    const aI = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    const aE = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    const red = new THREE.InstancedMesh(parts.red, mats.vermI, n);
    const blk = new THREE.InstancedMesh(parts.black, mats.blackI, n);
    const meshes: THREE.InstancedMesh[] = [red, blk];
    if (parts.inscr && atlas) {
      this.geos.push(parts.inscr);
      meshes.push(new THREE.InstancedMesh(parts.inscr, inscriptionMaterial(atlas), n));
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    list.forEach((t, i) => {
      const w = t.w ?? 0.98 + rand() * 0.08, h = t.h ?? 0.97 + rand() * 0.08;
      const roll = t.roll ?? (rand() - 0.5) * 2 * THREE.MathUtils.degToRad(1.5);
      const pitch = t.pitch ?? (rand() - 0.5) * 2 * THREE.MathUtils.degToRad(1.0);
      e.set(pitch, t.yaw, roll, 'YXZ');
      q.setFromEuler(e);
      p.set(t.x, t.y, t.z);
      m4.compose(p, q, s.set(w, h, w));
      for (const m of meshes) m.setMatrixAt(i, m4);
      aW.setX(i, t.weather ?? rand()); aM.setX(i, t.moss ?? 0.1 + rand() * 0.4);
      aS.setX(i, w); aT.setX(i, roll); aI.setX(i, t.inscr ?? Math.floor(rand() * ATLAS_CELLS));
      aE.setX(i, t.mask ?? 15);
    });
    this.attrs = [aW, aM, aS, aT, aI, aE];
    this.src = { mat: new Float32Array(red.instanceMatrix.array as Float32Array), masks: new Float32Array(aE.array), vals: this.attrs.map((a) => new Float32Array(a.array)) };
    this.meshes = meshes;
    for (const m of meshes) {
      const g = m.geometry;
      g.setAttribute('aWeathering', aW); g.setAttribute('aMossFactor', aM);
      g.setAttribute('aScale', aS); g.setAttribute('aTilt', aT); g.setAttribute('aInscr', aI); g.setAttribute('aEraMask', aE);
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      m.castShadow = m !== meshes[2]; m.receiveShadow = true; m.customDepthMaterial = shadow;
      m.frustumCulled = true;
      this.group.add(m);
    }
    red.name = 'torii-red';
  }

  /** Compact the instance buffers to gates present in any era of `bits` (shadows/culling stay correct). */
  applyEras(bits: number): void {
    const { mat, masks, vals } = this.src;
    let j = 0;
    for (let i = 0; i < this.count; i++) {
      if (!(masks[i] & bits)) continue;
      for (const m of this.meshes) (m.instanceMatrix.array as Float32Array).set(mat.subarray(i * 16, i * 16 + 16), j * 16);
      this.attrs.forEach((a, k) => ((a.array as Float32Array)[j] = vals[k][i]));
      j++;
    }
    for (const m of this.meshes) { m.count = j; m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); m.boundingSphere!.radius += 3; }   // room for beams being lowered
    for (const a of this.attrs) a.needsUpdate = true;
  }

  /** position, era mask and building seed of every gate in the set */
  spots(): GateSpot[] { return this.list.map((t, i) => ({ x: t.x, y: t.y, z: t.z, yaw: t.yaw, mask: t.mask ?? 15, seed: this.src.vals[0][i] })); }
  /** instances currently sent to the GPU */
  get drawn(): number { return this.meshes[0].count; }

  dispose(): void { this.geos.forEach((g) => g.dispose()); }
}

/** All gates of the mountain (whole ones in cells, ruined ones in parts), driven together by the era manager. */
export class ToriiGroup {
  readonly group = new THREE.Group();
  readonly fx: GateBuildFX;
  private shadow: THREE.Material = gateShadowMaterial();
  private from = 0;
  constructor(cells: ToriiInstance[][], mats: Mats, atlas: THREE.Texture, rand: (cell: number) => () => number, readonly ruins: GateRuins) {
    this.sets = cells.map((list, i) => new ToriiSet(list, mats, atlas, rand(i), this.shadow));
    for (const s of this.sets) this.group.add(s.group);
    ruins.useShadow(this.shadow);
    this.fx = new GateBuildFX([...this.sets.flatMap((s) => s.spots()), ...ruins.spots()]);
  }
  private sets: ToriiSet[];
  applyEras(bits: number): void { for (const s of this.sets) s.applyEras(bits); this.ruins.applyEras(bits); }
  settle(era: number): void { this.ruins.settle(era); }
  begin(a: number, b: number, origin: THREE.Vector3): void { this.from = a; this.fx.begin(a, b, origin); }
  animate(a: number, b: number, mix: number, origin: THREE.Vector3, reach: number, cam: THREE.Vector3): void { this.ruins.animate(a, b, mix, origin, reach, cam); this.fx.step(this.from, mix, cam); }
  /** gates drawn right now; equals `fx.count(era)` whenever no time travel is running */
  get drawn(): number { return this.sets.reduce((n, s) => n + s.drawn, 0) + this.ruins.drawn; }
  dispose(): void { for (const s of this.sets) s.dispose(); this.shadow.dispose(); }
}

/** Static single Ōtorii (non-instanced), built at scale u. */
export function buildOtorii(u: number, mats: Mats): THREE.Group {
  const p = buildToriiParts(u, false);
  const g = new THREE.Group();
  const a = new THREE.Mesh(p.red, mats.verm), b = new THREE.Mesh(p.black, mats.black);
  a.castShadow = b.castShadow = a.receiveShadow = b.receiveShadow = true;
  g.add(a, b);
  return g;
}
