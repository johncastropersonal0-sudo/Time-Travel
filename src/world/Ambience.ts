import * as THREE from 'three';
import { packAt } from '../packs/registry';
import { flameUniforms } from '../materials/Flame';
import type { EraTransitionManager } from '../era/Era';
import { LeafFall } from './LeafFall';
import { Motes } from './Motes';
import { ValleyLife } from './ValleyLife';
import type { ValleySites } from './EraProps';

/**
 * Everything that moves by itself in an era, read from `ambience` in its Data Pack and blended while time travel runs: falling leaves,
 * specks in the air, valley smoke / trains / lights, lamp flicker and swinging lanterns. Nothing is created or removed when the era
 * changes; parts that belong to an era that is not showing are hidden. The leaves and specks have a clock of their own that races with
 * the timelapse and runs backwards on the way into the past.
 */
export class Ambience {
  readonly group = new THREE.Group();
  private leaves: LeafFall;
  private motes = new Motes();
  private valley: ValleyLife;
  private clock = 0;
  private calm = false;

  constructor(sites: ValleySites, leafMap: THREE.Texture, fog: THREE.Color) {
    this.group.name = 'ambience';
    this.leaves = new LeafFall(leafMap); this.valley = new ValleyLife(sites, fog);
    this.group.add(this.leaves.mesh, this.motes.points, this.valley.group);
  }

  /** particle share of the quality tier; `calm` (reduced motion) draws far fewer and leaves out the racing clock */
  setScale(k: number, calm: boolean): void { this.calm = calm; const n = calm ? k * 0.3 : k; this.leaves.setScale(n); this.motes.setScale(n); this.valley.setScale(Math.max(0.35, k)); }

  /** `night` 0 day .. 1 dark; `height` of the drawing buffer in pixels */
  update(dt: number, era: EraTransitionManager, cam: THREE.Vector3, night: number, height: number): void {
    const p = era.active ? era.progress : 0, b = era.active ? era.target : era.era, A = packAt(era.era).ambience, B = packAt(b).ambience, L = THREE.MathUtils.lerp;
    this.clock += dt * (era.active && !this.calm ? 1 + (era.heading * 7 - 1) * Math.sin(Math.PI * p) : 1);
    this.leaves.blend(A.leaves, B.leaves, p); this.leaves.update(cam, this.clock);
    // one kind of speck at a time: the old one thins out in the first half of the timelapse, the new one gathers in the second
    const M = p < 0.5 ? A.motes : B.motes, same = A.motes.kind === B.motes.kind;
    this.motes.update(cam, M.kind, L(M.day, M.night, night), same ? 1 : Math.abs(1 - 2 * p), this.clock);
    this.valley.update(era.era, b, p, night, height / 900);
    const f = flameUniforms.uFlame.value;
    f.x = L(A.flicker.depth, B.flicker.depth, p); f.y = (f.y + dt * L(A.flicker.speed, B.flicker.speed, p)) % 6283.1853;
    flameUniforms.uSway.value = L(A.sway, B.sway, p);
  }
  dispose(): void { this.leaves.dispose(); this.motes.dispose(); this.valley.dispose(); }
}
