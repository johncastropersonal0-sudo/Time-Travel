import * as THREE from 'three';
import erasData from '../data/eras.json';

/**
 * Distant, era-specific background: two cheap parallax silhouette rings per era (far + near) drawn from the generated
 * `skyline_<era>_<far|near>.png` strips, with their distance, height, tint, opacity, haze and parallax read from
 * src/data/eras.json. The rings follow the camera (nearly, so there is a hint of parallax), are tinted toward the fog
 * colour, depth-tested against the mountain and cross-fade with the era timelapse: looking back down the valley shows
 * Edo machiya roofs, Meiji brick and chimneys or the modern Kyoto skyline. An opacity of 0 switches a ring off: the Reclaimed Future
 * has real geometry instead (RuinedCity.ts).
 */
interface LayerCfg { texture: string; distance: number; height: number; parallax: number; tint: string; opacity: number }
interface Ring { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; era: number; parallax: number; base: number; haze: THREE.Color; hazeAmt: number; tint: THREE.Color }

const BASE_Y = -16;

export class Backdrop {
  readonly group = new THREE.Group();
  private rings: Ring[] = [];
  private loader = new THREE.TextureLoader();
  private tmp = new THREE.Color();

  constructor() {
    this.group.name = 'backdrop';
    const order = erasData.order as string[];
    order.forEach((id, era) => {
      const bg = (erasData.eras as Record<string, { background: { far: LayerCfg; near: LayerCfg; haze: { color: string; amount: number } } }>)[id].background;
      for (const cfg of [bg.far, bg.near]) if (cfg.opacity > 0) this.addRing(era, cfg, bg.haze);
    });
  }

  private addRing(era: number, cfg: LayerCfg, haze: { color: string; amount: number }): void {
    const tex = this.loader.load(`/textures/${cfg.texture}`);
    tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const circ = 2 * Math.PI * cfg.distance;
    tex.repeat.set(Math.round(circ / (cfg.height * 4)), 1);   // strips are 4:1, so tiles keep their proportions
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(cfg.tint), transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, fog: false });
    const geo = new THREE.CylinderGeometry(cfg.distance, cfg.distance, cfg.height, 72, 1, true).translate(0, cfg.height / 2, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = -1; mesh.visible = false; mesh.name = `backdrop-${era}`;
    this.group.add(mesh);
    this.rings.push({ mesh, mat, era, parallax: cfg.parallax, base: cfg.opacity, haze: new THREE.Color(haze.color), hazeAmt: haze.amount, tint: new THREE.Color(cfg.tint) });
  }

  /** weights of each era (0..1): the committed era is 1; during a timelapse the two eras cross-fade with the progress */
  update(cam: THREE.Vector3, a: number, b: number, progress: number, fog: THREE.Color): void {
    const t = THREE.MathUtils.smoothstep(progress, 0.08, 0.92);
    for (const r of this.rings) {
      const w = a === b ? (r.era === a ? 1 : 0) : r.era === a ? 1 - t : r.era === b ? t : 0;
      r.mesh.visible = w > 0.004;
      if (!r.mesh.visible) continue;
      r.mat.opacity = r.base * w;
      // haze: mix the layer's tint toward the current fog colour so it sits in the same air as the mountain
      this.tmp.copy(r.tint).lerp(fog, r.hazeAmt * 0.6); r.mat.color.copy(this.tmp);
      r.mesh.position.set(cam.x * (1 - r.parallax), BASE_Y, cam.z * (1 - r.parallax));
    }
  }

  dispose(): void { for (const r of this.rings) { r.mesh.geometry.dispose(); r.mat.map?.dispose(); r.mat.dispose(); } }
}
