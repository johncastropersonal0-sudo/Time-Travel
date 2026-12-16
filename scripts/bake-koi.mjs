// Bakes the supplied "Koi Fish" FBX into a small, game-ready koi mesh.
//   usage: node scripts/bake-koi.mjs [outDir] [copyIndex] [name]   (default public/models/koi, the straightest copy, name 'koi')
//   input: assets-src/koi/Koi Fish.fbx + assets-src/koi/tex/XI_KOI_FISH_{Col,Opc}.png   (not committed, ~23 MB; re-download to rebuild)
// The FBX is a static sheet of ten posed copies of one koi (identical topology, ~3.8k triangles each, bent differently). This
// picks the straightest copy, finds its head / up / side from the fins, aligns it to the game's axes (+z head, +y up, metres,
// ~0.78 m long, origin at the shoulders), removes the leftover bend, welds it into an indexed mesh with smooth normals, flags the
// pectoral fins for flapping, and shrinks the two 4096 px textures to 1024 px JPEGs (colour + opacity) using headless Chromium.
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {}, set src(_v) {} }) };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/%20/g, ' ')), '..');
const srcDir = path.join(root, 'assets-src/koi'), outDir = path.resolve(process.argv[2] || path.join(root, 'public/models/koi'));
const buf = fs.readFileSync(path.join(srcDir, 'Koi Fish.fbx'));
console.warn = () => {};
const g = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'tex/');
let mesh; g.traverse((o) => { if (o.isMesh) mesh = o; });
const P = mesh.geometry.attributes.position.array, U = mesh.geometry.attributes.uv.array, T = P.length / 9;

// ---- connected pieces (weld by position) ----
const vid = new Map(), id = new Int32Array(P.length / 3);
for (let i = 0; i < id.length; i++) { const k = Math.round(P[i * 3] * 100) + ',' + Math.round(P[i * 3 + 1] * 100) + ',' + Math.round(P[i * 3 + 2] * 100); if (!vid.has(k)) vid.set(k, vid.size); id[i] = vid.get(k); }
const par = Array.from({ length: vid.size }, (_, i) => i); const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
for (let t = 0; t < T; t++) { const a = find(id[t * 3]); for (let k = 1; k < 3; k++) { const b = find(id[t * 3 + k]); if (a !== b) par[b] = a; } }
const comps = new Map(); for (let t = 0; t < T; t++) { const r = find(id[t * 3]); if (!comps.has(r)) comps.set(r, { tris: [] }); comps.get(r).tris.push(t); }
const all = [...comps.values()];
const bodyTris = Math.max(...all.map((c) => c.tris.length));
const bodies = all.filter((c) => c.tris.length === bodyTris), small = all.filter((c) => c.tris.length !== bodyTris);
if (bodies.length < 2) throw new Error('expected several koi bodies, found ' + bodies.length);
const vert = (t, k) => [P[t * 9 + k * 3], P[t * 9 + k * 3 + 1], P[t * 9 + k * 3 + 2]];
for (const b of bodies) { b.fins = []; b.vs = []; for (const t of b.tris) for (let k = 0; k < 3; k++) b.vs.push(vert(t, k)); b.sub = b.vs.filter((_, i) => i % 5 === 0); }
for (const s of small) {                      // each small piece (fin / barbel) belongs to the body it touches
  let best = null, bd = Infinity;
  for (const b of bodies) { let d = Infinity; for (const t of s.tris) for (let k = 0; k < 3; k++) { const v = vert(t, k); for (const q of b.sub) { const dd = (q[0] - v[0]) ** 2 + (q[1] - v[1]) ** 2 + (q[2] - v[2]) ** 2; if (dd < d) d = dd; } } if (d < bd) { bd = d; best = b; } }
  best.fins.push(s);
}

// ---- PCA of a point set (power iteration) ----
const pca = (pts) => {
  const n = pts.length, m = [0, 0, 0]; for (const p of pts) for (let a = 0; a < 3; a++) m[a] += p[a] / n;
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (const p of pts) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) M[a][b] += ((p[a] - m[a]) * (p[b] - m[b])) / n;
  const vecs = [];
  for (let k = 0; k < 3; k++) {
    let v = [0.577, 0.5, 0.64];
    for (let it = 0; it < 300; it++) { const w = [0, 1, 2].map((a) => M[a][0] * v[0] + M[a][1] * v[1] + M[a][2] * v[2]); const l = Math.hypot(...w) || 1; v = w.map((x) => x / l); }
    const lam = [0, 1, 2].reduce((s, a) => s + v[a] * (M[a][0] * v[0] + M[a][1] * v[1] + M[a][2] * v[2]), 0);
    vecs.push(v); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) M[a][b] -= lam * v[a] * v[b];
  }
  return { m, vecs };
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ---- pick the straightest copy ----
const bendOf = (b) => {
  const { m, vecs } = pca(b.vs), L = b.vs.map((p) => vecs.map((v) => dot([p[0] - m[0], p[1] - m[1], p[2] - m[2]], v)));
  const lo = Math.min(...L.map((q) => q[0])), hi = Math.max(...L.map((q) => q[0])), len = hi - lo, NB = 16, bins = Array.from({ length: NB }, () => [0, 0, 0]);
  for (const q of L) { const k = Math.min(NB - 1, Math.floor(((q[0] - lo) / len) * NB)); bins[k][0]++; bins[k][1] += q[1]; bins[k][2] += q[2]; }
  return Math.max(...bins.map((c) => Math.hypot(c[1] / c[0], c[2] / c[0]))) / len;
};
const want = process.argv[3] === undefined ? -1 : +process.argv[3], NAME = process.argv[4] || 'koi';
const fish = want >= 0 ? bodies[want] : bodies.reduce((p, c) => (bendOf(c) < bendOf(p) - 1e-4 ? c : p));
console.log('using the straightest of', bodies.length, 'copies; bend/length', bendOf(fish).toFixed(3), 'fins', fish.fins.map((f) => f.tris.length).join(','));

// ---- axes from the fins: barbels (8 tris) lie beyond the head end; the 12-tri dorsal fin sits above; pectorals = pair of 4-tri pieces nearest the head ----
const { m, vecs } = pca(fish.vs);
const toL = (p) => vecs.map((v) => dot([p[0] - m[0], p[1] - m[1], p[2] - m[2]], v));
const bl = fish.vs.map(toL), lo = Math.min(...bl.map((q) => q[0])), hi = Math.max(...bl.map((q) => q[0]));
const pieces = fish.fins.map((f) => { const pts = []; for (const t of f.tris) for (let k = 0; k < 3; k++) pts.push(toL(vert(t, k))); const c = [0, 1, 2].map((a) => pts.reduce((s, q) => s + q[a], 0) / pts.length); return { f, pts, c, n: f.tris.length }; });
const barbel = pieces.find((p) => p.n === 8), dorsal = pieces.find((p) => p.n === 12);
if (!barbel || !dorsal) throw new Error('could not find the barbel (8 tri) and dorsal (12 tri) pieces');
const headSign = barbel.c[0] < (lo + hi) / 2 ? -1 : 1;             // +1: head toward +PCA axis 0
const fwd = vecs[0].map((v) => v * headSign);
// lateral axis from the two pectoral fins (the pair of 4-tri pieces nearest the head), then up = the side the dorsal fin is on
const fours0 = pieces.filter((p) => p.n === 4).sort((a, b) => Math.abs(a.c[0] - barbel.c[0]) - Math.abs(b.c[0] - barbel.c[0]));
const toW = (c) => [0, 1, 2].map((k) => m[k] + c[0] * vecs[0][k] + c[1] * vecs[1][k] + c[2] * vecs[2][k]);   // PCA coords -> model coords
const pa = toW(fours0[0].c), pb = toW(fours0[1].c);
let lat = [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]]; const lf = dot(lat, fwd); lat = lat.map((v, k) => v - lf * fwd[k]); const ll = Math.hypot(...lat); lat = lat.map((v) => v / ll);
let up = cross(fwd, lat); const dw = toW(dorsal.c), dd = [dw[0] - m[0], dw[1] - m[1], dw[2] - m[2]];
if (dot(dd, up) < 0) up = up.map((v) => -v);
const side = cross(up, fwd);
const toGame = (p) => { const d = [p[0] - m[0], p[1] - m[1], p[2] - m[2]]; return [dot(d, side), dot(d, up), dot(d, fwd)]; };

// ---- unbend: fit the centre line x(z), y(z) with cubics over the body and subtract it from everything ----
const G = fish.vs.map(toGame), zlo = Math.min(...G.map((q) => q[2])), zhi = Math.max(...G.map((q) => q[2]));
const fit = (ys) => { // least-squares cubic in s = (z - zlo) / (zhi - zlo)
  const A = Array.from({ length: 4 }, () => new Array(5).fill(0));
  G.forEach((q, i) => { const s = (q[2] - zlo) / (zhi - zlo), b = [1, s, s * s, s * s * s]; for (let r = 0; r < 4; r++) { for (let c = 0; c < 4; c++) A[r][c] += b[r] * b[c]; A[r][4] += b[r] * ys[i]; } });
  for (let i = 0; i < 4; i++) { let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; for (let r = 0; r < 4; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 5; c++) A[r][c] -= f * A[i][c]; } }
  return [0, 1, 2, 3].map((i) => A[i][4] / A[i][i]);
};
const cx = fit(G.map((q) => q[0])), cy = fit(G.map((q) => q[1]));
const poly = (c, s) => c[0] + c[1] * s + c[2] * s * s + c[3] * s * s * s;
const straighten = (q) => { const s = Math.max(-0.15, Math.min(1.15, (q[2] - zlo) / (zhi - zlo))); return [q[0] - poly(cx, s), q[1] - poly(cy, s) + poly(cy, 0.5), q[2]]; };

// ---- everything of this fish, scaled to ~0.78 m with the origin at the shoulders ----
const parts = [{ tris: fish.tris, kind: 0 }, ...fish.fins.map((f) => ({ tris: f.tris, kind: 1, piece: f }))];
const G2 = (p) => straighten(toGame(p));
let zmin = Infinity, zmax = -Infinity; for (const pt of parts) for (const t of pt.tris) for (let k = 0; k < 3; k++) { const q = G2(vert(t, k)); zmin = Math.min(zmin, q[2]); zmax = Math.max(zmax, q[2]); }
const SC = 0.78 / (zmax - zmin), z0 = zmax - 0.35 * (zmax - zmin);       // head at +0.27 m, tail at -0.51 m
// pectoral fins: the two 4-tri pieces whose centre is nearest the head
const fours = pieces.filter((p) => p.n === 4).sort((a, b) => Math.abs(a.c[0] - barbel.c[0]) - Math.abs(b.c[0] - barbel.c[0]));
const pectoral = new Set(fours.slice(0, 2).map((p) => p.f));
// ---- weld + smooth normals ----
const vmap = new Map(), pos = [], uv = [], fin = [], idx = [], posKey = new Map(), nrm = [];
const pk = (q) => Math.round(q[0] * 1e5) + ',' + Math.round(q[1] * 1e5) + ',' + Math.round(q[2] * 1e5);
const tris = [];
for (const pt of parts) for (const t of pt.tris) {
  const tri = [];
  for (let k = 0; k < 3; k++) {
    const q = G2(vert(t, k)), p = [q[0] * SC, q[1] * SC, (q[2] - z0) * SC], u = [U[t * 6 + k * 2], U[t * 6 + k * 2 + 1]];
    const key = pk(p) + '|' + Math.round(u[0] * 1e4) + ',' + Math.round(u[1] * 1e4) + '|' + (pt.kind === 1 && pectoral.has(pt.piece) ? 1 : 0);
    let i = vmap.get(key); if (i === undefined) { i = pos.length / 3; vmap.set(key, i); pos.push(...p); uv.push(...u); fin.push(pt.kind === 1 && pectoral.has(pt.piece) ? 1 : 0); }
    tri.push(i);
  }
  if (tri[0] !== tri[1] && tri[1] !== tri[2] && tri[0] !== tri[2]) { idx.push(...tri); tris.push(tri); }
}
const N = pos.length / 3, acc = new Map();
for (const [a, b, c] of tris) {
  const pa = pos.slice(a * 3, a * 3 + 3), pb = pos.slice(b * 3, b * 3 + 3), pc = pos.slice(c * 3, c * 3 + 3);
  const n = cross([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]]);
  for (const v of [a, b, c]) { const k = pk(pos.slice(v * 3, v * 3 + 3)); const s = acc.get(k) || [0, 0, 0]; s[0] += n[0]; s[1] += n[1]; s[2] += n[2]; acc.set(k, s); }
}
for (let i = 0; i < N; i++) { const s = acc.get(pk(pos.slice(i * 3, i * 3 + 3))) || [0, 1, 0], l = Math.hypot(...s) || 1; nrm.push(s[0] / l, s[1] / l, s[2] / l); }
fs.mkdirSync(outDir, { recursive: true });
const bin = Buffer.concat([Buffer.from(new Float32Array(pos).buffer), Buffer.from(new Float32Array(nrm).buffer), Buffer.from(new Float32Array(uv).buffer), Buffer.from(new Float32Array(fin).buffer), Buffer.from(new Uint16Array(idx).buffer)]);
fs.writeFileSync(path.join(outDir, NAME + '.bin'), bin);
let bb = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]; for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) { bb[0][a] = Math.min(bb[0][a], pos[i * 3 + a]); bb[1][a] = Math.max(bb[1][a], pos[i * 3 + a]); }
fs.writeFileSync(path.join(outDir, NAME + '.json'), JSON.stringify({ verts: N, indices: idx.length, bbox: bb.map((r) => r.map((v) => +v.toFixed(3))), maps: { color: 'koi_col.jpg', opacity: 'koi_opc.jpg' },
  note: 'head +z, up +y, metres; layout: pos f32x3, normal f32x3, uv f32x2, pectoralFlag f32, index u16' }, null, 1));
console.log('wrote', N, 'verts,', idx.length / 3, 'tris, bbox', JSON.stringify(bb.map((r) => r.map((v) => +v.toFixed(2)))), 'pectoral tris', tris.filter((_, i) => true).length && fin.reduce((s, v) => s + v, 0), 'flagged verts');

// ---- textures: 4096 px PNGs -> 1024 px JPEGs ----
const browser = await chromium.launch(); const page = await browser.newPage();
await page.setContent('<canvas id=c></canvas>');
for (const [src, dst, q] of [['XI_KOI_FISH_Col.png', 'koi_col.jpg', 0.9], ['XI_KOI_FISH_Opc.png', 'koi_opc.jpg', 0.9]]) {
  const b64 = fs.readFileSync(path.join(srcDir, 'tex', src)).toString('base64');
  const url = await page.evaluate(async ([b64, q]) => { const im = new Image(); await new Promise((r, j) => { im.onload = r; im.onerror = j; im.src = 'data:image/png;base64,' + b64; });
    const c = document.getElementById('c'); c.width = 1024; c.height = 1024; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, 1024, 1024); return c.toDataURL('image/jpeg', q); }, [b64, q]);
  fs.writeFileSync(path.join(outDir, dst), Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
console.log('textures written to', outDir);
