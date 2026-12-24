import type * as THREE from 'three';
import { ERA_BITS, type EraId } from '../materials/Weathering';
import type { Text } from '../packs/schema';
import type { Aimable } from './Interact';

/** something small in the world that can be used with E: where it is, from how far, in which eras (bits), what the prompt says and what happens */
export interface Thing { at: THREE.Vector3; reach: number; /** cosine of the aim cone (default 0.9) */ aim?: number; mask?: number; text: Text | (() => Text | null); use: () => void }

/** All small things to do on the mountain, asked by ui/Interact.ts after the journey and the house. Other collections (the hidden foxes) come along. */
export class Things implements Aimable {
  readonly busy = false;
  private list: Thing[] = []; private near: Thing | null = null; private other: Aimable | null = null; private era: EraId = 0;
  constructor(private others: Aimable[]) {}
  add(...t: Thing[]): void { this.list.push(...t); }
  setEra(e: EraId): void { this.era = e; }
  aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null {
    this.near = null; this.other = null;
    for (const o of this.others) { const t = o.aim(cam, fwd); if (t) { this.other = o; return t; } }
    let best = 0, text: Text | null = null;
    for (const t of this.list) {
      if (((t.mask ?? 15) & ERA_BITS[this.era]) === 0) continue;
      const dx = t.at.x - cam.x, dy = t.at.y - cam.y, dz = t.at.z - cam.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > t.reach * t.reach || d2 < 1e-4) continue;
      const k = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / Math.sqrt(d2); if (k < (t.aim ?? 0.9) || k <= best) continue;
      const say = typeof t.text === 'function' ? t.text() : t.text; if (!say) continue;
      best = k; text = say; this.near = t;
    }
    return text;
  }
  use(): void { if (this.other) this.other.use(); else this.near?.use(); }
  /** for the checks */
  get all(): readonly Thing[] { return this.list; }
}
