import * as THREE from 'three';
import { GeoBuilder } from '../core/Geo';
import type { Controller } from '../player/Controller';
import { buildFutureCity, type FutureCity } from './FutureCity';
import { BOUNDS, type World } from '../world/World';

const HEIGHT = 900, RADIUS = 16;

/**
 * The owner's secret place high above the mountain, for coding in public where nobody can see: a round stone deck with lanterns and a gate.
 * It exists only in the developer panel (dev server), so nobody else can reach it, and it is only solid for someone who is already up there.
 * The way out is locked: at the lock (E) a tiny coding test asks a question, and a right answer opens the lock and the gate's light, which carries the dev back down.
 * R always works as well (the checkpoint of the stage), so nobody is ever stuck.
 * Once the lock is open a portal appears beside it, to the futuristic city (FutureCity.ts), which is built the first time somebody steps through.
 */
export function buildSkyDeck(world: World, controller: Controller): { go: () => void; leave: () => boolean } {
  const at = world.landmarks.find((l) => l.id === 'summit') ?? world.landmarks[0];
  // straight above a spot where no landmark stands, so a teleport from the deck to any landmark never lands back on it
  const free = [60, -60, 120, -120, 200].map((d) => at.x + d).find((x) => x > BOUNDS.x0 + 20 && x < BOUNDS.x1 - 20 && world.landmarks.every((l) => Math.hypot(l.x - x, l.z - at.z) > RADIUS + 12)) ?? at.x + 60, cx = free, cz = at.z;
  const m = world.matMap(), b = new GeoBuilder();
  b.add('granite', new THREE.CylinderGeometry(RADIUS, RADIUS - 1.5, 1.6, 48), [0, -0.8, 0]);
  b.add('verm', new THREE.TorusGeometry(RADIUS - 0.2, 0.18, 8, 64), [0, 0.1, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, x = Math.sin(a) * (RADIUS - 1.4), z = Math.cos(a) * (RADIUS - 1.4);
    b.add('black', new THREE.CylinderGeometry(0.18, 0.22, 2.2, 10), [x, 1.1, z]); b.add('glow', new THREE.SphereGeometry(0.55, 14, 10), [x, 2.5, z]);
  }
  for (const s of [-1, 1]) b.add('verm', new THREE.CylinderGeometry(0.3, 0.34, 7, 14), [s * 3, 3.5, -6]);
  b.box('black', 9, 0.5, 0.7, [0, 7.3, -6], [0, 0, 0], 0.05); b.box('verm', 7.6, 0.4, 0.5, [0, 6.1, -6], [0, 0, 0], 0.04);
  const LX = 6.5, LZ = 0;                                                                                      // the lock stands right of the middle
  b.box('stone', 0.9, 1.1, 0.9, [LX, 0.55, LZ], [0, 0, 0], 0.06); b.box('bronze', 0.5, 0.42, 0.22, [LX, 1.3, LZ], [0, 0, 0], 0.05);
  const deck = b.toGroup(m); deck.position.set(cx, HEIGHT, cz); world.group.add(deck);
  const green = new THREE.MeshStandardMaterial({ color: 0x66ffa8, emissive: 0x22cc77, emissiveIntensity: 1.2 });
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 8, 20, Math.PI), m.bronze); shackle.position.set(LX, 1.5, LZ); deck.add(shackle);
  const door = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.08, 32), green); door.position.set(0, 0.04, -4.2); door.visible = false; deck.add(door);
  const portal = new THREE.Group(), ring = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.16, 10, 48), new THREE.MeshBasicMaterial({ color: 0x35e8ff })), veil = new THREE.Mesh(new THREE.CircleGeometry(2.2, 36), new THREE.MeshBasicMaterial({ color: 0xff3fd0, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  portal.add(ring, veil); portal.position.set(-6.5, 2.4, 0); portal.rotation.y = Math.PI / 2; portal.visible = false; deck.add(portal);
  let lift = false, open = false, city: FutureCity | null = null;
  const spin = (): void => { ring.rotation.z += 0.02; veil.rotation.z -= 0.012; requestAnimationFrame(spin); }; spin();
  world.walkers.push((x, z) => ((lift || controller.pos.y > HEIGHT - 50) && Math.hypot(x - cx, z - cz) < RADIUS - 0.4 ? HEIGHT : -1e9));
  const up = (): boolean => controller.pos.y > HEIGHT - 50;
  const leave = (): boolean => { if (!open) return false; controller.place(at.x, at.z, at.yaw); return true; };
  // the lock: E beside it asks a tiny coding test
  const tip = document.createElement('div'); tip.style.cssText = 'position:fixed;left:50%;bottom:150px;transform:translateX(-50%);padding:6px 14px;border-radius:8px;background:rgba(12,14,18,.85);color:#bff;font:13px ui-monospace,monospace;z-index:71;display:none;pointer-events:none';
  const box = document.createElement('form'); box.style.cssText = 'position:fixed;left:50%;top:30%;transform:translateX(-50%);width:min(440px,86vw);padding:16px 18px;border-radius:12px;background:rgba(12,14,18,.94);border:1px solid #66ffa8;color:#eee;font:14px/1.5 ui-monospace,monospace;z-index:72;display:none';
  const q = document.createElement('div'), field = document.createElement('input'), msg = document.createElement('div'); field.style.cssText = 'width:100%;box-sizing:border-box;margin-top:10px;padding:6px 8px;background:#111;color:#fff;border:1px solid #567;border-radius:6px;font:inherit'; field.setAttribute('aria-label', 'Answer'); field.autocomplete = 'off'; msg.style.cssText = 'margin-top:8px;color:#9fd';
  box.append(q, field, msg); document.body.append(tip, box);
  const TESTS: [string, string][] = [['What does [1, 2, 3].map((n) => n * 2).join("") print?', '246'], ['In JavaScript, what does typeof null give?', 'object'], ['Is 0.1 + 0.2 === 0.3 true or false in JavaScript?', 'false'], ['What does "5" + 3 give in JavaScript?', '53'], ['How long is [..."fox"]?', '3'], ['What does [10, 9, 1].sort()[0] give?', '1']];
  let ask = 0;
  const show = (): void => { ask = (ask + 1 + Math.floor(Math.random() * (TESTS.length - 1))) % TESTS.length; q.textContent = `🔒 Tell the lock: ${TESTS[ask][0]}`; field.value = ''; };
  const near = (): boolean => up() && Math.hypot(controller.pos.x - (cx + LX), controller.pos.z - (cz + LZ)) < 3;
  const close = (): void => { box.style.display = 'none'; field.blur(); };
  box.addEventListener('submit', (e) => {
    e.preventDefault();
    if (field.value.trim().toLowerCase() !== TESTS[ask][1]) { msg.textContent = 'The lock stays shut. Try another one.'; show(); return; }
    open = true; shackle.rotation.z = 0.9; shackle.position.y = 1.62; door.visible = true; portal.visible = true; msg.textContent = ''; close();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && box.style.display !== 'none') { close(); return; }
    if (e.code === 'KeyE' && !e.repeat && near() && !open && box.style.display === 'none') { e.preventDefault(); document.exitPointerLock?.(); show(); msg.textContent = ''; box.style.display = 'block'; field.focus(); }
  });
  // every fifth of a second: the hint at the lock, and the light of the open gate carries the dev back down
  window.setInterval(() => {
    tip.style.display = near() && !open && box.style.display === 'none' ? 'block' : 'none'; tip.textContent = 'E · the lock asks a question';
    if (open && up() && Math.hypot(controller.pos.x - cx, controller.pos.z - (cz - 4.2)) < 1.6) { open = false; shackle.rotation.z = 0; shackle.position.y = 1.5; door.visible = false; portal.visible = false; controller.place(at.x, at.z, at.yaw); }
    if (open && up() && !city?.inside() && Math.hypot(controller.pos.x - (cx + portal.position.x), controller.pos.z - cz) < 1.8) { city ??= buildFutureCity(world, controller, backFromCity); city.enter(); }
  }, 200);
  // from the city's portal back to the deck, beside the deck's portal (the lock stays open)
  const backFromCity = (): void => { lift = true; controller.place(cx - 3.5, cz + 3, -Math.PI / 2); lift = false; };
  return {
    go: () => { open = false; shackle.rotation.z = 0; shackle.position.y = 1.5; door.visible = false; portal.visible = false; lift = true; controller.place(cx, cz + 4, Math.PI); lift = false; },
    leave,
  };
}
