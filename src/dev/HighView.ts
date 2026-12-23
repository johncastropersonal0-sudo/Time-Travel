import * as THREE from 'three';
import type { Controller } from '../player/Controller';
import type { World } from '../world/World';
import { VALLEY_Y } from '../world/FarLand';

/**
 * For the developer's flights (dev server only). Up high the map must not vanish: the far plane and the near plane grow with the
 * height, the fog thins out so the ground stays in sight, and a plain flat land under the valley carries on to the horizon where the real
 * terrain ends. On the ground, and for everyone else, nothing changes. Also lets a developer walk much further out than the normal edge.
 */
const LOW = 400, FAR_BASE = 3600, NEAR_BASE = 0.12, ROAM = 1300;
export class HighView {
  private readonly ground = new THREE.Mesh(new THREE.PlaneGeometry(400000, 400000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7b8456 }));
  private readonly fog: THREE.FogExp2 | null;
  private readonly roam: number;
  private density = 0; private wrote = -1; private raised = false; private base = NEAR_BASE;

  constructor(scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private controller: Controller, private world: World) {
    this.fog = scene.fog instanceof THREE.FogExp2 ? scene.fog : null; this.roam = controller.roam;
    this.ground.visible = false; this.ground.frustumCulled = false; this.ground.renderOrder = -2; this.ground.position.y = VALLEY_Y - 2.2; scene.add(this.ground);
  }

  /** every frame; `on`: a developer session is open */
  update(on: boolean): void {
    const { camera: c, fog } = this, y = c.position.y, giant = this.controller.size > 3 && !this.controller.scene, h = on ? Math.max(0, y - (giant ? 25 : LOW)) : 0;      // a giant stands in the clear air as soon as the head is over the trees
    this.controller.roam = on ? ROAM : this.roam;
    // tiny: the near plane comes closer than the ground under the eye; a giant's moves out, which keeps the far land from flickering
    const k = this.controller.scene ? 1 : this.controller.size, near = k < 1 ? Math.max(0.0002, Math.min(NEAR_BASE, k * 0.25)) : NEAR_BASE * Math.sqrt(k);
    if (near !== this.base) { this.base = near; c.near = near; c.updateProjectionMatrix(); }
    if (fog && (!this.raised || fog.density !== this.wrote)) this.density = fog.density;      // the fog the weather asks for: while we are low, and whenever it changes up here
    if (h > 0) {
      this.raised = true; this.ground.visible = true; this.ground.position.x = c.position.x; this.ground.position.z = c.position.z;
      // the whole part of the density is the amount of height fog in 2126 (HeightFog.ts): only the fraction is the fog itself. Dividing the whole number gave a random, often solid fog
      if (fog) { const whole = Math.floor(this.density); fog.density = this.wrote = whole + (this.density - whole) / (1 + h / (giant ? 30 : 150)); }
      // flying: the view reaches far over everything; standing on a deck or in the city: far enough for the world below and the skyline, with the near plane close
      const clear = Math.max(0, y - this.world.walkAt(c.position.x, c.position.z)), up = this.controller.grounded ? Math.min(h * 3, 9000) : h * 14;
      c.far = FAR_BASE + up; c.near = this.base + Math.max(0, clear - 60) * 0.004; c.updateProjectionMatrix();
    } else if (this.raised) {
      this.raised = false; this.ground.visible = false; if (fog) fog.density = this.density;
      c.far = FAR_BASE; c.near = this.base; c.updateProjectionMatrix();
    }
  }
}
