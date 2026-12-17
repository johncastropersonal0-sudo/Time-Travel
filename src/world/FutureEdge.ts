import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, fbm } from '../core/noise';
import type { Mats } from '../materials/Materials';
import { ERA_STONE, ERA_TREE } from '../materials/Materials';
import { patchWeathering, patchEraOnly } from '../materials/Weathering';
import { chunked, type Item } from './Undergrowth';
import type { Colliders } from '../core/Colliders';

/**
 * The far edge of the Reclaimed Future, seen from inside. The player is never blocked by a wall: the whole mountain, the grassland and
 * the hillsides are walkable. Only at the very rim does the land close up with things that belong in the world: dense bamboo, rock
 * faces, fallen cedars and collapsed stone walls. Beyond that stand layered treelines on the ridge, so the horizon is forest, not void.
 *
 * Everything here is separate from the 1,900 cedars (none of them is touched) and casts no shadows.
 */
export interface EdgeHost {
  heightAt(x: number, z: number): number;
  colliders: Colliders;
  mats: Mats;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  far: number;
}

const ERA_MASK = 8;
const tone = (rand: () => number, r: number, g: number, b: number, j = 0.14): THREE.Color =>
  new THREE.Color(r * (1 - j + rand() * 2 * j), g * (1 - j + rand() * 2 * j), b * (1 - j + rand() * 2 * j));

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Bamboo: an opaque green block (culms sample it) plus slender lance-leaf sprays on a transparent ground. */
export function bambooTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (c) => {
    const rand = mulberry32(88);
    c.clearRect(0, 0, 256, 256);
    c.fillStyle = '#7d9441'; c.fillRect(0, 0, 14, 14);                                    // culm texel (uv ~ 0.03, 0.97)
    for (let s = 0; s < 3; s++) {                                                          // three sprays side by side
      const ox = 20 + s * 78, oy = 240;
      for (let i = 0; i < 17; i++) {
        const a = -Math.PI / 2 + (rand() - 0.5) * 2.5, len = 46 + rand() * 62, w = 5 + rand() * 4;
        const x0 = ox + 30, y0 = oy - rand() * 60, x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
        const nx = -Math.sin(a), ny = Math.cos(a), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        const g = c.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, '#4a6a2a'); g.addColorStop(1, `hsl(${78 + rand() * 18},${44 + rand() * 12}%,${30 + rand() * 14}%)`);
        c.fillStyle = g;
        c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx + nx * w, my + ny * w, x1, y1); c.quadraticCurveTo(mx - nx * w, my - ny * w, x0, y0); c.fill();
        c.strokeStyle = 'rgba(210,225,150,0.35)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      }
    }
  });
}

/** A cedar painted bough by bough (drooping branches fringed with needles, lit from above) for the far treeline cards; tinted per instance. */
function cedarCardTexture(): THREE.CanvasTexture {
  return canvasTex(256, 512, (c) => {
    const rand = mulberry32(512);
    c.clearRect(0, 0, 256, 512); c.lineCap = 'round';
    c.fillStyle = '#4a4640'; c.beginPath(); c.moveTo(127, 16); c.lineTo(122, 512); c.lineTo(134, 512); c.lineTo(129, 16); c.fill();
    const N = 300;
    for (let i = 0; i < N; i++) {
      const t = 1 - i / N, y = 18 + Math.pow(t, 0.92) * 440, reach = (7 + Math.pow(t, 0.8) * 98) * (0.55 + rand() * 0.55), f = (rand() * 2 - 1);      // f: how far the bough points sideways
      const len = reach * f, y1 = y + Math.abs(len) * 0.28 + 8 + rand() * 12, front = 1 - Math.abs(f);
      for (let k = 0; k < 13; k++) {
        const u = (k + rand()) / 13, x = 128 + len * u, yy = y + (y1 - y) * u * u - Math.abs(len) * 0.1 * u * (1 - u), l = (5 + rand() * 11) * (1 - 0.45 * u), sh = 78 + 95 * u + 45 * front + rand() * 40;
        c.strokeStyle = `rgb(${sh | 0},${sh | 0},${(sh * 0.94) | 0})`; c.lineWidth = 2.6 + rand() * 2.4;
        c.beginPath(); c.moveTo(x, yy); c.lineTo(x + Math.sign(len) * (1 + rand() * 6), yy + l); c.stroke();
      }
    }
    for (let k = 0; k < 9; k++) { c.strokeStyle = '#b8b8ae'; c.lineWidth = 2; c.beginPath(); c.moveTo(128, 6 + k * 4); c.lineTo(128 + (rand() - 0.5) * (4 + k * 2), 12 + k * 4.5); c.stroke(); }
  });
}

/** One bamboo clump: several tapered, slightly leaning culms with nodes, topped with crossed leaf cards. Vertex colour carries the culm tint. */
export function bambooClumpGeometry(rand: () => number, culms = 6): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < culms; i++) {
    const h = 7.5 + rand() * 4.5, r = 0.05 + rand() * 0.025, a = rand() * Math.PI * 2, d = rand() * 0.9;
    const lx = (rand() - 0.5) * 0.16, lz = (rand() - 0.5) * 0.16, base = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
    const cyl = new THREE.CylinderGeometry(r * 0.62, r, h, 5, 7, true).translate(0, h / 2, 0);
    // nodes: slight swelling every 1.1 m
    const pos = cyl.attributes.position;
    for (let k = 0; k < pos.count; k++) { const y = pos.getY(k), sw = 1 + 0.22 * Math.pow(Math.abs(Math.sin(y * Math.PI / 1.1)), 14); pos.setX(k, pos.getX(k) * sw); pos.setZ(k, pos.getZ(k) * sw); }
    e.set(lz, 0, -lx); q.setFromEuler(e); m.compose(base, q, s); cyl.applyMatrix4(m);
    const uv = cyl.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.03, 0.97);
    const col = new Float32Array(pos.count * 3), tint = new THREE.Color().setHSL(0.2 + rand() * 0.04, 0.4, 0.34 + rand() * 0.08);
    for (let k = 0; k < pos.count; k++) col.set([tint.r, tint.g, tint.b], k * 3);
    cyl.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(cyl.toNonIndexed());
    // leaf sprays near the top (crossed cards)
    const top = new THREE.Vector3(base.x + lx * h, h, base.z + lz * h);
    for (let k = 0; k < 4; k++) {
      const y = h * (0.62 + k * 0.1) + rand() * 0.3, f = y / h;
      const sprayW = 2.3 + rand() * 0.9, sprayH = 1.7 + rand() * 0.6;
      for (let c2 = 0; c2 < 2; c2++) {
        const pl = new THREE.PlaneGeometry(sprayW, sprayH);
        const uvs = pl.attributes.uv, sx = Math.floor(rand() * 3);
        for (let j = 0; j < uvs.count; j++) uvs.setXY(j, (20 + sx * 78 - 6 + uvs.getX(j) * 76) / 256, (uvs.getY(j) * 0.9 + 0.08) * 0.85 + 0.0);
        pl.rotateY(c2 * Math.PI / 2 + rand() * 1.2).rotateX((rand() - 0.5) * 0.5);
        pl.translate(base.x + (top.x - base.x) * f + (rand() - 0.5) * 0.5, y, base.z + (top.z - base.z) * f + (rand() - 0.5) * 0.5);
        const lc = new Float32Array(pl.attributes.position.count * 3); const lt = new THREE.Color().setHSL(0.24 + rand() * 0.05, 0.45, 0.62 + rand() * 0.2);
        for (let j = 0; j < pl.attributes.position.count; j++) lc.set([lt.r, lt.g, lt.b], j * 3);
        pl.setAttribute('color', new THREE.BufferAttribute(lc, 3));
        parts.push(pl.toNonIndexed());
      }
    }
  }
  for (const g of parts) { g.deleteAttribute('normal'); }
  const merged = mergeGeometries(parts.map((g) => { g.setIndex(null); return g; }), false)!;
  merged.computeVertexNormals();
  for (let i = 0; i < merged.attributes.normal.count; i++) { merged.attributes.normal.setXYZ(i, 0, 1, 0); }   // soft, up-lit foliage normals
  return merged;
}

/** A noise-displaced rock: smooth welded icosphere, flattened, with ledges. */
function rockGeometry(seed: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm(v.x * 1.6 + seed, v.y * 1.6 + seed * 0.7, 3) * 0.55 + fbm(v.z * 3.1 - seed, v.x * 3.1, 2) * 0.16;
    const ledge = Math.round(v.y * 4) / 4 * 0.12;                                        // faint strata
    const r = 1 + n + ledge * 0.4;
    pos.setXYZ(i, v.x * r * 1.0, v.y * r * 0.85, v.z * r * 1.0);
  }
  g.computeVertexNormals();
  // triplanar-ish uv so the stone texture reads
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) uv[i * 2] = pos.getX(i) * 0.5 + pos.getZ(i) * 0.3, uv[i * 2 + 1] = pos.getY(i) * 0.5 + pos.getZ(i) * 0.3;
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

interface Cull { obj: THREE.Object3D; x: number; z: number; r: number; max: number }

export class FutureEdge {
  readonly group = new THREE.Group();
  readonly counts = { bamboo: 0, rocks: 0, logs: 0, walls: 0, colliders: 0, treeline: 0 };
  /** where the slope behind the rim needs undergrowth between the conifers (planted by RuinedCity, which owns the broadleaf crowns) */
  readonly woodland: { x: number; z: number; h: number }[] = [];
  private culls: Cull[] = [];
  private t = 0;
  private disposables: { dispose(): void }[] = [];

  constructor(private w: EdgeHost) {
    this.group.name = 'future-edge';
    const { x0, x1, z0, z1 } = w.bounds, far = w.far;
    const d0 = far - 22;                                                                   // the barrier hugs this contour of the authored rectangle
    const W = x1 - x0, H = z1 - z0, A = Math.PI / 2 * d0;
    const L = 2 * W + 2 * H + 4 * A;
    /** point on the closed contour at arc-length s, shifted `lat` metres outward along its normal */
    const at = (s: number, lat: number): { x: number; z: number; nx: number; nz: number; south: number } => {
      s = ((s % L) + L) % L;
      const segs: [number, (u: number) => [number, number, number]][] = [
        [W, (u) => [x0 + u, z0, -90]], [A, (u) => [x1, z0, -90 + (u / A) * 90]],
        [H, (u) => [x1, z0 + u, 0]], [A, (u) => [x1, z1, (u / A) * 90]],
        [W, (u) => [x1 - u, z1, 90]], [A, (u) => [x0, z1, 90 + (u / A) * 90]],
        [H, (u) => [x0, z1 - u, 180]], [A, (u) => [x0, z0, 180 + (u / A) * 90]],
      ];
      for (const [len, f] of segs) {
        if (s <= len) {
          const [cx, cz, ang] = f(s), a = ang * Math.PI / 180, nx = Math.cos(a), nz = Math.sin(a), R = d0 + lat;
          return { x: cx + nx * R, z: cz + nz * R, nx, nz, south: Math.max(0, nz) };
        }
        s -= len;
      }
      return { x: x0, z: z0 - d0, nx: 0, nz: -1, south: 0 };
    };

    const rand = mulberry32(60606);
    this.buildBarrier(at, L, rand);
    this.buildTreelines(at, L, rand);
    this.group.traverse((o) => { o.castShadow = false; });
  }

  private place(it: Item[], geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cell: number, max: number): void {
    const grp = chunked(geo, mat, it, name, cell);
    grp.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isInstancedMesh) return;
      m.receiveShadow = false;
      const bs = m.boundingSphere!;
      this.culls.push({ obj: m, x: bs.center.x, z: bs.center.z, r: bs.radius, max });
    });
    this.group.add(grp);
  }

  private buildBarrier(at: (s: number, lat: number) => { x: number; z: number; nx: number; nz: number; south: number }, L: number, rand: () => number): void {
    const { w } = this, mats = w.mats;
    const gy = (x: number, z: number): number => w.heightAt(x, z);
    const Y = new THREE.Vector3(0, 1, 0);

    // ---- materials: era-masked (mask 8) so the wave never shows them in other eras ----
    const bamboo = new THREE.MeshPhysicalMaterial({ color: 0x7f8c6c, map: bambooTexture(), roughness: 0.7, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true, envMapIntensity: 0.5 });
    bamboo.sheen = 0.5; bamboo.sheenRoughness = 0.6; bamboo.sheenColor.set(0xb6d58a);
    patchWeathering(bamboo, { worldUV: 1, ownUV: true, instanced: false, moss: 0, weather: 0.05, wind: true, windK: 0.05, flutter: true, sss: 1.4, mask: ERA_MASK, era: ERA_TREE });
    const rockM = new THREE.MeshStandardMaterial({ color: 0xe4e0d2, roughness: 0.92, map: mats.stoneI.map, normalMap: mats.stoneI.normalMap, roughnessMap: mats.stoneI.roughnessMap });
    patchWeathering(rockM, { worldUV: 0.32, instanced: false, moss: 0.7, weather: 0.5, contact: true, mask: ERA_MASK, era: ERA_STONE });
    const logM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: mats.trunk.map, normalMap: mats.trunk.normalMap, roughnessMap: mats.trunk.roughnessMap });
    patchWeathering(logM, { worldUV: 0.5, instanced: false, moss: 0.9, weather: 0.7, contact: true, mask: ERA_MASK, era: ERA_TREE });
    const wallM = new THREE.MeshStandardMaterial({ color: 0xa8a69c, roughness: 0.95, map: mats.stoneI.map, normalMap: mats.stoneI.normalMap, roughnessMap: mats.stoneI.roughnessMap });
    patchWeathering(wallM, { worldUV: 0.6, instanced: false, moss: 1.0, weather: 0.8, contact: true, mask: ERA_MASK, era: ERA_STONE });
    this.disposables.push(bamboo, rockM, logM, wallM);

    const bamboos: Item[] = [], rocks: Item[] = [], logs: Item[] = [], walls: Item[] = [];
    const col = this.w.colliders;

    // ---- ring of colliders (never a hard wall from far away: only reachable at the rim, and made of the visible rocks/clumps) ----
    for (let s = 0; s < L; s += 1.7) {
      const p = at(s + rand() * 0.4, (rand() - 0.5) * 1.2);
      col.addCircle(p.x, p.z, 1.45, ERA_MASK_BITS);
      this.counts.colliders++;
    }

    // ---- the band: bamboo thickets with rock faces, fallen cedars and collapsed walls scattered through it ----
    for (let s = 0; s < L; s += 2.3) {
      for (let row = 0; row < 4; row++) {
        const lat = -6 + row * 5 + (rand() - 0.5) * 4, p = at(s + rand() * 2.3, lat);
        const y = gy(p.x, p.z), sc = (0.85 + rand() * 0.55) * (1 - 0.35 * p.south);
        bamboos.push({ x: p.x, y: y - 0.1, z: p.z, yaw: rand() * 6.28, sx: sc, sy: sc * (0.85 + rand() * 0.4), sz: sc, c: tone(rand, 1, 1, 1, 0.12) });
      }
    }
    for (let s = 0; s < L; s += 7) {
      const p = at(s + rand() * 7, (rand() - 0.4) * 16);
      const y = gy(p.x, p.z), r = 1.5 + Math.pow(rand(), 1.8) * 4.0, big = rand() < 0.22;
      rocks.push({ x: p.x, y: y + r * 0.1, z: p.z, yaw: rand() * 6.28, sx: r * (big ? 1.5 : 1), sy: r * (big ? 1.25 : 0.8), sz: r * (big ? 1.3 : 1), c: tone(rand, 1.25, 1.22, 1.15, 0.1) });
    }
    for (let s = 0; s < L; s += 34) {
      const p = at(s + rand() * 34, -6 + rand() * 18), yaw = Math.atan2(p.nx, p.nz) + (rand() - 0.5) * 1.1 + Math.PI / 2;
      const len = 13 + rand() * 11, r = 0.42 + rand() * 0.35, y = gy(p.x, p.z);
      // lies roughly across the rim, one end raised on the ground rise (tilt = its long axis)
      const dir = new THREE.Vector3(Math.cos(yaw), 0.1 + rand() * 0.12, Math.sin(yaw)).normalize();
      logs.push({ x: p.x, y: y + r * 0.9 + len * 0.5 * dir.y, z: p.z, yaw: 0, sx: r, sy: len, sz: r, c: tone(rand, 0.9, 0.85, 0.78, 0.1), tilt: dir });
    }
    for (let s = 0; s < L; s += 30) {
      const p = at(s + rand() * 30, -3 + rand() * 9), tan = Math.atan2(p.nx, -p.nz);
      const n = 2 + Math.floor(rand() * 3);
      for (let k = 0; k < n; k++) {
        const o = (k - n / 2) * 3.3, x = p.x + Math.cos(tan) * o, z = p.z + Math.sin(tan) * o;
        const h = 0.7 + rand() * 1.7, t = new THREE.Vector3((rand() - 0.5) * 0.4, 1, (rand() - 0.5) * 0.4).normalize();
        walls.push({ x, y: gy(x, z) - 0.15, z, yaw: tan + (rand() - 0.5) * 0.35, sx: 1, sy: h, sz: 1, c: tone(rand, 0.95, 0.95, 0.92, 0.1), tilt: t });
      }
    }
    void Y;

    const bg = bambooClumpGeometry(rand);
    this.place(bamboos, bg, bamboo, 'edge-bamboo', 48, 210);
    this.place(rocks, rockGeometry(3.3), rockM, 'edge-rock', 64, 260);
    this.place(logs, new THREE.CylinderGeometry(0.8, 1, 1, 10, 4), logM, 'edge-log', 96, 230);
    const wallG = (() => { const g = new THREE.BoxGeometry(3.2, 1, 0.75, 3, 1, 1).translate(0, 0.5, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (fbm(p.getX(i) * 1.7, p.getZ(i) * 2, 2)) * 0.28 * (p.getY(i) > 0.5 ? 1 : 0)); g.computeVertexNormals(); return g; })();
    this.place(walls, wallG, wallM, 'edge-wall', 64, 230);
    this.counts.bamboo = bamboos.length; this.counts.rocks = rocks.length; this.counts.logs = logs.length; this.counts.walls = walls.length;
  }

  /** Layered, fogged conifer treelines on the ridge beyond the rim, thinning toward the city side so the skyline stays visible. */
  private buildTreelines(at: (s: number, lat: number) => { x: number; z: number; nx: number; nz: number; south: number }, L: number, rand: () => number): void {
    const { w } = this;
    const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const geo = mergeGeometries([card.clone(), card.clone().rotateY(Math.PI / 2)], false)!;
    const m = new THREE.MeshLambertMaterial({ map: cedarCardTexture(), alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide });
    // lit as one upward-facing canopy, so the treeline follows dusk, rain and sunset
    m.customProgramCacheKey = () => 'edge-treeline';
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);'); };
    patchEraOnly(m, ERA_MASK);
    this.disposables.push(m);
    // rows: [outward lateral from the barrier, spacing along the contour, tree height, cell size, base tone]
    const rows: [number, number, number, number, [number, number, number]][] = [
      [20, 5.5, 24, 60, [0.13, 0.175, 0.085]], [46, 6.5, 30, 80, [0.135, 0.18, 0.09]], [88, 8, 36, 110, [0.14, 0.185, 0.095]],   // the height fog adds the distance
      [150, 11, 44, 160, [0.145, 0.19, 0.1]], [250, 16, 54, 220, [0.15, 0.195, 0.105]], [380, 22, 64, 300, [0.155, 0.2, 0.11]],
    ];
    let total = 0;
    rows.forEach(([lat, gap, hgt, cell, base], ri) => {
      const items: Item[] = [];
      for (let s = 0; s < L; s += gap) {
        const p = at(s + rand() * gap, lat + (rand() - 0.5) * gap * 2);
        if (ri >= 2 && p.south > 0.25) continue;                                            // keep the view to the city open
        if (ri >= 3 && p.south > 0.05) continue;
        const y = w.heightAt(p.x, p.z), sc = hgt * (0.7 + rand() * 0.6);
        items.push({ x: p.x, y: y - 1.2, z: p.z, yaw: rand() * 3.14, sx: sc * 0.42, sy: sc, sz: sc * 0.42, c: tone(rand, base[0], base[1], base[2], 0.18) });
      }
      total += items.length;
      this.place(items, geo, m, `edge-treeline-${ri}`, cell, 99999);
    });
    this.counts.treeline = total;
    for (const [lat, gap, h, jit] of [[6, 7, 6, 3], [10, 7, 9, 3], [14, 7, 10, 3], [18, 7, 11, 3], [22, 7, 11, 3], [26, 7, 11, 3], [30, 8, 12, 3], [35, 8, 12, 4], [48, 10, 10, 9], [64, 11, 12, 9], [84, 13, 13, 9], [110, 15, 15, 9]])   // closest rows on the steep bank, where bare soil would show
      for (let s = 0; s < L; s += gap) {
      const p = at(s + rand() * gap, lat + (rand() - 0.5) * jit);
      if (p.south > 0.25 && (lat > 40 || rand() < 0.5)) continue;                                              // the view to the city stays open
      this.woodland.push({ x: p.x, z: p.z, h: h * (0.65 + rand() * 0.7) });
    }
    card.dispose();
  }

  /** hide chunks that are too far to matter (kept cheap: a few hundred spheres, checked a few times a second) */
  update(dt: number, cam: THREE.Vector3): void {
    this.t += dt;
    if (this.t < 0.25) return;
    this.t = 0;
    for (const c of this.culls) {
      const dx = c.x - cam.x, dz = c.z - cam.z, d = Math.hypot(dx, dz) - c.r;
      c.obj.visible = d < c.max;
    }
  }

  dispose(): void {
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.disposables.forEach((d) => d.dispose());
  }
}

const ERA_MASK_BITS = ERA_MASK;
