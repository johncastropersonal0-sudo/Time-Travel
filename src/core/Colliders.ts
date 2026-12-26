interface Circle { t: 0; x: number; z: number; r: number; m: number; top: number; base: number }
interface Obb { t: 1; cx: number; cz: number; hx: number; hz: number; c: number; s: number; m: number; top: number; base: number }
type Item = Circle | Obb;
/** a collider that can be switched off and on (a sliding door) */
export type Gate = Item & { m0: number };

const CELL = 8;
const key = (ix: number, iz: number) => (ix + 4096) * 8192 + (iz + 4096);

/** Spatial-hash 2D colliders (pillars, trunks, building footprints). */
export class Colliders {
  private grid = new Map<number, Item[]>();
  count = 0;
  /** height of the body above the feet, for undersides (`base`); the controller lowers it while crouching */
  head = 1.7;
  private bit = 1;
  /** Era-filtered colliders: items only block while their era mask includes the active era. */
  setEra(e: number): void { this.bit = 1 << e; }

  private put(item: Item, x0: number, z0: number, x1: number, z1: number): void {
    for (let ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++)
      for (let iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) {
        const k = key(ix, iz);
        const a = this.grid.get(k);
        if (a) a.push(item); else this.grid.set(k, [item]);
      }
    this.count++;
  }

  /** `top` = absolute world height of the obstacle's top; a player whose feet are at or above it passes over (jumping). Default: blocks at any height. */
  addCircle(x: number, z: number, r: number, m = 15, top = Infinity, base = -Infinity): void {
    this.put({ t: 0, x, z, r, m, top, base }, x - r, z - r, x + r, z + r);
  }

  /** Oriented box: yaw rotates local (x,z) into world like Object3D.rotation.y. */
  /** `base` = absolute height of the underside (a wall of an upper floor): it only blocks a body that reaches up to it (feet + 1.7 m) */
  addObb(cx: number, cz: number, hx: number, hz: number, yaw: number, m = 15, top = Infinity, base = -Infinity): Gate {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const ex = Math.abs(c) * hx + Math.abs(s) * hz, ez = Math.abs(s) * hx + Math.abs(c) * hz;
    const it: Gate = { t: 1, cx, cz, hx, hz, c, s, m, m0: m, top, base }; this.put(it, cx - ex, cz - ez, cx + ex, cz + ez); return it;
  }
  setOn(it: Gate, on: boolean): void { it.m = on ? it.m0 : 0; }

  hit(x: number, z: number, pr: number, feetY = -Infinity): boolean {
    const i0 = Math.floor((x - pr) / CELL), i1 = Math.floor((x + pr) / CELL);
    const j0 = Math.floor((z - pr) / CELL), j1 = Math.floor((z + pr) / CELL);
    for (let ix = i0; ix <= i1; ix++) for (let iz = j0; iz <= j1; iz++) {
      const a = this.grid.get(key(ix, iz));
      if (!a) continue;
      for (const it of a) {
        if (!(it.m & this.bit) || feetY >= it.top || feetY + this.head <= it.base) continue;
        if (it.t === 0) {
          const dx = x - it.x, dz = z - it.z, rr = it.r + pr;
          if (dx * dx + dz * dz < rr * rr) return true;
        } else {
          // world -> local: rotate by -yaw
          const dx = x - it.cx, dz = z - it.cz;
          const lx = dx * it.c - dz * it.s, lz = dx * it.s + dz * it.c;
          const qx = Math.max(Math.abs(lx) - it.hx, 0), qz = Math.max(Math.abs(lz) - it.hz, 0);
          if (qx * qx + qz * qz < pr * pr) return true;
        }
      }
    }
    return false;
  }
}
