import * as THREE from 'three';
import { sharedUniforms } from '../materials/Weathering';
import { MOODS, type Mood } from '../packs/schema';
import type { World } from '../world/World';

/**
 * The fire guardian: a spirit of blue foxfire with a face, thin arms and a body that thins out into smoke. It floats ahead to show the
 * way, comes closer to speak, and shows five moods. It is one quad that turns to the camera; the whole figure is drawn in the fragment
 * shader from the numbers below. A mood is a full set of those numbers, and a change of mood eases every one of them, so the shape, the
 * face, the arms and the colours always pass smoothly into each other.
 */

/** metres per unit of the drawing (the head is about 0.62 units wide) */
const SIZE = 0.62;
/** the quad: half width, lowest and highest point, in units */
const HALF = 1.2, LOW = -1.5, HIGH = 1.85;

interface Look {
  /** height of the flames on the head; how much they and the body waver, how fast; how far they hang outwards */ flame: number; waver: number; speed: number; droop: number;
  glow: number;
  /** eyes: how far open, how big, slant (above 0: sharp and angry, below 0: worried), 1 = closed into happy arcs, softness of the edge */ open: number; big: number; slant: number; arc: number; soft: number;
  /** mouth: above 0 smiles, below 0 droops; how far open; half its width; how much the line trembles */ smile: number; gape: number; wide: number; tremble: number;
  /** elbow and hand, from the middle of the head (the other side is mirrored) */ ex: number; ey: number; hx: number; hy: number;
  sparks: number;
  /** used by the movement, not by the shader: height and speed of the bobbing, shivering, metres higher or lower, size */ bob: number; rate: number; shiver: number; lift: number; scale: number;
  /** colours, linear: inside of the body, body, hottest parts and rims, air around it */ deep: RGB; mid: RGB; hot: RGB; aura: RGB;
}
type RGB = [number, number, number];

const LOOKS: Record<Mood, Look> = {
  calm: {
    flame: 1, waver: 0.45, speed: 1, droop: 0, glow: 1, open: 1, big: 1, slant: 0, arc: 0, soft: 0.2, smile: 0.65, gape: 0, wide: 0.075, tremble: 0,
    ex: 0.5, ey: -0.66, hx: 0.74, hy: -0.4, sparks: 0.6, bob: 0.06, rate: 1.5, shiver: 0, lift: 0, scale: 1,
    deep: [0.006, 0.085, 0.62], mid: [0.02, 0.36, 1.5], hot: [0.42, 1.35, 2.0], aura: [0.03, 0.5, 0.78],
  },
  happy: {
    flame: 1.3, waver: 0.5, speed: 1.5, droop: 0, glow: 1.12, open: 1, big: 1.12, slant: 0, arc: 1, soft: 0.14, smile: 1.15, gape: 0.75, wide: 0.135, tremble: 0,
    ex: 0.62, ey: -0.42, hx: 0.78, hy: 0.2, sparks: 1.4, bob: 0.17, rate: 5.6, shiver: 0, lift: 0.05, scale: 1.05,
    deep: [0.62, 0.17, 0.006], mid: [1.55, 0.68, 0.05], hot: [2.1, 1.5, 0.5], aura: [0.85, 0.48, 0.09],
  },
  worried: {
    flame: 0.8, waver: 1.6, speed: 2.1, droop: 0.15, glow: 0.95, open: 1.1, big: 1, slant: -0.42, arc: 0, soft: 0.17, smile: -0.45, gape: 0.06, wide: 0.085, tremble: 1,
    ex: 0.66, ey: -0.72, hx: 0.42, hy: -0.12, sparks: 0.3, bob: 0.035, rate: 3.1, shiver: 0.012, lift: -0.02, scale: 0.95,
    deep: [0.035, 0.18, 0.66], mid: [0.17, 0.52, 1.4], hot: [0.46, 1.05, 1.85], aura: [0.14, 0.42, 0.78],
  },
  sad: {
    flame: 0.62, waver: 0.3, speed: 0.55, droop: 1, glow: 0.85, open: 0.78, big: 1.06, slant: -0.5, arc: 0, soft: 0.22, smile: -0.95, gape: 0, wide: 0.09, tremble: 0.2,
    ex: 0.42, ey: -0.6, hx: 0.36, hy: -1.02, sparks: 0, bob: 0.03, rate: 0.9, shiver: 0, lift: -0.2, scale: 0.86,
    deep: [0.003, 0.016, 0.17], mid: [0.01, 0.07, 0.56], hot: [0.06, 0.3, 1.05], aura: [0.012, 0.09, 0.34],
  },
  angry: {
    flame: 1.75, waver: 0.95, speed: 2.4, droop: -0.2, glow: 1.2, open: 1, big: 1.12, slant: 0.85, arc: 0, soft: 0.07, smile: -0.95, gape: 0.3, wide: 0.1, tremble: 0,
    ex: 0.74, ey: -0.6, hx: 0.76, hy: -0.1, sparks: 2, bob: 0.03, rate: 4.2, shiver: 0.008, lift: 0.06, scale: 9,
    deep: [0.3, 0.004, 0.004], mid: [1.5, 0.03, 0.01], hot: [2.3, 0.34, 0.05], aura: [0.85, 0.05, 0.015],
  },
};
const NUMBERS = ['flame', 'waver', 'speed', 'droop', 'glow', 'open', 'big', 'slant', 'arc', 'soft', 'smile', 'gape', 'wide', 'tremble', 'ex', 'ey', 'hx', 'hy', 'sparks', 'bob', 'rate', 'shiver', 'lift', 'scale'] as const;
const SHADER_NUMBERS = 19, COLOURS = ['deep', 'mid', 'hot', 'aura'] as const;
const K = Object.fromEntries(NUMBERS.map((n, i) => [n, i])) as Record<(typeof NUMBERS)[number], number>;
const packed = (l: Look): Float32Array => Float32Array.from([...NUMBERS.map((n) => l[n]), ...COLOURS.flatMap((c) => l[c])]);
const TARGETS = Object.fromEntries(MOODS.map((m) => [m, packed(LOOKS[m])])) as Record<Mood, Float32Array>;

const DEFINES = NUMBERS.slice(0, SHADER_NUMBERS).map((n, i) => `#define k_${n} uK[${i}]`).join('\n');

const VERT = `uniform vec4 uBody; uniform vec3 uSquash; varying vec2 vP; varying float vNear;
void main(){
  vP = position.xy;
  vec3 at = modelMatrix[3].xyz, to = cameraPosition - at; to.y = 0.0;
  vec3 f = normalize(to + vec3(1e-4, 0.0, 0.0)), r = vec3(f.z, 0.0, -f.x);
  vec2 p = position.xy * uSquash.xy; float c = cos(uBody.z), s = sin(uBody.z); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) * uSquash.z;
  vec4 mv = viewMatrix * vec4(at + r * p.x + vec3(0.0, p.y, 0.0), 1.0);
  vNear = smoothstep(0.5, 1.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = `uniform sampler2D uLattice; uniform float uK[${SHADER_NUMBERS}]; uniform vec3 uC[4]; uniform vec2 uClock; uniform vec4 uFace; uniform vec4 uBody;
varying vec2 vP; varying float vNear;
${DEFINES}
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return textureLod(uLattice, (i + f + 0.5) / 256.0, 0.0).r; }
float fbm(vec2 p){ return vn(p) * 0.65 + vn(p * 2.1 + 7.3) * 0.35; }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
const vec4 TONGUE[6] = vec4[6](vec4(-0.27, 0.26, 0.06, -0.15), vec4(-0.165, 0.46, 0.085, -0.10), vec4(-0.02, 0.80, 0.12, 0.08), vec4(0.10, 0.54, 0.09, 0.11), vec4(0.205, 0.36, 0.07, 0.16), vec4(0.29, 0.17, 0.05, 0.14));   // foot, height, half width, lean
void main(){
  vec2 p = vP; float t = uClock.x, fl = uClock.y;
  float up = smoothstep(0.02, 0.95, p.y), dn = clamp((-p.y - 0.22) / 1.05, 0.0, 1.0), side = p.x < 0.0 ? -1.0 : 1.0;
  float n = fbm(vec2(p.x * 3.1 + 11.0, p.y * 2.5 - fl * 1.9)) - 0.5;
  vec2 q = p;
  q.x += n * (0.36 * up + 0.3 * dn) * (0.45 + k_waver) + 0.045 * k_waver * sin(p.y * 6.0 - fl * 3.4) * (0.25 + up + dn);
  q.x += 0.12 * sin(t * 1.5 + dn * 4.4) * dn + uBody.x * (0.75 * dn * dn + 0.4 * up);                                   // the tail swings, and everything trails behind when it flies
  // head and body
  float d = length(vec2(mix(q.x, p.x, 0.6), q.y) * vec2(1.0, 1.04)) - 0.345;
  float b = clamp((-q.y - 0.2) / 1.05, 0.0, 1.0), w = mix(0.12, 0.21, smoothstep(0.0, 0.3, b)) * pow(1.0 - b, 0.9);
  d = smin(d, max((abs(q.x) - w) * 0.95, max(q.y + 0.14, -1.25 - q.y)), 0.11);
  float trunk = d;
  // flames on the head
  float fy = q.y + k_droop * 2.1 * q.x * q.x;                                                                             // without strength they hang over
  for (int i = 0; i < 6; i++) {
    vec4 g = TONGUE[i]; float fi = float(i), foot = sqrt(max(0.115 - g.x * g.x, 0.0)) - 0.08, h = g.y * k_flame + 0.08;
    float u = (fy - foot) / h, lean = g.w + k_droop * (g.w < 0.0 ? -0.3 : 0.3), x = g.x + lean * u * u * min(1.0, 0.45 + 0.55 * k_flame) + 0.055 * (0.5 + k_waver) * sin(fl * 2.7 + fi * 2.1 - u * 2.0) * u;
    d = smin(d, max((abs(q.x - x) - g.z * pow(clamp(1.0 - u, 0.0, 1.0), 0.75) * (0.75 + 0.25 * k_flame)) * 0.85, max(-u, u - 1.0) * h), 0.045);
  }
  // arms: a bent line from the shoulder to the hand, thin, ending in a small flame
  vec2 a = vec2(abs(p.x), p.y), A = vec2(0.1, -0.4), B = vec2(k_ex, k_ey), H = vec2(k_hx, k_hy); float ph = side * 0.9;
  H += vec2(0.03 * sin(t * 1.3 + ph), 0.04 * sin(t * 1.7 + ph * 1.3)) + k_arc * vec2(0.04 * sin(t * 7.0 + ph), 0.07 * sin(t * 8.2 + ph)) + uFace.w * vec2(0.05, 0.06) * sin(t * 4.3 + ph * 2.0);
  B.y += 0.025 * sin(t * 1.1 + ph) + uBody.y * 0.1;
  H += uBody.y * vec2(0.2 * sin(t * 9.0 + ph * 2.0), 0.12 * cos(t * 9.0 + ph * 2.0));                                      // waving
  float arm = 1e3, along = 0.0; vec2 s0 = A;
  for (int i = 1; i <= 10; i++) {
    float v = float(i) * 0.1; vec2 s1 = mix(mix(A, B, v), mix(B, H, v), v), e = s1 - s0, r = a - s0; float k = clamp(dot(r, e) / dot(e, e), 0.0, 1.0), l = length(r - e * k);
    if (l < arm) { arm = l; along = v - 0.1 + 0.1 * k; } s0 = s1;
  }
  arm -= mix(0.058, 0.02, along) + 0.026 * exp(-pow((along - 0.94) * 9.0, 2.0)) + n * 0.05 * along;
  vec2 tip = a - H; float lick = max(abs(tip.x + n * 0.12 + 0.02 * sin(fl * 3.0 + ph)) - 0.04 * (1.0 - clamp(tip.y / 0.2, 0.0, 1.0)), max(-tip.y, tip.y - 0.2));
  d = smin(d, min(arm, lick), 0.06);

  // the fire itself: dark inside so that the face stands out, bright at the rim, streaks running upwards
  float soft = 0.012 + 0.05 * max(up, dn), body = smoothstep(soft, -soft, d), in_ = max(-d, 0.0);
  float streak = smoothstep(0.5, 0.85, fbm(vec2(q.x * 7.0, q.y * 3.0 - fl * 2.6))), tips = clamp(0.35 + up + dn, 0.0, 1.0);
  float heart = max(smoothstep(0.02, 0.17, in_) * 0.85, smoothstep(0.31, 0.16, length(p * vec2(1.0, 1.15))) * 0.95);
  vec3 c = mix(uC[1], uC[0], heart);
  c += uC[2] * (0.6 * exp(-abs(d) * 30.0) + 0.42 * streak * tips) * (0.85 + 0.5 * n) * (1.0 - 0.6 * heart);
  float a0 = body * mix(0.94, 0.28, smoothstep(0.35, 1.0, dn)) * mix(1.0, 0.6, smoothstep(0.6, 1.0, p.y / (0.4 + 0.75 * max(k_flame, 0.3))));
  // air around it, faded out before the quad ends
  float spire = length(vec2(p.x, p.y - clamp(p.y, -0.7, 0.2 + 0.6 * k_flame))) - 0.2, o = max(smin(min(trunk, spire), arm, 0.3), 0.0), edge = smoothstep(1.0, 0.7, abs(p.x) / ${HALF.toFixed(2)}) * smoothstep(${HIGH.toFixed(2)}, 1.2, p.y) * smoothstep(${LOW.toFixed(2)}, -1.0, p.y);
  float air = (0.3 * exp(-max(d, 0.0) * 16.0) + 0.3 * exp(-o * 5.5) + 0.16 * exp(-o * 2.4)) * (0.8 + 0.7 * n) * edge * (1.0 - a0);
  vec3 col = c * a0 + uC[3] * air; float alpha = a0 + air * 0.3;
  // sparks
  if (k_sparks > 0.01) for (int i = 0; i < 5; i++) {
    float fi = float(i), life = fract(fl * 0.16 + fi * 0.37), x = (fract(fi * 0.618 + 0.21) - 0.5) * 1.1 + 0.07 * sin(t * 1.9 + fi * 2.4); vec2 e = p - vec2(x, mix(-0.7, 1.5, life));
    col += uC[2] * k_sparks * smoothstep(0.026, 0.004, length(e * vec2(1.0, 0.7))) * sin(life * 3.1416) * edge * (1.0 - a0);
  }
  // face
  vec2 f = p - uFace.xy * vec2(0.11, 0.07) - vec2(0.0, 0.01);
  vec2 e = vec2(abs(f.x) - 0.128, f.y - 0.03), r = vec2(0.066, 0.094) * k_big; float lid = k_open * uFace.z; r.y *= max(lid, 0.06);
  float ed = length(e / r) - 1.0, eye = smoothstep(k_soft, -k_soft, ed);
  eye *= smoothstep(-0.012, 0.012, r.y * (1.0 - 0.6 * abs(k_slant)) + k_slant * 1.15 * e.x - e.y);                                // the upper lid, slanted by the mood
  eye *= smoothstep(-0.1, 0.1, length((e + vec2(0.0, r.y * 0.95)) / (r * vec2(1.12, 1.0))) - 1.1 * k_arc + 0.12);
  float halo = exp(-max(ed, 0.0) * 1.5) * 0.3 * smoothstep(0.05, 0.5, lid);
  vec2 m = f - vec2(0.0, -0.135); float u = m.x / k_wide, y = k_smile * (u * u - 0.4) * 0.05 + k_tremble * 0.009 * sin(u * 7.0 + t * 9.0), gape = (k_gape + uFace.w) * 0.105 * max(1.0 - u * u, 0.0);
  float md = max(max(m.y - y - 0.012, y - gape - 0.012 - m.y), (abs(u) - 1.0) * k_wide), mouth = smoothstep(0.009, -0.005, md), light = clamp(eye + mouth, 0.0, 1.0) * body;
  vec3 white = mix(vec3(1.0), uC[2] / max(max(uC[2].r, uC[2].g), uC[2].b), 0.22);
  col = mix(col, white * 2.1, light) + white * (halo + 0.2 * exp(-max(md, 0.0) * 30.0)) * body * 0.55; alpha = max(alpha, light);
  float k = k_glow * vNear * uBody.w;
  gl_FragColor = vec4(col * k, clamp(alpha, 0.0, 1.0) * min(k, 1.0));
}`;

const { damp, clamp } = THREE.MathUtils;

export class Guardian {
  readonly mesh: THREE.Mesh;
  /** what it shows now */
  mood: Mood = 'calm';
  private now = TARGETS.calm.slice();
  private mat: THREE.ShaderMaterial;
  private clock = new THREE.Vector2(0, 0); private face = new THREE.Vector4(0, 0, 1, 0); private body = new THREE.Vector4(0, 0, 0, 1); private squash = new THREE.Vector3(1, 1, 1);
  private back: Mood = 'calm'; private moodT = 0;                      // the mood it returns to, and when
  private shown = 0; private wanted = 0; private pop = 0;               // 0 hidden .. 1 there
  private at = new THREE.Vector3(); private goal = new THREE.Vector3(); private vel = new THREE.Vector3(); private tmp = new THREE.Vector3();
  private side = 1; private reach = 2.35; private acc = 1;
  /** the ending: it stays at this point instead of following the visitor (null: free again), and waves */
  private pinAt: THREE.Vector3 | null = null; private waving = 0;
  /** how much its light swells with every syllable (less with the "limit flashes" setting), and how far its mouth is open now */ voiceGlow = 0.3; get speaking(): number { return this.mouth; }
  private blinkAt = 2; private blink = 0; private glance = 4; private mouth = 0;

  constructor(private world: World) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-HALF, LOW, 0, HALF, LOW, 0, HALF, HIGH, 0, -HALF, HIGH, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uLattice: sharedUniforms.uLattice, uK: { value: this.now.subarray(0, SHADER_NUMBERS) }, uC: { value: this.now.subarray(NUMBERS.length) }, uClock: { value: this.clock }, uFace: { value: this.face }, uBody: { value: this.body }, uSquash: { value: this.squash } },
      vertexShader: VERT, fragmentShader: FRAG,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.name = 'guardian'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
  }

  /** shows a mood for some seconds (for good when none are given), then goes back to the one before */
  /** the mood it goes back to when nothing else moves it (the weather) */
  rest(mood: Mood): void { this.back = mood; if (this.moodT <= 0) this.mood = mood; }
  feel(mood: Mood, seconds = 0): void { this.mood = mood; this.moodT = seconds; if (!seconds) this.back = mood; }
  /** there or not; it grows out of a spark and shrinks back into one */
  show(on: boolean): void { this.wanted = on ? 1 : 0; }
  /** keeps it at this point (it still glides there), or lets it go with null */
  pin(p: THREE.Vector3 | null): void { if (p) { if (!this.pinAt) this.pinAt = new THREE.Vector3(); this.pinAt.copy(p); } else this.pinAt = null; }
  /** waves with both arms, or stops */
  wave(on: boolean): void { this.waving = on ? 1 : 0; }
  /** at once to a place */
  put(x: number, y: number, z: number): void { this.at.set(x, y, z); this.goal.copy(this.at); this.vel.set(0, 0, 0); this.acc = 1; }

  /**
   * `guide`: the place along the way it floats at when it has nothing to say. `close`: it comes in front of the visitor. `talk`: 0..1 how
   * far its mouth is open just now.
   */
  update(dt: number, cam: THREE.Vector3, yaw: number, guide: THREE.Vector3, close: boolean, talk: number): void {
    if (this.moodT > 0 && (this.moodT -= dt) <= 0) this.mood = this.back;
    const aim = TARGETS[this.mood], v = this.now, ease = 1 - Math.exp(-dt * 4.2);
    for (let i = 0; i < v.length; i++) v[i] += (aim[i] - v[i]) * ease;
    this.shown = damp(this.shown, this.wanted, this.wanted ? 5 : 8, dt); if (Math.abs(this.shown - this.wanted) < 0.004) this.shown = this.wanted;
    this.mesh.visible = this.shown > 0.01; if (!this.mesh.visible) return;
    this.clock.x += dt; this.clock.y += dt * v[K.speed];
    const t = this.clock.x, sin = Math.sin(yaw), cos = Math.cos(yaw);

    // where to: beside the line of sight when it speaks, else along the way, never far from the visitor
    if ((this.acc += dt) > 0.15) {
      this.acc = 0;
      if (close) {
        const free = (side: number, r: number): boolean => !this.world.colliders.hit(cam.x - sin * r + cos * side * r * 0.36, cam.z - cos * r - sin * side * r * 0.36, 0.3, cam.y - 1.6);
        if (!free(this.side, this.reach) || this.reach < 2.35) { const far = free(1, 2.35) ? 1 : free(-1, 2.35) ? -1 : 0; if (far) { this.side = far; this.reach = 2.35; } else this.reach = 1.5; }
      }
    }
    // an angry guardian is gigantic: it stands back so that it towers over the visitor instead of swallowing the view, and rises with its size
    const huge = Math.max(0, v[K.scale] - 1.2), back = this.reach * (1 + huge * 0.32);
    if (this.pinAt) this.goal.copy(this.pinAt);
    else if (close) this.goal.set(cam.x - sin * back + cos * this.side * back * 0.36, cam.y + 0.1 + huge * 0.9, cam.z - cos * back - sin * this.side * back * 0.36);
    else {
      const d = this.tmp.subVectors(guide, cam), l = Math.hypot(d.x, d.z);
      if (l > 8) { const x = cam.x + (d.x / l) * 6.5, z = cam.z + (d.z / l) * 6.5; this.goal.set(x, this.world.walkAt(x, z) + 1.45, z); } else this.goal.copy(guide);
    }
    if (close && !this.pinAt) this.goal.y = Math.max(this.goal.y, this.world.walkAt(this.goal.x, this.goal.z) + 0.85);
    const d = this.tmp.subVectors(this.goal, this.at), far = d.length();
    if (far > 45) { this.at.copy(this.goal); this.vel.set(0, 0, 0); this.shown = 0.02; }
    else { const k = 1 - Math.exp(-dt * (this.pinAt ? 7 : close ? 3.4 : 1.7)), step = Math.min(1, (14 * dt) / Math.max(far * k, 1e-5)); this.vel.lerp(d.multiplyScalar((k * step) / Math.max(dt, 1e-3)), 1 - Math.exp(-dt * 8)); this.at.addScaledVector(this.vel, dt); }

    // bobbing, the happy bounce with squash and stretch, shivering, a small spring when it appears
    const b = Math.sin(t * v[K.rate]), hop = clamp((v[K.bob] - 0.07) * 10, 0, 1), y = THREE.MathUtils.lerp(b, Math.abs(b) * 2 - 1, hop) * v[K.bob], flat = hop * (1 - Math.abs(b)), sh = v[K.shiver];
    this.mesh.position.set(this.at.x + sh * Math.sin(t * 41), this.at.y + y + v[K.lift], this.at.z + sh * Math.sin(t * 37 + 1)); this.mesh.updateMatrix();
    this.pop = damp(this.pop, this.shown, 6, dt);
    const s = SIZE * v[K.scale] * this.shown * (1 + 1.1 * (this.shown - this.pop)), wide = 1 + 0.16 * flat * flat;
    this.squash.set(wide, 1 / wide, s);

    // seen from the visitor: sideways speed bends the body, the head turns to what matters
    const tx = cam.x - this.at.x, tz = cam.z - this.at.z, tl = Math.max(Math.hypot(tx, tz), 1e-3), rx = tz / tl, rz = -tx / tl;
    this.body.x = damp(this.body.x, clamp((this.vel.x * rx + this.vel.z * rz) * 0.16, -0.7, 0.7), 7, dt);
    this.body.z = damp(this.body.z, clamp(-this.body.x * 0.25, -0.2, 0.2) + 0.035 * Math.sin(t * 0.8), 6, dt); this.body.w = this.shown; this.body.y = damp(this.body.y, this.waving, 8, dt);
    this.glance -= dt; if (this.glance < -1.6) this.glance = 3 + Math.random() * 3;
    const gx = guide.x - this.at.x, gz = guide.z - this.at.z, gl = Math.hypot(gx, gz), away = this.glance < 0 && gl > 0.6 ? clamp((gx * rx + gz * rz) / gl, -1, 1) : 0;
    this.face.x = damp(this.face.x, away * 0.9 + 0.12 * Math.sin(t * 0.6), 6, dt);
    this.face.y = damp(this.face.y, clamp((cam.y - this.at.y) / tl, -0.8, 0.8) + 0.08 * Math.sin(t * 0.9) - 0.35 * v[K.droop], 5, dt);
    this.blinkAt -= dt; if (this.blinkAt < 0) { this.blinkAt = Math.random() < 0.2 ? 0.28 : 2 + Math.random() * 3.5; this.blink = 1; }
    this.blink = Math.max(0, this.blink - dt * 6.5); this.face.z = 1 - Math.sin(Math.min(1, this.blink) * Math.PI) * 0.96 * (1 - clamp(v[K.arc], 0, 1));
    { const c = NUMBERS.length + 6; this.light.setRGB(v[c], v[c + 1], v[c + 2]); this.light.multiplyScalar(1 / Math.max(this.light.r, this.light.g, this.light.b, 0.01)); }      // its hottest colour
    this.mouth = damp(this.mouth, talk, 22, dt); this.face.w = this.mouth; this.body.w = this.shown * (1 + this.voiceGlow * this.mouth);
  }

  /** for the automated checks: numbers that a mood has fully reached */
  settled(): boolean { const aim = TARGETS[this.mood]; return this.now.every((x, i) => Math.abs(x - aim[i]) < 0.03); }
  get place(): THREE.Vector3 { return this.mesh.position; }
  /** the colour of the light it throws on what is near it */
  readonly light = new THREE.Color();
  get visible(): boolean { return this.mesh.visible && this.shown > 0.5; }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); }
}
