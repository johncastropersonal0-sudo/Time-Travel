import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';

/**
 * Birds (<= 16) and butterflies (<= 20). Both are single instanced draws whose whole motion runs on the GPU: each
 * instance carries a few random numbers and the vertex shader evaluates its closed-form flight path (curved glides for
 * the crows, meandering flutter for the butterflies) plus the wing animation, so there is NO per-frame CPU work or
 * allocation and the "near 60 Hz / far 15 Hz" throttle is moot (nothing is simulated on the CPU). They fade out (scale to
 * zero) via `amount` in rain, after dark and when switched off by a quality tier.
 */
export const MAX_BIRDS = 16, MAX_BUTTERFLIES = 20;

function instanced(base: THREE.BufferGeometry, n: number, attrs: Record<string, [Float32Array, number]>): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  for (const [k, [arr, size]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, size));
  g.instanceCount = n;
  return g;
}

export class Wildlife {
  readonly group = new THREE.Group();
  private bird: THREE.Mesh; private fly: THREE.Mesh;
  /** the butterfly meshes currently drawn: the simple built-in butterfly until the baked model is loaded, then the model's parts */
  private flyMeshes: THREE.Mesh[] = [];
  private flyAttrs: { ph: Float32Array; ctr: Float32Array; beh: Float32Array } | null = null;
  private flyShown = 1; private flyCount = 0;
  /** debug: xyz, w > 0.5 lines the butterflies up in a row at that point (all kept animating) so they can be inspected close up */
  private uPin = { value: new THREE.Vector4(0, 0, 0, 0) };
  private uBird = { value: 1 }; private uFly = { value: 1 };
  private nBird: number; private nFly: number; private birdGeo: THREE.InstancedBufferGeometry; private flyGeo: THREE.InstancedBufferGeometry;

  /** `birdCenters`: world points high above the mountain to circle; `flyCenters`: world points (ground level) around the maples and pond */
  constructor(birdCenters: THREE.Vector3[], flyCenters: THREE.Vector3[], nBird = MAX_BIRDS, nFly = MAX_BUTTERFLIES) {
    this.nBird = Math.min(MAX_BIRDS, nBird); this.nFly = Math.min(MAX_BUTTERFLIES, nFly);
    const rnd = mulberry32(9090);
    // ---- birds ----
    {
      const P = new THREE.BufferGeometry(), v: number[] = [], w: number[] = [], idx: number[] = [];
      const add = (x: number, y: number, z: number, wing: number): number => { v.push(x, y, z); w.push(wing); return v.length / 3 - 1; };
      const hd = add(0, 0, 0.3, 0), tl = add(0, 0, -0.34, 0), l = add(-0.07, 0, 0, 0), r = add(0.07, 0, 0, 0), tp = add(0, 0.06, 0.02, 0), bt = add(0, -0.05, 0.02, 0);
      idx.push(hd, l, tp, hd, tp, r, hd, bt, l, hd, r, bt, tl, tp, l, tl, r, tp, tl, l, bt, tl, bt, r);
      for (const s of [-1, 1]) {
        const a = add(s * 0.05, 0, 0.14, 0), b = add(s * 0.05, 0, -0.12, 0), c = add(s * 0.62, 0, 0.0, 1), d = add(s * 0.82, 0, -0.16, 1);
        if (s < 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
      P.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); P.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1)); P.setIndex(idx);
      const n = this.nBird, ph = new Float32Array(n * 4), ctr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const c = birdCenters[i % birdCenters.length];
        ph[i * 4] = rnd() * 6.28; ph[i * 4 + 1] = 70 + rnd() * 120; ph[i * 4 + 2] = (0.08 + rnd() * 0.07) * (rnd() < 0.5 ? -1 : 1); ph[i * 4 + 3] = 38 + rnd() * 45;
        ctr[i * 3] = c.x; ctr[i * 3 + 1] = c.y; ctr[i * 3 + 2] = c.z;
      }
      this.birdGeo = instanced(P, n, { aB: [ph, 4], aCtr: [ctr, 3] });
      const m = new THREE.MeshBasicMaterial({ color: 0x15161a, side: THREE.DoubleSide, fog: true });
      m.customProgramCacheKey = () => 'wild-birds';
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = sharedUniforms.uTime; sh.uniforms.uAmt = this.uBird;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uAmt; attribute vec4 aB; attribute vec3 aCtr; attribute float aW;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float a = uTime * aB.z + aB.x;
  float h = aB.w + sin(a * 2.3 + aB.x) * 6.0;
  vec3 pos = aCtr + vec3(cos(a) * aB.y, h, sin(a) * aB.y * 0.72);
  vec3 tn = vec3(-sin(a) * aB.y, cos(a * 2.3 + aB.x) * 2.3 * 6.0, cos(a) * aB.y * 0.72) * sign(aB.z);
  vec3 f = normalize(tn), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r);
  float flapOn = smoothstep(0.55, 0.9, sin(a * 0.9 + aB.x * 2.0));              // glide most of the time, flap in short bursts
  vec3 lp = position * 1.6;
  lp.y += aW * sin(uTime * 8.0 + aB.x * 3.0) * 0.35 * flapOn * 1.6 - aW * 0.12;  // wings rise / fall (tips lag)
  transformed = pos + (r * lp.x + u * lp.y + f * lp.z) * uAmt;
}`);
      };
      this.bird = new THREE.Mesh(this.birdGeo, m); this.bird.frustumCulled = false; this.bird.name = 'birds';
    }
    // ---- butterflies ----
    {
      const P = new THREE.BufferGeometry(), v: number[] = [], w: number[] = [], idx: number[] = [];
      const add = (x: number, y: number, z: number, wing: number): number => { v.push(x, y, z); w.push(wing); return v.length / 3 - 1; };
      for (const s of [-1, 1]) {
        const a = add(s * 0.01, 0, 0.045, 0), b = add(s * 0.09, 0, 0.06, 1), c = add(s * 0.1, 0, -0.03, 1), d = add(s * 0.01, 0, -0.045, 0), e = add(s * 0.065, 0, -0.07, 1);
        if (s < 0) idx.push(a, b, c, a, c, d, d, c, e); else idx.push(a, c, b, a, d, c, d, e, c);
      }
      P.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); P.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1)); P.setIndex(idx);
      const n = this.nFly, ph = new Float32Array(n * 2), ctr = new Float32Array(n * 3), col = new Float32Array(n * 3), beh = new Float32Array(n * 4), c = new THREE.Color();
      const pal = [0xfaf6ea, 0xf7d84a, 0xf09a3a, 0xcfe0ff, 0xf5b8d0];
      for (let i = 0; i < n; i++) {
        const k = flyCenters[i % flyCenters.length];
        ph[i * 2] = rnd() * 6.28; ph[i * 2 + 1] = rnd();
        ctr[i * 3] = k.x; ctr[i * 3 + 1] = k.y; ctr[i * 3 + 2] = k.z;
        c.setHex(pal[Math.floor(rnd() * pal.length)]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        // behaviour: no two butterflies share a wing-beat or a way of flying. 0 flutterer (fast, erratic), 1 glider (flap bursts then wings held
        // open), 2 hoverer (tiny circles over a flower, rapid beat, bobbing), 3 wanderer (slow deep beats, long lazy arcs, resting pauses)
        const style = i % 4 === 0 ? Math.floor(rnd() * 4) : [0, 1, 2, 3][(i + Math.floor(i / 4)) % 4];
        const [f0, f1, a0, a1] = [[15, 24, 2.8, 4.2], [8, 12, 3.4, 4.6], [20, 28, 2.2, 3.4], [6, 9.5, 3.8, 5.0]][style];
        beh[i * 4] = f0 + rnd() * (f1 - f0); beh[i * 4 + 1] = a0 + rnd() * (a1 - a0); beh[i * 4 + 2] = rnd(); beh[i * 4 + 3] = style;
      }
      this.flyAttrs = { ph, ctr, beh };
      this.flyGeo = instanced(P, n, { aB: [ph, 2], aCtr: [ctr, 3], color: [col, 3], aS: [beh, 4] });
      const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
      m.customProgramCacheKey = () => 'wild-butterflies';
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = sharedUniforms.uTime; sh.uniforms.uAmt = this.uFly;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform float uTime; uniform float uAmt; attribute vec2 aB; attribute vec3 aCtr; attribute float aW; attribute vec4 aS;
vec3 bfPath(float t, float s){ return vec3(sin(t * 0.9 + s) * 4.5 + sin(t * 2.3 + s * 2.0) * 1.2, 1.5 + sin(t * 0.7 + s * 3.0) * 0.8 + sin(t * 3.1 + s) * 0.22, cos(t * 0.8 + s * 2.0) * 4.5 + cos(t * 2.1 + s) * 1.0); }`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float st = aS.w, fq = aS.x, am = aS.y;
  float spd = st < 0.5 ? 1.05 : (st < 1.5 ? 0.78 : (st < 2.5 ? 0.5 : 0.42));
  float rad = st < 0.5 ? 0.85 : (st < 1.5 ? 1.45 : (st < 2.5 ? 0.3 : 1.8));
  float t = uTime * (0.55 + aB.y * 0.5) * spd + aB.x * 10.0;
  vec3 q0 = bfPath(t, aB.x), q1 = bfPath(t + 0.15, aB.x);
  vec3 p0 = vec3(q0.x * rad, q0.y, q0.z * rad), p1 = vec3(q1.x * rad, q1.y, q1.z * rad);
  // flutterers dart sideways; hoverers bob over their flower; wanderers drift up and down in long swells
  p0.x += (st < 0.5 ? sin(t * 5.3 + aB.x) * 0.45 : 0.0); p1.x += (st < 0.5 ? sin((t + 0.15) * 5.3 + aB.x) * 0.45 : 0.0);
  p0.y += (st > 1.5 && st < 2.5 ? sin(uTime * 3.1 + aB.x * 6.0) * 0.14 : 0.0) + (st > 2.5 ? sin(t * 0.4 + aB.x) * 0.7 : 0.0);
  vec3 f = normalize(vec3(p1.x - p0.x, 0.0, p1.z - p0.z) + vec3(1e-4, 0.0, 0.0)), r = vec3(f.z, 0.0, -f.x);
  float ph = uTime * fq + aB.x * 5.0, flap = sin(ph);
  if (st > 0.5 && st < 1.5) {                                                   // glider: a few beats, then wings held open and gliding
    float cyc = fract(uTime * (0.1 + aS.z * 0.07) + aB.x), burst = smoothstep(0.0, 0.08, cyc) * (1.0 - smoothstep(0.42, 0.55, cyc));
    flap = mix(0.45, flap, burst);
  } else if (st > 2.5) {                                                        // wanderer: slow deep beats, now and then rests with wings up
    float rest = smoothstep(0.78, 0.95, sin(uTime * (0.25 + aS.z * 0.2) + aB.x * 3.0));
    flap = mix(flap * (0.75 + 0.25 * sin(uTime * 0.6 + aB.x)), 0.85, rest);
  } else if (st > 1.5) flap = flap * 0.9 + 0.1 * sin(ph * 0.5);              // hoverer: rapid, slightly uneven beat
  vec3 lp = position * (1.2 + aB.y * 0.4);
  lp.y += aW * abs(lp.x) * flap * am;                                           // wing fold (flap)
  transformed = (aCtr + p0) + (r * lp.x + vec3(0.0, lp.y, 0.0) + f * lp.z) * uAmt;
}`);
      };
      this.fly = new THREE.Mesh(this.flyGeo, m); this.fly.frustumCulled = false; this.fly.name = 'butterflies';
      this.flyMeshes = [this.fly]; this.flyCount = n;
    }
    this.group.add(this.bird, this.fly); this.group.name = 'wildlife';
  }

  /** 0..1 visibility of each kind (weather, time of day, quality tier) */
  setAmounts(birds: number, butterflies: number): void {
    this.uBird.value = birds; this.uFly.value = butterflies;
    this.bird.visible = birds > 0.01; this.flyShown = butterflies;
    for (const m of this.flyMeshes) m.visible = butterflies > 0.01;
  }
  /** quality tier: how many of the instances are drawn */
  setCounts(birds: number, flies: number): void {
    this.birdGeo.instanceCount = Math.min(this.nBird, Math.max(0, Math.round(birds)));
    this.flyCount = Math.min(this.nFly, Math.max(0, Math.round(flies)));
    for (const m of this.flyMeshes) (m.geometry as THREE.InstancedBufferGeometry).instanceCount = this.flyCount;
  }
  /** debug: butterfly mesh names and where the first few butterflies are right now (a CPU copy of the shader's path) */
  probe(): { meshes: string[]; centers: number[][]; now: number[][]; amt: number } {
    const c: number[][] = [], now: number[][] = [];
    const A = this.flyAttrs, T = sharedUniforms.uTime.value as number;
    const path = (t: number, s: number): number[] => [Math.sin(t * 0.9 + s) * 4.5 + Math.sin(t * 2.3 + s * 2) * 1.2, 1.5 + Math.sin(t * 0.7 + s * 3) * 0.8 + Math.sin(t * 3.1 + s) * 0.22, Math.cos(t * 0.8 + s * 2) * 4.5 + Math.cos(t * 2.1 + s) * 1.0];
    for (let i = 0; i < 12 && A; i++) {
      c.push([A.ctr[i * 3], A.ctr[i * 3 + 1], A.ctr[i * 3 + 2]]);
      const st = A.beh[i * 4 + 3], spd = st < 0.5 ? 1.05 : st < 1.5 ? 0.78 : st < 2.5 ? 0.5 : 0.42, rad = st < 0.5 ? 0.85 : st < 1.5 ? 1.45 : st < 2.5 ? 0.3 : 1.8;
      const tt = T * (0.55 + A.ph[i * 2 + 1] * 0.5) * spd + A.ph[i * 2] * 10, sd = A.ph[i * 2], q = path(tt, sd);
      const dx = st < 0.5 ? Math.sin(tt * 5.3 + sd) * 0.45 : 0, dy = (st > 1.5 && st < 2.5 ? Math.sin(T * 3.1 + sd * 6) * 0.14 : 0) + (st > 2.5 ? Math.sin(tt * 0.4 + sd) * 0.7 : 0);
      now.push([A.ctr[i * 3] + q[0] * rad + dx, A.ctr[i * 3 + 1] + q[1] + dy, A.ctr[i * 3 + 2] + q[2] * rad, st]);
    }
    return { meshes: this.flyMeshes.map((m) => m.name), centers: c, now, amt: this.uFly.value };
  }
  pin(x: number, y: number, z: number, on: boolean): void { this.uPin.value.set(x, y, z, on ? 1 : 0); }
  /** how many butterflies are drawn right now (debug) */
  butterflyCount(): number { return this.flyCount; }
  birdCount(): number { return this.birdGeo.instanceCount; }

  /**
   * Replaces the built-in butterfly with the rigged, animated monarch (assets-src/butterfly, baked by scripts/bake-butterfly.mjs into a
   * half-float vertex-animation texture per part). Every butterfly keeps the same flight-style system as before but plays the baked
   * wing clips at its own rate, clip and phase, so no two flap alike; all of them draw in six instanced calls with no skeletons.
   * If anything fails to load the built-in butterfly stays.
   */
  async loadModel(base: string): Promise<void> {
    if (!this.flyAttrs) return;
    const meta = await (await fetch(`${base}butterfly.json`)).json() as BakedMeta;
    const bin = await (await fetch(`${base}butterfly.bin`)).arrayBuffer();
    const loader = new THREE.TextureLoader();
    const tex = (name: string): Promise<THREE.Texture> => new Promise((res, rej) => loader.load(`${base}${name}.jpeg`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, rej));
    const maps: Record<string, THREE.Texture> = {};
    await Promise.all(meta.parts.filter((p) => p.textured).map(async (p) => { maps[p.material] = await tex(p.material === 'EYES' ? 'EYES' : p.material); }));
    const { ph, ctr, beh } = this.flyAttrs;
    const meshes: THREE.Mesh[] = [];
    for (const part of meta.parts) {
      const V = part.verts;
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, part.rest, V * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, part.uv, V * 2), 2));
      const vid = new Float32Array(V); for (let i = 0; i < V; i++) vid[i] = i;
      geo.setAttribute('aVid', new THREE.BufferAttribute(vid, 1));
      geo.setAttribute('aB', new THREE.InstancedBufferAttribute(ph, 2)); geo.setAttribute('aCtr', new THREE.InstancedBufferAttribute(ctr, 3)); geo.setAttribute('aS', new THREE.InstancedBufferAttribute(beh, 4));
      geo.instanceCount = this.flyCount;
      const vat = new THREE.DataTexture(new Uint16Array(bin, part.vat, part.texW * part.vatHeight * 4), part.texW, part.vatHeight, THREE.RGBAFormat, THREE.HalfFloatType);
      vat.minFilter = vat.magFilter = THREE.NearestFilter; vat.generateMipmaps = false; vat.needsUpdate = true;
      const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: true, map: part.textured ? maps[part.material] : null, color: part.textured ? 0xffffff : 0x1a1410 });
      m.customProgramCacheKey = () => `wild-monarch|${part.textured}`;
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { uTime: sharedUniforms.uTime, uAmt: this.uFly, uFarDim: sharedUniforms.uFarDim, uPin: this.uPin, uVat: { value: vat }, uVW: { value: part.texW }, uVR: { value: part.rowsPerFrame }, uFrames: { value: meta.frames } });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform float uTime; uniform float uAmt; uniform vec4 uPin; uniform sampler2D uVat; uniform float uVW; uniform float uVR; uniform float uFrames;
attribute vec2 aB; attribute vec3 aCtr; attribute vec4 aS; attribute float aVid;
vec3 bfPath(float t, float s){ return vec3(sin(t * 0.9 + s) * 4.5 + sin(t * 2.3 + s * 2.0) * 1.2, 1.5 + sin(t * 0.7 + s * 3.0) * 0.8 + sin(t * 3.1 + s) * 0.22, cos(t * 0.8 + s * 2.0) * 4.5 + cos(t * 2.1 + s) * 1.0); }
vec3 bfVat(float row){ float x = mod(aVid, uVW); float y = row * uVR + floor(aVid / uVW); return texelFetch(uVat, ivec2(int(x), int(y)), 0).xyz; }`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  // style 0 flutterer, 1 glider, 2 hoverer, 3 wanderer (aS.w); aS.x wing-beat rate in rad/s, aS.z a random number
  float st = aS.w, hz = aS.x * 0.159;
  float spd = st < 0.5 ? 1.05 : (st < 1.5 ? 0.78 : (st < 2.5 ? 0.5 : 0.42));
  float rad = st < 0.5 ? 0.85 : (st < 1.5 ? 1.45 : (st < 2.5 ? 0.3 : 1.8));
  float t = uTime * (0.55 + aB.y * 0.5) * spd + aB.x * 10.0;
  vec3 q0 = bfPath(t, aB.x), q1 = bfPath(t + 0.15, aB.x);
  vec3 p0 = vec3(q0.x * rad, q0.y, q0.z * rad), p1 = vec3(q1.x * rad, q1.y, q1.z * rad);
  p0.x += (st < 0.5 ? sin(t * 5.3 + aB.x) * 0.45 : 0.0); p1.x += (st < 0.5 ? sin((t + 0.15) * 5.3 + aB.x) * 0.45 : 0.0);
  p0.y += (st > 1.5 && st < 2.5 ? sin(uTime * 3.1 + aB.x * 6.0) * 0.14 : 0.0) + (st > 2.5 ? sin(t * 0.4 + aB.x) * 0.7 : 0.0);
  vec3 f = normalize(vec3(p1.x - p0.x, 0.0, p1.z - p0.z) + vec3(1e-4, 0.0, 0.0)), r = vec3(f.z, 0.0, -f.x);
  float cyc = fract(uTime * hz + aB.x * 5.0);
  if (st > 0.5 && st < 1.5) {                                                   // glider: a few beats, then the wings held open
    float c2 = fract(uTime * (0.1 + aS.z * 0.07) + aB.x), burst = smoothstep(0.0, 0.08, c2) * (1.0 - smoothstep(0.42, 0.55, c2));
    cyc = mix(0.2, cyc, burst);
  } else if (st > 2.5) {                                                        // wanderer: slow beats, now and then rests with the wings up
    float rest = smoothstep(0.78, 0.95, sin(uTime * (0.25 + aS.z * 0.2) + aB.x * 3.0));
    cyc = mix(cyc, 0.0, rest);
  } else if (st > 1.5) cyc = fract(cyc + 0.08 * sin(uTime * 2.3 + aB.x * 4.0));  // hoverer: rapid, slightly uneven beat
  float clipBase = fract(aB.x * 7.31) > 0.5 ? uFrames : 0.0;                    // each butterfly plays one of the two baked wing clips
  float fu = cyc * uFrames, f0 = floor(fu), fr = fu - f0;
  vec3 lp = mix(bfVat(clipBase + mod(f0, uFrames)), bfVat(clipBase + mod(f0 + 1.0, uFrames)), fr) * (0.85 + aB.y * 0.45) * 1.7;
  vec3 base = aCtr + p0;
  if (uPin.w > 0.5) { float id = float(gl_InstanceID); base = uPin.xyz + vec3((mod(id, 6.0) - 2.5) * 0.5, floor(id / 6.0) * 0.4, 0.0); f = vec3(0.0, 0.0, 1.0); r = vec3(1.0, 0.0, 0.0); }
  transformed = base + (r * lp.x + vec3(0.0, lp.y, 0.0) + f * lp.z) * uAmt;
}`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFarDim;')
          .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  if (diffuseColor.g - max(diffuseColor.r, diffuseColor.b) > 0.16) discard;      // the wing photos were shot on a green screen
#endif
  diffuseColor.rgb *= (0.78 + 0.22 * uFarDim) * 1.18;`);
      };
      const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.name = `monarch-${part.name}`; mesh.visible = this.flyShown > 0.01;
      meshes.push(mesh);
    }
    this.group.remove(this.fly); this.fly.geometry.dispose(); (this.fly.material as THREE.Material).dispose();
    this.flyMeshes = meshes; for (const m of meshes) this.group.add(m);
  }

  dispose(): void { this.birdGeo.dispose(); for (const m of this.flyMeshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } (this.bird.material as THREE.Material).dispose(); }
}

interface BakedMeta { frames: number; clips: { name: string; duration: number }[]; parts: { name: string; material: string; verts: number; texW: number; rowsPerFrame: number; textured: boolean; uv: number; rest: number; vat: number; vatHeight: number }[] }
