import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';
import { overgrowth as OG } from '../config/overgrowth.js';

/**
 * Floating pollen and glowing spores for the Reclaimed Future: a camera-centred wrap-around volume of soft additive
 * motes, all animated in the vertex shader (no CPU work per particle). `setAmount(0..1)` fades them in with the
 * timelapse; below a tiny amount the points are not drawn at all.
 */
export class Pollen {
  readonly points: THREE.Points;
  private u = { uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uTime: sharedUniforms.uTime };
  private mat: THREE.ShaderMaterial;
  private n = 0;

  constructor() {
    const P = OG.atmosphere.pollen as { count: number; size: number; drift: number };
    const rnd = mulberry32(5150), n = P.count, seed = new Float32Array(n * 4), pos = new Float32Array(n * 3);
    for (let i = 0; i < n * 4; i++) seed[i] = rnd();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uCam: this.u.uCam, uAmt: this.u.uAmt, uTime: this.u.uTime, uSize: { value: P.size * 900 }, uDrift: { value: P.drift } },
      vertexShader: `attribute vec4 aSeed; uniform vec3 uCam; uniform float uTime; uniform float uAmt; uniform float uSize; uniform float uDrift; varying float vA; varying vec3 vC;
void main(){
  vec3 box = vec3(36.0, 14.0, 36.0);
  vec3 p = aSeed.xyz * box + vec3(0.12, 0.05, 0.1) * uTime * (0.6 + aSeed.w);
  p += vec3(sin(uTime * 0.31 + aSeed.w * 40.0), sin(uTime * 0.23 + aSeed.x * 30.0) * 0.6, cos(uTime * 0.27 + aSeed.z * 20.0)) * (1.0 + 4.0 * uDrift) * 0.6;
  vec3 c = uCam + vec3(0.0, 3.0, 0.0);
  p = mod(p - c + box * 0.5, box) - box * 0.5;
  vec4 mv = viewMatrix * vec4(c + p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * (0.6 + aSeed.w) / -mv.z, 1.0, 7.0);
  float tw = 0.5 + 0.5 * sin(uTime * (0.8 + aSeed.z * 2.0) + aSeed.w * 30.0);
  vA = uAmt * tw * smoothstep(0.4, 2.0, length(p)) * (1.0 - smoothstep(14.0, 18.0, length(p)));
  vC = mix(vec3(1.0, 0.92, 0.55), vec3(0.7, 1.0, 0.6), fract(aSeed.w * 7.0));
}`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vC * a * vA * 0.9, 1.0); }`,
    });
    this.n = n;
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 6; this.points.name = 'pollen';
  }

  /** quality tier: fraction of the particle budget that is drawn */
  setScale(k: number): void { this.points.geometry.setDrawRange(0, Math.max(1, Math.round(this.n * k))); }

  setAmount(a: number): void { this.u.uAmt.value = a; this.points.visible = a > 0.01; }
  update(cam: THREE.Vector3): void { if (this.points.visible) this.u.uCam.value.copy(cam); }
  dispose(): void { this.points.geometry.dispose(); this.mat.dispose(); }
}
