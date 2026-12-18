// Bakes assets-src/torii/torii_4.fbx (about a million triangles, 4096 px maps) into a light model for the game:
// public/models/torii/torii.bin + torii.json (two levels of detail, one part per material) and a 1024 / 2048 px JPEG for the base colour and
// the normal map of every material (made with the macOS `sips`, from the downloaded textures in TEXTURES below).
// The mesh is welded and simplified with meshoptimizer (UVs and normals kept), set upright on y = 0, centred on x/z and scaled to HEIGHT metres.
//   usage: node scripts/bake-torii.mjs [folder with the downloaded textures]
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

globalThis.window = { innerWidth: 1, innerHeight: 1 };
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {}, set src(_v) {} }) };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/%20/g, ' ')), '..');
const TEX = process.argv[2] ?? path.join(process.env.HOME, 'Downloads/old-japanese-shrine-torii-gate-high-poly/textures');
const HEIGHT = 13;                                                  // metres; the plain Ōtorii it replaces is 11.8 m
// material of the FBX -> [key, texture file stem, size in px]; the rope's and the small plates' textures are guessed from the file names
const MAT = {
  head_red: ['headRed', 'torii_4_head_red', 2048], head_black: ['headBlack', 'torii_4_head_black', 1024], head_base_black: ['headBase', 'torii_4_head_base_black', 1024],
  mid_rect_red: ['midRed', 'torii_4_mid_rect_red', 2048], mid_rect_black: ['midBlack', 'torii_4_mid_rect_black', 512], extra_rect: ['extra', 'torii_4_extra_rect', 1024],
  pole_wood: ['poleWood', 'torii_4_Pole_wood', 2048], pole_black: ['poleBlack', 'torii_4_Pole_black', 1024], pole_concrete: ['poleStone', 'torii_4_pole_concrete', 1024],
  writing_board: ['board', 'torii_4_writing_board', 1024], aiStandardSurface16: ['rope', 'torii_rope_aiStandardSurface13', 1024],
  aiStandardSurface17: ['plate', 'torii_rope_aiStandardSurface14', 512], aiStandardSurface18: ['plate', 'torii_rope_aiStandardSurface14', 512],
};
// share of the triangles each level of detail keeps, per part (the rope is the heaviest and the least visible)
const KEEP = { rope: [0.04, 0.004], headRed: [0.17, 0.02], headBlack: [0.17, 0.02], headBase: [0.17, 0.02], poleWood: [0.17, 0.02], poleBlack: [0.17, 0.02], poleStone: [0.17, 0.02], board: [0.14, 0.02], midRed: [0.65, 0.1], midBlack: [0.65, 0.1], extra: [0.3, 0.05], plate: [1, 0.5] };

await MeshoptSimplifier.ready;
const buf = fs.readFileSync(path.join(root, 'assets-src/torii/torii_4.fbx'));
const g = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'textures/');
g.updateMatrixWorld(true);
const meshes = []; g.traverse((o) => { if (o.isMesh) meshes.push(o); });
const box = new THREE.Box3(); for (const m of meshes) box.expandByObject(m);
const sc = HEIGHT / (box.max.y - box.min.y), cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;

// all triangles of one material together, welded into an indexed mesh
const parts = {};
const v = new THREE.Vector3(), n = new THREE.Vector3();
for (const mesh of meshes) {
  const geo = mesh.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material], nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const groups = geo.groups.length ? geo.groups : [{ start: 0, count: geo.index ? geo.index.count : pos.count, materialIndex: 0 }];
  for (const gr of groups) {
    const def = MAT[mats[gr.materialIndex].name]; if (!def) throw new Error(`material ${mats[gr.materialIndex].name} has no texture mapping`);
    const P = (parts[def[0]] ??= { key: def[0], map: new Map(), p: [], n: [], u: [], idx: [] });
    for (let k = gr.start; k < gr.start + gr.count; k++) {
      const i = geo.index ? geo.index.getX(k) : k;
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      const px = (v.x - cx) * sc, py = (v.y - box.min.y) * sc, pz = (v.z - cz) * sc, ux = uv.getX(i), uy = uv.getY(i);
      const key = `${px.toFixed(4)},${py.toFixed(4)},${pz.toFixed(4)},${n.x.toFixed(2)},${n.y.toFixed(2)},${n.z.toFixed(2)},${ux.toFixed(4)},${uy.toFixed(4)}`;
      let id = P.map.get(key);
      if (id === undefined) { id = P.p.length / 3; P.map.set(key, id); P.p.push(px, py, pz); P.n.push(n.x, n.y, n.z); P.u.push(ux, uy); }
      P.idx.push(id);
    }
  }
}

// simplify each part for each level of detail, then compact it to the vertices it still uses
const lods = [{}, {}], chunks = []; let off = 0;
const put = (arr) => { const o = off; chunks.push(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)); off += arr.byteLength; return o; };
const stats = [0, 0, 0];
for (const P of Object.values(parts)) {
  const pos = new Float32Array(P.p), nor = new Float32Array(P.n), uv = new Float32Array(P.u), idx = new Uint32Array(P.idx);
  stats[2] += idx.length / 3;
  const attrs = new Float32Array(pos.length / 3 * 5); for (let i = 0; i < pos.length / 3; i++) attrs.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
  KEEP[P.key].forEach((keep, l) => {
    let out = idx;
    if (keep < 1) {
      const target = Math.max(60, Math.floor(idx.length / 3 * keep)) * 3;
      [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attrs, 5, [0.6, 0.6, 0.6, 1.2, 1.2], null, target, 0.05, ['LockBorder']);
    }
    const [remap, count] = MeshoptSimplifier.compactMesh(out);                      // renumbers `out` in place; remap[old vertex] is the new number (or 0xffffffff when it is no longer used)
    const p = new Float32Array(count * 3), nn = new Float32Array(count * 3), u = new Float32Array(count * 2);
    for (let o = 0; o < remap.length; o++) { const j = remap[o]; if (j === 0xffffffff) continue; p.set(pos.subarray(o * 3, o * 3 + 3), j * 3); nn.set(nor.subarray(o * 3, o * 3 + 3), j * 3); u.set(uv.subarray(o * 2, o * 2 + 2), j * 2); }
    lods[l][P.key] = { verts: count, indices: out.length, position: put(p), normal: put(nn), uv: put(u), index: put(new Uint32Array(out)) };
    stats[l] += out.length / 3;
  });
}
// where the two pillars stand (x of their centres) and how thick they are, read from the wooden pillar mesh
const pole = parts.poleWood, xs = []; for (let i = 0; i < pole.p.length; i += 3) xs.push(pole.p[i]);
const mid = (lo, hi) => { const a = xs.filter((x) => x >= lo && x <= hi); return (Math.min(...a) + Math.max(...a)) / 2; };
const left = mid(-1e9, 0), right = mid(0, 1e9), half = (xs.filter((x) => x > 0).reduce((a, b) => Math.max(a, b), 0) - xs.filter((x) => x > 0).reduce((a, b) => Math.min(a, b), 1e9)) / 2;
const size = new THREE.Vector3(); box.getSize(size);
const meta = { height: HEIGHT, width: size.x * sc, depth: size.z * sc, poles: { x: [left, right], r: half }, lods };

const out = path.join(root, 'public/models/torii');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'torii.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(out, 'torii.json'), JSON.stringify(meta));
// textures: one base colour and one normal map (at most 1024 px) per key
const done = new Set();
for (const [key, stem, px] of Object.values(MAT)) {
  if (done.has(key)) continue; done.add(key);
  for (const [kind, q, size] of [['BaseColor', 82, px], ['Normal', 80, Math.min(px, 1024)]]) {
    execFileSync('sips', ['-Z', String(size), '-s', 'format', 'jpeg', '-s', 'formatOptions', String(q), path.join(TEX, `${stem}_${kind}.png`), '--out', path.join(out, `${key}_${kind === 'BaseColor' ? 'col' : 'nrm'}.jpg`)], { stdio: 'ignore' });
  }
}
console.log('baked torii: triangles source', stats[2], 'LOD0', stats[0], 'LOD1', stats[1], 'bytes', off, 'height', HEIGHT, 'width', meta.width.toFixed(2), 'poles', JSON.stringify(meta.poles));
