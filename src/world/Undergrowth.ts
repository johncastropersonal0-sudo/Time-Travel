import * as THREE from 'three';
import type { Mats } from '../materials/Materials';
import type { MountainPath } from './MountainPath';

/** The slice of World the undergrowth needs. */
export interface UndergrowthHost {
  path: MountainPath;
  frame: (s: number, lat: number) => { x: number; z: number };
  groundAt: (x: number, z: number) => number;
  terrainAt: (x: number, z: number) => number;
  nearPad: (x: number, z: number, margin: number) => boolean;
  trail: { distance: (x: number, z: number, max: number) => number };
}
export interface Spot { x: number; y: number; z: number; s?: number }

export interface Item { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; tilt?: THREE.Vector3; c: THREE.Color }

const finish = (g: THREE.BufferGeometry, upBias: number): THREE.BufferGeometry => {
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(n, i).multiplyScalar(1 - upBias); v.y += upBias; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  g.computeBoundingSphere();
  return g;
};

/** 6 arching, pinnate fronds on a quad strip each (alpha-textured). */
export function fernGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const F = 6, R = 5;
  for (let f = 0; f < F; f++) {
    const a = (f / F) * Math.PI * 2 + ((f * 17) % 5) * 0.12, len = 0.62 + 0.2 * (((f * 37) % 5) / 4), hw = 0.17;
    const base = pos.length / 3, sx = -Math.sin(a), sz = Math.cos(a);
    for (let i = 0; i < R; i++) {
      const t = i / (R - 1), r = len * (0.5 * t + 0.42 * t * t), y = 0.04 + len * (1.0 * t - 0.78 * t * t);
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, k = 0.42 + 0.58 * Math.pow(t, 0.7);
      for (const sg of [-1, 1]) { pos.push(cx + sx * hw * sg, y, cz + sz * hw * sg); uv.push(sg > 0 ? 1 : 0, t); col.push(k, k, k); }
    }
    for (let i = 0; i < R - 1; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return finish(g, 0.6);
}

/** Bushy shrub: 22 sprig cards fanned outward/upward; per-card flutter phase in aLeaf. */
function shrubGeometry(rand: () => number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], leaf: number[] = [], idx: number[] = [];
  const M = 22, Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < M; i++) {
    const a = rand() * Math.PI * 2, e = 0.18 + rand() * 1.05, ph = rand();
    const D = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const S = new THREE.Vector3().crossVectors(Y, D).normalize();
    const L = 0.55 + rand() * 0.3, W = L * (0.9 + rand() * 0.25);
    const B = new THREE.Vector3(Math.cos(a) * 0.06, 0.1 + rand() * 0.32, Math.sin(a) * 0.06);
    const base = pos.length / 3;
    for (const v of [0, 1]) for (const u of [0, 1]) {
      const p = B.clone().addScaledVector(S, (u - 0.5) * W).addScaledVector(D, v * L);
      pos.push(p.x, p.y, p.z); uv.push(u, v);
      const k = Math.min(1, 0.38 + 0.62 * (p.y / 0.95)); col.push(k, k, k);
      leaf.push(ph, v * 0.55);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 2));
  g.setIndex(idx);
  return finish(g, 0.55);
}

/** Grass clump: three crossed, forward-leaning blade cards with a baked ground-contact AO gradient. */
export function grassGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const R = 4, Wd = 0.58, H = 0.55;
  for (let p = 0; p < 3; p++) {
    const a = (p / 3) * Math.PI, cx = Math.cos(a), cz = Math.sin(a), nx = -cz, nz = cx, base = pos.length / 3;
    for (let i = 0; i < R; i++) {
      const t = i / (R - 1), bend = 0.16 * t * t, y = t * H, k = 0.32 + 0.68 * Math.pow(t, 0.8);
      for (const u of [0, 1]) { const l = (u - 0.5) * Wd; pos.push(cx * l + nx * bend, y, cz * l + nz * bend); uv.push(u, t); col.push(k, k, k); }
    }
    for (let i = 0; i < R - 1; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return finish(g, 0.7);
}

/** Moss cushion: a gently domed 4x4 patch lying on the ground. */
export function mossGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 4, 4);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute, col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r2 = Math.min(1, 4 * (x * x + z * z));
    p.setY(i, 0.17 * (1 - r2) * (1 - r2) + 0.004);
    const k = 0.7 + 0.3 * (1 - r2); col.push(k, k, k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return finish(g, 0.75);
}

/** One InstancedMesh per ~64 m cell so frustum culling works on ground cover. */
export function chunked(geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], name: string, cell = 96): THREE.Group {
  const grp = new THREE.Group(); grp.name = name;
  const cells = new Map<string, Item[]>();
  for (const it of items) {
    const k = `${Math.floor(it.x / cell)}|${Math.floor(it.z / cell)}`;
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(it);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  for (const list of cells.values()) {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      qy.setFromAxisAngle(Y, it.yaw);
      if (it.tilt) q.setFromUnitVectors(Y, it.tilt).multiply(qy); else q.copy(qy);
      m.setMatrixAt(i, m4.compose(p.set(it.x, it.y, it.z), q, sc.set(it.sx, it.sy, it.sz)));
      m.setColorAt(i, it.c);
    });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    m.receiveShadow = true; m.name = name;
    grp.add(m);
  }
  return grp;
}

/**
 * Layered, GPU-instanced ground cover: ferns, shrubs, grass clumps and moss cushions hugging stair edges, lantern
 * bases and boulders. Deterministic (seeded rand).
 */
export function buildUndergrowth(w: UndergrowthHost, mats: Mats, rand: () => number, lanternSpots: Spot[], rocks: Spot[]): THREE.Group {
  const out = new THREE.Group(); out.name = 'undergrowth';
  const P = w.path;
  const tone = (r: number, g: number, b: number, j = 0.18): THREE.Color => new THREE.Color(r * (1 - j + rand() * 2 * j), g * (1 - j + rand() * 2 * j), b * (1 - j + rand() * 2 * j));
  const onGround = (x: number, z: number) => w.groundAt(x, z);
  const tiltAt = (x: number, z: number): THREE.Vector3 => {
    const e = 0.7, dx = w.terrainAt(x + e, z) - w.terrainAt(x - e, z), dz = w.terrainAt(x, z + e) - w.terrainAt(x, z - e);
    return new THREE.Vector3(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  };

  const cluster = (n: number, per: [number, number], rad: number, latMin: number, latMax: number, padM: number,
    make: (x: number, z: number) => Item): Item[] => {
    const res: Item[] = [];
    for (let i = 0; i < n; i++) {
      const s = rand() * P.total, sg = P.segAt(s), hw = sg.width / 2, side = rand() < 0.5 ? -1 : 1;
      const lat = side * (hw + latMin + Math.pow(rand(), 1.6) * (latMax - latMin)), f = w.frame(s, lat);
      const k = per[0] + Math.floor(rand() * (per[1] - per[0] + 1));
      for (let j = 0; j < k; j++) {
        const a = rand() * 6.283, r = Math.sqrt(rand()) * rad, x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r;
        if (w.nearPad(x, z, padM)) continue;
        const near = P.nearest(x, z);
        if (near.d < near.hw + latMin * 0.6) continue; // keep the path itself clear
        const it = make(x, z); if (w.trail.distance(x, z, 1) > 0.25) res.push(it);   // the side path stays clear, too
      }
    }
    return res;
  };

  // ferns: ~7,500 in clustered drifts
  const ferns = cluster(1700, [3, 6], 1.5, 0.4, 20, 0, (x, z) => {
    const k = 0.7 + rand() * 0.85;
    return { x, y: onGround(x, z) - 0.01, z, yaw: rand() * 6.283, sx: k, sy: k * (0.8 + rand() * 0.45), sz: k, c: tone(0.95, 1.0, 0.82, 0.2) };
  });
  out.add(chunked(fernGeometry(), mats.fern, ferns, 'ferns'));

  // shrubs: ~2,000 leafy bushes, some with an autumn (momiji-like) cast
  const shrubs = cluster(520, [2, 5], 2.4, 1.6, 24, 2, (x, z) => {
    const k = 0.8 + rand() * 1.0, warm = rand() < 0.14;
    return { x, y: onGround(x, z) - 0.02, z, yaw: rand() * 6.283, sx: k, sy: k * (0.85 + rand() * 0.4), sz: k, c: warm ? tone(1.35, 0.78, 0.45, 0.1) : tone(0.95, 1.0, 0.8, 0.2) };
  });
  out.add(chunked(shrubGeometry(rand), mats.shrub, shrubs, 'shrubs'));

  // grass clumps: ~10,000 near the path margins and across the slopes
  const grass = cluster(2000, [3, 6], 1.1, 0.3, 16, 0, (x, z) => {
    const k = 0.7 + rand() * 0.9;
    return { x, y: onGround(x, z) - 0.015, z, yaw: rand() * 6.283, sx: k, sy: k * (0.75 + rand() * 0.6), sz: k, c: tone(0.95, 1.0, 0.7, 0.22) };
  });
  out.add(chunked(grassGeometry(), mats.grass, grass, 'grass'));

  // moss cushions: stair/path edges, lantern bases, boulder feet, and a soft carpet across the forest floor
  const moss: Item[] = [];
  const cushion = (x: number, z: number, size: number, y?: number): void => {
    const it: Item = ({ x, y: (y ?? onGround(x, z)) + 0.012, z, yaw: rand() * 6.283, sx: size, sy: 0.5 + rand() * 0.5, sz: size * (0.8 + rand() * 0.4), tilt: tiltAt(x, z), c: tone(0.5, 0.62, 0.45, 0.18) });
    if (w.trail.distance(x, z, 1) > size * 0.4) moss.push(it);
  };
  for (let s = 1; s < P.total; s += 1.0) {
    const sg = P.segAt(s), hw = sg.width / 2;
    for (const side of [-1, 1]) {
      if (rand() > 0.55) continue;
      const f = w.frame(s, side * (hw + 0.05 + rand() * 0.4));
      if (w.nearPad(f.x, f.z, -2)) continue;
      cushion(f.x, f.z, 0.5 + rand() * 0.9);
    }
  }
  for (let i = 0; i < 1100; i++) {
    const s = rand() * P.total, sg = P.segAt(s), side = rand() < 0.5 ? -1 : 1, f = w.frame(s, side * (sg.width / 2 + 0.8 + Math.pow(rand(), 1.4) * 16));
    if (w.nearPad(f.x, f.z, -1)) continue;
    cushion(f.x, f.z, 1.6 + rand() * 1.5);
  }
  for (const l of lanternSpots) {
    const sc = l.s ?? 1;
    for (let j = 0; j < 4; j++) { const a = rand() * 6.283, r = 0.25 * sc + rand() * 0.45 * sc; cushion(l.x + Math.cos(a) * r, l.z + Math.sin(a) * r, 0.45 + rand() * 0.5); }
  }
  for (const r of rocks) {
    const n = 4 + Math.floor(r.s ?? 1);
    for (let j = 0; j < n; j++) { const a = rand() * 6.283, d = (0.55 + rand() * 0.35) * (r.s ?? 1); cushion(r.x + Math.cos(a) * d, r.z + Math.sin(a) * d, 0.6 + rand() * 0.9 * Math.sqrt(r.s ?? 1)); }
  }
  out.add(chunked(mossGeometry(), mats.moss, moss, 'moss'));
  return out;
}
