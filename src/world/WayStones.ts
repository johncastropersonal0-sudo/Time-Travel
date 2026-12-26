import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { freeSpot, type Spot } from './Spots';
import type { Things } from '../ui/Things';
import type { ListBox } from '../ui/ListBox';
import type { World } from './World';

const AT = ['entrance', 'honden', 'senbon', 'okusha', 'yotsutsuji', 'summit', 'koi', 'lookout'];
/**
 * A way stone at every lookout of the mountain: a waist-high granite post with a small flame cut into it. E (or a click) at one of them asks where to go.
 * Two merged meshes; free walks only (world mode, calm mode and the walk after the story).
 */
export class WayStones {
  readonly group = new THREE.Group(); readonly spots: (Spot & { id: string; en: string; ja: string })[] = []; on = false;
  private fade = document.createElement('div'); private glow = new THREE.MeshBasicMaterial({ color: 0xffa04a });
  constructor(private world: World, things: Things, box: ListBox, private go: (x: number, z: number, yaw: number) => void, private home: () => { x: number; z: number } | null, private sound: () => void) {
    this.group.name = 'way-stones'; const stone: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [];
    for (const id of AT) {
      const l = world.landmarks.find((q) => q.id === id); if (!l) continue; const p = freeSpot(world, l.x, l.z, 2, 14, 0.75, 0.4); if (!p) { console.warn('[stones] no room at', id); continue; }
      const yaw = Math.atan2(l.x - p.x, l.z - p.z), put = (g: THREE.BufferGeometry, to: THREE.BufferGeometry[]): void => { to.push(g.toNonIndexed().rotateY(yaw).translate(p.x, p.y, p.z)); g.dispose(); };
      const post = new THREE.CylinderGeometry(0.17, 0.23, 1.0, 7, 4), a = post.attributes.position; for (let i = 0; i < a.count; i++) { const k = 1 + 0.07 * Math.sin(i * 12.9 + this.spots.length * 3.1); a.setXYZ(i, a.getX(i) * k, a.getY(i), a.getZ(i) * k); } post.computeVertexNormals(); put(post.translate(0, 0.42, 0), stone);
      put(new THREE.CylinderGeometry(0.08, 0.19, 0.12, 7).translate(0, 0.97, 0), stone); put(new THREE.CylinderGeometry(0.36, 0.42, 0.2, 9).translate(0, 0.02, 0), stone);
      const s = new THREE.Shape(); s.moveTo(0, -0.1); s.bezierCurveTo(0.09, -0.09, 0.08, 0.01, 0.02, 0.05); s.bezierCurveTo(0.03, 0.09, 0, 0.12, -0.01, 0.14); s.bezierCurveTo(-0.01, 0.08, -0.09, 0.03, -0.075, -0.04); s.bezierCurveTo(-0.07, -0.08, -0.04, -0.1, 0, -0.1);
      put(new THREE.ShapeGeometry(s, 6).translate(0, 0.62, 0.222), lit); world.colliders.addCircle(p.x, p.z, 0.3); this.spots.push({ ...p, id, en: l.en, ja: l.ja });
      things.add({ at: new THREE.Vector3(p.x, p.y + 0.75, p.z), reach: 3, aim: 0.9, text: () => (this.on ? { en: 'Touch the way stone', ja: '道しるべの石に触れる' } : null), use: () => box.show({ en: 'Where to?', ja: 'どこへ？' }, { en: 'The stones know each other.', ja: '石どうしは知り合いです。' }, this.list(id)) });
    }
    if (stone.length) { const m = new THREE.Mesh(mergeGeometries(stone)!, world.matMap().granite); m.castShadow = m.receiveShadow = true; this.group.add(m, new THREE.Mesh(mergeGeometries(lit)!, this.glow)); }
    this.fade.id = 'wayfade'; this.fade.style.cssText = 'position:fixed;inset:0;background:#0b0a08;opacity:0;pointer-events:none;z-index:28;transition:opacity .35s'; document.body.append(this.fade);
  }
  private list(from: string): { text: { en: string; ja: string }; off?: boolean; run: () => void }[] {
    const L = this.spots.map((s) => ({ text: { en: s.en, ja: s.ja }, off: s.id === from, run: () => { const l = this.world.landmarks.find((q) => q.id === s.id)!; this.jump(l.x, l.z, l.yaw); } })), h = this.home();
    if (h) L.push({ text: { en: 'The little house', ja: '小さな家' }, off: false, run: () => this.jump(h.x, h.z, Math.PI / 2) }); return L;
  }
  private jump(x: number, z: number, yaw: number): void { this.sound(); this.fade.style.opacity = '1'; setTimeout(() => { this.go(x, z, yaw); this.fade.style.opacity = '0'; }, 380); }
  /** `t` seconds, `night` 0..1: the flame breathes, brighter in the dark */
  update(t: number, night: number, on: boolean, still: boolean): void { this.on = on; this.group.visible = on; if (on) this.glow.color.setRGB(1, 0.5, 0.18).multiplyScalar(0.7 + 1.1 * night + (still ? 0 : 0.18 * Math.sin(t * 1.7))); }
}
