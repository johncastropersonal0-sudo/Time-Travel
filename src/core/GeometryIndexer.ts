import * as THREE from 'three';

/**
 * Most procedural parts are built as loose triangles, so every shared corner was stored and processed up to six times. This finds
 * corners whose data is bit-for-bit identical and lets the triangles share them through an index: exactly the same picture from
 * roughly half the vertices. Runs once after the world is built (open-addressing hash over the raw bits, no allocations per vertex).
 */
type Bits = Uint32Array | Uint16Array | Uint8Array;
const bitsOf = (a: THREE.TypedArray): Bits => a.BYTES_PER_ELEMENT === 4 ? new Uint32Array(a.buffer, a.byteOffset, a.length) : a.BYTES_PER_ELEMENT === 2 ? new Uint16Array(a.buffer, a.byteOffset, a.length) : new Uint8Array(a.buffer, a.byteOffset, a.length);

function shareVertices(g: THREE.BufferGeometry): void {
  if (g.index || Object.keys(g.morphAttributes).length) return;
  const n = g.attributes.position?.count ?? 0; if (n < 60) return;
  const names: string[] = [], cols: { b: Bits; s: number }[] = [];
  for (const [k, a] of Object.entries(g.attributes)) {
    if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) continue;
    if (!(a as THREE.BufferAttribute).isBufferAttribute || a.count !== n) return;                   // interleaved or odd data: leave it alone
    names.push(k); cols.push({ b: bitsOf((a as THREE.BufferAttribute).array as THREE.TypedArray), s: a.itemSize });
  }
  let cap = 1; while (cap < n * 2) cap <<= 1;
  const table = new Int32Array(cap).fill(-1), first = new Uint32Array(n), index = new Uint32Array(n); let unique = 0;
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (const { b, s } of cols) for (let k = i * s, e = k + s; k < e; k++) { h = Math.imul(h ^ b[k], 16777619); h ^= h >>> 15; }
    let slot = h & (cap - 1);
    for (;; slot = (slot + 1) & (cap - 1)) {
      const u = table[slot];
      if (u < 0) { table[slot] = unique; first[unique] = i; index[i] = unique++; break; }
      const j = first[u]; let same = true;
      for (const { b, s } of cols) { for (let k = 0; k < s; k++) if (b[i * s + k] !== b[j * s + k]) { same = false; break; } if (!same) break; }
      if (same) { index[i] = u; break; }
    }
  }
  if (unique > n * 0.85) return;
  names.forEach((k) => {
    const a = g.attributes[k] as THREE.BufferAttribute, s = a.itemSize, src = a.array as THREE.TypedArray, dst = new (src.constructor as new (n: number) => THREE.TypedArray)(unique * s);
    for (let u = 0; u < unique; u++) for (let c = 0, o = first[u] * s; c < s; c++) dst[u * s + c] = src[o + c];
    const na = new THREE.BufferAttribute(dst, s, a.normalized); na.usage = a.usage; g.setAttribute(k, na);
  });
  g.setIndex(new THREE.BufferAttribute(unique < 65535 ? new Uint16Array(index) : index, 1));
}

/** index every static mesh under `root` */
export function shareSceneVertices(root: THREE.Object3D): void {
  const users = new Map<THREE.BufferGeometry, boolean>();
  root.traverse((o) => {
    const { geometry: g, material: m, isMesh } = o as THREE.Mesh; if (!isMesh || !g) return;
    users.set(g, (users.get(g) ?? true) && !Array.isArray(m) && m.userData.worldUV === true);               // texture coordinates come from the world position
  });
  for (const [g, worldUV] of users) {
    if (worldUV) g.deleteAttribute('uv');                                                                   // never read: without it many more corners are identical
    shareVertices(g);
  }
}
