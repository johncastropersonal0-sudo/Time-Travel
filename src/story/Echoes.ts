import * as THREE from 'three';
import { ECHO, ECHOES, ECHO_ALL } from '../data/plusText';
import { sharedUniforms } from '../materials/Weathering';
import type { Text } from '../packs/schema';
import type { Things } from '../ui/Things';
import { freeSpot } from '../world/Spots';
import type { World } from '../world/World';

const PLUS = 'fushimi.plus', FOUND = 'fushimi.echoes', AT = ['lookout', 'senbon', 'yotsutsuji', 'okusha'];
const num = (k: string): number => { try { return Number(localStorage.getItem(k) ?? 0) || 0; } catch { return 0; } }, put = (k: string, v: number): void => { try { localStorage.setItem(k, String(v)); } catch { /* storage may be unavailable */ } };
/**
 * New Game+: once the story has been finished and begun again, a small golden flame waits a few steps off the path in each of the four eras, and has something
 * to say. Four points in one draw call; nothing at all in a first journey.
 */
export class Echoes {
  readonly points: THREE.Points; private found = num(FOUND); private u = { uTime: sharedUniforms.uTime, uPx: { value: 900 }, uEra: { value: 0 }, uFound: { value: [0, 0, 0, 0] } };
  constructor(world: World, things: Things, private read: (t: Text, sub: string, x: Text) => void, chime: () => void) {
    const pos = new Float32Array(12), id = new Float32Array([0, 1, 2, 3]); AT.forEach((name, e) => {
      const l = world.landmarks.find((q) => q.id === name)!, s = freeSpot(world, l.x, l.z, 7, 16, 0.4, 0.9) ?? freeSpot(world, l.x, l.z, 3, 26, 0.3, 1.6) ?? { x: l.x, y: world.groundAt(l.x, l.z), z: l.z }, at = new THREE.Vector3(s.x, s.y + 0.95, s.z); at.toArray(pos, e * 3);
      things.add({ at, reach: 3.2, aim: 0.88, mask: [1, 2, 4, 8][e], text: () => (this.on ? { en: 'Listen to the golden flame', ja: '金色の炎に耳を澄ます' } : null), use: () => { const first = !(this.found & (1 << e)); this.found |= 1 << e; put(FOUND, this.found); if (first) chime(); const n = this.count; this.read(ECHO, `${n} / 4`, first && n === 4 ? { en: `${ECHOES[e].en} ${ECHO_ALL.en}`, ja: `${ECHOES[e].ja}${ECHO_ALL.ja}` } : ECHOES[e]); this.sync(); } });
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aId', new THREE.BufferAttribute(id, 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: 'attribute float aId; uniform float uTime, uPx, uEra, uFound[4]; varying float vK; void main() { vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, 0.06 * sin(uTime * 1.3 + aId), 0.0), 1.0); gl_Position = projectionMatrix * mv; float f = uFound[int(aId)]; vK = (abs(aId - uEra) < 0.5 ? 1.0 : 0.0) * mix(1.0, 0.45, f) * smoothstep(60.0, 30.0, -mv.z); gl_PointSize = vK > 0.0 ? clamp(uPx * 0.62 / max(0.6, -mv.z), 3.0, 260.0) : 0.0; }',
      fragmentShader: 'uniform float uTime; varying float vK; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; p.y = -p.y; float w = 0.1 * sin(uTime * 5.0 + p.y * 4.0) * (p.y + 0.6); float r = 0.34 * smoothstep(0.75, -0.35, p.y) * smoothstep(-0.62, -0.3, p.y); float body = smoothstep(r, r * 0.35, abs(p.x + w)) * step(0.001, r); float halo = max(0.0, 1.0 - length(p)); vec3 c = mix(vec3(1.0, 0.62, 0.14), vec3(1.0, 0.93, 0.62), body) * body * 1.5 + vec3(1.0, 0.68, 0.2) * halo * halo * 0.45; gl_FragColor = vec4(c * vK, 1.0); }' }));
    this.points.name = 'echoes'; this.points.frustumCulled = false; this.points.renderOrder = 4; this.points.layers.disable(1); this.sync();
  }
  /** how many journeys were finished before this one */
  static get round(): number { return num(PLUS); }
  static again(): void { put(PLUS, num(PLUS) + 1); }
  get on(): boolean { return Echoes.round > 0; }
  get count(): number { return [1, 2, 4, 8].filter((b) => this.found & b).length; }
  private sync(): void { this.u.uFound.value = [1, 2, 4, 8].map((b) => (this.found & b ? 1 : 0)); }
  update(era: number, travelling: boolean, height: number): void { this.points.visible = this.on && !travelling; this.u.uEra.value = era; this.u.uPx.value = height; }
}
