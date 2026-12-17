import type * as THREE from 'three';
import { GATE_BUILD } from '../packs/registry';
import { gateProgress, LANDING } from '../materials/GateBuild';

export interface GateSpot { x: number; y: number; z: number; yaw: number; seed: number; mask: number }

/** Dust, splinters and knocks of the gates going up or down around the player. Looks only at the few gates near the start of the time travel. */
export class GateBuildFX {
  onDust?: (x: number, y: number, z: number, size: number) => void;
  onKnock?: (distance: number, heavy: boolean) => void;
  private near: { g: GateSpot; d: number; p: number }[] = [];

  constructor(private gates: GateSpot[]) {}

  /** gates that stand in era `e` */
  count(e: number): number { let n = 0; for (const g of this.gates) if (g.mask & (1 << e)) n++; return n; }

  begin(a: number, b: number, origin: THREE.Vector3): void {
    const A = 1 << a, B = 1 << b; this.near.length = 0;
    for (const g of this.gates) {
      if (!(g.mask & A) === !(g.mask & B)) continue;
      const d = Math.hypot(g.x - origin.x, g.z - origin.z);
      if (d < GATE_BUILD.effectMeters) this.near.push({ g, d, p: g.mask & A ? 1 : 0 });
    }
  }

  step(a: number, mix: number, cam: THREE.Vector3): void {
    const A = 1 << a;
    for (const n of this.near) {
      const inA = (n.g.mask & A) !== 0, p = gateProgress(inA, !inA, mix, n.d, n.g.seed);
      for (let i = 0; i < LANDING.length; i++) {
        if ((n.p < LANDING[i]) === (p < LANDING[i])) continue;
        const { x, y, z, yaw } = n.g, c = Math.cos(yaw), s = Math.sin(yaw);
        if (i === 0) { this.onDust?.(x + c * 1.45, y + 0.1, z - s * 1.45, 0.7); this.onDust?.(x - c * 1.45, y + 0.1, z + s * 1.45, 0.7); } else this.onDust?.(x, y + 3.8, z, 2.6);
        this.onKnock?.(Math.hypot(x - cam.x, z - cam.z), i === 0);
      }
      n.p = p;
    }
  }
}
