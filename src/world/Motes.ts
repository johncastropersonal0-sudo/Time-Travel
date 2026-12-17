import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { overgrowth as OG } from '../config/overgrowth.js';
import type { MoteKind } from '../packs/schema';

/** how each kind of speck looks and moves. `opaque` 0 glows, 1 is a solid fleck; `blink` is sharpness and speed of its pulse */
interface Look { box: [number, number, number]; lift: number; vel: [number, number, number]; wander: number; size: number; maxPx: number; blink: [number, number]; gain: number; opaque: number; a: number[]; b: number[] }
const P = OG.atmosphere.pollen as { count: number; size: number; drift: number };
const LOOKS: Record<Exclude<MoteKind, 'none'>, Look> = {
  // pollen and glowing spores of the Reclaimed Future
  spores: { box: [36, 14, 36], lift: 3, vel: [0.12, 0.05, 0.1], wander: (1 + 4 * P.drift) * 0.6, size: P.size * 900, maxPx: 7, blink: [1, 1], gain: 0.9, opaque: 0, a: [1, 0.92, 0.55], b: [0.7, 1, 0.6] },
  // dust that catches the low sun
  dust: { box: [20, 9, 20], lift: 1.4, vel: [0.06, -0.02, 0.05], wander: 0.7, size: 14, maxPx: 4, blink: [1, 0.7], gain: 0.5, opaque: 0, a: [1, 0.9, 0.72], b: [1, 0.8, 0.55] },
  // fireflies keep near the ground and glow in slow pulses
  fireflies: { box: [34, 4.4, 34], lift: -0.1, vel: [0, 0, 0], wander: 2.2, size: 60, maxPx: 13, blink: [5, 0.45], gain: 1.5, opaque: 0, a: [0.72, 1, 0.22], b: [0.95, 1, 0.38] },
  // soot and ash from the valley's chimneys
  ash: { box: [34, 16, 34], lift: 3, vel: [0.5, -0.32, 0.24], wander: 0.9, size: 26, maxPx: 5, blink: [0, 1], gain: 0.62, opaque: 1, a: [0.2, 0.19, 0.18], b: [0.45, 0.43, 0.41] },
};

/**
 * Specks in the air around the player: one wrap-around volume that follows the camera, animated entirely in the vertex shader and
 * shared by all kinds (the look is a set of uniforms, so a change of era allocates nothing). At amount 0 nothing is drawn.
 */
export class Motes {
  readonly points: THREE.Points;
  private kind: MoteKind = 'none';
  private drawn = -1; private budget = 1;
  private u = {
    uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uTime: { value: 0 }, uBox: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: 0 }, uVel: { value: new THREE.Vector3() }, uWander: { value: 0 },
    uSize: { value: new THREE.Vector2() }, uBlink: { value: new THREE.Vector2() }, uOpaque: { value: 0 }, uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() },
  };
  private mat: THREE.ShaderMaterial;

  constructor() {
    const rnd = mulberry32(5150), n = P.count, seed = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) seed[i] = rnd();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: this.u,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,     // premultiplied: alpha 0 adds light, alpha 1 covers
      vertexShader: `attribute vec4 aSeed; uniform vec3 uCam; uniform float uTime; uniform float uAmt; uniform vec3 uBox; uniform float uLift; uniform vec3 uVel; uniform float uWander; uniform vec2 uSize; uniform vec2 uBlink; uniform vec3 uColA; uniform vec3 uColB; varying float vA; varying vec3 vC;
void main(){
  vec3 p = aSeed.xyz * uBox + uVel * uTime * (0.6 + aSeed.w);
  p += vec3(sin(uTime * 0.31 + aSeed.w * 40.0), sin(uTime * 0.23 + aSeed.x * 30.0) * 0.6, cos(uTime * 0.27 + aSeed.z * 20.0)) * uWander;
  vec3 c = uCam + vec3(0.0, uLift, 0.0);
  p = mod(p - c + uBox * 0.5, uBox) - uBox * 0.5;
  vec4 mv = viewMatrix * vec4(c + p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize.x * (0.6 + aSeed.w) / -mv.z, 1.0, uSize.y);
  float tw = pow(0.5 + 0.5 * sin(uTime * uBlink.y * (0.8 + aSeed.z * 2.0) + aSeed.w * 30.0), uBlink.x), r = length(p);
  vA = uAmt * tw * smoothstep(0.4, 2.0, r) * (1.0 - smoothstep(0.39 * uBox.x, 0.5 * uBox.x, r));
  vC = mix(uColA, uColB, fract(aSeed.w * 7.0));
}`,
      fragmentShader: `uniform float uOpaque; varying float vA; varying vec3 vC; void main(){ float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vA; gl_FragColor = vec4(vC * a, a * uOpaque); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 6; this.points.name = 'motes';
  }

  /** quality tier: fraction of the particle budget that may be drawn */
  setScale(k: number): void { this.budget = k; this.drawn = -1; }

  private look(kind: Exclude<MoteKind, 'none'>): void {
    const l = LOOKS[kind], u = this.u;
    u.uBox.value.fromArray(l.box); u.uLift.value = l.lift; u.uVel.value.fromArray(l.vel); u.uWander.value = l.wander; u.uSize.value.set(l.size, l.maxPx);
    u.uBlink.value.fromArray(l.blink); u.uOpaque.value = l.opaque; u.uColA.value.fromArray(l.a).multiplyScalar(l.gain); u.uColB.value.fromArray(l.b).multiplyScalar(l.gain);
  }

  /** `share` of the budget is in the air, faded by `fade` while eras change; `time` may run backwards */
  update(cam: THREE.Vector3, kind: MoteKind, share: number, fade: number, time: number): void {
    this.points.visible = kind !== 'none' && share * fade > 0.004;
    if (!this.points.visible) return;
    if (kind !== this.kind) { this.kind = kind; this.look(kind as Exclude<MoteKind, 'none'>); }
    const n = Math.max(1, Math.round(P.count * this.budget * share));
    if (n !== this.drawn) { this.drawn = n; this.points.geometry.setDrawRange(0, n); }
    this.u.uAmt.value = fade; this.u.uTime.value = time; this.u.uCam.value.copy(cam);
  }
  dispose(): void { this.points.geometry.dispose(); this.mat.dispose(); }
}
