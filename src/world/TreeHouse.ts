import * as THREE from 'three';

/**
 * The tree house (a supplied model, FBX, centimetres) as the house of `?world`. Loaded on demand so the main bundle stays light.
 * Textures are 1024 px JPEGs made from the originals (base colour and normal only; opacity for the windows and curtains).
 * Licence of the model: not confirmed (see PROGRESS.md).
 */
const DIR = `${import.meta.env.BASE_URL}models/treehouse/`;
/** the model is about 14 m wide and 16.5 m tall in its own units (cm), standing from y = -0.85 m */
export const TREEHOUSE_SCALE = 0.01;

const NAMES: Record<string, { base: string; opacity?: string; rough: number; metal?: number }> = {
  'Balloons': { base: 'Balloons', rough: 0.55 }, 'Building': { base: 'Building', rough: 0.85 }, 'Blu roof no bricks': { base: 'Blu_roof_no_bricks', rough: 0.7 },
  'Floor': { base: 'Floor', rough: 0.8 }, 'Tree': { base: 'Tree', rough: 0.95 }, 'Stairs': { base: 'Stairs', rough: 0.85 }, 'Blu bricks': { base: 'Blu_bricks', rough: 0.8 },
  'Frames': { base: 'Frames', rough: 0.7 }, 'Fence': { base: 'Fence', rough: 0.8 }, 'Gold': { base: 'Gold', rough: 0.35, metal: 0.6 },
  'Curtains': { base: 'Curtains', opacity: 'Curtains_Opacity.png', rough: 0.9 }, 'Windows': { base: 'Windows', opacity: 'Windows_Opacity.png', rough: 0.15 },
};

export async function loadTreeHouse(maxAniso = 4): Promise<THREE.Group> {
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
  const tl = new THREE.TextureLoader(), tex = (f: string, srgb: boolean): THREE.Texture => { const t = tl.load(DIR + f); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; return t; };
  const warn = console.warn;                                                                   // the loader warns about two material maps it skips (shininess, reflection): known, harmless
  console.warn = (...a: unknown[]): void => { if (!String(a[0]).startsWith('THREE.FBXLoader')) warn(...a); };
  let root: THREE.Group; try { root = await new FBXLoader().loadAsync(DIR + 'TreeHouse.fbx'); } finally { console.warn = warn; }
  const out = new THREE.Group(); out.name = 'tree-house';
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const src = Array.isArray(m.material) ? m.material : [m.material];
    m.material = src.map((s) => {
      s.dispose(); const d = NAMES[s.name]; if (!d) return new THREE.MeshStandardMaterial({ color: 0xb0a090, roughness: 0.9 });
      const mat = new THREE.MeshStandardMaterial({ map: tex(`${d.base}_Base_color.jpg`, true), normalMap: tex(`${d.base}_Normal_OpenGL.jpg`, false), roughness: d.rough, metalness: d.metal ?? 0 });
      if (d.opacity) { mat.alphaMap = tex(d.opacity, false); mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; }
      mat.side = THREE.DoubleSide;                                                           // the walls, floor and roof are single sheets: seen from inside or below they must not be see-through
      mat.name = s.name; return mat;
    });
    if (m.material.length === 1) m.material = m.material[0];
    m.castShadow = true; m.receiveShadow = true;
  });
  root.scale.setScalar(TREEHOUSE_SCALE); out.add(root);
  return out;
}

/** removes the triangles of the walls, glass and furniture that lie inside `box` (world space; the model must already be placed). Roof, floor, stairs and tree are kept. */
export function carveRoom(model: THREE.Object3D, box: THREE.Box3, keepRoof = true): void {
  const keep = new Set([...(keepRoof ? ['Blu roof no bricks'] : []), 'Floor', 'Tree', 'Stairs']), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mid = new THREE.Vector3();
  model.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !Array.isArray(m.material)) return;
    const g = m.geometry, pos = g.attributes.position; if (!g.index) g.setIndex(Array.from({ length: pos.count }, (_, i) => i)); const idx = g.index!;
    const out: number[] = [], groups: { start: number; count: number; materialIndex: number }[] = [];
    for (const grp of g.groups) {
      const start = out.length, cut = !keep.has(m.material[grp.materialIndex ?? 0].name);
      for (let i = grp.start; i < grp.start + grp.count; i += 3) {
        const i0 = idx.getX(i), i1 = idx.getX(i + 1), i2 = idx.getX(i + 2);
        if (cut) { a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2); mid.copy(a).add(b).add(c).multiplyScalar(1 / 3).applyMatrix4(m.matrixWorld); if (box.containsPoint(mid)) continue; }
        out.push(i0, i1, i2);
      }
      groups.push({ start, count: out.length - start, materialIndex: grp.materialIndex ?? 0 });
    }
    g.setIndex(out); g.clearGroups(); for (const q of groups) g.addGroup(q.start, q.count, q.materialIndex);
  });
}

export interface FloorPiece { cx: number; cz: number; hx: number; hz: number; yaw: number; y: number }
/** the walkable parts of the model, in world space: the main floor and each tread of the spiral stair (as small rotated boxes), and the foot of the stair */
export function walkableParts(model: THREE.Object3D): { floors: FloorPiece[]; foot: { x: number; z: number } | null } {
  const base = model.getWorldPosition(new THREE.Vector3()).y, floors: FloorPiece[] = []; let foot = null as { x: number; z: number; y: number } | null;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  model.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !Array.isArray(m.material)) return;
    const g = m.geometry, pos = g.attributes.position; if (!g.index) g.setIndex(Array.from({ length: pos.count }, (_, i) => i)); const idx = g.index!;
    const floorTop = new Map<number, number[][]>(), treads = new Map<number, number[][]>();
    for (const grp of g.groups) {
      const name = m.material[grp.materialIndex ?? 0].name; if (name !== 'Floor' && name !== 'Stairs') continue;
      for (let i = grp.start; i < grp.start + grp.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(m.matrixWorld);
        e1.subVectors(b, a); e2.subVectors(c, a); n.crossVectors(e1, e2).normalize(); if (n.y < 0.9) continue;
        const y = (a.y + b.y + c.y) / 3, key = Math.round(y / 0.1), pts = [[a.x, a.z], [b.x, b.z], [c.x, c.z]];
        const into = name === 'Floor' ? floorTop : treads; if (name === 'Floor' && (y - base < 4.5 || y - base > 7)) continue;
        const list = into.get(key) ?? []; list.push(...pts); into.set(key, list);
      }
    }
    const piece = (pts: number[][], y: number, rotate: boolean): FloorPiece => {
      let mx = 0, mz = 0; for (const p of pts) { mx += p[0]; mz += p[1]; } mx /= pts.length; mz /= pts.length;
      let sxx = 0, sxz = 0, szz = 0; for (const p of pts) { const dx = p[0] - mx, dz = p[1] - mz; sxx += dx * dx; sxz += dx * dz; szz += dz * dz; }
      const th = rotate ? 0.5 * Math.atan2(2 * sxz, sxx - szz) : 0, cs = Math.cos(th), sn = Math.sin(th); let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const p of pts) { const dx = p[0] - mx, dz = p[1] - mz, u = dx * cs + dz * sn, v = -dx * sn + dz * cs; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      // World.addFloor tests |dx*c - dz*s| < hx and |dx*s + dz*c| < hz with c = cos(yaw), s = sin(yaw): yaw = -th gives u = dx*cos(th) + dz*sin(th)
      return { cx: mx + cu * cs - cv * sn, cz: mz + cu * sn + cv * cs, hx: (u1 - u0) / 2, hz: (v1 - v0) / 2, yaw: -th, y };
    };
    for (const [k, pts] of floorTop) { const f = piece(pts, k * 0.1 + 0.02, false); if (f.hx * f.hz > 4) floors.push(f); }
    for (const [k, pts] of treads) { const y = k * 0.1 + 0.02, f = piece(pts, y, true); f.hx += 0.18; f.hz += 0.18; floors.push(f); if (!foot || y < foot.y) foot = { x: f.cx, z: f.cz, y }; }
  });
  const f = foot as { x: number; z: number } | null; return { floors, foot: f ? { x: f.x, z: f.z } : null };
}

/** removes the triangles of the model's `Floor` sheet that lie between two world heights (the balcony deck) */
export function removeDeck(model: THREE.Object3D, y0: number, y1: number): void {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  model.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !Array.isArray(m.material)) return;
    const g = m.geometry, pos = g.attributes.position; if (!g.index) g.setIndex(Array.from({ length: pos.count }, (_, i) => i)); const idx = g.index!;
    const out: number[] = [], groups: { start: number; count: number; materialIndex: number }[] = [];
    for (const grp of g.groups) {
      const start = out.length, deck = m.material[grp.materialIndex ?? 0].name === 'Floor';
      for (let i = grp.start; i < grp.start + grp.count; i += 3) {
        const i0 = idx.getX(i), i1 = idx.getX(i + 1), i2 = idx.getX(i + 2);
        if (deck) { a.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld); const y = (a.y + b.y + c.y) / 3; if (y > y0 && y < y1) continue; }
        out.push(i0, i1, i2);
      }
      groups.push({ start, count: out.length - start, materialIndex: grp.materialIndex ?? 0 });
    }
    g.setIndex(out); g.clearGroups(); for (const q of groups) g.addGroup(q.start, q.count, q.materialIndex);
  });
}
