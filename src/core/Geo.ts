import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type V3 = [number, number, number];

function norm(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  return n;
}

/** Collects transformed parts by material key and merges each key into one geometry (few draw calls). */
export class GeoBuilder {
  private parts = new Map<string, THREE.BufferGeometry[]>();

  add(key: string, g: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scl: V3 = [1, 1, 1]): this {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')),
      new THREE.Vector3(...scl),
    );
    const c = norm(g.clone());
    c.applyMatrix4(m);
    g.dispose();
    const arr = this.parts.get(key) ?? [];
    arr.push(c);
    this.parts.set(key, arr);
    return this;
  }

  /** Chamfered (rounded, 1 segment) box: no razor-sharp architectural edges. */
  box(key: string, w: number, h: number, d: number, pos: V3, rot: V3 = [0, 0, 0], r = 0.02): this {
    const rr = Math.max(0.002, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
    return this.add(key, new RoundedBoxGeometry(w, h, d, 1, rr), pos, rot);
  }

  /** Add a pre-merged geometry from another builder's key (cloned). */
  merge(key: string): THREE.BufferGeometry | null {
    const arr = this.parts.get(key);
    if (!arr || !arr.length) return null;
    return mergeGeometries(arr, false);
  }

  keys(): string[] { return [...this.parts.keys()]; }

  toGroup(materials: Record<string, THREE.Material>, shadows = true): THREE.Group {
    const grp = new THREE.Group();
    for (const k of this.keys()) {
      const g = this.merge(k);
      const mat = materials[k];
      if (!g || !mat) { g?.dispose(); continue; }
      const m = new THREE.Mesh(g, mat);
      m.castShadow = shadows; m.receiveShadow = true; m.name = k;
      grp.add(m);
    }
    return grp;
  }

  dispose(): void { this.parts.forEach((a) => a.forEach((g) => g.dispose())); this.parts.clear(); }
}

export function creased(g: THREE.BufferGeometry, angle = 0.6): THREE.BufferGeometry {
  const n = norm(g);
  return toCreasedNormals(n, angle);
}

/** Tube along a curve with a per-t radius function (organic tails, roots, rope strands, koi bodies). */
export function taperedTube(
  curve: THREE.Curve<THREE.Vector3>, tubular: number, radial: number,
  radius: (t: number) => number, caps = true,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    curve.getPointAt(t, p);
    const r = Math.max(1e-4, radius(t));
    const N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(p.x + r * (c * N.x + s * B.x), p.y + r * (c * N.y + s * B.y), p.z + r * (c * N.z + s * B.z));
      uv.push(t, j / radial);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
    const a = i * row + j, b = (i + 1) * row + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (caps) {
    for (const end of [0, 1]) {
      const c = pos.length / 3;
      curve.getPointAt(end, p);
      pos.push(p.x, p.y, p.z); uv.push(end, 0.5);
      const base = (end === 0 ? 0 : tubular) * row;
      for (let j = 0; j < radial; j++) end === 0 ? idx.push(c, base + j + 1, base + j) : idx.push(c, base + j, base + j + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const lathe = (pts: [number, number][], seg = 16): THREE.LatheGeometry =>
  new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

export function hexLathe(pts: [number, number][]): THREE.BufferGeometry {
  const g = lathe(pts, 6).toNonIndexed();
  g.computeVertexNormals(); // non-indexed => crisp hexagonal facets
  return g;
}
