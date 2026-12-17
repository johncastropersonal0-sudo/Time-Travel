import * as THREE from 'three';
import { GeoBuilder, creased, lathe, taperedTube, type V3 } from '../core/Geo';

/** Footprint collider description in the building's local frame. */
export interface BuildingColliders {
  circles: { x: number; z: number; r: number }[];
  boxes: { x: number; z: number; hx: number; hz: number }[];
}
export interface Building { b: GeoBuilder; colliders: BuildingColliders }

// ---------- roofs ----------
export interface RoofOpts { width: number; front: number; back: number; ridge: number; thick: number; ridgeZ?: number; flick?: number }

/**
 * Nagare-zukuri style flowing gable: asymmetric concave slopes (steep near ridge, flattening to an
 * upturned eave), thick hiwadabuki edge. Local +z = front, ridge runs along x.
 */
export function roofGeometry(o: RoofOpts): THREE.BufferGeometry {
  const N = 44, rz = o.ridgeZ ?? 0, flick = o.flick ?? 0.1;
  const prof = (u: number) => o.ridge * Math.pow(1 - u, 1.6) + flick * o.ridge * Math.pow(u, 6);
  const th = (u: number) => o.thick * (0.5 + 0.5 * u);
  const top: [number, number, number][] = []; // z, y, u
  for (let i = 0; i <= N; i++) { const u = 1 - i / N; top.push([rz + o.front * u, prof(u), u]); }
  for (let i = 1; i <= N; i++) { const u = i / N; top.push([rz - o.back * u, prof(u), u]); }
  const s = new THREE.Shape();
  top.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  for (let i = top.length - 1; i >= 0; i--) s.lineTo(top[i][0], top[i][1] - th(top[i][2]));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: o.width, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, steps: 1 });
  g.rotateY(-Math.PI / 2);
  g.translate(o.width / 2, 0, 0);
  return creased(g, 1.15);
}

/** Gilded bronze kazari-kanagu: katsuogi along the ridge, chigi X-finials at the gable ends. */
export function ridgeOrnaments(b: GeoBuilder, width: number, y: number, z: number, s = 1): void {
  const n = Math.max(3, Math.round(width / (1.1 * s)));
  for (let i = 0; i < n; i++) {
    const x = -width / 2 + width * 0.12 + ((width * 0.76) * i) / (n - 1);
    b.add('bronze', new THREE.CylinderGeometry(0.075 * s, 0.075 * s, 0.7 * s, 12), [x, y + 0.14 * s, z], [Math.PI / 2, 0, 0]);
    for (const e of [-1, 1]) b.add('bronze', new THREE.CylinderGeometry(0.095 * s, 0.095 * s, 0.04 * s, 12), [x, y + 0.14 * s, z + e * 0.35 * s], [Math.PI / 2, 0, 0]);
  }
  for (const sg of [-1, 1]) for (const a of [-1, 1]) {
    b.box('bronze', 0.09 * s, 1.5 * s, 0.14 * s, [sg * (width / 2 - 0.05 * s), y + 0.55 * s, z], [0, 0, a * 0.55], 0.015 * s);
  }
}

// ---------- structural helpers ----------
function pillar(b: GeoBuilder, x: number, z: number, y: number, r: number, h: number, key = 'verm'): void {
  const pts: [number, number][] = [[0, 0], [r, 0], [r * 1.03, h * 0.3], [r * 1.05, h * 0.5], [r * 0.98, h * 0.8], [r * 0.92, h], [0, h]];
  b.add(key, lathe(pts, 20), [x, y, z]);
  // sekiban (stone footing) so no pillar floats
  b.add('stone', lathe([[0, -0.1], [r * 1.65, -0.1], [r * 1.6, 0.16], [r * 1.35, 0.24], [0, 0.24]], 20), [x, y, z]);
}

/** Tokyō: stacked masu blocks and crossing hijiki arms (chamfered), vermilion with black end trim. */
function tokyo(b: GeoBuilder, x: number, y: number, z: number, s: number, rot = 0): void {
  const R: V3 = [0, rot, 0];
  const place = (px: number, py: number, pz: number): V3 => {
    const c = Math.cos(rot), sn = Math.sin(rot);
    return [x + (px * c + pz * sn) * s, y + py * s, z + (-px * sn + pz * c) * s];
  };
  b.box('verm', 0.7 * s, 0.22 * s, 0.7 * s, place(0, 0.11, 0), R, 0.025 * s);
  b.box('verm', 1.7 * s, 0.17 * s, 0.28 * s, place(0, 0.31, 0), R, 0.02 * s);
  b.box('verm', 0.28 * s, 0.17 * s, 1.5 * s, place(0, 0.31, 0), R, 0.02 * s);
  for (const sg of [-1, 1]) {
    b.box('verm', 0.3 * s, 0.2 * s, 0.3 * s, place(sg * 0.68, 0.5, 0), R, 0.02 * s);
    b.box('black', 0.06 * s, 0.17 * s, 0.26 * s, place(sg * 0.86, 0.31, 0), R, 0.01 * s);
  }
  b.box('verm', 2.1 * s, 0.2 * s, 0.34 * s, place(0, 0.7, 0), R, 0.025 * s);
}

/** Shimenawa: three twisted straw strands on a sagging catenary + zigzag shide. */
export function shimenawa(b: GeoBuilder, a: V3, c: V3, sag: number, radius: number, shideN: number): void {
  const mid: V3 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 - sag, (a[2] + c[2]) / 2];
  const q1: V3 = [a[0] * 0.75 + c[0] * 0.25, (a[1] * 0.75 + c[1] * 0.25) - sag * 0.78, a[2] * 0.75 + c[2] * 0.25];
  const q3: V3 = [a[0] * 0.25 + c[0] * 0.75, (a[1] * 0.25 + c[1] * 0.75) - sag * 0.78, a[2] * 0.25 + c[2] * 0.75];
  const main = new THREE.CatmullRomCurve3([a, q1, mid, q3, c].map((p) => new THREE.Vector3(...p)));
  const N = 90, fr = main.computeFrenetFrames(N, false);
  const len = main.getLength();
  for (let j = 0; j < 3; j++) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = main.getPointAt(t);
      const phi = (j / 3) * Math.PI * 2 + (t * len) * 7.5;
      const thick = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.0) ) ;
      const off = radius * 0.5 * thick;
      pts.push(p.clone().addScaledVector(fr.normals[i], Math.cos(phi) * off).addScaledVector(fr.binormals[i], Math.sin(phi) * off));
    }
    const strand = new THREE.CatmullRomCurve3(pts);
    b.add('straw', taperedTube(strand, N, 7, (t) => radius * (0.52 + 0.28 * Math.sin(Math.PI * t))));
  }
  // shide: two columns of paper folded in a zigzag, hanging from the rope
  for (let k = 0; k < shideN; k++) {
    const t = (k + 0.5) / shideN, p = main.getPointAt(t), tg = main.getTangentAt(t);
    const yaw = Math.atan2(tg.x, tg.z) + Math.PI / 2;
    for (const off of [-0.1, 0.1]) b.add('shide', shideGeometry(0.17, 0.62, 4), [p.x + tg.x * off, p.y - radius * 0.6, p.z + tg.z * off], [0, yaw, 0]);
  }
}

function shideGeometry(w: number, h: number, folds: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= folds * 2; i++) {
    const y = -(h * i) / (folds * 2), zz = (i % 2 ? 1 : -1) * 0.03, xo = (i % 4 < 2 ? 1 : -1) * 0.02;
    pos.push(-w / 2 + xo, y, zz, w / 2 + xo, y, zz);
    uv.push(0, i / (folds * 2), 1, i / (folds * 2));
  }
  for (let i = 0; i < folds * 2; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- Rōmon (two-storey gate) ----------
export function buildRomon(): Building {
  const b = new GeoBuilder();
  const col: BuildingColliders = { circles: [], boxes: [] };
  const colsX = [-6, -2.4, 2.4, 6], rowsZ = [-2.4, 2.4];
  for (const x of colsX) for (const z of rowsZ) {
    pillar(b, x, z, 0, 0.34, 4.7);
    col.circles.push({ x, z, r: 0.5 });
  }
  // header beams, tie beams
  for (const z of rowsZ) {
    b.box('verm', 13.2, 0.3, 0.4, [0, 4.55, z], [0, 0, 0], 0.03);
    b.box('verm', 13.0, 0.22, 0.3, [0, 3.7, z], [0, 0, 0], 0.025);
    b.box('black', 13.3, 0.08, 0.44, [0, 4.72, z], [0, 0, 0], 0.01);
  }
  for (const x of colsX) b.box('verm', 0.36, 0.3, 4.9, [x, 4.55, 0], [0, 0, 0], 0.03);
  // side bays closed with vermilion plaster walls (outer bays) and lattice panels
  for (const sg of [-1, 1]) {
    b.box('verm', 0.22, 3.1, 4.4, [sg * 6, 2.2, 0], [0, 0, 0], 0.02);
    col.boxes.push({ x: sg * 6, z: 0, hx: 0.3, hz: 2.4 });
    for (let i = -4; i <= 4; i++) b.box('black', 0.05, 2.6, 0.06, [sg * 6 + (sg * 0.14), 2.2, i * 0.5], [0, 0, 0], 0.01);
  }
  // tokyō bracket sets on pillar heads
  for (const x of colsX) for (const z of rowsZ) tokyo(b, x, 4.75, z, 1.0, 0);
  // lower skirt roof
  b.add('roof', roofGeometry({ width: 15.8, front: 4.5, back: 4.5, ridge: 1.5, thick: 0.4, flick: 0.14 }), [0, 5.55, 0]);
  // upper storey: balcony, rail, walls, pillars
  b.box('wood', 12.6, 0.22, 5.4, [0, 6.95, 0], [0, 0, 0], 0.03);
  for (let i = 0; i <= 24; i++) {
    const x = -6.1 + (12.2 * i) / 24;
    b.box('verm', 0.09, 0.9, 0.09, [x, 7.5, 2.55], [0, 0, 0], 0.01);
    b.box('verm', 0.09, 0.9, 0.09, [x, 7.5, -2.55], [0, 0, 0], 0.01);
  }
  for (let i = 0; i <= 10; i++) {
    const z = -2.55 + (5.1 * i) / 10;
    b.box('verm', 0.09, 0.9, 0.09, [6.1, 7.5, z], [0, 0, 0], 0.01);
    b.box('verm', 0.09, 0.9, 0.09, [-6.1, 7.5, z], [0, 0, 0], 0.01);
  }
  b.box('verm', 12.4, 0.12, 0.14, [0, 8.0, 2.55], [0, 0, 0], 0.02); b.box('verm', 12.4, 0.12, 0.14, [0, 8.0, -2.55], [0, 0, 0], 0.02);
  b.box('verm', 0.14, 0.12, 5.2, [6.1, 8.0, 0], [0, 0, 0], 0.02); b.box('verm', 0.14, 0.12, 5.2, [-6.1, 8.0, 0], [0, 0, 0], 0.02);
  for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const z of [-1.7, 1.7]) pillar(b, x, z, 7.06, 0.24, 3.2);
  b.box('verm', 10.4, 3.0, 3.1, [0, 8.55, 0], [0, 0, 0], 0.03);
  b.box('black', 2.6, 2.2, 0.12, [0, 8.3, 1.58], [0, 0, 0], 0.02);
  b.box('black', 2.6, 2.2, 0.12, [0, 8.3, -1.58], [0, 0, 0], 0.02);
  for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const z of [-1.7, 1.7]) tokyo(b, x, 10.28, z, 0.85, 0);
  b.box('black', 10.6, 1.4, 3.3, [0, 10.45, 0], [0, 0, 0], 0.03);
  const ry = 9.7;
  b.add('roof', roofGeometry({ width: 15.4, front: 5.3, back: 5.3, ridge: 3.1, thick: 0.55, flick: 0.12 }), [0, ry, 0]);
  ridgeOrnaments(b, 15.4, ry + 3.1, 0, 1.1);
  return { b, colliders: col };
}

// ---------- Honden / Haiden (nagare-zukuri) ----------
export function buildHonden(): Building {
  const b = new GeoBuilder();
  // the front hall is enterable: only the sanctuary block, the hall walls (door gap at the front) and the pillars block the player
  const col: BuildingColliders = { circles: [], boxes: [{ x: 0, z: -1.9, hx: 2.9, hz: 1.8 }, { x: -4.2, z: 1.6, hx: 0.12, hz: 1.8 }, { x: 4.2, z: 1.6, hx: 0.12, hz: 1.8 }, { x: -2.7, z: 3.2, hx: 1.5, hz: 0.12 }, { x: 2.7, z: 3.2, hx: 1.5, hz: 0.12 }, { x: 0, z: -3.9, hx: 4.5, hz: 0.2 }] };
  b.box('stone', 9.2, 0.75, 8.5, [0, 0.07, 0.3], [0, 0, 0], 0.05);          // plinth: y -0.3 .. 0.45
  b.box('wood', 8.8, 0.3, 8.1, [0, 0.6, 0.3], [0, 0, 0], 0.03);            // floor deck
  b.box('verm', 5.8, 3.0, 3.6, [0, 2.25, -1.9], [0, 0, 0], 0.04);         // inner sanctuary body
  b.box('black', 1.6, 2.1, 0.1, [0, 1.8, -0.06], [0, 0, 0], 0.02);         // sanctuary door
  const xs = [-3.5, -1.2, 1.2, 3.5], zs = [3.2, 0.6];
  for (const x of xs) for (const z of zs) { pillar(b, x, z, 0.75, 0.21, 3.0); col.circles.push({ x, z, r: 0.27 }); }
  for (const z of zs) {
    b.box('verm', 8.2, 0.26, 0.34, [0, 3.62, z], [0, 0, 0], 0.025);
    // the lower tie beam of the front row stops at the doorway so the player (and tall visitors) can walk in under the kasagi
    if (z === 3.2) for (const sg of [-1, 1]) b.box('verm', 3.0, 0.2, 0.28, [sg * 2.5, 2.7, z], [0, 0, 0], 0.02);
    else b.box('verm', 8.0, 0.2, 0.28, [0, 2.7, z], [0, 0, 0], 0.02);
  }
  for (const x of xs) b.box('verm', 0.3, 0.26, 2.9, [x, 3.62, 1.9], [0, 0, 0], 0.025);
  for (const x of xs) tokyo(b, x, 3.75, 3.2, 0.62, 0);
  // kizahashi front steps (3 risers + ground = 0.75 m to the deck)
  for (let j = 0; j < 3; j++) {
    const top = 0.5625 - 0.1875 * j, h = top + 0.3;
    b.box('wood', 2.4, h, 0.42, [0, top - h / 2, 4.76 + j * 0.42], [0, 0, 0], 0.02);
  }
  b.box('black', 8.4, 0.75, 6.6, [0, 4.12, 0.3], [0, 0, 0], 0.02);   // dark ceiling under the flowing roof
  b.box('black', 6.0, 1.3, 3.8, [0, 4.4, -1.9], [0, 0, 0], 0.02);
  // roof
  const ry = 4.15;
  b.add('roof', roofGeometry({ width: 9.0, front: 6.6, back: 4.0, ridge: 2.5, thick: 0.55, ridgeZ: -0.2, flick: 0.14 }), [0, ry, 0]);
  ridgeOrnaments(b, 9.0, ry + 2.5, -0.2, 1.0);
  // saisen-bako: slatted offering box on stout legs, centred before the steps
  const sx = 0, sz = 6.9;
  for (const lx of [-0.75, 0.75]) for (const lz of [-0.4, 0.4]) b.box('wood', 0.12, 0.7, 0.12, [lx + sx, 0.35, lz + sz], [0, 0, 0], 0.015);
  b.box('wood', 1.6, 0.12, 1.0, [sx, 0.7, sz], [0, 0, 0], 0.02);
  for (let i = 0; i < 9; i++) b.box('wood', 1.56, 0.035, 0.07, [sx, 0.85, sz - 0.4 + i * 0.1], [0, 0, 0], 0.008);
  b.box('wood', 1.6, 0.2, 0.05, [sx, 0.78, sz + 0.5], [0, 0, 0], 0.01); b.box('wood', 1.6, 0.2, 0.05, [sx, 0.78, sz - 0.5], [0, 0, 0], 0.01);
  b.box('wood', 0.05, 0.2, 1.0, [sx + 0.78, 0.78, sz], [0, 0, 0], 0.01); b.box('wood', 0.05, 0.2, 1.0, [sx - 0.78, 0.78, sz], [0, 0, 0], 0.01);
  col.boxes.push({ x: sx, z: sz, hx: 0.9, hz: 0.6 });
  // shimenawa across the front bay
  shimenawa(b, [-3.5, 3.0, 3.55], [3.5, 3.0, 3.55], 0.35, 0.12, 6);
  return { b, colliders: col };
}

// ---------- Temizuya ----------
export function buildTemizuya(): Building {
  const b = new GeoBuilder();
  const col: BuildingColliders = { circles: [], boxes: [{ x: 0, z: 0, hx: 1.5, hz: 0.85 }] };
  b.box('stone', 2.8, 0.7, 1.5, [0, 0.35 - 0.1, 0], [0, 0, 0], 0.04);
  b.box('stone', 2.8, 0.06, 1.5, [0, 0.62, 0], [0, 0, 0], 0.02);
  for (const [px, pz] of [[-1.7, -1.0], [1.7, -1.0], [-1.7, 1.0], [1.7, 1.0]]) { pillar(b, px, pz, 0, 0.11, 2.6, 'wood'); col.circles.push({ x: px, z: pz, r: 0.25 }); }
  for (const z of [-1.0, 1.0]) b.box('wood', 3.9, 0.18, 0.22, [0, 2.5, z], [0, 0, 0], 0.02);
  for (const x of [-1.7, 1.7]) b.box('wood', 0.22, 0.18, 2.2, [x, 2.5, 0], [0, 0, 0], 0.02);
  b.add('roof', roofGeometry({ width: 4.2, front: 2.3, back: 2.3, ridge: 1.15, thick: 0.28, flick: 0.1 }), [0, 2.65, 0]);
  ridgeOrnaments(b, 4.2, 3.8, 0, 0.45);
  // hishaku dippers resting on the basin
  for (const x of [-0.7, 0, 0.7]) {
    b.add('wood', new THREE.CylinderGeometry(0.012, 0.012, 0.8, 8), [x, 0.78, 0.15], [Math.PI / 2, 0, 0.05]);
    b.add('wood', new THREE.CylinderGeometry(0.05, 0.04, 0.07, 10), [x, 0.78, -0.27]);
  }
  b.add('basin', new THREE.PlaneGeometry(2.5, 1.2).rotateX(-Math.PI / 2), [0, 0.57, 0]);
  return { b, colliders: col };
}
