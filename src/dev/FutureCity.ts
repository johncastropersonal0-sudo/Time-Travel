import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import type { Controller } from '../player/Controller';
import { BOUNDS, type World } from '../world/World';

/**
 * A futuristic city for the developer only (dev server): a floating district high above the world, reached through the portal of the sky deck
 * (src/dev/SkyDeck.ts), which only appears once the deck's lock is open. Skyscrapers with lit windows, flying cars on ring roads and high
 * skyways, neon gates down the main avenue, light poles, holographic signs, and things to use: three kiosks (neon colour, traffic, a taxi tour),
 * a glass lift up the tallest tower and a portal back. Everything is one handful of draw calls (merged towers, instanced cars) and only exists once someone
 * walks through the portal for the first time.
 */
const CITY_Y = 2500, R = 700, TOP_Y = CITY_Y + 380, PLAZA = 55;
const NEON = [0x35e8ff, 0xff3fd0, 0xffb347, 0x5dff9a], NEON_NAME = ['cyan', 'magenta', 'amber', 'green'];
const LIFT_Z = -92, TAXI_R = 330, TAXI_Y = 85;

export interface FutureCity { enter: () => void; inside: () => boolean }

export function buildFutureCity(world: World, controller: Controller, backToDeck: () => void): FutureCity {
  const cx = BOUNDS.x1 + 3200, cz = (BOUNDS.z0 + BOUNDS.z1) / 2, rand = mulberry32(2126);
  const root = new THREE.Group(); root.position.set(cx, CITY_Y, cz); world.group.add(root);
  const neon = new THREE.MeshBasicMaterial({ color: NEON[0] }), neonSoft = new THREE.MeshBasicMaterial({ color: NEON[0], transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const dark = new THREE.MeshStandardMaterial({ color: 0x151a22, metalness: 0.8, roughness: 0.4 });
  const owned: { dispose(): void }[] = [neon, neonSoft, dark];
  const own = <T extends { dispose(): void }>(o: T): T => { owned.push(o); return o; };

  // ---- the ground: a dark disc with a glowing grid ----
  const grid = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#05080c'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.strokeRect(1, 1, 254, 254); g.lineWidth = 2; g.globalAlpha = 0.55; for (let i = 64; i < 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(28, 28); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; })();
  own(grid);
  const floorMat = own(new THREE.MeshStandardMaterial({ map: grid, emissiveMap: grid, emissive: NEON[0], emissiveIntensity: 1.1, metalness: 0.7, roughness: 0.35 }));
  const floor = new THREE.Mesh(own(new THREE.CylinderGeometry(R, R - 25, 8, 96)), [floorMat, dark, dark]); floor.position.y = -4; root.add(floor);
  const rim = new THREE.Mesh(own(new THREE.TorusGeometry(R, 1.2, 6, 128)), neon); rim.rotation.x = Math.PI / 2; root.add(rim);

  // ---- skyscrapers: one merged mesh, windows from one texture ----
  const win = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#070b12'; g.fillRect(0, 0, 256, 256); for (let j = 0; j < 8; j++) { if (rand() < 0.3) continue; g.fillStyle = ['#7fe9ff', '#bfeaff', '#ffffff', '#d6b8ff'][Math.floor(rand() * 4)]; g.fillRect(0, j * 32 + 10, 256, 10); g.fillStyle = '#070b12'; for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 30, j * 32 + 10, 2, 10); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; })();
  own(win);
  const towerMat = own(new THREE.MeshStandardMaterial({ map: win, emissiveMap: win, emissive: 0xffffff, emissiveIntensity: 0.9, metalness: 0.55, roughness: 0.35 }));
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const quad = (p: number[][], n: number[], u0: number, v0: number, u1: number, v1: number): void => {
    const b = pos.length / 3; for (const q of p) pos.push(...q); for (let i = 0; i < 4; i++) nor.push(...n);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, off: number): void => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, P = 8, o = off, vh = (y1 - y0) / P;
    quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], o, 0, o + w / P, vh);
    quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], o, 0, o + w / P, vh);
    quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], o, 0, o + d / P, vh);
    quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], o, 0, o + d / P, vh);
    quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], 0.02, 0.02, 0.03, 0.03);
  };
  const towers: { x: number; z: number; w: number; d: number; h: number }[] = [];
  const ringRoads = [170, 330, 500], clear = (x: number, z: number, m: number): boolean => {
    const r = Math.hypot(x, z); if (r < PLAZA + 10 || r > R - 40) return false;
    if (Math.abs(x) < 30 + m && z > -62) return false;                               // the main avenue
    if (Math.abs(x) < 36 + m && Math.abs(z - (LIFT_Z - 28)) < 34) return false;     // the lift tower stands there
    return ringRoads.every((q) => Math.abs(r - q) > 24 + m);
  };
  const hero: [number, number, number, number, number][] = [[0, LIFT_Z - 28, 44, 44, 400], [-110, -60, 36, 36, 330], [115, -70, 38, 38, 350], [-85, -230, 40, 40, 310], [95, -240, 42, 42, 340], [-230, 40, 34, 34, 290], [240, 30, 36, 36, 300]];
  for (const [x, z, w, d, h] of hero) towers.push({ x, z, w, d, h });
  for (let tries = 0; tries < 900 && towers.length < 150; tries++) {
    const a = rand() * 6.283, r = PLAZA + 25 + Math.sqrt(rand()) * (R - PLAZA - 90), x = Math.cos(a) * r, z = Math.sin(a) * r, w = 16 + rand() * 28, d = 16 + rand() * 28;
    const m = Math.max(w, d) / 2; if (!clear(x, z, m) || towers.some((t) => Math.abs(t.x - x) < (t.w + w) / 2 + 8 && Math.abs(t.z - z) < (t.d + d) / 2 + 8)) continue;
    towers.push({ x, z, w, d, h: 35 + Math.pow(1 - r / R, 1.3) * 250 * (0.4 + rand() * 1.1) + rand() * 40 });
  }
  const trim: number[][] = [];                                                       // [x, y, z, w, d] of the glowing crown of every tall tower
  for (const t of towers) {
    const o = Math.floor(rand() * 8) / 8;
    box(t.x, t.z, t.w, t.d, 0, t.h, o);
    if (t.h > 90) { box(t.x, t.z, t.w * 0.7, t.d * 0.7, t.h, t.h + 14, o); trim.push([t.x, t.h + 14, t.z, t.w * 0.72, t.d * 0.72]); }
    if (t.h > 150) { box(t.x, t.z, 1.6, 1.6, t.h + 14, t.h + 44, 0.5); trim.push([t.x, t.h + 44, t.z, 2, 2]); }
    world.colliders.addObb(cx + t.x, cz + t.z, t.w / 2 + 0.4, t.d / 2 + 0.4, 0, 15, CITY_Y + t.h);
  }
  const tg = own(new THREE.BufferGeometry());
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeBoundingSphere();
  root.add(new THREE.Mesh(tg, towerMat));
  const ring = own(new THREE.BoxGeometry(1, 1.4, 1));                                 // a glowing band round the top of every tall tower
  const crowns = new THREE.InstancedMesh(ring, neon, trim.length); trim.forEach(([x, y, z, w, d], i) => { crowns.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w + 0.3, 1, d + 0.3))); }); crowns.frustumCulled = false; root.add(crowns);

  // ---- neon gates down the main avenue, light poles, lane lines ----
  const gDark = new THREE.BufferGeometry(), gNeon = new THREE.BufferGeometry();
  const bx = (arr: { p: number[]; n: number[]; i: number[] }, x: number, y: number, z: number, w: number, h: number, d: number, rz = 0): void => {
    const g = new THREE.BoxGeometry(w, h, d); g.rotateZ(rz); g.translate(x, y, z); const b = arr.p.length / 3, P = g.attributes.position, N = g.attributes.normal, I = g.index!;
    for (let i = 0; i < P.count; i++) { arr.p.push(P.getX(i), P.getY(i), P.getZ(i)); arr.n.push(N.getX(i), N.getY(i), N.getZ(i)); } for (let i = 0; i < I.count; i++) arr.i.push(b + I.getX(i)); g.dispose();
  };
  const D = { p: [] as number[], n: [] as number[], i: [] as number[] }, N = { p: [] as number[], n: [] as number[], i: [] as number[] };
  for (let k = 0; k < 9; k++) {
    const z = 300 - k * 36;
    for (const s of [-1, 1]) { bx(D, s * 9, 7.5, z, 1.1, 15, 1.1); bx(N, s * 8.4, 7.5, z, 0.14, 14.6, 0.9); bx(D, s * 12, 15.4, z, 7, 1.0, 2.2, s * 0.22); bx(N, s * 12, 14.8, z, 6.6, 0.14, 1.9, s * 0.22); }
    bx(D, 0, 15.2, z, 19, 1.2, 2.2); bx(N, 0, 14.5, z, 17.6, 0.16, 1.9); bx(D, 0, 11.2, z, 17, 0.8, 1.0); bx(N, 0, 10.7, z, 16, 0.12, 0.8); bx(D, 0, 17.1, z, 14, 0.6, 1.6);
  }
  for (let k = 0; k < 18; k++) for (const s of [-1, 1]) { const z = 330 - k * 22; bx(D, s * 22, 4.5, z, 0.35, 9, 0.35); bx(N, s * 22, 9.2, z, 1.4, 0.35, 0.5); bx(N, s * 14, 0.04, z, 0.3, 0.04, 8); }
  for (const [arr, geo] of [[D, gDark], [N, gNeon]] as const) { geo.setAttribute('position', new THREE.Float32BufferAttribute(arr.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(arr.n, 3)); geo.setIndex(arr.i); geo.computeBoundingSphere(); own(geo); }
  root.add(new THREE.Mesh(gDark, dark), new THREE.Mesh(gNeon, neon));
  for (const t of [-1, 1]) world.colliders.addCircle(cx + t * 9, cz + 0, 0, 15, CITY_Y);   // (the gates are open: nothing to bump into)

  // ---- the plaza: a ring of light, a slowly turning hologram of a gate, three kiosks ----
  const plazaRing = new THREE.Mesh(own(new THREE.TorusGeometry(PLAZA, 0.35, 6, 96)), neon); plazaRing.rotation.x = Math.PI / 2; plazaRing.position.y = 0.2; root.add(plazaRing);
  const holo = new THREE.Group(), holoMat = own(new THREE.LineBasicMaterial({ color: NEON[0] })), hb = new THREE.BufferGeometry(), hp: number[] = [];
  const seg = (a: number[], b: number[]): void => { hp.push(...a, ...b); };
  const H = 26, W = 16; for (const s of [-1, 1]) { seg([s * W / 2, 0, 0], [s * W / 2, H, 0]); seg([s * (W / 2 - 1.2), 0, 0], [s * (W / 2 - 1.2), H - 2, 0]); }
  seg([-W / 2 - 4, H, 0], [W / 2 + 4, H, 0]); seg([-W / 2 - 3, H + 2, 0], [W / 2 + 3, H + 2, 0]); seg([-W / 2 - 4, H, 0], [-W / 2 - 3, H + 2, 0]); seg([W / 2 + 4, H, 0], [W / 2 + 3, H + 2, 0]); seg([-W / 2, H - 6, 0], [W / 2, H - 6, 0]); seg([-2, H - 6, 0], [-2, H, 0]); seg([2, H - 6, 0], [2, H, 0]);
  hb.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); own(hb); holo.add(new THREE.LineSegments(hb, holoMat), new THREE.Mesh(own(new THREE.CylinderGeometry(4, 5, 1.2, 24)), dark)); holo.position.y = 8; root.add(holo);
  const pedestal = new THREE.Mesh(own(new THREE.CylinderGeometry(6, 8, 8, 32)), dark); pedestal.position.y = 4; root.add(pedestal);
  const label = (text: string, sub: string): THREE.CanvasTexture => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#061018'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#35e8ff'; g.lineWidth = 4; g.strokeRect(3, 3, 250, 122); g.fillStyle = '#bff'; g.textAlign = 'center'; g.font = 'bold 40px monospace'; g.fillText(text, 128, 62); g.font = '20px monospace'; g.fillText(sub, 128, 100); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return own(t); };
  const kiosks = [{ at: [-26, 30], text: 'NEON', sub: 'colour', hint: () => `E · neon colour (now ${NEON_NAME[colour]})` }, { at: [0, 36], text: 'TRAFFIC', sub: 'cars', hint: () => `E · traffic (now ${TRAFFIC_NAME[traffic]})` }, { at: [26, 30], text: 'TAXI', sub: 'tour', hint: () => (ride ? 'E · get off the taxi' : 'E · take a taxi tour of the city') }];
  for (const k of kiosks) {
    const g = new THREE.Group(), body = new THREE.Mesh(own(new THREE.BoxGeometry(1.6, 2.6, 0.7)), dark), screen = new THREE.Mesh(own(new THREE.PlaneGeometry(1.4, 0.7)), own(new THREE.MeshBasicMaterial({ map: label(k.text, k.sub) })));
    body.position.y = 1.3; screen.position.set(0, 1.75, 0.36); g.add(body, screen, new THREE.Mesh(own(new THREE.BoxGeometry(1.7, 0.1, 0.8)), neon)); g.position.set(k.at[0], 0, k.at[1]); g.rotation.y = Math.atan2(-k.at[0], -k.at[1]) + Math.PI; root.add(g);
  }
  // signs on the towers (names of the project, in the glow of the city)
  const sign = (text: string, sub: string, x: number, y: number, z: number, w: number, yaw: number): void => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!; g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.font = 'bold 120px serif'; g.fillText(text, 256, 140); g.font = '36px monospace'; g.fillText(sub, 256, 200);
    const t = own(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(own(new THREE.PlaneGeometry(w, w / 2)), own(new THREE.MeshBasicMaterial({ map: t, transparent: true, color: NEON[1], depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })));
    m.position.set(x, y, z); m.rotation.y = yaw; root.add(m); signs.push(m);
  };
  const signs: THREE.Mesh[] = [];
  sign('光', 'HIKARU 2300', 0, 330, LIFT_Z - 5, 60, 0); sign('未来', 'FUTURE · MIRAI', -110, 260, -60 + 19, 46, 0); sign('稲荷', 'INARI', 115, 280, -70 + 20, 46, 0);

  // ---- the lift: a glass column up the front of the tallest tower to its roof deck ----
  const shaft = new THREE.Mesh(own(new THREE.CylinderGeometry(4.6, 4.6, TOP_Y - CITY_Y, 24, 1, true)), neonSoft); shaft.position.set(0, (TOP_Y - CITY_Y) / 2, LIFT_Z); root.add(shaft);
  const pad = new THREE.Mesh(own(new THREE.CylinderGeometry(4.3, 4.3, 0.4, 32)), neon); pad.position.set(0, 0.2, LIFT_Z); root.add(pad);
  const deckTop = new THREE.Mesh(own(new THREE.CylinderGeometry(10, 10, 0.8, 40)), dark); deckTop.position.set(0, TOP_Y - CITY_Y - 0.4, LIFT_Z); root.add(deckTop);
  const deckRim = new THREE.Mesh(own(new THREE.TorusGeometry(10, 0.2, 6, 48)), neon); deckRim.rotation.x = Math.PI / 2; deckRim.position.set(0, TOP_Y - CITY_Y + 0.9, LIFT_Z); root.add(deckRim);
  let liftY = 0, liftGoal = 0;                                                       // metres above the ground of the city

  // ---- the portals: back to the sky deck ----
  const portal = new THREE.Group(), pr = new THREE.Mesh(own(new THREE.TorusGeometry(2.4, 0.16, 10, 48)), neon), pd = new THREE.Mesh(own(new THREE.CircleGeometry(2.3, 36)), own(new THREE.MeshBasicMaterial({ color: 0x66ffa8, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })));
  portal.add(pr, pd); portal.position.set(0, 2.6, 346); root.add(portal);

  // ---- flying cars ----
  const lanes = [{ r: 170, y: 38, n: 10 }, { r: 330, y: 55, n: 12 }, { r: 500, y: 80, n: 14 }, { r: 250, y: 335, n: 8 }, { r: 450, y: 360, n: 8 }].flatMap((l, li) => Array.from({ length: l.n }, (_, i) => ({ r: l.r + (i % 2 ? 6 : -6), y: l.y + rand() * 14, a: (i / l.n) * 6.283 + li, v: (26 + rand() * 18) * (li % 2 ? -1 : 1), hue: Math.floor(rand() * 4) })));
  const body = own(new THREE.BoxGeometry(4.6, 0.9, 1.9)), cabin = own(new THREE.BoxGeometry(2.2, 0.7, 1.5)); cabin.translate(-0.3, 0.75, 0);
  const merged = new THREE.BufferGeometry(); { const p: number[] = [], n: number[] = [], ix: number[] = []; for (const g of [body, cabin]) { const b = p.length / 3; for (let i = 0; i < g.attributes.position.count; i++) { p.push(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)); n.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i)); } for (let i = 0; i < g.index!.count; i++) ix.push(b + g.index!.getX(i)); } merged.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); merged.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); merged.setIndex(ix); own(merged); }
  const glowGeo = own(new THREE.BoxGeometry(4.1, 0.14, 1.5)); glowGeo.translate(0, -0.5, 0);
  const carMat = own(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.25 })), carGlow = own(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const cars = new THREE.InstancedMesh(merged, carMat, lanes.length), glows = new THREE.InstancedMesh(glowGeo, carGlow, lanes.length); cars.frustumCulled = glows.frustumCulled = false;
  const tint = new THREE.Color(), shades = [0x2a3342, 0x44243a, 0x3a3320, 0x1f3a30];
  lanes.forEach((l, i) => { cars.setColorAt(i, tint.setHex(shades[l.hue])); glows.setColorAt(i, tint.setHex(NEON[l.hue])); });
  root.add(cars, glows);
  const taxi = new THREE.Mesh(merged, own(new THREE.MeshStandardMaterial({ color: 0xffd060, metalness: 0.7, roughness: 0.25, emissive: 0x553300 }))); taxi.scale.setScalar(1.6); root.add(taxi);

  // ---- state and the little things you can do ----
  const TRAFFIC_NAME = ['normal', 'off', 'rush hour']; let colour = 0, traffic = 0, ride = 0, was = false, taxiA = 0, arriving = false, riding = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const inside = (): boolean => controller.pos.y > CITY_Y - 60;
  const here = (x: number, z: number): number => Math.hypot(x - cx, z - cz);
  world.walkers.push((x, z) => {
    if (!(arriving || inside()) || here(x, z) > R - 2) return -1e9;
    const lx = x - cx, lz = z - cz;
    if (Math.hypot(lx, lz - LIFT_Z) < 4.2) return CITY_Y + liftY;
    if (controller.pos.y > TOP_Y - 30 && Math.hypot(lx, lz - LIFT_Z) < 9.6) return TOP_Y;
    return CITY_Y;
  });
  const setColour = (): void => { const c = NEON[colour]; neon.color.setHex(c); neonSoft.color.setHex(c); holoMat.color.setHex(c); floorMat.emissive.setHex(c); };
  const tip = document.createElement('div'); tip.style.cssText = 'position:fixed;left:50%;bottom:150px;transform:translateX(-50%);padding:6px 14px;border-radius:8px;background:rgba(12,14,18,.85);color:#bff;font:13px ui-monospace,monospace;z-index:71;display:none;pointer-events:none'; document.body.append(tip);
  const nearest = (): { name: string; hint: string } | null => {
    if (!inside()) return null;
    const lx = controller.pos.x - cx, lz = controller.pos.z - cz;
    if (riding) return { name: 'taxi', hint: 'E · get off the taxi' };
    for (const [i, k] of kiosks.entries()) if (Math.hypot(lx - k.at[0], lz - k.at[1]) < 3.2) return { name: ['neon', 'traffic', 'taxi'][i], hint: k.hint() };
    if (Math.hypot(lx, lz - LIFT_Z) < 4.2 && liftY === liftGoal) return { name: 'lift', hint: liftGoal ? 'E · glass lift down' : 'E · glass lift up to the roof deck' };
    return null;
  };
  const land = (): void => { riding = false; controller.fly = was; ride = 0; controller.place(cx + 4, cz + 20, 0); };
  addEventListener('keydown', (ev) => {
    if (ev.code !== 'KeyE' || ev.repeat) return; const n = nearest(); if (!n) return;
    if (n.name === 'neon') { colour = (colour + 1) % NEON.length; setColour(); }
    else if (n.name === 'traffic') traffic = (traffic + 1) % TRAFFIC_NAME.length;
    else if (n.name === 'lift') liftGoal = liftGoal ? 0 : TOP_Y - CITY_Y;
    else if (n.name === 'taxi') { if (riding) land(); else { riding = true; was = controller.fly; controller.fly = true; ride = 70; taxiA = Math.atan2(controller.pos.z - cz, controller.pos.x - cx); } }
  });
  let last = performance.now();
  const tick = (now: number): void => {
    requestAnimationFrame(tick); const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!inside() && !arriving) return;
    const speed = [1, 0, 3][traffic];
    lanes.forEach((l, i) => {
      l.a += (l.v / l.r) * dt * speed; p.set(Math.cos(l.a) * l.r, l.y, Math.sin(l.a) * l.r);
      e.set(0, -l.a + (l.v > 0 ? 0 : Math.PI) + Math.PI / 2 * (l.v > 0 ? -1 : 1) + Math.PI / 2, 0); q.setFromEuler(e); m4.compose(p, q, one); cars.setMatrixAt(i, m4); glows.setMatrixAt(i, m4);
    });
    cars.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
    holo.rotation.y += dt * 0.5; for (const s of signs) s.position.y += Math.sin(now / 900) * 0.02;
    const dy = liftGoal - liftY; if (Math.abs(dy) > 0.01) { liftY += Math.sign(dy) * Math.min(Math.abs(dy), 45 * dt); const r = Math.hypot(controller.pos.x - cx, controller.pos.z - (cz + LIFT_Z)) < 4.2; pad.position.y = liftY + 0.2; if (r) { controller.pos.y = CITY_Y + liftY; controller.eyeY = controller.pos.y + 1.7; controller.vy = 0; controller.grounded = true; } }
    if (riding) {
      ride -= dt; taxiA += (35 / TAXI_R) * dt; p.set(cx + Math.cos(taxiA) * TAXI_R, CITY_Y + TAXI_Y, cz + Math.sin(taxiA) * TAXI_R); controller.pos.copy(p); controller.pos.y -= 1.7; controller.eyeY = p.y; controller.vy = 0;
      taxi.position.set(p.x - cx, TAXI_Y, p.z - cz); taxi.rotation.y = -taxiA; if (ride <= 0) land();
    } else { taxiA = 0; taxi.position.set(26 + 4, 0.8, 30 - 5); taxi.rotation.y = 0.6; }
    const n = nearest(); tip.style.display = n ? 'block' : 'none'; if (n) tip.textContent = n.hint;
    if (!riding && Math.hypot(controller.pos.x - (cx + portal.position.x), controller.pos.z - (cz + portal.position.z)) < 2 && controller.pos.y < CITY_Y + 20) { arriving = false; backToDeck(); }
    pr.rotation.z += dt; pd.rotation.z -= dt * 0.6;
  };
  requestAnimationFrame(tick);
  return {
    enter: () => { arriving = true; liftY = liftGoal = 0; pad.position.y = 0.2; controller.place(cx, cz + 312, 0); arriving = false; },
    inside,
  };
}
