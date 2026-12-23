import * as THREE from 'three';
import type { World } from '../world/World';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Bedroom } from './Bedroom';
import { HomeFloors, LEVEL3 } from './HomeFloors';

/**
 * "Explore the whole world" (`?world`): the small bedroom the player woke up in at the end of the story, standing for good on the mountain in
 * every era, with a stone path to its door. It is the same room as the ending (Bedroom.ts, `open: true`, so its passage leads outside) inside a plaster
 * shell with a tiled roof, on a stone base with steps. Walls block the player, the floor and the steps are walkable, and the house is found by scanning
 * for a clearing near the start: no collider of any of the four eras, a gentle slope, close to the path but not on it. The house is never turned,
 * because the cheap light of the room (HomeMat.ts) is set in world coordinates: the door faces east and the window north.
 */
/** height of the tree house's main floor above its root (the model's own floor is at 5.6 to 5.8 m) */
const PLATFORM = 5.82;
const S = 1.8, H = 2.5, T = 0.14, PASS = 1.4, RISE = 1.0, EAVE = 0.6;
const EXTENT = { x0: -S - 1.0, x1: S + PASS + 1.2, z0: -S - 1.0, z1: S + 1.0 };           // what must be clear around the middle of the room (eaves, steps)

export class WorldHouse {
  readonly group = new THREE.Group();
  /** the middle of the room's floor, and the spot just outside the door (feet on the ground) */
  readonly at = new THREE.Vector3(); readonly outside = new THREE.Vector3();
  /** raised on a stone tower exactly where the ending's bedroom hangs: `landing` is the doorway up there, `outside` the foot of the tower on the ground */
  readonly landing = new THREE.Vector3(); readonly raised: boolean;
  /** the middle of floor 1 (kitchen and living room, on the platform); `at` is then the middle of the user's room on floor 3 */
  /** resolves when the tree house model is in and its floors stand */
  /** the model's lattice windows on floors 1 and 2 (found from its geometry), for the curtains */
  windows: import('../world/TreeHouse').WindowSpot[] = [];
  ready: Promise<void> = Promise.resolve(); readonly kitchenAt = new THREE.Vector3(); floors: HomeFloors | null = null;
  private room: Bedroom; private t = 0;
  private beam!: THREE.Mesh; private tag!: HTMLDivElement;

  /** `near`: where to look for the clearing first (the ending's valley); by default near the start of the path */
  constructor(private world: World, private near?: { x: number; z: number }, private tier: 'low' | 'medium' | 'high' = 'high') {
    this.raised = !!near; const site = this.findSite();
    this.at.set(site.x, site.y, site.z); this.kitchenAt.copy(this.at); if (this.raised) this.at.y += LEVEL3;     // the user's room is on the top floor
    const { x, y, z } = this.at, g = this.group;
    this.room = new Bedroom({ open: true, short: this.raised }); this.room.place(x, y, z); g.add(this.room.group);

    const plasterBoth = new THREE.MeshStandardMaterial({ color: 0xdacdb0, roughness: 0.95, side: THREE.DoubleSide });
    const plaster = new THREE.MeshStandardMaterial({ color: 0xdacdb0, roughness: 0.95 }), wood = new THREE.MeshStandardMaterial({ color: 0x3a2a1f, roughness: 0.75 });
    const tile = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.7, metalness: 0.1 }), stone = new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 1 });
    // everything of the shell is collected by material and merged at the end: a handful of draw calls for the whole house
    const parts = new Map<THREE.Material, THREE.BufferGeometry[]>(), put = (m: THREE.Material, geo: THREE.BufferGeometry): void => { const a = parts.get(m); if (a) a.push(geo); else parts.set(m, [geo]); };
    const box = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry => {
      const b = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); b.translate(x + (x0 + x1) / 2, y + (y0 + y1) / 2, z + (z0 + z1) / 2); put(m, b); return b;
    };
    const e = 0.01;                                                                         // the shell stands just outside the walls of the room (no flicker between faces)
    let low = Infinity;
    if (!this.raised) {                                                                       // the plaster shell with its tiled roof; in the ending's valley the tree house (loaded below) is the shell
      // the base: stone from the lowest ground under the house up to just under the floor
      for (let ix = EXTENT.x0; ix <= EXTENT.x1; ix += 1) for (let iz = EXTENT.z0; iz <= EXTENT.z1; iz += 1) low = Math.min(low, this.world.terrainAt(x + ix, z + iz));
      box(stone, -S - T - 0.15, S + PASS + 0.3, Math.min(low, y - 0.3) - y - 0.4, -0.02, -S - T - 0.15, S + T + 0.15);
      // walls: north (with the window left open), south, west, east (with the doorway left open)
      box(plaster, -S - T, S + T, 0, H, S + e, S + T); box(plaster, -S - T, -S - e, 0, H, -S - T, S + T);
      const W = { x0: -0.6, x1: 1.0, y0: 0.8, y1: 2.1 };
      box(plaster, -S - T, W.x0, 0, H, -S - T, -S - e); box(plaster, W.x1, S + T, 0, H, -S - T, -S - e); box(plaster, W.x0, W.x1, 0, W.y0, -S - T, -S - e); box(plaster, W.x0, W.x1, W.y1, H, -S - T, -S - e);
      box(plaster, S + e, S + T, 0, H, -S - T, 0.6); box(plaster, S + e, S + T, 0, H, 1.5, S + T); box(plaster, S + e, S + T, 2.04, H, 0.6, 1.5);
      // the passage out to the step, its outer walls and its little roof
      box(plaster, S + T, S + PASS + 0.2, 0, 2.04, 0.6 - T, 0.6 - e); box(plaster, S + T, S + PASS + 0.2, 0, 2.04, 1.5 + e, 1.5 + T); box(wood, S, S + PASS + 0.5, 2.04, 2.16, 0.45, 1.65);
      // the roof: two tiled slopes, a ridge, and the two gable ends
      const half = S + T + EAVE, a = Math.atan2(RISE, half), len = Math.hypot(half, RISE), run = 2 * (S + T + 0.5);
      for (const side of [1, -1]) {
        const sl = new THREE.BoxGeometry(run, 0.12, len); sl.rotateX(side * a); sl.translate(x, y + H + RISE / 2 + 0.05, z + side * half / 2); put(tile, sl);
        const fascia = new THREE.BoxGeometry(run, 0.16, 0.06); fascia.rotateX(side * a); fascia.translate(x, y + H + 0.04, z + side * (half + 0.01)); put(wood, fascia);        // the board along the eave
      }
      box(wood, -run / 2 - 0.05, run / 2 + 0.05, H + RISE - 0.02, H + RISE + 0.12, -0.14, 0.14);
      const tri = new THREE.Shape(); tri.moveTo(-(S + T), 0); tri.lineTo(S + T, 0); tri.lineTo(0, RISE - 0.04); tri.closePath();
      for (const side of [1, -1]) { const gable = new THREE.ShapeGeometry(tri); gable.rotateY(side * Math.PI / 2); gable.translate(x + side * (S + T), y + H, z); put(plasterBoth, gable); }
      // timber: a post at each corner and beside the doorway, a beam under the eaves, and dark boards along the foot of the walls
      const P = 0.07;
      for (const [px, pz] of [[-S - T, -S - T], [S + T, -S - T], [-S - T, S + T], [S + T, S + T]]) box(wood, px - P, px + P, 0, H, pz - P, pz + P);
      box(wood, S + T - P, S + T + P, 0, 2.2, 0.6 - T - P, 0.6 - T + P); box(wood, S + T - P, S + T + P, 0, 2.2, 1.5 + T - P, 1.5 + T + P);
      box(wood, -S - T - 0.03, S + T + 0.03, H - 0.16, H, S + T, S + T + 0.03); box(wood, -S - T - 0.03, S + T + 0.03, H - 0.16, H, -S - T - 0.03, -S - T); box(wood, -S - T - 0.03, -S - T, H - 0.16, H, -S - T, S + T); box(wood, S + T, S + T + 0.03, H - 0.16, H, -S - T, S + T);
      box(wood, -S - T, S + T, 0, 0.6, S + T, S + T + 0.03); box(wood, -S - T, S + T, 0, 0.6, -S - T - 0.03, -S - T); box(wood, -S - T - 0.03, -S - T, 0, 0.6, -S - T, S + T);
    }
    // steps down from the doorway to the ground
    const dx = S + PASS, gDoor = this.world.groundAt(x + dx + 0.5, z + 1.05), n = this.raised ? 0 : Math.max(1, Math.ceil((y - gDoor) / 0.2)), depth = 0.4;
    this.floor(0, 0, S, S, y); this.floor(S + PASS / 2, 1.05, PASS / 2 + 0.1, 0.45, y);
    for (let j = 0; j < n; j++) { const top = y - 0.2 * (j + 1), x0 = dx + j * depth; box(stone, x0, x0 + depth, Math.min(low, top) - y - 0.3, top - y, 0.5, 1.6); this.floor(x0 + depth / 2, 1.05, depth / 2, 0.55, top); }
    this.outside.set(x + dx + (this.raised ? 1.6 : n * depth + 0.3), 0, z + 1.05); this.outside.y = this.world.groundAt(this.outside.x, this.outside.z);
    // walls stop the player (the low table too); the passage is open at its end
    const wall = (cx: number, cz: number, hx: number, hz: number, top = Infinity): void => { this.world.colliders.addObb(x + cx, z + cz, hx, hz, 0, 15, top, this.raised ? y - 0.1 : -Infinity); };
    wall(0, -S - 0.07, S + T, 0.07); wall(0, S + 0.07, S + T, 0.07); wall(-S - 0.07, 0, 0.07, S + T);
    wall(S + 0.07, (-S - T + 0.6) / 2, 0.07, (S + T + 0.6) / 2); wall(S + 0.07, (1.5 + S + T) / 2, 0.07, (S + T - 1.5) / 2);
    if (!this.raised) { wall(S + PASS / 2, 0.6 - 0.07, PASS / 2 + 0.1, 0.07); wall(S + PASS / 2, 1.5 + 0.07, PASS / 2 + 0.1, 0.07); }   // the passage walls (the tree house has the nook there)
    wall(0.2, 0.55, 0.5, 0.35, y + 0.32);
    this.path(stone);
    this.markers();
    if (this.raised) this.ready = this.treeHouse();
    for (const [m, list] of parts) { const mesh = new THREE.Mesh(mergeGeometries(list, false)!, m); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); list.forEach((b) => b.dispose()); }
  }

  /** the supplied tree house stands on the ground at the middle of the room, its main floor at the height of the room's floor; the walls inside the room's volume are cut away so the room is its inner chamber */
  private async treeHouse(): Promise<void> {
    const { loadTreeHouse, carveRoom, removeDeck, walkableParts, cabinShell, clipOutside, findWindows, railRuns } = await import('../world/TreeHouse');
    const model = await loadTreeHouse(), { x, y, z } = this.at, w = this.world, k = this.kitchenAt;
    model.position.set(x, k.y - 5.81, z); model.updateMatrixWorld(true);
    carveRoom(model, new THREE.Box3(new THREE.Vector3(x - 5.8, y + 0.12, z - 3.1), new THREE.Vector3(x + 5.8, y + 5.0, z + 3.1)), false, ['Fence']);   // the model's top storey (a tent too low for the room) goes; cabinShell replaces it
    this.group.add(cabinShell(model, x, y, z));
    carveRoom(model, new THREE.Box3(new THREE.Vector3(x - 3.86, k.y + 0.12, z - 3.26), new THREE.Vector3(x + 3.86, k.y + LEVEL3 - 0.02, z + 3.26)), false);
    clipOutside(model, new THREE.Box3(new THREE.Vector3(x - 3.86, k.y + 0.12, z - 3.26), new THREE.Vector3(x + 3.86, k.y + LEVEL3 - 0.02, z + 3.26)));   // what carveRoom could not take: triangles that cross the wall are cut and only the outside part stays   // the model's eave roofs run in through the walls: not inside the rooms
    // the cut ends of the model's top-storey eaves and the lower roof's tile tips stood up through the planks of the deck as blue wedges: clipped flush with the deck (only the part above it goes; the rest of the roof is as it was)
    clipOutside(model, new THREE.Box3(new THREE.Vector3(x - 5.45, y - 0.03, z - 3.3), new THREE.Vector3(x + 5.45, y + 5.0, z + 3.3)), [], ['Blu roof no bricks', 'Blu bricks']);
    // two torn triangles of the model's old top-storey wall, one at each south corner of the cabin, stood 0.4 m high on the balcony: cut flush with the deck
    for (const e of [1, -1]) clipOutside(model, new THREE.Box3(new THREE.Vector3(x + e * 4 - 0.2, y - 0.03, z + 1.8), new THREE.Vector3(x + e * 4 + 0.2, y + 0.5, z + 2.8)), [], ['Building']);
    removeDeck(model, y - 0.15, y + 0.15);                                                         // the model's balcony floor: HomeFloors builds its own, with a stairwell
    this.windows = findWindows(model, x, z, k.y + 0.3, k.y + LEVEL3 - 0.4);
    this.group.add(model); model.traverse((o) => o.layers.disable(1));
    const rail = railRuns(model, x, y, z); if (rail) this.group.add(rail);                          // the red railing along the long sides, where the invisible wall of HomeFloors stands
    this.floors = new HomeFloors(w, x, z, k.y, this.tier); this.group.add(this.floors.group);
    const parts = walkableParts(model);
    // the stairwell of the spiral stair: its top treads rise through the platform, so the platform has no floor there (else nobody could walk down: the highest floor within a step always won)
    const hole = { x0: x - 0.6, x1: x + 2.5, z0: z - 3.3, z1: z - 2.05 };
    for (const f of parts.floors) {
      if (f.hx < 2 || Math.abs(f.yaw) > 1e-3) { w.addFloor(f.cx, f.cz, f.hx, f.hz, f.yaw, f.y); continue; }
      const ax0 = f.cx - f.hx, ax1 = f.cx + f.hx, az0 = f.cz - f.hz, az1 = f.cz + f.hz;
      if (ax1 <= hole.x0 || ax0 >= hole.x1 || az1 <= hole.z0 || az0 >= hole.z1) { w.addFloor(f.cx, f.cz, f.hx, f.hz, f.yaw, f.y); continue; }
      const put = (x0: number, x1: number, z0: number, z1: number): void => { if (x1 - x0 > 0.05 && z1 - z0 > 0.05) w.addFloor((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0, f.y); };
      put(ax0, hole.x0, az0, az1); put(hole.x1, ax1, az0, az1);                                          // west and east of the hole
      put(Math.max(ax0, hole.x0), Math.min(ax1, hole.x1), az0, hole.z0); put(Math.max(ax0, hole.x0), Math.min(ax1, hole.x1), hole.z1, az1);   // north and south of it
    }
    w.colliders.addObb(x, z, 1.5, 1.5, 0, 15, k.y - 0.1);                                        // the trunk (it ends under the floor of the house)
    for (const [cx, cz, hx, hz] of [[0, -5.4, 5.25, 0.1], [0, 5.45, 5.25, 0.1], [-5.1, 0, 0.1, 5.5], [5.1, 0, 0.1, 5.5]]) w.colliders.addObb(x + cx, z + cz, hx, hz, 0, 15, Infinity, k.y - 0.1);   // the rail round the platform (the model's fence): nobody walks off the edge
    // the handrail of the spiral stair is solid: one thin box between the outer ends of every two treads, a little inside the posts. It holds a body on those treads (feet from 0.45 m under the lower one,
    // `base` counts from the head, up to the top of the handrail), not one that walks on the ground underneath, nor one on floor 1 above
    const ends = parts.treads.map((t) => { let ux = Math.cos(t.yaw), uz = -Math.sin(t.yaw); if (ux * (t.cx - x) + uz * (t.cz - z) < 0) { ux = -ux; uz = -uz; } const r = t.hx - 0.18 - 0.1; return { x: t.cx + ux * r, z: t.cz + uz * r, y: t.y }; });
    for (let i = 0; i + 1 < ends.length; i++) {
      const p = ends[i]!, q = ends[i + 1]!, dx = q.x - p.x, dz = q.z - p.z;
      w.colliders.addObb((p.x + q.x) / 2, (p.z + q.z) / 2, Math.hypot(dx, dz) / 2, 0.03, Math.atan2(-dz, dx), 15, Math.min(q.y + 1.35, k.y - 0.03), p.y + 1.7 - 0.45);
    }
    if (parts.foot) { this.outside.set(parts.foot.x, 0, parts.foot.z); this.outside.y = w.groundAt(parts.foot.x, parts.foot.z); }
  }

  /** the user's room is shown (false during the ending, which plays in its own copy) */
  get roomShown(): boolean { return this.room.group.visible; }
  setRoomLamp(on: boolean): void { this.room.setLamp(on); }
  roomLamp(): boolean { return this.room.lampOn(); }
  /** a switchable wall (a sliding door that is shut): blocks bodies between `base` and `top` while on */
  gate(cx: number, cz: number, hx: number, hz: number, top: number, base: number): { on(v: boolean): void } { const c = this.world.colliders, it = c.addObb(cx, cz, hx, hz, 0, 15, top, base); return { on: (v: boolean) => c.setOn(it, v) }; }
  /** the ending plays in this very room: its own copy takes over while the house's is hidden */
  hideRoom(on: boolean): void { this.room.group.visible = !on; if (on) this.room.setLamp(true); if (!on) this.room.place(this.at.x, this.at.y, this.at.z); }

  private floor(cx: number, cz: number, hx: number, hz: number, y: number): void { this.world.addFloor(this.at.x + cx, this.at.z + cz, hx, hz, 0, y); }

  /** a line of flat stones from the foot of the steps to the main path, each standing on the ground */
  private path(mat: THREE.Material): void {
    const w = this.world, from = new THREE.Vector2(this.outside.x, this.outside.z), n0 = w.path.nearest(from.x, from.y), to = new THREE.Vector2(n0.px, n0.pz), stones: THREE.Matrix4[] = [];
    const dist = from.distanceTo(to), dir = to.clone().sub(from).normalize(), side = new THREE.Vector2(-dir.y, dir.x);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (let d = 0.2, i = 0; d < dist; d += 0.8, i++) {
      const sway = Math.sin(d * 0.35) * Math.min(1.2, d * 0.2), p = from.clone().addScaledVector(dir, d).addScaledVector(side, sway), nn = w.path.nearest(p.x, p.y);
      if (nn.d < nn.hw + 0.3) break;                                                          // reached the path
      const s = 0.9 + 0.3 * ((i * 7) % 5) / 4; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7); sc.set(s, 1, s * (0.85 + 0.1 * ((i * 3) % 4)));
      m.compose(new THREE.Vector3(p.x, w.terrainAt(p.x, p.y) + 0.03, p.y), q, sc); stones.push(m.clone());
    }
    if (!stones.length) return;
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.34, 0.38, 0.1, 9), mat, stones.length); stones.forEach((s, i) => mesh.setMatrixAt(i, s)); mesh.instanceMatrix.needsUpdate = true; mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** a clearing near the start that is empty in every era; falls back to the ending's valley spot */
  private findSite(): { x: number; y: number; z: number } {
    if (this.raised) { const g = this.world.groundAt(20, 60); return { x: 20, y: g + PLATFORM, z: 60 }; }                                  // exactly the ending's bedroom: same place, same window view over the trees
    const w = this.world, start = this.near ?? w.landmarks[0], free = (x: number, z: number): boolean => {
      for (let e = 0; e < 4; e++) {
        this.world.colliders.setEra(e);
        for (let ix = EXTENT.x0; ix <= EXTENT.x1; ix += 1.2) for (let iz = EXTENT.z0; iz <= EXTENT.z1; iz += 1.2) if (w.colliders.hit(x + ix, z + iz, 0.7)) { this.world.colliders.setEra(0); return false; }
      }
      this.world.colliders.setEra(0); return true;
    };
    for (let r = 12; r <= 70; r += 3) for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2 + r, x = start.x + Math.cos(a) * r, z = start.z + Math.sin(a) * r, nn = w.path.nearest(x, z);
      if (nn.d < 7 || nn.d > 30) continue;
      if (x + EXTENT.x0 < -330 || x + EXTENT.x1 > 140 || z + EXTENT.z0 < -750 || z + EXTENT.z1 > 80) continue;
      let lo = Infinity, hi = -Infinity;
      for (let ix = EXTENT.x0; ix <= EXTENT.x1; ix += 1) for (let iz = EXTENT.z0; iz <= EXTENT.z1; iz += 1) { const h = w.terrainAt(x + ix, z + iz); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (hi - lo > 0.9) continue;
      if (!free(x, z)) continue;
      return { x, y: hi + 0.12, z };
    }
    return { x: 20, y: w.groundAt(20, 60) + 0.12, z: 60 };
  }

  /** so the house is easy to find: a tall warm beam of light above it (cheap: one additive cone, no fog so it shows from far away) and a pointer on the screen */
  private markers(): void {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.3, 140, 16, 1, true), mat); this.beam.position.set(this.at.x, this.at.y + 70, this.at.z); this.beam.frustumCulled = false; this.beam.renderOrder = 5;
    this.group.add(this.beam);
    const tag = document.createElement('div'); tag.setAttribute('aria-hidden', 'true');
    tag.style.cssText = 'position:fixed;left:0;top:0;z-index:5;pointer-events:none;padding:6px 11px;border-radius:999px;background:rgba(20,16,12,.7);border:1px solid rgba(255,194,122,.7);color:#ffd9a6;font:600 13px system-ui,sans-serif;white-space:nowrap;text-shadow:0 1px 2px #000;display:none';
    document.body.append(tag); this.tag = tag;
  }
  private v = new THREE.Vector3();
  /** every frame: the beam breathes, and the pointer shows the way and the distance (hidden when the house is near and on screen, and while time travels) */
  point(camera: THREE.Camera, hide = false): void {
    (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.17 + Math.sin(this.t * 1.6) * 0.05;
    const dx = this.at.x - camera.position.x, dz = this.at.z - camera.position.z, d = Math.hypot(dx, dz);
    this.v.set(this.at.x, this.at.y + 3, this.at.z).project(camera as THREE.PerspectiveCamera);
    const front = this.v.z < 1, onScreen = front && Math.abs(this.v.x) < 0.92 && Math.abs(this.v.y) < 0.9;
    if (hide || d < 14 || (onScreen && d < 40)) { this.tag.style.display = 'none'; return; }
    let nx = front ? this.v.x : -this.v.x, ny = front ? this.v.y : -1;                                   // behind the player: pin it to the bottom edge, on the side it is on
    const m = Math.max(Math.abs(nx) / 0.88, Math.abs(ny) / 0.8, 1); nx /= m; ny /= m;
    const arrow = onScreen ? '▾' : nx > 0.6 ? '▶' : nx < -0.6 ? '◀' : '▲';
    this.tag.textContent = `🏠 ${arrow} House ${Math.round(d)} m · B`; this.tag.style.display = 'block';
    this.tag.style.transform = `translate(${((nx + 1) / 2) * innerWidth}px,${((1 - ny) / 2) * innerHeight}px) translate(-50%,-50%)`;
  }

  update(dt: number): void { this.t += dt; this.room.update(this.t); this.floors?.fade(); }
  /** a wall of the house furniture that blocks the player (offsets from the middle of the room, height `top`) */
  walls(cx: number, cz: number, hx: number, hz: number, top: number): void { this.world.colliders.addObb(this.at.x + cx, this.at.z + cz, hx, hz, 0, 15, this.at.y + top - 0.0, this.raised ? this.at.y - 0.1 : -Infinity); }
  /** a piece of furniture on floor 1 that stops the player (world x, z; `top` metres above the platform) */
  kitchenWall(x: number, z: number, hx: number, hz: number, top: number, yaw = 0): void { this.world.colliders.addObb(x, z, hx, hz, yaw, 15, this.kitchenAt.y + top, this.raised ? this.kitchenAt.y - 0.1 : -Infinity); }   // in the tree house it starts at the floor: without a base it also blocked the stair and the ground below
}
