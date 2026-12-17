import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';
import type { Colliders } from '../core/Colliders';
import type { Mats } from '../materials/Materials';
import { sharedUniforms } from '../materials/Weathering';
import { Water } from './Water';
import { gardenStoneMaterial, karikomi, kerbGeometry, lilyPadGeometry, lilyPadTexture, lotusGeometry, mergeForms, mossLawnGeometry, mossMoundGeometry, pondBasinGeometry, rakedGravel, rockGeometry, sDistance, shrubCore, stepStoneGeometry, type Island } from './GardenForms';

/**
 * The fictional Zen sanctuary garden beside the Honden rise (FICTIONAL, see WORLD_NOTES.md): a walled courtyard with
 * a raised yin-yang koi pond (basin, S-ridge, islets and curb are one continuous sculpted surface), a karesansui
 * raked-gravel bed with moss islands and rock groups, a moss lawn, clipped azaleas, five maples, lily pads and lotus, and
 * stepping stones from the gate. The sculpted forms and their seamless stone / moss material are in GardenForms.ts. Everything is built in garden-local coordinates (origin = pond.xy at ground
 * level, +z toward the main path) and the group is rotated into place.
 */
export interface GardenHost {
  pond: THREE.Vector3;
  /** landmark yaw of the garden (looking toward the path); the garden group faces the path with +z */
  yaw: number;
  groundAt: (x: number, z: number) => number;
  colliders: Colliders;
  mats: Mats;
  addWalker: (fn: (x: number, z: number) => number) => void;
}

const PC = new THREE.Vector2(0, -1.5);     // pond centre (local)
const R = 5.5;                              // pond radius
/** the two gates in the walls (garden-local): the front one towards the main path, the east one to the lookout */
export const GATES = { front: { x: 0, z: 11, gap: 1.7 }, east: { x: -7, z: -15, gap: 1.3 } };
/** garden-local to world; `rot` is the garden's landmark yaw + PI */
export function gardenPoint(pond: THREE.Vector3, rot: number, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(rot), s = Math.sin(rot);
  return { x: pond.x + lx * c + lz * s, z: pond.z - lx * s + lz * c };
}
const WATER_Y = 0.30, CURB_Y = 0.42;
/** karesansui bed: centre, size and corner radius (garden-local), and its moss islands (bed-local, from the -x / -z corner) */
const BED = { x: 11.6, z: -5, w: 5.2, d: 16.6, rad: 0.7 };
const ISLANDS: Island[] = [{ x: 1.95, z: 3.95, a: 1.15, b: 0.85, rot: -0.35 }, { x: 3.6, z: 8.75, a: 0.8, b: 0.62, rot: 0.5 }, { x: 1.75, z: 13.1, a: 1.1, b: 0.82, rot: 0.3 }];

export interface KoiObstacle { x: number; z: number; r: number }

export class Garden {
  readonly group = new THREE.Group();
  readonly water: Water;
  readonly rot: number;
  readonly obstacles: KoiObstacle[] = [];
  /** pond centre in garden-local coordinates and the water surface height (local y) */
  readonly pondLocal = { x: PC.x, z: PC.y };
  readonly pondCenter = new THREE.Vector3();   // world position of the water surface centre
  readonly pondRadius = R;
  readonly waterY = WATER_Y;
  /** meshes that should appear in the pond's planar reflection */
  readonly reflectables: THREE.Object3D[] = [];
  private leafMats: THREE.Material[] = [];
  private stoneMat = gardenStoneMaterial();
  /** rocks, kerb, stepping stones, moss mounds and shrub cores: merged into one draw by finishForms() */
  private forms: THREE.BufferGeometry[] = [];
  private shrubs: { x: number; y: number; z: number; w: number; h: number }[] = [];

  constructor(private host: GardenHost) {
    this.rot = host.yaw + Math.PI;
    this.group.name = 'zen-garden';
    this.group.position.copy(host.pond); this.group.rotation.y = this.rot;
    this.water = new Water(R);
    this.water.mesh.position.set(PC.x, WATER_Y, PC.y);
    this.group.add(this.water.mesh);
    const wp = this.toWorld(PC.x, PC.y); this.pondCenter.set(wp.x, host.pond.y + WATER_Y, wp.z);
    this.buildWalls(); this.buildPond(); this.buildGravel(); this.buildMaples(); this.buildLilies(); this.buildStones(); this.buildPlanting(); this.finishForms();
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m !== this.water.mesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.water.mesh.castShadow = false;
    // low, wide surfaces only receive shadows: their own would fall on themselves
    for (const n of ['pond-basin', 'moss-lawn', 'karesansui', 'lily-pads', 'pond-pebbles']) { const m = this.group.getObjectByName(n); if (m) m.castShadow = false; }
    this.group.updateMatrixWorld(true);
  }

  toWorld(lx: number, lz: number): { x: number; z: number } { return gardenPoint(this.host.pond, this.rot, lx, lz); }
  toLocal(x: number, z: number): { x: number; z: number } {
    const c = Math.cos(this.rot), s = Math.sin(this.rot), dx = x - this.host.pond.x, dz = z - this.host.pond.z;
    return { x: dx * c - dz * s, z: dx * s + dz * c };
  }

  private box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0, name = 'garden'): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = ry; m.name = name; this.group.add(m); return m;
  }

  // ---------------- walls and gate ----------------
  private buildWalls(): void {
    const plaster = new THREE.MeshStandardMaterial({ color: 0xd9d3c3, roughness: 0.92 });
    const cap = new THREE.MeshStandardMaterial({ color: 0x3b3e45, roughness: 0.55, metalness: 0.05 });
    const wood = this.host.mats.wood;
    const X0 = -15, X1 = 15, Z0 = GATES.east.z, Z1 = GATES.front.z, H = 1.55, T = 0.4;
    const seg = (x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ry = Math.atan2(-(z1 - z0), x1 - x0);
      this.box(len, H, T, plaster, cx, H / 2, cz, ry, 'garden-wall');
      this.box(len + 0.1, 0.12, T + 0.28, cap, cx, H + 0.06, cz, ry, 'garden-wall-cap');       // tiled coping
      const w = this.toWorld(cx, cz); this.host.colliders.addObb(w.x, w.z, len / 2, T / 2 + 0.05, this.rot + ry);
    };
    seg(X0, Z0, X0, Z1); seg(X1, Z0, X1, Z1);
    // gates: two stone posts and a wooden lintel with a small tiled roof
    for (const { x, z, gap } of [GATES.front, GATES.east]) {
      seg(X0, z, x - gap, z); seg(x + gap, z, X1, z);
      for (const sx of [x - gap, x + gap]) { this.box(0.42, 2.5, 0.42, this.host.mats.stone, sx, 1.25, z, 0, 'garden-gatepost'); const w = this.toWorld(sx, z); this.host.colliders.addCircle(w.x, w.z, 0.3); }
      this.box(gap * 2 + 0.9, 0.26, 0.34, wood, x, 2.5, z, 0, 'garden-lintel');
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.0, 1.0, 0.5, 4, 1).rotateY(Math.PI / 4).scale(gap * 1.7, 1, 0.9), cap);
      roof.position.set(x, 2.88, z); roof.name = 'garden-gateroof'; this.group.add(roof);
    }
  }

  // ---------------- raised yin-yang pond ----------------
  private buildPond(): void {
    // floor, S-ridge, islets and curb are a single surface: no joints anywhere
    const basin = new THREE.Mesh(pondBasinGeometry(R, WATER_Y, CURB_Y, PC.x, PC.y), this.stoneMat); basin.name = 'pond-basin'; this.group.add(basin);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, w = this.toWorld(PC.x + Math.cos(a) * (R + 0.3), PC.y + Math.sin(a) * (R + 0.3));
      this.host.colliders.addCircle(w.x, w.z, 0.35, 15, this.host.pond.y + CURB_Y);
    }
    // koi steer around the ridge (the yin-yang S, two half circles; the water shader draws the same curve) and the islets
    for (let i = 0; i <= 20; i++) { const u = i / 10, up = u <= 1, t = up ? Math.PI / 2 - u * Math.PI : Math.PI / 2 + (u - 1) * Math.PI; this.obstacles.push({ x: 0.5 * Math.cos(t) * R, z: ((up ? 0.5 : -0.5) + 0.5 * Math.sin(t)) * R, r: 0.38 }); }
    for (const sz of [0.5, -0.5]) this.obstacles.push({ x: 0, z: sz * R, r: 0.95 });
    // a collar of river pebbles between the curb and the moss
    const pg = mergeForms([rockGeometry(0, -0.3, 0, 1, 0.62, 0.8, 5, 0, 1)]), n = 1250, rnd = mulberry32(321), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    const pebbles = new THREE.InstancedMesh(pg, this.stoneMat, n);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + rnd() * 0.2, rr = R + 0.66 + 0.40 * Math.pow(rnd(), 1.1), x = PC.x + Math.cos(a) * rr, z = PC.y + Math.sin(a) * rr, s = 0.035 + rnd() * 0.05;
      pebbles.setMatrixAt(i, m4.compose(new THREE.Vector3(x, this.ground(x, z) + 0.045, z), q.setFromAxisAngle(up, rnd() * 6.28), new THREE.Vector3(s * 1.25, s, s * 1.1)));
      const v = 0.75 + rnd() * 1.1; pebbles.setColorAt(i, c.setRGB(v, v * (0.97 + rnd() * 0.03), v * (0.9 + rnd() * 0.12)));
    }
    pebbles.name = 'pond-pebbles'; this.group.add(pebbles);
    // water surface was added in the constructor
    this.water.material.needsUpdate = true;
  }

  // ---------------- karesansui raked gravel ----------------
  private buildGravel(): void {
    const { w, d, rad } = BED, x0 = BED.x - w / 2, z0 = BED.z - d / 2;
    const bed = rakedGravel(w, d, rad, ISLANDS); bed.position.set(BED.x, 0.06, BED.z); bed.name = 'karesansui'; this.group.add(bed);
    this.forms.push(kerbGeometry(BED.x, BED.z, w - 0.04, d - 0.04, rad, 0.26, 0.15));
    for (const i of ISLANDS) this.forms.push(mossMoundGeometry(i, x0, z0, 0.06, 0.17));
    // rock groups in odd numbers, tall / low / reclining, each bedded in its moss island (bed-local x, z; width, height, depth)
    const rocks: [number, number, number, number, number, number][] = [
      [1.75, 3.55, 0.52, 0.86, 0.44, 11], [2.55, 4.05, 0.46, 0.40, 0.36, 12], [1.35, 4.35, 0.30, 0.24, 0.40, 13],
      [3.75, 8.55, 0.50, 0.50, 0.38, 22], [3.35, 9.10, 0.26, 0.20, 0.30, 23],
      [1.55, 12.75, 0.66, 0.46, 0.42, 31], [2.25, 13.30, 0.34, 0.62, 0.30, 32], [1.35, 13.45, 0.24, 0.17, 0.28, 33],
    ];
    for (const [x, z, rw, rh, rd, seed] of rocks) {
      this.forms.push(rockGeometry(x0 + x, 0.12, z0 + z, rw, rh, rd, seed, 0.35));
      const c = this.toWorld(x0 + x, z0 + z); this.host.colliders.addCircle(c.x, c.z, Math.max(rw, rd) * 0.95);
    }
  }

  // ---------------- maples (momiji) ----------------
  private buildMaples(): void {
    const leaf = mapleTexture();
    const mat = new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true, roughness: 0.7 });
    mat.customProgramCacheKey = () => 'maple-sway';
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = sharedUniforms.uTime; sh.uniforms.uWind = sharedUniforms.uWind;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float sw = clamp(position.y / 5.0, 0.0, 1.0); transformed.x += sin(uTime * 1.3 + position.x * 1.7 + position.z) * 0.05 * sw * (0.4 + uWind); transformed.z += cos(uTime * 1.1 + position.z * 1.5) * 0.05 * sw * (0.4 + uWind); }');
    };
    this.leafMats.push(mat);
    const bark = new THREE.MeshStandardMaterial({ color: 0x3d2d24, roughness: 0.92 });
    const spots: [number, number, number][] = [[-10, -9, 1.0], [-11.5, 3, 0.9], [12.5, 7.5, 1.1], [-3.5, -12.3, 0.85], [-8.5, 8.5, 0.8]];
    const rnd = mulberry32(555);
    const trunks: THREE.BufferGeometry[] = [], cards: number[] = [], uvs: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
    const tint = new THREE.Color(), ci = [0];
    const addCard = (cx: number, cy: number, cz: number, ox: number, oy: number, oz: number, size: number, hue: number): void => {
      const a = rnd() * Math.PI * 2, b = (rnd() - 0.5) * 1.6, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const ux = ca * cb, uy = sb, uz = sa * cb, vx = -sa, vy = 0, vz = ca;
      const o = new THREE.Vector3(ox, oy + 0.5, oz).normalize();
      tint.setHSL(hue, 0.78, 0.33 + rnd() * 0.12);
      const base = ci[0];
      for (const [sx, sy, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]] as const) {
        cards.push(cx + (ux * sx + vx * sy) * size, cy + (uy * sx + vy * sy) * size, cz + (uz * sx + vz * sy) * size);
        uvs.push(u, v); nrm.push(o.x, o.y, o.z); col.push(tint.r, tint.g, tint.b);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3); ci[0] += 4;
    };
    for (const [x, z, sc] of spots) {
      const bend = (rnd() - 0.5) * 0.9, H = 3.3 * sc;
      const trunk = new THREE.CatmullRomCurve3([new THREE.Vector3(x, 0, z), new THREE.Vector3(x + bend * 0.2, H * 0.35, z), new THREE.Vector3(x + bend * 0.6, H * 0.7, z + bend * 0.3), new THREE.Vector3(x + bend, H, z + bend * 0.2)]);
      trunks.push(new THREE.TubeGeometry(trunk, 14, 0.11 * sc, 7, false));
      const wc = this.toWorld(x, z); this.host.colliders.addCircle(wc.x, wc.z, 0.22 * sc);
      const tips: THREE.Vector3[] = [trunk.getPoint(1)];
      for (let b = 0; b < 4; b++) {
        const t0 = 0.45 + rnd() * 0.4, p0 = trunk.getPoint(t0), ang = (b / 4) * Math.PI * 2 + rnd(), len = (1.3 + rnd() * 0.8) * sc;
        const p1 = new THREE.Vector3(p0.x + Math.cos(ang) * len * 0.5, p0.y + 0.35 * sc, p0.z + Math.sin(ang) * len * 0.5), p2 = new THREE.Vector3(p0.x + Math.cos(ang) * len, p0.y + 0.55 * sc, p0.z + Math.sin(ang) * len);
        trunks.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, p1, p2]), 8, 0.045 * sc, 5, false)); tips.push(p2);
      }
      const hue0 = 0.02 + rnd() * 0.05;   // crimson to orange maples
      for (const t of tips) for (let i = 0; i < 250; i++) {
        const o = new THREE.Vector3((rnd() - 0.5) * 2, (rnd() - 0.35) * 1.3, (rnd() - 0.5) * 2).multiplyScalar(1.15 * sc);
        addCard(t.x + o.x, t.y + o.y + 0.25 * sc, t.z + o.z, o.x, o.y, o.z, 0.2 * sc * (0.75 + rnd() * 0.5), hue0 + rnd() * 0.05);
      }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(cards, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    lg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); lg.setIndex(idx);
    const foliage = new THREE.Mesh(lg, mat); foliage.name = 'maple-leaves'; foliage.castShadow = true; foliage.frustumCulled = true; this.group.add(foliage);
    const tg = mergeGeometries(trunks.map((t) => t.toNonIndexed()), false)!;
    const trunkMesh = new THREE.Mesh(tg, bark); trunkMesh.name = 'maple-trunks'; this.group.add(trunkMesh);
    this.mapleCenters = spots.map(([x, z]) => this.toWorld(x, z));
  }
  mapleCenters: { x: number; z: number }[] = [];

  // ---------------- lily pads and lotus ----------------
  private buildLilies(): void {
    const pg = lilyPadGeometry();
    const mat = new THREE.MeshStandardMaterial({ map: lilyPadTexture(), roughness: 0.42, side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'lily-bob';
    mat.onBeforeCompile = (s) => { s.uniforms.uTime = sharedUniforms.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += sin(uTime * 0.9 + instanceMatrix[3].x * 3.0 + instanceMatrix[3].z * 2.0) * 0.012;'); };
    const n = 46, im = new THREE.InstancedMesh(pg, mat, n), rnd = mulberry32(31), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    // drifts of pads on open water: clear of the ridge, the islets, the rim and each other
    const open = (x: number, z: number, r: number): boolean => Math.hypot(x, z) < R - 0.3 - r && sDistance(x, z, R) > 0.36 + r && Math.hypot(x, z - R / 2) > 0.95 + r && Math.hypot(x, z + R / 2) > 0.95 + r;
    const spots: [number, number, number][] = [], hearts: [number, number][] = [];
    for (let t = 0; hearts.length < 8 && t < 4000; t++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * R, x = Math.cos(a) * r, z = Math.sin(a) * r; if (open(x, z, 0.5) && hearts.every(([u, v]) => Math.hypot(u - x, v - z) > 2.1)) hearts.push([x, z]); }
    for (let t = 0; spots.length < n && t < 20000; t++) {
      const [hx, hz] = hearts[t % hearts.length], a = rnd() * 6.283, r = Math.pow(rnd(), 0.7) * 1.15, s = (0.95 - 0.35 * r) * (0.65 + rnd() * 0.6), x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r;
      if (open(x, z, 0.3 * s) && spots.every(([u, v, w]) => Math.hypot(u - x, v - z) > 0.29 * (w + s))) spots.push([x, z, s]);
    }
    im.count = spots.length;
    spots.forEach(([x, z, s], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      im.setMatrixAt(i, m4.compose(new THREE.Vector3(PC.x + x, WATER_Y + 0.015, PC.y + z), q, new THREE.Vector3(s, 1, s)));
      im.setColorAt(i, c.setHSL(0.25 + rnd() * 0.06, 0.45, 0.42 + rnd() * 0.16));
    });
    im.instanceMatrix.needsUpdate = true; im.name = 'lily-pads'; im.castShadow = false; this.group.add(im);
    // a lotus opens beside most of the drifts
    const fm = new THREE.InstancedMesh(lotusGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, emissive: 0xc98a98, emissiveIntensity: 0.28 }), hearts.length);
    hearts.forEach(([x, z], i) => { const s = 0.95 + rnd() * 0.5; fm.setMatrixAt(i, m4.compose(new THREE.Vector3(PC.x + x, WATER_Y + 0.03, PC.y + z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28), new THREE.Vector3(s, s, s))); });
    fm.name = 'lotus'; this.group.add(fm);
  }

  // ---------------- stepping stones from the gate ----------------
  private buildStones(): void {
    let k = 0;
    const put = (x: number, z: number, w: number, d: number): void => { this.forms.push(stepStoneGeometry(x, this.ground(x, z), z, w, d, ++k)); };
    for (let i = 0; i < 5; i++) put(0.3 * Math.sin(i * 1.5 + 0.6), 10.7 - i * 0.86, 0.46, 0.36);        // gate to pond
    for (let i = 1; i < 10; i++) { const a = Math.PI / 2 - i * 0.135, r = R + 2.15 + 0.12 * Math.sin(i * 2.3); put(PC.x + Math.cos(a) * r, PC.y + Math.sin(a) * r, 0.38 + 0.05 * Math.sin(i * 1.7), 0.31); }   // around the water to the gravel
    put(7.75, -0.15, 0.72, 0.5);                                                                       // the viewing stone
    // branching off before the water, around its other side to the east gate
    const way = new THREE.CatmullRomCurve3([[-0.9, 8.1], [-4.2, 6.9], [-7.4, 4.1], [-9.1, 0.4], [-9.4, -3.6], [-8.4, -8], [-7.2, -11.4], [GATES.east.x, GATES.east.z + 0.5]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), n = Math.round(way.getLength() / 0.82);
    for (let i = 0; i <= n; i++) { const p = way.getPointAt(i / n); put(p.x + 0.09 * Math.sin(i * 2.1), p.z + 0.09 * Math.cos(i * 2.1), 0.4 + 0.05 * Math.sin(i * 1.7), 0.33); }
  }

  // ---------------- moss lawn, shrubs, accent rocks ----------------
  private buildPlanting(): void {
    const bedHW = BED.w / 2 + 0.24, bedHD = BED.d / 2 + 0.24;
    const hole = (x: number, z: number): number => {
      const bx = Math.abs(x - BED.x) - bedHW, bz = Math.abs(z - BED.z) - bedHD;
      return Math.min(Math.hypot(x - PC.x, z - PC.y) - (R + 0.6), Math.hypot(Math.max(bx, 0), Math.max(bz, 0)) + Math.min(Math.max(bx, bz), 0));
    };
    const lawn = new THREE.Mesh(mossLawnGeometry(-14.85, -14.85, 14.85, 10.85, (x, z) => this.ground(x, z), hole), this.stoneMat); lawn.name = 'moss-lawn'; this.group.add(lawn);
    for (const [x, z, w, h] of [[-13.2, -13.1, 1.15, 0.95], [-11.6, -13.7, 0.75, 0.6], [0.9, -13.4, 1.25, 0.85], [2.7, -13.8, 0.8, 0.58], [-13.7, -2.4, 0.95, 0.72], [-13.7, 9.5, 1.0, 0.8], [-4.9, 9.7, 0.95, 0.66], [5.4, 9.6, 1.1, 0.78], [7.0, 10.0, 0.7, 0.5]]) {
      this.shrubs.push({ x, y: this.ground(x, z) + 0.04, z, w, h }); const c = this.toWorld(x, z); this.host.colliders.addCircle(c.x, c.z, w * 0.85);
    }
    const rock = (x: number, z: number, w: number, h: number, d: number, seed: number): void => { this.forms.push(rockGeometry(x, this.ground(x, z) + 0.02, z, w, h, d, seed, 0.5)); const c = this.toWorld(x, z); this.host.colliders.addCircle(c.x, c.z, Math.max(w, d) * 0.95); };
    rock(-6.9, -3.6, 0.62, 0.62, 0.48, 51); rock(-7.4, -2.6, 0.36, 0.30, 0.42, 52); rock(-6.6, -4.6, 0.30, 0.22, 0.34, 53);
    rock(3.6, -8.4, 0.55, 0.40, 0.44, 54); rock(4.5, -8.1, 0.30, 0.46, 0.28, 55); rock(-6.2, 9.4, 0.34, 0.28, 0.3, 56);
    const shell = karikomi(this.shrubs); this.group.add(shell);
    for (const s of this.shrubs) this.forms.push(shrubCore(s));
  }

  private finishForms(): void {
    const m = new THREE.Mesh(mergeForms(this.forms), this.stoneMat); m.name = 'garden-stonework'; this.group.add(m);
    this.forms.forEach((g) => g.dispose()); this.forms = [];
  }
  /** real ground height under a garden-local point, relative to the garden's origin */
  private ground(x: number, z: number): number { const w = this.toWorld(x, z); return this.host.groundAt(w.x, w.z) - this.host.pond.y; }

  /** per-frame: gentle updates (the water shader is driven by shared uniforms) */
  update(): void { /* water, maples and lilies animate in their vertex/fragment shaders */ }
  dispose(): void {
    this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
    for (const m of this.leafMats) m.dispose();
    this.stoneMat.dispose();
    this.water.material.dispose();
  }
}

/** a crisp five-lobed maple leaf (alpha cut-out) with a midrib and veins, drawn once on a canvas */
function mapleTexture(): THREE.CanvasTexture {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.translate(S / 2, S * 0.60);
  // seven slender pointed lobes (angle from straight up, length) with deep clefts between them
  const lobes: [number, number][] = [[-2.15, 0.26], [-1.42, 0.42], [-0.72, 0.52], [0, 0.57], [0.72, 0.52], [1.42, 0.42], [2.15, 0.26]];
  const at = (a: number, r: number): [number, number] => [Math.sin(a) * r * S, -Math.cos(a) * r * S];
  g.beginPath(); g.moveTo(0, S * 0.05);
  lobes.forEach(([a, r], i) => {
    const prev = i ? (a + lobes[i - 1][0]) / 2 : a - 0.5, next = i < 6 ? (a + lobes[i + 1][0]) / 2 : a + 0.5;
    g.lineTo(...at(prev, 0.13)); g.quadraticCurveTo(...at(a - 0.20, r * 0.62), ...at(a, r)); g.quadraticCurveTo(...at(a + 0.20, r * 0.62), ...at(next, 0.13));
  });
  g.closePath(); g.fillStyle = '#ffffff'; g.fill();
  g.strokeStyle = 'rgba(150,150,150,0.8)'; g.lineWidth = 1.2; for (const [a, r] of lobes) { g.beginPath(); g.moveTo(0, 0); g.lineTo(...at(a, r * 0.9)); g.stroke(); }
  g.strokeStyle = 'rgba(190,190,190,1)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, S * 0.36); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
