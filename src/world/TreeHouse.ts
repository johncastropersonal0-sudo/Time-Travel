import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
  let root: THREE.Group; try { const own = new THREE.LoadingManager(); own.setURLModifier((u) => (u.endsWith('TreeHouse.fbx') ? u : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==')); root = await new FBXLoader(own).loadAsync(DIR + 'TreeHouse.fbx'); } finally { console.warn = warn; }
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
export function carveRoom(model: THREE.Object3D, box: THREE.Box3, keepRoof = true, also: string[] = []): void {
  const keep = new Set([...(keepRoof ? ['Blu roof no bricks'] : []), ...also, 'Floor', 'Tree', 'Stairs']), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mid = new THREE.Vector3();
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
/** the walkable parts of the model, in world space: the main floor and each tread of the spiral stair (as small rotated boxes), the foot of the stair, and the treads alone from the lowest up */
export function walkableParts(model: THREE.Object3D): { floors: FloorPiece[]; treads: FloorPiece[]; foot: { x: number; z: number } | null } {
  const base = model.getWorldPosition(new THREE.Vector3()).y, floors: FloorPiece[] = [], steps: FloorPiece[] = []; let foot = null as { x: number; z: number; y: number } | null;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  model.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !Array.isArray(m.material)) return;
    const g = m.geometry, pos = g.attributes.position; if (!g.index) g.setIndex(Array.from({ length: pos.count }, (_, i) => i)); const idx = g.index!;
    const floorTop = new Map<number, number[][]>(), treads = new Map<number, number[][]>();
    for (const grp of g.groups) {
      const name = m.material[grp.materialIndex ?? 0].name; if (name !== 'Floor' && name !== 'Stairs') continue;
      for (let i = grp.start; i < grp.start + grp.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(m.matrixWorld);
        e1.subVectors(b, a); e2.subVectors(c, a); n.crossVectors(e1, e2); const area = n.length() / 2; n.normalize(); if (n.y < 0.9) continue;
        if (name === 'Stairs' && area < 0.1) continue;                                          // the tops of the handrail and its posts are not steps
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
    for (const [k, pts] of treads) { const y = k * 0.1 + 0.02, f = piece(pts, y, true); f.hx += 0.18; f.hz += 0.18; floors.push(f); steps.push(f); if (!foot || y < foot.y) foot = { x: f.cx, z: f.cz, y }; }
  });
  const f = foot as { x: number; z: number } | null; return { floors, treads: steps.sort((p, q) => p.y - q.y), foot: f ? { x: f.x, z: f.z } : null };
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

/** the top floor's cabin, built over the deck at world height `y` round the middle (x, z): the model's own top storey was a tent too low for the user's room, so its walls and roof are replaced by
 *  a plain plaster cabin with a gabled tile roof (the model's tile material), a window in the north wall for the ending, and doors to the balcony. All in a handful of merged meshes */
export function cabinShell(model: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  let tile: THREE.MeshStandardMaterial | null = null; model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && Array.isArray(m.material)) for (const q of m.material) if (q.name === 'Blu roof no bricks') tile = q as THREE.MeshStandardMaterial; });
  const roofTop = (tile ? (tile as THREE.MeshStandardMaterial).clone() : new THREE.MeshStandardMaterial({ color: 0x3b5870, roughness: 0.6 })) as THREE.MeshStandardMaterial; roofTop.side = THREE.DoubleSide;
  if (roofTop.map) { roofTop.map = roofTop.map.clone(); roofTop.map.wrapS = roofTop.map.wrapT = THREE.RepeatWrapping; roofTop.map.repeat.set(5, 2); roofTop.map.needsUpdate = true; }
  const plaster = new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.95, side: THREE.DoubleSide, emissive: 0x5a4630 }), wood = new THREE.MeshStandardMaterial({ color: 0x3a2417, roughness: 0.75, side: THREE.DoubleSide, emissive: 0x2a1a10 });
  const ceil = new THREE.MeshStandardMaterial({ color: 0x9a6a44, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x5a3a20 });   // the flat timber ceiling of the landing and the nook
  const under = new THREE.MeshBasicMaterial({ color: 0x9a6c46 });                                          // the underside of the roof, seen from the nook: a warm timber, not lit by the sun
  const g = new THREE.Group(), parts = new Map<THREE.Material, THREE.BufferGeometry[]>(), put = (m: THREE.Material, geo: THREE.BufferGeometry): void => { geo.clearGroups(); const a = parts.get(m); if (a) a.push(geo); else parts.set(m, [geo]); };
  const box = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => { if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return; const b = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); b.translate(x + (x0 + x1) / 2, y + (y0 + y1) / 2, z + (z0 + z1) / 2); put(m, b); };
  const A = 3.97, H = 2.5, IN = 1.92, OUT = 2.02;
  // north (z < 0): the window of the room at x -0.6..1.0 (y 0.8..2.1) and the balcony door at 2.2..3.2 (to 2.1)
  for (const [x0, x1] of [[-A, -0.6], [1.0, 2.1], [3.3, A]]) box(plaster, x0, x1, 0, H, -OUT, -IN);
  box(plaster, -0.6, 1.0, 0, 0.8, -OUT, -IN); box(plaster, -0.6, 1.0, 2.1, H, -OUT, -IN); box(plaster, 2.1, 3.3, 2.1, H, -OUT, -IN);
  // south: a door at the landing of the stairs (x -3.2..-2.2) and one at the nook (2.2..3.2)
  for (const [x0, x1] of [[-A, -3.5], [-2.1, 2.1], [3.3, A]]) box(plaster, x0, x1, 0, H, IN, OUT);
  box(plaster, -3.5, -2.1, 2.1, H, IN, OUT); box(plaster, 2.1, 3.3, 2.1, H, IN, OUT);
  box(plaster, -A, -A + 0.1, 0, H, -OUT, OUT); box(plaster, A - 0.1, A, 0, H, -OUT, OUT);                           // west and east ends
  box(wood, -A + 0.02, A - 0.02, 0, 0.12, -OUT - 0.03, OUT + 0.03); box(ceil, -A + 0.02, A - 0.02, H - 0.1, H, -OUT - 0.03, OUT + 0.03);   // 2 cm short of the gable faces (they were coplanar and z-fought)
  // the long walls go up to the underside of the roof slabs (the slope leaves 0.65 m between the wall top and the roof): a slit through which the roof void showed from the veranda
  box(plaster, -A, A, H, 3.14, -OUT, -IN); box(plaster, -A, A, H, 3.14, IN, OUT);       // skirting and the beam under the eaves
  // the faces of the room's own walls that look into the landing and the nook (the room's walls are one-sided, so they were see-through from outside)
  box(plaster, -1.92, -1.82, 0, H, -IN, IN); box(plaster, 1.82, 1.92, 0, H, -IN, 0.6); box(plaster, 1.82, 1.92, 0, H, 1.5, IN); box(plaster, 1.82, 1.92, 2.1, H, 0.6, 1.5);
  // the roof: two slopes with the ridge along x, eaves over the balcony, gable ends and a ridge cap
  const half = 2.9, rise = 2.2, a = Math.atan2(rise, half), len = Math.hypot(half, rise), run = 2 * A + 0.35;
  const slabs: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const sl = new THREE.BoxGeometry(run, 0.14, len); sl.rotateX(side * a); sl.translate(x, y + H + rise / 2 + 0.07, z + side * half / 2);
    sl.clearGroups(); const n = sl.index!.count / 6; for (let f = 0; f < 6; f++) sl.addGroup(f * n, n, f === 2 ? 0 : 1);
    slabs.push(sl);
  }
  const tri = new THREE.Shape(); tri.moveTo(-half, 0); tri.lineTo(half, 0); tri.lineTo(0, rise); tri.closePath();
  for (const side of [1, -1]) { const gb = new THREE.ShapeGeometry(tri); gb.rotateY(Math.PI / 2); gb.translate(x + side * (A + 0.05), y + H, z); put(plaster, gb); }
  box(wood, -run / 2 - 0.1, run / 2 + 0.1, H + rise, H + rise + 0.2, -0.16, 0.16);
  // thin timber patches at both ends: a tie beam over the open slit between the gable (5 cm proud) and the wall under it; a sill over the stubs of the model's old window frames that show along the foot of
  // the wall; and corner boards over the bare plaster ends of the band under the deck
  for (const e of [1, -1]) {
    const bx = (a0: number, a1: number, y0: number, y1: number, z0: number, z1: number): void => box(wood, Math.min(e * a0, e * a1), Math.max(e * a0, e * a1), y0, y1, z0, z1);
    bx(A - 0.02, A + 0.09, H - 0.07, H + 0.05, -2.8, 2.8); bx(A - 0.02, A + 0.2, 0, 0.135, -2.0, 2.0);
    for (const c of [1, -1]) { bx(3.96, 4.02, -1.08, -0.16, Math.min(c * 2.66, c * 3.33), Math.max(c * 2.66, c * 3.33)); bx(3.86, 4.02, -1.08, -0.16, Math.min(c * 3.26, c * 3.33), Math.max(c * 3.26, c * 3.33)); }
  }
  for (const [m, list] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(list, false)!, m); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); list.forEach((q) => q.dispose());
  }
  for (const q of slabs) { const mesh = new THREE.Mesh(q, [roofTop, under]); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); }
  g.traverse((o) => o.layers.disable(1));
  return g;
}

/** like carveRoom, but triangles that cross the box are cut at its faces and only the part outside stays (the model's eave roofs run in through the walls: their outer parts remain, the parts inside the rooms go).
 *  The mesh is non-indexed after this; position, normal and uv are interpolated; material groups are kept */
export function clipOutside(model: THREE.Object3D, box: THREE.Box3, keepNames: string[] = [], only?: string[]): void {
  const keep = new Set(['Floor', 'Tree', 'Stairs', ...keepNames]);
  /** with `only`, just the materials of those names are cut, and meshes of one material too (the others skip them) */
  model.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || (!only && !Array.isArray(m.material))) return;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[];
    const g = m.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv; if (!g.index) g.setIndex(Array.from({ length: pos.count }, (_, i) => i)); const idx = g.index!;
    const lo = [box.min.x, box.min.y, box.min.z], hi = [box.max.x, box.max.y, box.max.z], w = new THREE.Vector3();
    type V = number[]; const get = (i: number): V => { w.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); return [w.x, w.y, w.z, nor ? nor.getX(i) : 0, nor ? nor.getY(i) : 1, nor ? nor.getZ(i) : 0, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0, pos.getX(i), pos.getY(i), pos.getZ(i)]; };   // [world xyz, normal, uv, local xyz]
    const lerp = (a: V, b: V, t: number): V => a.map((v, k) => v + (b[k] - v) * t);
    const clip = (poly: V[], axis: number, at: number, keepAbove: boolean): V[] => {
      const out: V[] = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = keepAbove ? a[axis] - at : at - a[axis], db = keepAbove ? b[axis] - at : at - b[axis];
        if (da >= 0) out.push(a); if ((da >= 0) !== (db >= 0)) out.push(lerp(a, b, da / (da - db))); } return out; };
    const P: number[] = [], N: number[] = [], U: number[] = [], groups: { start: number; count: number; materialIndex: number }[] = [];
    const emit = (poly: V[]): void => { for (let i = 1; i + 1 < poly.length; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) { P.push(v[8], v[9], v[10]); N.push(v[3], v[4], v[5]); U.push(v[6], v[7]); } };
    for (const grp of (g.groups.length ? g.groups : [{ start: 0, count: idx.count, materialIndex: 0 }])) {
      const nm = mats[grp.materialIndex ?? 0]!.name, start = P.length / 3, cut = only ? only.includes(nm) : !keep.has(nm);
      for (let i = grp.start; i < grp.start + grp.count; i += 3) {
        let poly: V[] = [get(idx.getX(i)), get(idx.getX(i + 1)), get(idx.getX(i + 2))];
        if (cut) {
          const mn = [Math.min(...poly.map((v) => v[0])), Math.min(...poly.map((v) => v[1])), Math.min(...poly.map((v) => v[2]))], mx = [Math.max(...poly.map((v) => v[0])), Math.max(...poly.map((v) => v[1])), Math.max(...poly.map((v) => v[2]))];
          if (mn.every((v, k) => v >= hi[k] || mx[k] <= lo[k] || false) || [0, 1, 2].some((k) => mn[k] >= hi[k] || mx[k] <= lo[k])) { emit(poly); continue; }       // wholly outside the box
          for (let k = 0; k < 3 && poly.length >= 3; k++) {                                                                                                         // keep what lies beyond each face, then go on with the slab inside it
            const below = clip(poly, k, lo[k], false); if (below.length >= 3) emit(below); poly = clip(poly, k, lo[k], true);
            if (poly.length < 3) break; const above = clip(poly, k, hi[k], true); if (above.length >= 3) emit(above); poly = clip(poly, k, hi[k], false);
          }
          continue;                                                                                                                                                 // what is left is inside the box: gone
        }
        emit(poly);
      }
      groups.push({ start, count: P.length / 3 - start, materialIndex: grp.materialIndex ?? 0 });
    }
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ng.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); ng.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    for (const q of groups) ng.addGroup(q.start, q.count, q.materialIndex); m.geometry = ng; g.dispose();
  });
}

/** a lattice window of the model's own storeys, found from its geometry: the middle and size of the opening, and which way the room lies (the unit vector pointing into the house) */
export interface WindowSpot { cx: number; cy: number; cz: number; w: number; h: number; nx: number; nz: number }
/** looks at the triangles of the model's "Windows" material that sit in the outer walls between heights y0 and y1 (house centre x, z) and groups them into one box per window */
export function findWindows(model: THREE.Object3D, hx: number, hz: number, y0: number, y1: number): WindowSpot[] {
  type Box = { axis: 'x' | 'z'; side: number; t0: number; t1: number; y0: number; y1: number; p: number; n: number };
  const boxes: Box[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !Array.isArray(m.material)) return;
    const g = m.geometry, pos = g.attributes.position, idx = g.index;
    for (const grp of g.groups) {
      if (m.material[grp.materialIndex ?? 0].name !== 'Windows') continue;
      for (let i = grp.start; i < grp.start + grp.count; i += 3) {
        const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, ia).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, ib).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pos, ic).applyMatrix4(m.matrixWorld);
        nrm.subVectors(b, a).cross(c.clone().sub(a)); if (nrm.lengthSq() < 1e-10) continue; nrm.normalize();
        const ax = Math.abs(nrm.x), az = Math.abs(nrm.z); if (Math.max(ax, az) < Math.abs(nrm.y) || Math.max(ax, az) < 0.7) continue;
        const cy = (a.y + b.y + c.y) / 3; if (cy < y0 || cy > y1) continue;
        const axis: 'x' | 'z' = ax > az ? 'x' : 'z', p = axis === 'x' ? (a.x + b.x + c.x) / 3 - hx : (a.z + b.z + c.z) / 3 - hz, t = axis === 'x' ? [a.z, b.z, c.z] : [a.x, b.x, c.x];
        const along = (axis === 'x' ? (a.z + b.z + c.z) / 3 - hz : (a.x + b.x + c.x) / 3 - hx);
        if (axis === 'x' ? Math.abs(p) < 3.4 || Math.abs(p) > 4.4 || Math.abs(along) > 3.4 : Math.abs(p) < 2.9 || Math.abs(p) > 3.8 || Math.abs(along) > 4.2) continue;
        boxes.push({ axis, side: Math.sign(p), t0: Math.min(...t) - (axis === 'x' ? hz : hx), t1: Math.max(...t) - (axis === 'x' ? hz : hx), y0: Math.min(a.y, b.y, c.y), y1: Math.max(a.y, b.y, c.y), p, n: 1 });
      }
    }
  });
  // union by overlap (within 8 cm) on the same wall
  const parent = boxes.map((_, i) => i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i]!, B = boxes[j]!; if (A.axis !== B.axis || A.side !== B.side || Math.abs(A.p - B.p) > 0.4) continue;
    if (A.t0 <= B.t1 + 0.08 && B.t0 <= A.t1 + 0.08 && A.y0 <= B.y1 + 0.08 && B.y0 <= A.y1 + 0.08) parent[find(j)] = find(i);
  }
  const groups = new Map<number, Box[]>(); boxes.forEach((bx, i) => { const r = find(i); const l = groups.get(r); if (l) l.push(bx); else groups.set(r, [bx]); });
  const out: WindowSpot[] = [];
  for (const l of groups.values()) {
    const t0 = Math.min(...l.map((q) => q.t0)), t1 = Math.max(...l.map((q) => q.t1)), yy0 = Math.min(...l.map((q) => q.y0)), yy1 = Math.max(...l.map((q) => q.y1)), q = l[0]!, p = l.reduce((s2, r) => s2 + r.p, 0) / l.length;
    if (t1 - t0 < 0.3 || yy1 - yy0 < 0.3) continue;
    out.push(q.axis === 'x' ? { cx: hx + p, cy: (yy0 + yy1) / 2, cz: hz + (t0 + t1) / 2, w: t1 - t0, h: yy1 - yy0, nx: -q.side, nz: 0 } : { cx: hx + (t0 + t1) / 2, cy: (yy0 + yy1) / 2, cz: hz + p, w: t1 - t0, h: yy1 - yy0, nx: 0, nz: -q.side });
  }
  return out;
}

/** the red railing along the two long sides of the balcony (deck height `y`, house middle x, z). The model has it only round the two ends: one bay of it (a post with its knob and the lattice panel beside it, on the
 *  east end) is copied, stretched a little to fit, six times per side between the model's own corner posts. The model itself is not changed; one mesh, the model's own material */
export function railRuns(model: THREE.Object3D, x: number, y: number, z: number): THREE.Mesh | null {
  const BAY = 1.215, MID = 5.265, END = 3.98, SIDE = 2.595, N = 6, step = (2 * END) / N;
  type P = [number, number, number, number, number, number, number, number];                                   // along the rail, height, outward, the normal in the same axes, u, v
  const post: P[] = [], span: P[] = []; let mat: THREE.Material | null = null; const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  model.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[], g = m.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, idx = g.index;
    nm.getNormalMatrix(m.matrixWorld);
    for (const q of g.groups.length ? g.groups : [{ start: 0, count: idx ? idx.count : pos.count, materialIndex: 0 }]) {
      const mt = mats[q.materialIndex ?? 0]!; if (mt.name !== 'Fence') continue;
      for (let i = q.start; i < q.start + q.count; i += 3) {
        const t: P[] = []; for (let k = 0; k < 3; k++) { const j = idx ? idx.getX(i + k) : i + k; v.fromBufferAttribute(pos, j).applyMatrix4(m.matrixWorld); n.fromBufferAttribute(nor, j).applyMatrix3(nm).normalize(); t.push([v.z - z, v.y - y, v.x - x - MID, n.z, n.y, n.x, uv.getX(j), uv.getY(j)]); }
        if (!t.every((c) => Math.abs(c[2]) < 0.1 && c[1] > -0.2 && c[1] < 1 && c[0] > -0.09 && c[0] < BAY + 0.09)) continue;
        if (t.every((c) => c[0] < 0.09)) post.push(...t); else if (!t.every((c) => c[0] > BAY - 0.09)) span.push(...t);
        mat = mt;
      }
    }
  });
  if (!mat || !post.length || !span.length) return null;
  const A: number[] = [], B: number[] = [], C: number[] = [];
  for (const s of [1, -1]) for (let i = 0; i < N; i++) {                                                          // south: along -x, outward +z; north: along +x, outward -z (both plain turns, so the faces keep their front)
    const put = (list: P[], k: number): void => { for (const c of list) { const a = -END + i * step + c[0] * k; A.push(x - s * a, y + c[1], z + s * (SIDE + c[2])); n.set(-s * c[3] / k, c[4], s * c[5]).normalize(); B.push(n.x, n.y, n.z); C.push(c[6], c[7]); } };
    if (i > 0) put(post, 1); put(span, step / BAY);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(C, 2));
  const mesh = new THREE.Mesh(g, mat as THREE.Material); mesh.name = 'balcony-rail'; mesh.castShadow = mesh.receiveShadow = true; mesh.layers.disable(1); return mesh;
}
