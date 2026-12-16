// Bakes assets-src/lantern/JLantern.fbx into a tiny binary (public/models/lantern/lantern.bin + lantern.json) so the game does not need
// the FBX loader at runtime. Two parts: `stone` (material "Lantern") and `glow` (material "Light", the four lit window panes).
// The mesh is rotated upright, centred on x/z, set on y = 0 and scaled to HEIGHT metres.
//   usage: node scripts/bake-lantern.mjs
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import fs from 'node:fs';
import path from 'node:path';

globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {}, set src(_v) {} }) };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/%20/g, ' ')), '..');
const HEIGHT = 2.0;
const buf = fs.readFileSync(path.join(root, 'assets-src/lantern/JLantern.fbx'));
const g = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'textures/');
let mesh; g.traverse((o) => { if (o.isMesh) mesh = o; });
g.updateMatrixWorld(true);
const geo = mesh.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
const box = new THREE.Box3().setFromObject(mesh);
const sc = HEIGHT / (box.max.y - box.min.y), cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld), v = new THREE.Vector3(), n = new THREE.Vector3();
const out = { stone: [], glow: [] };
const parts = { stone: { p: [], n: [], u: [] }, glow: { p: [], n: [], u: [] } };
for (const gr of geo.groups) {
  const key = /light/i.test(mats[gr.materialIndex].name) ? 'glow' : 'stone', P = parts[key];
  for (let k = gr.start; k < gr.start + gr.count; k++) {
    const i = geo.index ? geo.index.getX(k) : k;
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
    P.p.push((v.x - cx) * sc, (v.y - box.min.y) * sc, (v.z - cz) * sc); P.n.push(n.x, n.y, n.z); P.u.push(uv.getX(i), uv.getY(i));
  }
}
const chunks = [], meta = { height: HEIGHT, parts: {} };
let off = 0;
for (const key of ['stone', 'glow']) {
  const P = parts[key], count = P.p.length / 3;
  const arrs = [new Float32Array(P.p), new Float32Array(P.n), new Float32Array(P.u)], offs = [];
  for (const a of arrs) { offs.push(off); chunks.push(Buffer.from(a.buffer)); off += a.byteLength; }
  meta.parts[key] = { verts: count, position: offs[0], normal: offs[1], uv: offs[2] };
}
const outDir = path.join(root, 'public/models/lantern');
fs.writeFileSync(path.join(outDir, 'lantern.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(outDir, 'lantern.json'), JSON.stringify(meta, null, 1));
console.log('baked lantern', JSON.stringify(meta.parts), 'height', HEIGHT, 'bytes', off);
