import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';
import type { Colliders } from '../core/Colliders';
import type { Mats } from '../materials/Materials';
import { sharedUniforms } from '../materials/Weathering';
import { Water } from './Water';

/**
 * The fictional Zen sanctuary garden beside the Honden rise (FICTIONAL, see WORLD_NOTES.md): a walled courtyard with
 * a raised yin-yang koi pond (two halves of different depth, a stone S-ridge between them and a stone islet in each
 * "eye"), a stone taiko-bashi arch you can walk across, a karesansui raked-gravel bed with rocks, five maples, lily pads
 * and lotus, and stepping stones from the gate. Everything is built in garden-local coordinates (origin = pond.xy at ground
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
const WATER_Y = 0.30, CURB_Y = 0.42;
const BRIDGE = { L: 7.7, W: 0.95, H: 1.7 };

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

  constructor(private host: GardenHost) {
    this.rot = host.yaw + Math.PI;
    this.group.name = 'zen-garden';
    this.group.position.copy(host.pond); this.group.rotation.y = this.rot;
    this.water = new Water(R);
    this.water.mesh.position.set(PC.x, WATER_Y, PC.y);
    this.group.add(this.water.mesh);
    const wp = this.toWorld(PC.x, PC.y); this.pondCenter.set(wp.x, host.pond.y + WATER_Y, wp.z);
    this.buildWalls(); this.buildPond(); this.buildBridge(); this.buildGravel(); this.buildMaples(); this.buildLilies(); this.buildStones();
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m !== this.water.mesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.water.mesh.castShadow = false;
    this.group.updateMatrixWorld(true);
  }

  toWorld(lx: number, lz: number): { x: number; z: number } {
    const c = Math.cos(this.rot), s = Math.sin(this.rot);
    return { x: this.host.pond.x + lx * c + lz * s, z: this.host.pond.z - lx * s + lz * c };
  }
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
    const X0 = -15, X1 = 15, Z0 = -15, Z1 = 11, H = 1.55, T = 0.4, GAP = 1.7;
    const seg = (x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ry = Math.atan2(-(z1 - z0), x1 - x0);
      this.box(len, H, T, plaster, cx, H / 2, cz, ry, 'garden-wall');
      this.box(len + 0.1, 0.12, T + 0.28, cap, cx, H + 0.06, cz, ry, 'garden-wall-cap');       // tiled coping
      const w = this.toWorld(cx, cz); this.host.colliders.addObb(w.x, w.z, len / 2, T / 2 + 0.05, this.rot + ry);
    };
    seg(X0, Z0, X1, Z0); seg(X0, Z0, X0, Z1); seg(X1, Z0, X1, Z1);
    seg(X0, Z1, -GAP, Z1); seg(GAP, Z1, X1, Z1);
    // gate: two stone posts and a wooden lintel with a small tiled roof
    for (const sx of [-GAP, GAP]) { this.box(0.42, 2.5, 0.42, this.host.mats.stone, sx, 1.25, Z1, 0, 'garden-gatepost'); const w = this.toWorld(sx, Z1); this.host.colliders.addCircle(w.x, w.z, 0.3); }
    this.box(GAP * 2 + 0.9, 0.26, 0.34, wood, 0, 2.5, Z1, 0, 'garden-lintel');
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.0, 1.0, 0.5, 4, 1).rotateY(Math.PI / 4).scale(GAP * 1.7, 1, 0.9), cap);
    roof.position.set(0, 2.88, Z1); roof.name = 'garden-gateroof'; this.group.add(roof);
  }

  // ---------------- raised yin-yang pond ----------------
  private buildPond(): void {
    const st = this.host.mats.stone;
    // curb: a lathed ring of dressed stone (smooth profile, top slightly rounded)
    const prof = [new THREE.Vector2(R - 0.02, 0), new THREE.Vector2(R + 0.55, 0), new THREE.Vector2(R + 0.55, CURB_Y - 0.05), new THREE.Vector2(R + 0.5, CURB_Y), new THREE.Vector2(R + 0.1, CURB_Y), new THREE.Vector2(R - 0.02, CURB_Y - 0.06)];
    const curb = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), st); curb.position.set(PC.x, 0, PC.y); curb.name = 'pond-curb'; this.group.add(curb);
    // pond floor (dark pebbles) under the translucent water
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2c2a24, roughness: 0.9 }));
    floor.position.set(PC.x, 0.04, PC.y); floor.name = 'pond-floor'; this.group.add(floor);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, w = this.toWorld(PC.x + Math.cos(a) * (R + 0.3), PC.y + Math.sin(a) * (R + 0.3));
      this.host.colliders.addCircle(w.x, w.z, 0.35, 15, this.host.pond.y + CURB_Y);
    }
    // S-ridge dividing the two halves (half-submerged smooth stones) as one swept tube
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI / 2 - (i / 24) * Math.PI; pts.push(new THREE.Vector3(0.5 * Math.cos(a) * R, 0, (0.5 + 0.5 * Math.sin(a)) * R)); }
    for (let i = 1; i <= 24; i++) { const a = Math.PI / 2 + (i / 24) * Math.PI; pts.push(new THREE.Vector3(0.5 * Math.cos(a) * R, 0, (-0.5 + 0.5 * Math.sin(a)) * R)); }
    // the yin-yang shader reads vWLocal.xz / R as the unit disc, so these points are directly pond-relative (x, z)
    const curve = new THREE.CatmullRomCurve3(pts);
    const ridge = new THREE.Mesh(new THREE.TubeGeometry(curve, 200, 0.17, 10, false), st);
    ridge.scale.y = 0.7; ridge.position.set(PC.x, WATER_Y - 0.03, PC.y); ridge.name = 'pond-ridge'; this.group.add(ridge);
    for (let i = 0; i <= 16; i++) { const q = curve.getPoint(i / 16); this.obstacles.push({ x: q.x, z: q.z, r: 0.3 }); }
    // the two "eyes" of the yin-yang: a stone islet in each half
    const rnd = mulberry32(7711);
    for (const sz of [0.5, -0.5]) {
      const g = new THREE.IcosahedronGeometry(0.62, 3), pos = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const n = 1 + 0.18 * Math.sin(v.x * 5 + sz * 7) * Math.cos(v.z * 4.3) + (rnd() - 0.5) * 0.05; pos.setXYZ(i, v.x * n, v.y * n * 0.62, v.z * n); }
      g.computeVertexNormals();
      const rock = new THREE.Mesh(g, st); rock.position.set(PC.x, WATER_Y + 0.04, PC.y + sz * R); rock.name = 'pond-islet';   // the "eye" of each half sits at (0, ±0.5) of the unit disc
      this.group.add(rock);
      this.obstacles.push({ x: 0, z: sz * R, r: 0.8 });
    }
    // water surface was added in the constructor
    this.water.material.needsUpdate = true;
  }

  // ---------------- stone taiko-bashi ----------------
  private deckY = (u: number): number => BRIDGE.H * (1 - (u / BRIDGE.L) ** 2);
  private buildBridge(): void {
    const { L, W } = BRIDGE, st = this.host.mats.stone;
    const N = 44, top: THREE.Vector2[] = [], bot: THREE.Vector2[] = [];
    for (let i = 0; i <= N; i++) { const u = -L + (2 * L * i) / N; top.push(new THREE.Vector2(u, this.deckY(u))); bot.push(new THREE.Vector2(u, this.deckY(u) - 0.4 + 0.25 * (u / L) ** 2)); }
    const shape = new THREE.Shape(); shape.moveTo(top[0].x, top[0].y); for (const p of top) shape.lineTo(p.x, p.y); for (let i = N; i >= 0; i--) shape.lineTo(bot[i].x, bot[i].y); shape.closePath();
    const slab = new THREE.ExtrudeGeometry(shape, { depth: W * 2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, steps: 1 });
    slab.translate(0, 0, -W);
    const deck = new THREE.Mesh(slab, st); deck.position.set(PC.x, 0, PC.y); deck.name = 'taiko-bashi'; this.group.add(deck);
    // low parapets following the arch
    for (const sv of [-1, 1]) {
      const sh = new THREE.Shape(); const up: THREE.Vector2[] = [];
      for (let i = 0; i <= N; i++) { const u = -L + 0.4 + ((2 * L - 0.8) * i) / N; up.push(new THREE.Vector2(u, this.deckY(u))); }
      sh.moveTo(up[0].x, up[0].y); for (const p of up) sh.lineTo(p.x, p.y + 0.36); for (let i = N; i >= 0; i--) sh.lineTo(up[i].x, up[i].y); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
      const m = new THREE.Mesh(g, st); m.position.set(PC.x, 0, PC.y + sv * (W - 0.11) - 0.11); m.name = 'taiko-parapet'; this.group.add(m);
      const w = this.toWorld(PC.x, PC.y + sv * (W - 0.11));
      this.host.colliders.addObb(w.x, w.z, L - 0.4, 0.13, this.rot);
    }
    // giboshi end posts and two piers in the water
    for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const post = this.box(0.34, 0.72, 0.34, st, PC.x + su * L, 0.36, PC.y + sv * (W + 0.05), 0, 'taiko-post');
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), st); ball.position.set(post.position.x, 0.8, post.position.z); ball.name = 'taiko-post-top'; this.group.add(ball);
    }
    for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const u = su * 2.9, h = this.deckY(u) - 0.35;
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, h, 14), st); pier.position.set(PC.x + u, h / 2 + 0.03, PC.y + sv * (W - 0.25)); pier.name = 'taiko-pier'; this.group.add(pier);
      this.obstacles.push({ x: u, z: sv * (W - 0.25), r: 0.4 });
    }
    // you can walk across: the deck height as a walkable surface (world space)
    const y0 = this.host.pond.y;
    this.host.addWalker((x, z) => {
      const l = this.toLocal(x, z), u = l.x - PC.x, v = l.z - PC.y;
      if (Math.abs(u) >= L || Math.abs(v) >= W - 0.12) return -Infinity;
      return y0 + this.deckY(u);
    });
  }

  // ---------------- karesansui raked gravel ----------------
  private buildGravel(): void {
    const PXM = 64, wM = 5.4, hM = 17, cw = Math.round(wM * PXM), ch = Math.round(hM * PXM);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d')!;
    g.fillStyle = '#d6d2c6'; g.fillRect(0, 0, cw, ch);
    const rnd = mulberry32(2024);
    for (let i = 0; i < 26000; i++) { const v = 170 + Math.floor(rnd() * 70); g.fillStyle = `rgb(${v},${v - 3},${v - 10})`; g.fillRect(rnd() * cw, rnd() * ch, 1.5, 1.5); }
    const rocks = [{ x: 2.0, z: 4.2 }, { x: 3.5, z: 8.0 }, { x: 1.6, z: 12.4 }];   // gravel-local metres (x from the left edge, z from the top)
    // straight rake lines (soft light/dark pairs), then concentric rings around each rock that replace them
    g.lineWidth = 2;
    for (let y = 8; y < ch; y += 12) {
      let inRing = false; for (const r of rocks) if (Math.abs(y - r.z * PXM) < 3.2 * PXM) inRing = true;
      if (inRing) continue;
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(0, y); g.lineTo(cw, y); g.stroke();
      g.strokeStyle = 'rgba(70,64,52,0.4)'; g.beginPath(); g.moveTo(0, y + 4); g.lineTo(cw, y + 4); g.stroke();
    }
    for (const r of rocks) for (let k = 1.0; k < 3.2; k += 0.17) {
      g.strokeStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(r.x * PXM, r.z * PXM, k * PXM, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(70,64,52,0.45)'; g.beginPath(); g.arc(r.x * PXM, r.z * PXM, k * PXM + 4, 0, Math.PI * 2); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.4, roughness: 0.96, color: 0xffffff });
    const cx = 11.7, cz = -5;
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM).rotateX(-Math.PI / 2), mat); bed.position.set(cx, 0.045, cz); bed.name = 'karesansui'; this.group.add(bed);
    const edge = new THREE.MeshStandardMaterial({ color: 0x5b5a55, roughness: 0.85 });
    for (const [w, d, x, z] of [[wM + 0.3, 0.22, cx, cz - hM / 2], [wM + 0.3, 0.22, cx, cz + hM / 2], [0.22, hM, cx - wM / 2, cz], [0.22, hM, cx + wM / 2, cz]]) this.box(w, 0.12, d, edge, x, 0.06, z, 0, 'karesansui-edge');
    // three rocks with moss caps
    const st = this.host.mats.stone;
    rocks.forEach((r, i) => {
      const gg = new THREE.IcosahedronGeometry(0.5 + 0.12 * i, 3), pos = gg.attributes.position, v = new THREE.Vector3();
      for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k); const n = 1 + 0.2 * Math.sin(v.x * 6 + i) * Math.cos(v.z * 5 - i) + 0.06 * Math.sin(v.y * 9); pos.setXYZ(k, v.x * n * 1.1, v.y * n * 0.8, v.z * n); }
      gg.computeVertexNormals();
      const m = new THREE.Mesh(gg, st); const lx = cx - wM / 2 + r.x, lz = cz - hM / 2 + r.z; m.position.set(lx, 0.25, lz); m.rotation.y = i * 1.7; m.name = 'karesansui-rock'; this.group.add(m);
      const w = this.toWorld(lx, lz); this.host.colliders.addCircle(w.x, w.z, 0.6 + 0.1 * i);
    });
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
      for (const t of tips) for (let i = 0; i < 95; i++) {
        const o = new THREE.Vector3((rnd() - 0.5) * 2, (rnd() - 0.35) * 1.3, (rnd() - 0.5) * 2).multiplyScalar(1.15 * sc);
        addCard(t.x + o.x, t.y + o.y + 0.25 * sc, t.z + o.z, o.x, o.y, o.z, 0.19 * sc * (0.8 + rnd() * 0.5), hue0 + rnd() * 0.05);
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
    const sh = new THREE.Shape(); const notch = 0.35; sh.moveTo(0, 0); sh.absarc(0, 0, 0.3, notch, Math.PI * 2 - notch, false); sh.lineTo(0, 0);
    const pg = new THREE.ShapeGeometry(sh, 24).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'lily-bob';
    mat.onBeforeCompile = (s) => { s.uniforms.uTime = sharedUniforms.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += sin(uTime * 0.9 + instanceMatrix[3].x * 3.0 + instanceMatrix[3].z * 2.0) * 0.012;'); };
    const n = 46, im = new THREE.InstancedMesh(pg, mat, n), rnd = mulberry32(31), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (R - 0.7), s = 0.6 + rnd() * 0.9;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      im.setMatrixAt(i, m4.compose(new THREE.Vector3(PC.x + Math.cos(a) * r, WATER_Y + 0.015, PC.y + Math.sin(a) * r), q, new THREE.Vector3(s, 1, s)));
      im.setColorAt(i, c.setHSL(0.27 + rnd() * 0.06, 0.55, 0.2 + rnd() * 0.08));
    }
    im.instanceMatrix.needsUpdate = true; im.name = 'lily-pads'; im.castShadow = false; this.group.add(im);
    // lotus blossoms: pink petals around a yellow heart
    const pet = new THREE.SphereGeometry(0.1, 10, 8).scale(1, 1.5, 0.45);
    const flowers: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 6; k++) { const g = pet.clone(); g.rotateX(0.6); g.translate(0, 0.06, 0.07); g.rotateY((k / 6) * Math.PI * 2); flowers.push(g); }
    const fl = mergeGeometries(flowers, false)!;
    const fm = new THREE.InstancedMesh(fl, new THREE.MeshStandardMaterial({ color: 0xf2a8c0, roughness: 0.55 }), 7);
    for (let i = 0; i < 7; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * (R - 0.9); fm.setMatrixAt(i, m4.compose(new THREE.Vector3(PC.x + Math.cos(a) * r, WATER_Y + 0.02, PC.y + Math.sin(a) * r), q.identity(), new THREE.Vector3(1.2, 1.2, 1.2))); }
    fm.name = 'lotus'; this.group.add(fm);
  }

  // ---------------- stepping stones from the gate ----------------
  private buildStones(): void {
    const rnd = mulberry32(88), n = 7, g = new THREE.BoxGeometry(0.85, 0.09, 0.62), im = new THREE.InstancedMesh(g, this.host.mats.stoneI, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rnd() - 0.5) * 0.5); im.setMatrixAt(i, m4.compose(new THREE.Vector3((rnd() - 0.5) * 0.5, 0.03, 12.6 + i * 1.35), q, new THREE.Vector3(1, 1, 1))); }
    im.name = 'garden-stepping-stones'; im.receiveShadow = true; this.group.add(im);
  }

  /** per-frame: gentle updates (the water shader is driven by shared uniforms) */
  update(): void { /* water, maples and lilies animate in their vertex/fragment shaders */ }
  dispose(): void {
    this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
    for (const m of this.leafMats) m.dispose();
    this.water.material.dispose();
  }
}

/** a crisp five-lobed maple leaf (alpha cut-out) with a midrib and veins, drawn once on a canvas */
function mapleTexture(): THREE.CanvasTexture {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.translate(S / 2, S * 0.56);
  g.beginPath();
  const lobes = 5;
  for (let i = 0; i <= lobes * 2 * 6; i++) {
    const t = i / (lobes * 2 * 6), a = -Math.PI / 2 + (t - 0.5) * Math.PI * 1.7;
    const lobe = Math.abs(Math.cos(((a + Math.PI / 2) / (Math.PI * 1.7 / lobes)) * Math.PI));
    const r = S * (0.2 + 0.28 * Math.pow(lobe, 0.6)) * (1 - 0.35 * Math.abs(Math.sin(a + Math.PI / 2)) * 0.4);
    const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.fillStyle = '#ffffff'; g.fill();
  g.strokeStyle = 'rgba(120,120,120,0.9)'; g.lineWidth = 1.5;
  for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(0, S * 0.1); g.lineTo(Math.sin(k * 0.55) * S * 0.38, -Math.cos(k * 0.55) * S * 0.36); g.stroke(); }
  g.beginPath(); g.moveTo(0, S * 0.1); g.lineTo(0, S * 0.3); g.lineWidth = 3; g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
