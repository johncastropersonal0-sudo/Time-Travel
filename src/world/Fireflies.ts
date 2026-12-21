import * as THREE from 'three';

/**
 * Fireflies at dusk and night: one `Points` object of a few dozen warm specks that drift in a ring around the player, each blinking on its own
 * rhythm. Cheap: one draw call, positions updated on the CPU (no allocation), invisible and not updated by day or when the count is 0.
 */
export class Fireflies {
  readonly points: THREE.Points;
  private pos: Float32Array; private ph: Float32Array; private base: Float32Array; private n: number; private mat: THREE.PointsMaterial; private t = 0;
  constructor(count = 70) {
    this.n = count; this.pos = new Float32Array(count * 3); this.ph = new Float32Array(count); this.base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { const a = Math.random() * 6.283, r = 3 + Math.random() * 22; this.base.set([Math.cos(a) * r, 0.4 + Math.random() * 2.4, Math.sin(a) * r], i * 3); this.ph[i] = Math.random() * 6.283; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!, gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.mat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: 0xcfff7a, size: 0.28, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 4;
  }
  /** `amount` 0..1 (how dark it is, 0 in rain), `at` the player's feet, `ground` height of the ground there, `scale` the quality tier's share (0 to switch off) */
  update(dt: number, amount: number, at: THREE.Vector3, ground: number, scale: number, still: boolean): void {
    const on = amount * scale > 0.02; this.points.visible = on; if (!on) return;
    this.t += still ? 0 : dt; const t = this.t, p = this.pos, b = this.base, show = Math.min(this.n, Math.ceil(this.n * scale));
    for (let i = 0; i < this.n; i++) {
      const k = i * 3, ph = this.ph[i]; const hide = i >= show;
      p[k] = at.x + b[k] + Math.sin(t * 0.3 + ph) * 1.6; p[k + 1] = (hide ? -999 : ground + b[k + 1] + Math.sin(t * 0.5 + ph * 2) * 0.5); p[k + 2] = at.z + b[k + 2] + Math.cos(t * 0.27 + ph) * 1.6;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.mat.opacity = Math.min(0.95, amount) * (still ? 0.85 : 0.75 + 0.25 * Math.sin(t * 2.1));          // all blink together softly: per-firefly blink would need a shader
  }
  dispose(): void { this.mat.map?.dispose(); this.points.geometry.dispose(); this.mat.dispose(); }
}
