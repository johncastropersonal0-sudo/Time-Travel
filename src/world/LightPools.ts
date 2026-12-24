import * as THREE from 'three';
import { sharedUniforms } from '../materials/Weathering';

/** Lamps shine only in the eras whose bits are set (1 modern, 2 Edo, 4 Meiji, 8 2126). */
export interface PoolSpot { at: THREE.Vector3; r: number; mask: number }

/**
 * Lantern light without lights: after dusk every lantern and lamp has a soft pool of light on the ground and a halo round its flame. The pools are
 * small sheets draped over the ground, merged into one mesh, which MULTIPLY what is under them, so stone, moss and wet leaves keep their pattern.
 * One draw call for the pools and one for the halos, and none by day; only the few lights next to the player are real (main.ts).
 */
export class LightPools {
  readonly group = new THREE.Group();
  private lit: THREE.BufferAttribute; private haloLit: THREE.BufferAttribute; private per: number;
  private seen = -1;
  private u = { uAmt: { value: 0 }, uCol: { value: new THREE.Color(1, 0.6, 0.28) }, uPx: { value: 900 }, uFogK: { value: 0.01 }, uSteady: { value: 0 }, uTime: sharedUniforms.uTime, uEraA: sharedUniforms.uEraA, uEraB: sharedUniforms.uEraB, uEraMix: sharedUniforms.uEraMix };

  constructor(private spots: PoolSpot[], ground: (x: number, z: number) => number) {
    const N = 7, per = N * N, n = spots.length, pos = new Float32Array(n * per * 3), uv = new Float32Array(n * per * 3), lit = new Float32Array(n * per).fill(1), idx: number[] = []; this.per = per;
    spots.forEach((s, i) => {
      for (let j = 0; j < per; j++) {
        const u = (j % N) / (N - 1) * 2 - 1, v = Math.floor(j / N) / (N - 1) * 2 - 1, o = (i * per + j) * 3, x = s.at.x + u * s.r, z = s.at.z + v * s.r;
        pos.set([x, Math.min(ground(x, z), s.at.y - 0.4) + 0.05, z], o); uv.set([u, v, s.mask], o);
      }
      for (let b = 0; b < N - 1; b++) for (let a = 0; a < N - 1; a++) { const q = i * per + b * N + a; idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1); }
    });
    const g = new THREE.BufferGeometry(); this.lit = new THREE.BufferAttribute(lit, 1);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aUv', new THREE.BufferAttribute(uv, 3)); g.setAttribute('aLit', this.lit); g.setIndex(idx);
    const common = `uniform float uAmt, uTime, uEraA, uEraB, uEraMix, uFogK, uSteady; attribute float aLit; varying float vK;
float bit(float m, float i) { return mod(floor(m / exp2(i) + 0.01), 2.0); }
float shine(float mask, vec3 p) { return aLit * mix(bit(mask, uEraA), bit(mask, uEraB), uEraMix) * mix(0.88 + 0.12 * sin(uTime * 5.3 + p.x * 3.1) * sin(uTime * 3.1 + p.z * 2.3), 1.0, uSteady); }`;
    const pools = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: this.u, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,       // what is there x (1 + light)
      vertexShader: `${common} attribute vec3 aUv; varying vec2 vP;
void main() { vP = aUv.xy; vec4 mv = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vK = uAmt * shine(aUv.z, floor(position * 0.2)) * exp(mv.z * uFogK); }`,
      fragmentShader: 'uniform vec3 uCol; varying vec2 vP; varying float vK; void main() { float d = dot(vP, vP); if (d > 1.0) discard; float f = (1.0 - d); gl_FragColor = vec4(uCol * f * f * vK * 9.0, 1.0); }',
    }));
    pools.name = 'light-pools'; pools.renderOrder = 3; pools.frustumCulled = false;
    const hp = new Float32Array(n * 3), hm = new Float32Array(n); spots.forEach((s, i) => { hp.set([s.at.x, s.at.y, s.at.z], i * 3); hm[i] = s.mask; });
    const h = new THREE.BufferGeometry(); this.haloLit = new THREE.BufferAttribute(new Float32Array(n).fill(1), 1);
    h.setAttribute('position', new THREE.BufferAttribute(hp, 3)); h.setAttribute('aMask', new THREE.BufferAttribute(hm, 1)); h.setAttribute('aLit', this.haloLit);
    const halos = new THREE.Points(h, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: this.u, blending: THREE.AdditiveBlending,
      vertexShader: `${common} attribute float aMask; uniform float uPx;
void main() { vec4 mv = viewMatrix * vec4(position, 1.0); mv.z += 0.35; gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uPx * 1.5 / max(0.5, -mv.z), 2.0, 320.0); vK = uAmt * shine(aMask, position) * exp(mv.z * uFogK) * smoothstep(0.6, 2.5, -mv.z); }`,
      fragmentShader: 'uniform vec3 uCol; varying float vK; void main() { float d = 2.0 * length(gl_PointCoord - 0.5); float f = max(0.0, 1.0 - d); gl_FragColor = vec4(uCol * f * f * f * vK * 0.5, 1.0); }',
    }));
    halos.name = 'light-halos'; halos.renderOrder = 5; halos.frustumCulled = false;
    this.group.add(pools, halos); this.group.name = 'lantern-light'; this.group.visible = false;
  }

  /** `off` is the lanterns' snuffed state (1 = out); they come first in the list */
  update(amount: number, color: THREE.Color, fog: number, height: number, off: THREE.InstancedBufferAttribute, steady: boolean): void {
    this.u.uAmt.value = amount; this.group.visible = amount > 0.01; if (!this.group.visible) return;
    this.u.uCol.value.copy(color); this.u.uFogK.value = fog * 1.6; this.u.uPx.value = height; this.u.uSteady.value = steady ? 1 : 0;
    if (off.version !== this.seen) {
      this.seen = off.version; const a = off.array as ArrayLike<number>;
      for (let i = 0; i < off.count && i < this.spots.length; i++) { const v = a[i] > 0.5 ? 0 : 1; this.haloLit.setX(i, v); for (let j = 0; j < this.per; j++) this.lit.setX(i * this.per + j, v); }
      this.lit.needsUpdate = this.haloLit.needsUpdate = true;
    }
  }
}
