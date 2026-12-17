import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { patchEraOnly, sharedUniforms, ERA_BITS, type EraId } from '../materials/Weathering';
import type { AmbiencePack, PlumeKind, TrainKind } from '../packs/schema';
import { ERA_COUNT, packAt } from '../packs/registry';
import { Far, SKYLINE_TINT, VALLEY_Y, valleyPart, type ValleySites } from './FarLand';

/**
 * Life in the distant valley, one set per era, built from `ambience` in its pack: hearth smoke over the Edo farmsteads, chimney smoke and
 * a steam train in Meiji, an electric train, lit windows and the tower's beacon today, mist between the ruins in 2126. Smoke and lights
 * are closed-form in the vertex shader (one draw call each), a train is one mesh whose x changes. A set whose era is not showing is
 * hidden, so it costs nothing.
 */
interface PlumeLook { puffs: number; life: number; rise: number; drift: [number, number]; size: [number, number]; aspect: number; alpha: number }
const PLUMES: Record<Exclude<PlumeKind, 'none'> | 'steam', PlumeLook> = {
  hearth: { puffs: 6, life: 17, rise: 26, drift: [22, -6], size: [1.6, 11], aspect: 1, alpha: 0.4 },
  chimney: { puffs: 10, life: 20, rise: 44, drift: [74, -14], size: [3.4, 30], aspect: 1.15, alpha: 0.62 },
  mist: { puffs: 1, life: 70, rise: 7, drift: [60, 10], size: [44, 74], aspect: 2.6, alpha: 0.3 },
  steam: { puffs: 30, life: 10, rise: 20, drift: [8, -5], size: [2, 13], aspect: 1.1, alpha: 0.8 },
};
/** the valley line: speed (m/s), length of the loop, rail height, distance from the mountain */
const LINES: Record<Exclude<TrainKind, 'none'>, { speed: number; loop: number; y: number; z: number; stack: [number, number] }> = {
  electric: { speed: 21, loop: 2300, y: 10.3, z: 366, stack: [0, 0] },
  steam: { speed: 13, loop: 1900, y: VALLEY_Y + 3.4, z: 520, stack: [57, 5] },      // on the embankment of the Meiji skyline
};
const trainX = (t: number, l: { speed: number; loop: number }): number => ((t * l.speed) % l.loop) - l.loop / 2;

interface Life { era: EraId; plumes: THREE.ShaderMaterial[]; train: THREE.Mesh | null; line: (typeof LINES)['electric'] | null; panes: THREE.MeshBasicMaterial | null; lights: THREE.ShaderMaterial | null; show: THREE.Object3D[]; scaled: { g: THREE.InstancedBufferGeometry; n: number }[] }

export class ValleyLife {
  readonly group = new THREE.Group();
  private lives: Life[] = [];
  private night = -1;
  private owned: { dispose(): void }[] = [];
  private nightTint = new THREE.Color(0.1, 0.125, 0.3); private white = new THREE.Color(1, 1, 1); private pane = new THREE.Color(1, 0.86, 0.6); private paneDay = new THREE.Color(0.2, 0.24, 0.28);

  constructor(sites: ValleySites, fog: THREE.Color) {
    this.group.name = 'valley-life';
    for (let e = 0 as number; e < ERA_COUNT; e++) {
      const { ambience: A, props } = packAt(e), life: Life = { era: e as EraId, plumes: [], train: null, line: null, panes: null, lights: null, show: [], scaled: [] }, r = mulberry32(900 + e);
      const add = (o: THREE.Object3D): void => { o.visible = false; this.group.add(o); life.show.push(o); };
      if (A.plumes.kind !== 'none' && A.plumes.amount > 0) add(this.smoke(life, A.plumes.kind, this.vents(A.plumes, sites, r), A.plumes.color, fog, r));
      if (A.train !== 'none') {
        const l = LINES[A.train]; life.line = l;
        if (A.train === 'electric') add(this.viaduct(e, l));
        life.train = this.trainMesh(A.train, e, life); add(life.train);
        if (A.train === 'steam') add(this.smoke(life, 'steam', [l.stack[0], l.y + l.stack[1], l.z], 0xdfe2e4, fog, r, l));
      }
      const fronts = props.valley === 'ruins' ? [] : sites.fronts[props.valley];
      if (A.lights.amount > 0 && fronts.length) add(this.windows(life, A.lights, fronts, sites.beacon, r));
      this.lives.push(life);
    }
  }

  /** where this era's smoke or mist comes from: [x, y, z] each */
  private vents(p: AmbiencePack['plumes'], s: ValleySites, r: () => number): number[] {
    if (p.kind === 'chimney') return s.chimneys.slice(0, Math.round(s.chimneys.length / 3 * p.amount) * 3);
    const out: number[] = [];
    if (p.kind === 'hearth') { for (let i = 0; i + 2 < s.hearths.length; i += 3) if (r() < 0.16 * p.amount) out.push(s.hearths[i], s.hearths[i + 1], s.hearths[i + 2]); return [...(s.near ?? []), ...out]; }
    for (let i = 0; i < 26 * p.amount; i++) out.push(-900 + r() * 1700, VALLEY_Y + 7 + r() * 12, 420 + r() * 820);      // mist banks between the ruins
    return out;
  }

  private smoke(life: Life, kind: keyof typeof PLUMES, vents: number[], color: number, fog: THREE.Color, r: () => number, line?: (typeof LINES)['electric']): THREE.Mesh {
    const L = PLUMES[kind], nv = vents.length / 3, n = nv * L.puffs, base = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {                                                                  // puffs of all vents are interleaved, so a lower quality tier thins every plume equally
      const v = (i % nv) * 3, k = Math.floor(i / nv); base[i * 3] = vents[v]; base[i * 3 + 1] = vents[v + 1]; base[i * 3 + 2] = vents[v + 2];
      seed[i * 4] = (k * 0.618034 + (i % nv) * 0.377) % 1; seed[i * 4 + 1] = r(); seed[i * 4 + 2] = r(); seed[i * 4 + 3] = r();
    }
    const g = new THREE.InstancedBufferGeometry(); g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3)); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: {
        uTime: sharedUniforms.uTime, uLattice: sharedUniforms.uLattice, uFog: { value: fog }, uTint: { value: SKYLINE_TINT }, uFade: { value: 0 }, uCol: { value: new THREE.Color(color) },
        uLife: { value: L.life }, uRise: { value: L.rise }, uDrift: { value: new THREE.Vector2(...L.drift) }, uSize: { value: new THREE.Vector3(L.size[0], L.size[1], L.aspect) }, uAlpha: { value: L.alpha },
        uLine: { value: new THREE.Vector2(line?.speed ?? 0, line?.loop ?? 0) },
      },
      vertexShader: `attribute vec3 aBase; attribute vec4 aSeed; uniform float uTime; uniform float uLife; uniform float uRise; uniform vec2 uDrift; uniform vec3 uSize; uniform vec2 uLine; varying vec2 vQ; varying float vA; varying float vS; varying float vHaze;
void main(){
  float age = fract(uTime / uLife + aSeed.x);
  vec3 c = aBase;
  if (uLine.x > 0.0) {                                                     // left hanging where the engine was when this puff came out
    float t0 = uTime - age * uLife, x = mod(t0 * uLine.x, uLine.y) - uLine.y * 0.5;
    c.x += x;
  }
  c.y += uRise * (1.0 - exp(-1.7 * age)) * (0.8 + 0.4 * aSeed.y);
  c.xz += uDrift * age * (0.35 + 0.65 * age) * (0.75 + 0.5 * aSeed.z);
  float s = mix(uSize.x, uSize.y, sqrt(age)) * (0.75 + 0.5 * aSeed.y), a = aSeed.w * 6.283 + age * (aSeed.z - 0.5) * 2.0;
  vec4 mv = viewMatrix * vec4(c, 1.0);
  vec2 q = uSize.z > 2.0 ? position.xy : mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
  mv.xy += q * s * vec2(uSize.z, 1.0);
  gl_Position = projectionMatrix * mv;
  vQ = position.xy; vS = aSeed.w; vA = smoothstep(0.0, 0.1, age) * (1.0 - age) * (1.0 - age * 0.5);
  vHaze = 0.3 + 0.45 * smoothstep(400.0, 2000.0, length(c.xz));
}`,
      fragmentShader: `uniform sampler2D uLattice; uniform vec3 uFog; uniform vec3 uTint; uniform vec3 uCol; uniform float uFade; uniform float uAlpha; varying vec2 vQ; varying float vA; varying float vS; varying float vHaze;
void main(){
  float n = texture2D(uLattice, vQ * 0.011 + vec2(vS, vS * 7.3)).r * 0.62 + texture2D(uLattice, vQ * 0.027 + vec2(vS * 3.1, vS)).r * 0.38;
  float a = smoothstep(1.0, 0.2, length(vQ) + (n - 0.5) * 0.85) * vA * uAlpha * uFade;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uCol * uTint * (0.72 + 0.28 * vQ.y * (0.5 + n)), uFog, vHaze), a);
}`,
    });
    const o = new THREE.Mesh(g, m); o.name = `smoke-${kind}`; o.renderOrder = 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 400), 2200);
    life.plumes.push(m); life.scaled.push({ g, n }); this.owned.push(g, m);
    return o;
  }

  /** elevated line of today; its broken spans are what stands there in 2126 (RuinedCity.ts) */
  private viaduct(era: number, l: { y: number; z: number; loop: number }): THREE.Mesh {
    const parts = new Far(), box = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), H = l.loop / 2 - 40;
    for (let x = -H; x <= H; x += 22) valleyPart(parts, box(), x, VALLEY_Y, l.z, 0xb4b6b4, 1.6, l.y - 1.2 - VALLEY_Y, 6.4);
    valleyPart(parts, box(), 0, l.y - 1.2, l.z, 0xc6c8c6, 2 * H, 1.2, 8);
    for (const s of [-1, 1]) valleyPart(parts, box(), 0, l.y, l.z + s * 3.9, 0xbcbfbe, 2 * H, 0.9, 0.25);
    for (let x = -H + 11; x <= H; x += 44) { valleyPart(parts, box(), x, l.y, l.z + 3.5, 0x8d9296, 0.3, 6.4, 0.3); valleyPart(parts, box(), x, l.y + 6, l.z + 1.6, 0x8d9296, 0.2, 0.2, 4.2); }
    const o = parts.mesh(ERA_BITS[era], 'sky-viaduct'); this.owned.push(o.geometry, o.material as THREE.Material);
    return o;
  }

  private trainMesh(kind: Exclude<TrainKind, 'none'>, era: number, life: Life): THREE.Mesh {
    const l = LINES[kind], parts = new Far(), glass = new Far(), box = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const cyl = (r0: number, h: number, rx = 0): THREE.BufferGeometry => { const c = new THREE.CylinderGeometry(r0, r0, h, 10); if (rx) c.rotateZ(rx); return c; };
    const put = (g: THREE.BufferGeometry, x: number, y: number, col: number, sx = 1, sy = 1, sz = 1, z = 0): void => valleyPart(parts, g, x, y + 0.001, l.z + z, col, sx, sy, sz);
    const pane = (x: number, y: number, w: number, h: number, d: number): void => valleyPart(glass, box(), x, y, l.z, 0xffffff, w, h, d);
    if (kind === 'electric') for (let c = 0; c < 6; c++) {
      const x = (2.5 - c) * 20.4;
      put(box(), x, 0.5, 0xd7dbdc, 19.8, 3.1, 2.9); put(box(), x, 1.15, 0x2f8f5a, 19.84, 0.28, 2.94); put(box(), x, 3.6, 0x9aa2a6, 15, 0.45, 2); put(box(), x, 0, 0x3a3f44, 16, 0.6, 2.4);
      for (let w = 0; w < 4; w++) pane(x - 7.2 + w * 4.8, 1.7, 3.2, 1, 2.98);
    } else {
      // tank-less goods engine of the 1880s: boiler, smoke box, tall stack, cab, tender; then four timber coaches
      put(cyl(0.95, 7.2, Math.PI / 2), 55, 2.1, 0x24211f); put(cyl(0.3, 2), 57, 3.9, 0x1c1a19); put(cyl(0.46, 0.4), 57, 5, 0x8a6a34); put(cyl(0.38, 0.8), 54.4, 3.3, 0x8a6a34);
      put(box(), 50.4, 0.9, 0x2c2522, 2.8, 2.9, 2.5); put(box(), 50.4, 3.8, 0x1c1a19, 3.4, 0.16, 2.8); put(box(), 54.5, 0.5, 0x3a1c16, 9.6, 0.5, 2.3); put(box(), 46, 0.8, 0x2a2320, 4.6, 1.7, 2.3);
      for (const x of [58, 55.6, 53.2, 47, 45]) for (const s of [-1, 1]) { const w = cyl(0.68, 0.2); w.rotateX(Math.PI / 2); put(w, x, 0.68, 0x181513, 1, 1, 1, s * 1.1); }
      for (let c = 0; c < 4; c++) {
        const x = 35 - c * 12.6;
        put(box(), x, 0.9, 0x6b3a22, 11.8, 2.2, 2.5); put(box(), x, 3.1, 0x3a322c, 12.3, 0.4, 2.8); put(box(), x, 0.3, 0x211c19, 9.5, 0.6, 2);
        for (let w = 0; w < 6; w++) pane(x - 4.6 + w * 1.84, 1.75, 1, 0.9, 2.58);
      }
    }
    const o = parts.mesh(ERA_BITS[era], `train-${kind}`), w = glass.mesh(ERA_BITS[era], `train-${kind}-panes`);
    w.material = life.panes = new THREE.MeshBasicMaterial({ color: this.paneDay, side: THREE.DoubleSide }); patchEraOnly(life.panes, ERA_BITS[era]); o.matrixAutoUpdate = true;
    o.position.y = l.y; o.frustumCulled = w.frustumCulled = false; o.add(w); this.owned.push(o.geometry, o.material as THREE.Material, w.geometry, life.panes);
    return o;
  }

  /** lit windows after dark (each goes on and off by itself now and then) and the red beacon on the tower */
  private windows(life: Life, p: AmbiencePack['lights'], fronts: number[], beacon: THREE.Vector3, r: () => number): THREE.Points {
    const spots: number[][] = [];
    for (let i = 0; i < fronts.length; i += 5) {
      const [x, y, z, w, h] = fronts.slice(i, i + 5), n = h > 10 ? Math.min(z < 900 ? 16 : 3, Math.ceil((w * h) / 110)) : 1;   // the front rows are the ones seen from the mountain
      for (let k = 0; k < n; k++) if (r() < p.amount) spots.push([x + (r() - 0.5) * w * 0.86, y + 1.6 + r() * Math.max(0.4, h - 3.4), z - 0.6, r(), r(), r()]);
    }
    spots.sort((u, v) => u[4] - v[4]);                                                              // any part of the list is spread over the whole town
    const pos = spots.flatMap((v) => v.slice(0, 3)), seed = spots.flatMap((v) => [v[3], v[4], v[5], 0]);
    if (p.beacon) { pos.push(beacon.x, beacon.y, beacon.z - 1); seed.push(0, 0, 0, 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { uTime: sharedUniforms.uTime, uFade: { value: 0 }, uNight: { value: 0 }, uPx: { value: 1 }, uCol: { value: new THREE.Color(p.color) } },
      vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform float uFade; uniform float uNight; uniform float uPx; uniform vec3 uCol; varying vec4 vC;
void main(){
  vec4 mv = viewMatrix * vec4(position, 1.0); float d = -mv.z;
  mv.xyz *= 1.0 - 3.0 / max(d, 10.0);                                                                    // a little in front of its wall
  gl_Position = projectionMatrix * mv;
  float t = uTime / (31.0 + 40.0 * aSeed.y) + aSeed.x, on = step(fract(sin(floor(t) * 12.9898 + aSeed.z * 78.233) * 43758.5453), 0.8) * smoothstep(0.1 * aSeed.x, 0.5 + 0.5 * aSeed.x, uNight);
  vC = vec4(mix(uCol, vec3(0.82, 0.9, 1.0), step(0.86, aSeed.z) * 0.8) * (0.8 + 0.9 * aSeed.z), on * uFade);
  gl_PointSize = clamp(1900.0 / max(d, 1.0), 1.5, 3.6) * uPx;
  if (aSeed.w > 0.5) { float p = 0.5 + 0.5 * sin(uTime * 2.1); vC = vec4(1.0, 0.07, 0.04, uFade * (0.3 + 0.9 * uNight) * p * p * 1.4); gl_PointSize = 8.0 * uPx; }
}`,
      fragmentShader: 'varying vec4 vC; void main(){ float a = smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)) * vC.a; if (a < 0.01) discard; gl_FragColor = vec4(vC.rgb * a, 1.0); }',
    });
    const o = new THREE.Points(g, m); o.name = 'valley-lights'; o.renderOrder = 1; life.lights = m; this.owned.push(g, m);
    return o;
  }

  /** quality tier: share of the smoke puffs that is drawn */
  setScale(k: number): void { for (const l of this.lives) for (const s of l.scaled) s.g.instanceCount = Math.max(1, Math.round(s.n * k)); }

  /** `a` -> `b` at `t` 0..1 (equal when no time travel runs), `night` 0..1, `px` pixels of the drawing buffer per 900 px of height */
  update(a: EraId, b: EraId, t: number, night: number, px: number): void {
    const time = sharedUniforms.uTime.value, k = THREE.MathUtils.smoothstep(t, 0.08, 0.92), dusk = Math.abs(night - this.night) > 0.002;
    if (dusk) { this.night = night; SKYLINE_TINT.copy(this.white).lerp(this.nightTint, night); }
    for (const l of this.lives) {
      const w = a === b ? (l.era === a ? 1 : 0) : l.era === a ? 1 - k : l.era === b ? k : 0, on = w > 0.004;
      for (const o of l.show) o.visible = on;
      if (!on) continue;
      for (const m of l.plumes) m.uniforms.uFade.value = w;
      if (l.lights) { l.lights.uniforms.uFade.value = w; l.lights.uniforms.uNight.value = night; l.lights.uniforms.uPx.value = px; }
      if (l.train && l.line) l.train.position.x = trainX(time, l.line);
      if (l.panes) l.panes.color.copy(this.paneDay).lerp(this.pane, night);
    }
  }
  dispose(): void { for (const o of this.owned) o.dispose(); }
}
