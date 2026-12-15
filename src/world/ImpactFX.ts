import * as THREE from 'three';

/** Pooled dust puffs and flying splinters for falling gate and roof parts. One Points draw call; the CPU only writes on impact. */
export class ImpactFX {
  readonly points: THREE.Points;
  private n = 480; private head = 0;
  private born: THREE.BufferAttribute; private pos: THREE.BufferAttribute; private vel: THREE.BufferAttribute; private kind: THREE.BufferAttribute;
  private u = { uT: { value: 0 }, uScale: { value: 600 } };
  constructor() {
    const g = new THREE.BufferGeometry(), f = (k: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(this.n * k), k);
    this.pos = f(3); this.vel = f(3); this.born = f(1); this.kind = f(1); (this.born.array as Float32Array).fill(-100);
    g.setAttribute('position', this.pos); g.setAttribute('aVel', this.vel); g.setAttribute('aBorn', this.born); g.setAttribute('aKind', this.kind);
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aVel; attribute float aBorn; attribute float aKind; uniform float uT; uniform float uScale; varying float vL; varying float vK;
void main(){ float t = uT - aBorn, life = mix(2.2, 1.1, aKind); vL = t / life; vK = aKind;
 vec3 p = position + (aKind > 0.5 ? aVel * t + vec3(0.0, -4.9 * t * t, 0.0) : aVel * (1.0 - exp(-2.5 * t)) / 2.5 + vec3(0.0, 0.12 * t, 0.0));
 vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
 float s = aKind > 0.5 ? 0.06 : 0.35 + 1.3 * sqrt(clamp(vL, 0.0, 1.0)); gl_PointSize = vL < 0.0 || vL > 1.0 ? 0.0 : min(s * uScale / max(-mv.z, 0.3), 260.0); if (vL < 0.0 || vL > 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `varying float vL; varying float vK; void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q) * 2.0;
 if (vK > 0.5) { if (abs(q.x) > 0.14) discard; gl_FragColor = vec4(0.22, 0.13, 0.07, 1.0 - vL * vL); return; }
 float a = smoothstep(1.0, 0.1, d) * 0.26 * (1.0 - vL) * smoothstep(0.0, 0.08, vL); gl_FragColor = vec4(vec3(0.34, 0.3, 0.23), a); }`,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.name = 'impact-fx'; this.points.renderOrder = 5;
  }
  burst(x: number, y: number, z: number, size: number): void {
    const put = (kind: number, spread: number, vy: number, v: number): void => {
      const i = this.head; this.head = (this.head + 1) % this.n; const a = Math.random() * 6.283, s = v * (0.4 + Math.random());
      this.pos.setXYZ(i, x + (Math.random() - 0.5) * spread, y, z + (Math.random() - 0.5) * spread * 0.5); this.vel.setXYZ(i, Math.cos(a) * s, vy * (0.4 + Math.random()), Math.sin(a) * s); this.born.setX(i, this.u.uT.value); this.kind.setX(i, kind);
    };
    for (let i = 0; i < 9; i++) put(0, size * 0.8, 0.5, 1.1);
    for (let i = 0; i < 12; i++) put(1, size * 0.5, 2.6, 1.7);
    this.pos.needsUpdate = this.vel.needsUpdate = this.born.needsUpdate = this.kind.needsUpdate = true;
  }
  update(dt: number, h: number): void { this.u.uT.value += dt; this.u.uScale.value = h * 0.7; }
}
