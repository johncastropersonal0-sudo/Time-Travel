// Bakes the rigged, animated butterfly (assets-src/butterfly/BUTTERFLY.fbx) into a vertex-animation texture so every butterfly in the
// scene can play its own flap speed / clip / phase on the GPU in a handful of instanced draws (no skeletons at runtime).
//   usage: node scripts/bake-butterfly.mjs        -> public/models/butterfly/butterfly.bin + butterfly.json
// The FBX is read with three's FBXLoader (stubbed DOM: textures are not needed to bake). Axes: model z is up and -y is forward, so
// (x, y, z) -> (x, z - zc, -(y - yc)) which is a proper rotation; scaled so the open wings span about 0.26 m.
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import fs from 'node:fs';
import path from 'node:path';

globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {}, set src(_v) {} }) };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/%20/g, ' ')), '..');
const src = path.join(root, 'assets-src/butterfly/BUTTERFLY.fbx'), outDir = path.join(root, 'public/models/butterfly');
const buf = fs.readFileSync(src);
const origWarn = console.warn; console.warn = (m, ...a) => { if (!/more than 4 skinning/.test(String(m))) origWarn(m, ...a); };
const g = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'textures/');
const meshes = []; g.traverse((o) => o.isSkinnedMesh && meshes.push(o));
const CLIPS = ['metarig|2', 'metarig|3'], FRAMES = 24, TEX_W = 4096;
const SC = 0.0021, YC = 14, ZC = 19;
const clips = CLIPS.map((n) => g.animations.find((a) => a.name === n));
if (clips.some((c) => !c)) throw new Error('expected clips ' + CLIPS.join(', ') + ' in ' + g.animations.map((a) => a.name));
const mixer = new THREE.AnimationMixer(g), v = new THREE.Vector3();
const conv = (p, o, i) => { o[i * 3] = p.x * SC; o[i * 3 + 1] = (p.z - ZC) * SC; o[i * 3 + 2] = -(p.y - YC) * SC; };

const chunks = [], parts = [];
let offset = 0;
const push = (typed) => { const b = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength); chunks.push(b); const o = offset; offset += b.length; return o; };
g.updateMatrixWorld(true);
// frames[part] = Uint16 half floats, rows = CLIPS*FRAMES, each frame V vertices wrapped at TEX_W
const frameData = meshes.map((m) => { const V = m.geometry.attributes.position.count, R = Math.ceil(V / TEX_W), W = Math.ceil(V / R); return { m, V, R, W, data: new Uint16Array(W * R * CLIPS.length * FRAMES * 4) }; });
const rest = meshes.map((m) => { const V = m.geometry.attributes.position.count, a = new Float32Array(V * 3); g.updateMatrixWorld(true); m.skeleton.update(); for (let i = 0; i < V; i++) { m.getVertexPosition(i, v); conv(v, a, i); } return a; });
const tmp = new Float32Array(3);
CLIPS.forEach((cn, ci) => {
  const act = mixer.clipAction(clips[ci]); act.play();
  for (let f = 0; f < FRAMES; f++) {
    mixer.setTime((clips[ci].duration * f) / FRAMES); g.updateMatrixWorld(true);
    for (const fd of frameData) {
      fd.m.skeleton.update();
      const row0 = (ci * FRAMES + f) * fd.R;
      for (let i = 0; i < fd.V; i++) {
        fd.m.getVertexPosition(i, v); conv(v, tmp, 0);
        const x = i % fd.W, y = row0 + Math.floor(i / fd.W), o = (y * fd.W + x) * 4;
        fd.data[o] = THREE.DataUtils.toHalfFloat(tmp[0]); fd.data[o + 1] = THREE.DataUtils.toHalfFloat(tmp[1]); fd.data[o + 2] = THREE.DataUtils.toHalfFloat(tmp[2]); fd.data[o + 3] = THREE.DataUtils.toHalfFloat(1);
      }
    }
  }
  act.stop();
});
frameData.forEach((fd, k) => {
  const m = fd.m, uv = m.geometry.attributes.uv;
  const uvArr = new Float32Array(fd.V * 2); for (let i = 0; i < fd.V; i++) { uvArr[i * 2] = uv ? uv.getX(i) : 0; uvArr[i * 2 + 1] = uv ? uv.getY(i) : 0; }
  const idx = m.geometry.index ? Uint32Array.from(m.geometry.index.array) : null;
  const part = { name: m.name, material: m.material.name, verts: fd.V, texW: fd.W, rowsPerFrame: fd.R, hasUV: !!uv, textured: !!m.material.map,
    uv: push(uvArr), rest: push(rest[k]), index: idx ? push(idx) : -1, indexCount: idx ? idx.length : 0, vat: push(fd.data), vatHeight: fd.R * CLIPS.length * FRAMES };
  parts.push(part);
});
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'butterfly.bin'), Buffer.concat(chunks));
const meta = { frames: FRAMES, clips: CLIPS.map((n, i) => ({ name: n, duration: clips[i].duration })), parts,
  note: 'half-float RGBA vertex animation texture per part; positions already in game axes (x right, y up, z forward), metres' };
fs.writeFileSync(path.join(outDir, 'butterfly.json'), JSON.stringify(meta, null, 1));
console.log('baked', parts.map((p) => `${p.name}/${p.material} V=${p.verts} idx=${p.indexCount} vat=${p.texW}x${p.vatHeight}`).join('\n  '), '\nbin bytes', offset);
