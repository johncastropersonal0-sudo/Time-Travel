import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import data from '../data/kitsune.json';

/**
 * Kitsune: ONE smooth implicit surface (signed distance field with smooth unions, meshed with surface nets).
 * Haunches, chest, shoulders, neck, head, muzzle, ears, forelegs and the big flowing tail are blended, so there are no
 * seams, and normals come from the field gradient, so nothing is flat shaded. Units: metres, +z forward, y = 0 on the
 * pedestal top. Eyes are carved sockets with brow ridges; the tail carries carved fur grooves. The cloth bib is fitted
 * to the body surface by ray-marching the same field, so it hugs the chest.
 * Tunable numbers (voxel size, variation, tail, ruin look) live in src/data/kitsune.json.
 */

type SDF = (x: number, y: number, z: number) => number;
interface Part { f: SDF; k: number; cx: number; cy: number; cz: number; R: number }

// ---------- distance primitives ----------
const rotMat = (rx: number, ry: number, rz: number): number[] => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).elements; return [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]]; };

/** ellipsoid (approximate distance), rotated by Euler YXZ */
const ellipsoid = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, rot: [number, number, number] = [0, 0, 0]): SDF => {
  const R = rotMat(rot[0], rot[1], rot[2]);
  return (x, y, z) => {
    const px = x - cx, py = y - cy, pz = z - cz;
    const lx = R[0] * px + R[1] * py + R[2] * pz, ly = R[3] * px + R[4] * py + R[5] * pz, lz = R[6] * px + R[7] * py + R[8] * pz; // R^T * p
    const a = Math.hypot(lx / rx, ly / ry, lz / rz), b = Math.hypot(lx / (rx * rx), ly / (ry * ry), lz / (rz * rz));
    return b < 1e-9 ? -Math.min(rx, ry, rz) : (a * (a - 1)) / b;
  };
};

/** tapered capsule between two points (distance to the segment minus an interpolated radius) */
const roundCone = (ax: number, ay: number, az: number, r0: number, bx: number, by: number, bz: number, r1: number): SDF => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, il2 = 1 / (dx * dx + dy * dy + dz * dz);
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az;
    const t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) * il2));
    return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (r0 + (r1 - r0) * t);
  };
};

const smin = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

/** plume tail: chain of tapered segments with carved fur streaks. pts = [x,y,z,r]. */
const plume = (pts: number[][], groove: number): SDF => {
  const segs = pts.slice(0, -1).map((p, i) => ({ a: p, b: pts[i + 1], dx: pts[i + 1][0] - p[0], dy: pts[i + 1][1] - p[1], dz: pts[i + 1][2] - p[2] }));
  const n = segs.length;
  return (x, y, z) => {
    let best = 1e9, bi = 0, bt = 0, bqx = 0, bqy = 0, bqz = 0;
    for (let i = 0; i < n; i++) {
      const s = segs[i], px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2], l2 = s.dx * s.dx + s.dy * s.dy + s.dz * s.dz;
      const t = Math.max(0, Math.min(1, (px * s.dx + py * s.dy + pz * s.dz) / l2));
      const qx = px - s.dx * t, qy = py - s.dy * t, qz = pz - s.dz * t, r = s.a[3] + (s.b[3] - s.a[3]) * t, d = Math.hypot(qx, qy, qz) - r;
      if (d < best) { best = d; bi = i; bt = t; bqx = qx; bqy = qy; bqz = qz; }
    }
    if (groove > 0 && best < 0.03 && best > -0.05) { // carved fur: streaks following the plume, swept along its length
      const s = segs[bi], l = Math.hypot(s.dx, s.dy, s.dz), ax = s.dx / l, ay = s.dy / l, az = s.dz / l;
      const ux = ay * 0 - az * 1 + 0.0001, uy = az * 0 - ax * 0 + 0.0001, uz = ax * 1 - ay * 0; // axis x up(0,1,0) -> perpendicular
      const ul = Math.hypot(ux, uy, uz) || 1, vx = ay * uz / ul - az * uy / ul, vy = az * ux / ul - ax * uz / ul, vz = ax * uy / ul - ay * ux / ul;
      const ang = Math.atan2(bqx * vx + bqy * vy + bqz * vz, (bqx * ux + bqy * uy + bqz * uz) / ul);
      const u = (bi + bt) / n, fade = Math.min(1, u * 5) * Math.min(1, (1 - u) * 6);
      best += groove * fade * Math.sin(ang * 9 + u * 16 + Math.sin(u * 23) * 1.4);
    }
    return best;
  };
};

// ---------- per-statue variation (deterministic) ----------
export interface KitsuneShape { scale: number; chest: number; leg: number; neck: number; stance: number; headTilt: number; tailLift: number }
export function kitsuneShape(seed: number): KitsuneShape {
  const r = mulberry32(seed * 7919 + 13), v = data.variation, j = (k: number): number => 1 + (r() - 0.5) * 2 * k;
  return { scale: j(v.scale), chest: j(v.chest), leg: j(v.leg), neck: j(v.neck), stance: j(v.stance), headTilt: (r() - 0.5) * 2 * v.headTiltRad, tailLift: j(v.tailLift) };
}

/** the whole-statue signed distance field */
export function kitsuneSDF(s: KitsuneShape): SDF {
  const K = 0.07, parts: Part[] = [];
  const add = (f: SDF, k: number, cx: number, cy: number, cz: number, R: number): void => { parts.push({ f, k, cx, cy, cz, R }); };
  const hy = 0.0 + s.headTilt * 0.0; // head pitch handled by shifting the muzzle below
  // --- body ---
  add(roundCone(0, 0.2, -0.15, 0.2, 0, 0.5, 0.0, 0.145), K, 0, 0.35, -0.07, 0.36);
  add(ellipsoid(0, 0.45, 0.07, 0.135 * s.chest, 0.17 * s.chest, 0.15 * s.chest, [-0.1, 0, 0]), K, 0, 0.45, 0.07, 0.24);
  const ny = 0.55 + 0.27 * s.neck;
  add(roundCone(0, 0.55, 0.03, 0.105, 0, ny, 0.06, 0.068), K, 0, 0.7, 0.05, 0.3);
  for (const sg of [-1, 1]) {
    add(ellipsoid(sg * 0.17 * s.stance, 0.2, -0.1, 0.12, 0.185, 0.235, [0, sg * 0.1, 0]), K, sg * 0.17, 0.2, -0.1, 0.3);
    add(roundCone(sg * 0.16 * s.stance, 0.17, -0.02, 0.085, sg * 0.15 * s.stance, 0.045, 0.13, 0.04), data.limbBlend, sg * 0.15, 0.1, 0.06, 0.2);
    add(ellipsoid(sg * 0.15 * s.stance, 0.03, 0.14, 0.05, 0.03, 0.115, [0, sg * 0.05, 0]), data.limbBlend, sg * 0.15, 0.03, 0.14, 0.15);
    add(ellipsoid(sg * 0.105 * s.stance, 0.53, 0.02, 0.07, 0.14, 0.13, [0.05, 0, 0]), K, sg * 0.105, 0.53, 0.02, 0.2);
    add(roundCone(sg * 0.1 * s.stance, 0.56, 0.05, 0.055, sg * 0.098 * s.stance, 0.08, 0.2, 0.033 * s.leg), data.limbBlend, sg * 0.1, 0.32, 0.12, 0.3);
    add(ellipsoid(sg * 0.098 * s.stance, 0.03, 0.255, 0.047, 0.03, 0.082), data.limbBlend, sg * 0.098, 0.03, 0.255, 0.1);
  }
  // --- head: skull, cheek ruffs, tapering muzzle, nose, lower jaw ---
  const hc = 0.93 + 0.27 * (s.neck - 1) * 0.5 + hy;
  add(ellipsoid(0, hc, 0.06, 0.095, 0.088, 0.115), K * 0.8, 0, hc, 0.06, 0.16);
  for (const sg of [-1, 1]) add(ellipsoid(sg * 0.078, hc - 0.03, 0.085, 0.045, 0.058, 0.07, [0, sg * -0.3, 0]), 0.03, sg * 0.078, hc - 0.03, 0.085, 0.12);
  const my = hc - 0.015 - s.headTilt * 0.4;
  add(roundCone(0, hc - 0.015, 0.1, 0.058, 0, my - 0.03, 0.295, 0.021), 0.03, 0, my, 0.2, 0.15);
  add(ellipsoid(0, my - 0.032, 0.308, 0.026, 0.021, 0.027), 0.02, 0, my - 0.032, 0.308, 0.05);
  add(roundCone(0, hc - 0.075, 0.1, 0.04, 0, my - 0.075, 0.26, 0.016), 0.012, 0, my - 0.07, 0.18, 0.12);
  // --- ears: tall, upright, pointed, with a shallow inner hollow ---
  const ears: Part[] = [];
  for (const sg of [-1, 1]) {
    const o = hc - 0.93;
    add(ellipsoid(sg * 0.068, 1.09 + o, 0.025, 0.042, 0.125, 0.02, [-0.12, 0, sg * -0.2]), 0.02, sg * 0.068, 1.09 + o, 0.025, 0.17);
    ears.push({ f: ellipsoid(sg * 0.068, 1.085 + o, 0.043, 0.024, 0.085, 0.016, [-0.12, 0, sg * -0.2]), k: 0.01, cx: sg * 0.068, cy: 1.09 + o, cz: 0.04, R: 0.12 });
  }
  // --- tail: big flowing plume curling up the side ---
  const T = data.tail, tl = s.tailLift;
  const tp = [[0, 0.10, -0.24, 0.07], [0.06, 0.09, -0.42, 0.10], [0.24, 0.10, -0.53, 0.125], [0.43, 0.17, -0.44, 0.135], [0.52, 0.33 * tl, -0.25, 0.12], [0.5, 0.52 * tl, -0.1, 0.088], [0.42, 0.66 * tl, -0.03, 0.048], [0.35, 0.73 * tl, 0.0, 0.014]];
  add(plume(tp, T.groove), 0.05, 0.3, 0.3, -0.25, 0.55);
  // --- eyes: almond sockets with a raised brow ridge ---
  const sockets: Part[] = [], brows: Part[] = [];
  for (const sg of [-1, 1]) {
    sockets.push({ f: ellipsoid(sg * 0.05, hc + 0.015, 0.158, 0.024, 0.0105, 0.014, [0, sg * 0.35, sg * -0.38]), k: 0.008, cx: sg * 0.05, cy: hc + 0.015, cz: 0.158, R: 0.04 });
    brows.push({ f: ellipsoid(sg * 0.05, hc + 0.037, 0.145, 0.034, 0.011, 0.022, [-0.2, sg * 0.35, sg * -0.3]), k: 0.012, cx: sg * 0.05, cy: hc + 0.037, cz: 0.145, R: 0.05 });
  }
  parts.sort((a, b) => b.R - a.R);

  return (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], lb = Math.hypot(x - p.cx, y - p.cy, z - p.cz) - p.R - p.k;
      if (lb > d + p.k) continue; // cannot affect the smooth union
      d = i === 0 ? p.f(x, y, z) : smin(d, p.f(x, y, z), p.k);
    }
    for (const b of brows) if (Math.hypot(x - b.cx, y - b.cy, z - b.cz) < b.R + 0.03) d = smin(d, b.f(x, y, z), b.k);
    for (const e of ears) if (Math.hypot(x - e.cx, y - e.cy, z - e.cz) < e.R + 0.03) d = smax(d, -e.f(x, y, z), e.k);
    for (const e of sockets) if (Math.hypot(x - e.cx, y - e.cy, z - e.cz) < e.R + 0.03) d = smax(d, -e.f(x, y, z), e.k);
    return smax(d, -y, 0.012); // flat underside sits on the pedestal
  };
}

// ---------- surface nets mesher ----------
export function meshSDF(f: SDF, min: [number, number, number], max: [number, number, number], h: number): THREE.BufferGeometry {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1, ny = Math.ceil((max[1] - min[1]) / h) + 1, nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const val = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[id(i, j, k)] = f(min[0] + i * h, min[1] + j * h, min[2] + k * h);

  const cellVert = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const g = (x: number, y: number, z: number, e = h * 0.35): [number, number, number] => {
    const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; return [gx / l, gy / l, gz / l];
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0; const v: number[] = [];
    for (let c = 0; c < 8; c++) { const q = val[id(i + corner[c][0], j + corner[c][1], k + corner[c][2])]; v.push(q); if (q < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += corner[a][0] + (corner[b][0] - corner[a][0]) * t; sy += corner[a][1] + (corner[b][1] - corner[a][1]) * t; sz += corner[a][2] + (corner[b][2] - corner[a][2]) * t; n++;
    }
    let x = min[0] + (i + sx / n) * h, y = min[1] + (j + sy / n) * h, z = min[2] + (k + sz / n) * h;
    for (let it = 0; it < 2; it++) { // slide the vertex onto the true surface along the gradient
      const d = f(x, y, z), n3 = g(x, y, z), step = Math.max(-h * 0.6, Math.min(h * 0.6, d));
      x -= n3[0] * step; y -= n3[1] * step; z -= n3[2] * step;
    }
    cellVert[id(i, j, k)] = pos.length / 3; pos.push(x, y, z);
  }

  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s0 = val[id(i, j, k)] < 0;
    if (s0 !== val[id(i + 1, j, k)] < 0) quad(cellVert[id(i, j - 1, k - 1)], cellVert[id(i, j, k - 1)], cellVert[id(i, j, k)], cellVert[id(i, j - 1, k)], !s0);
    if (s0 !== val[id(i, j + 1, k)] < 0) quad(cellVert[id(i - 1, j, k - 1)], cellVert[id(i - 1, j, k)], cellVert[id(i, j, k)], cellVert[id(i, j, k - 1)], !s0);
    if (s0 !== val[id(i, j, k + 1)] < 0) quad(cellVert[id(i - 1, j - 1, k)], cellVert[id(i, j - 1, k)], cellVert[id(i, j, k)], cellVert[id(i - 1, j, k)], !s0);
  }

  // smooth normals from the field gradient; make sure every triangle faces outward
  const nrm = new Float32Array(pos.length);
  for (let v = 0; v < pos.length; v += 3) { const n3 = g(pos[v], pos[v + 1], pos[v + 2], h * 0.3); nrm[v] = n3[0]; nrm[v + 1] = n3[1]; nrm[v + 2] = n3[2]; }
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * (nrm[a] + nrm[b] + nrm[c]) + fy * (nrm[a + 1] + nrm[b + 1] + nrm[c + 1]) + fz * (nrm[a + 2] + nrm[b + 2] + nrm[c + 2]) < 0) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}


// ---------- cloth bib fitted to the body ----------
/** Yodarekake: collar + chest bib that hangs from the neck, sagging with folds and a scalloped hem, fitted by ray-marching the field. */
export function buildBib(sdf: SDF, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 131 + 7), B = data.bib;
  const NA = 56, NV = 22, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const phase = rnd() * 6.28;
  for (let v = 0; v <= NV; v++) {
    const tv = v / NV, y = B.topY - (B.topY - B.bottomY) * tv;
    for (let a = 0; a <= NA; a++) {
      const ta = a / NA, th = (ta - 0.5) * 2 * B.halfAngle;
      // ray from the body axis outwards to find the surface radius
      const cz = y > 0.62 ? 0.05 : 0.07, dxn = Math.sin(th), dzn = Math.cos(th);
      let lo = 0, hi = 0.35;
      for (let it = 0; it < 18; it++) { const m = (lo + hi) / 2; if (sdf(dxn * m, y, cz + dzn * m) < 0) lo = m; else hi = m; }
      const hem = tv > 0.82 ? Math.pow((tv - 0.82) / 0.18, 2) : 0;
      const scallop = hem * 0.03 * (0.5 + 0.5 * Math.cos(th * B.scallops));
      const fold = B.fold * Math.sin(th * 8.0 + phase + tv * 2.0) * (0.3 + 0.7 * tv) + B.fold * 0.5 * Math.sin(th * 17.0 + phase * 2.0) * tv;
      const sag = Math.pow(tv, 1.5) * B.sag, r = lo + B.offset + sag + fold;
      pos.push(dxn * r, y + scallop * 0 - scallop, cz + dzn * r); uv.push(ta * 6, tv * 3);
    }
  }
  const row = NA + 1;
  for (let v = 0; v < NV; v++) for (let a = 0; a < NA; a++) { const i = v * row + a; idx.push(i, i + 1, i + row, i + 1, i + row + 1, i + row); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Collar ring and knot with two hanging ties, as one geometry list (small and cheap). */
export function buildBibKnot(sdf: SDF): THREE.BufferGeometry {
  const B = data.bib, parts: THREE.BufferGeometry[] = [];
  const surf = (y: number): number => { let lo = 0, hi = 0.35; for (let it = 0; it < 18; it++) { const m = (lo + hi) / 2; if (sdf(0, y, 0.05 + m) < 0) lo = m; else hi = m; } return lo; };
  const r = surf(B.topY) + B.offset + 0.006, ring = new THREE.TorusGeometry(r, 0.013, 10, 40); ring.rotateX(Math.PI / 2 + 0.12); ring.translate(0, B.topY, 0.05); parts.push(ring);
  const knot = new THREE.SphereGeometry(0.03, 14, 10); knot.scale(1.3, 0.9, 0.8); knot.translate(0, B.topY - 0.01, 0.05 + r + 0.015); parts.push(knot);
  for (const sg of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(sg * 0.012, B.topY - 0.02, 0.05 + r + 0.02), new THREE.Vector3(sg * 0.035, B.topY - 0.07, 0.05 + r + 0.035), new THREE.Vector3(sg * 0.05, B.topY - 0.14, 0.05 + r + 0.04)]);
    const t = new THREE.TubeGeometry(c, 10, 0.011, 6, false); t.scale(1, 1, 0.5); parts.push(t);
  }
  const out = mergeSimple(parts);
  parts.forEach((p) => p.dispose());
  return out;
}

function mergeSimple(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = []; let off = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nrm.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx); return out;
}

function mirrorX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.scale(-1, 1, 1);
  const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const b = ix.getX(i + 1), c = ix.getX(i + 2); ix.setX(i + 1, c); ix.setX(i + 2, b); }
  ix.needsUpdate = true; g.computeBoundingSphere();
  return g;
}

export interface KitsuneMesh { body: THREE.BufferGeometry; bib: THREE.BufferGeometry; knot: THREE.BufferGeometry }
const cache = new Map<string, KitsuneMesh>();
/** Body + bib + knot for one statue of pair `pair` (0..n); `mirror` flips it so the two guardians of a pair mirror each other. Built once per pair and cloned. */
export function buildKitsuneMeshes(pair: number, mirror: boolean, voxel: number = data.voxel): KitsuneMesh {
  const ck = `${pair}|${voxel}`;
  let base = cache.get(ck);
  if (!base) {
    const shape = kitsuneShape(pair + 1), sdf = kitsuneSDF(shape);
    const body = meshSDF(sdf, [-0.42, -0.03, -0.64], [0.66, 1.32, 0.5], voxel);
    body.scale(shape.scale, shape.scale, shape.scale);
    base = { body, bib: buildBib(sdf, pair + 1), knot: buildBibKnot(sdf) };
    cache.set(ck, base);
  }
  const m: KitsuneMesh = { body: base.body.clone(), bib: base.bib.clone(), knot: base.knot.clone() };
  if (mirror) { mirrorX(m.body); mirrorX(m.bib); mirrorX(m.knot); }
  return m;
}
