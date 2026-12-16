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
    }
    this.group.add(this.bird, this.fly); this.group.name = 'wildlife';
  }

  /** 0..1 visibility of each kind (weather, time of day, quality tier) */
  setAmounts(birds: number, butterflies: number): void {
    this.uBird.value = birds; this.uFly.value = butterflies;
    this.bird.visible = birds > 0.01; this.fly.visible = butterflies > 0.01;
  }
  /** quality tier: how many of the instances are drawn */
  setCounts(birds: number, flies: number): void { this.birdGeo.instanceCount = Math.min(this.nBird, Math.max(0, Math.round(birds))); this.flyGeo.instanceCount = Math.min(this.nFly, Math.max(0, Math.round(flies))); }
  dispose(): void { this.birdGeo.dispose(); this.flyGeo.dispose(); (this.bird.material as THREE.Material).dispose(); (this.fly.material as THREE.Material).dispose(); }
}
