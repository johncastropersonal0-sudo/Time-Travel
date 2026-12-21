/**
 * The live hero: a procedural torii tunnel (instanced gates, stone steps, cedar trunks, lantern glows, embers) drawn with three.js.
 * The camera climbs the path slowly by itself and further as the page is scrolled; the mouse turns the head a little.
 * One canvas, paused when the hero is off screen or the tab is hidden. Bundled and loaded only when the device and the visitor allow it (see hero-boot.js).
 * Everything is made here in code: no models, no textures to download.
 */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Fog, Color, InstancedMesh, BoxGeometry, CylinderGeometry, ConeGeometry, MeshStandardMaterial, Matrix4, Quaternion, Vector3, Euler,
  HemisphereLight, DirectionalLight, PointLight, Points, BufferGeometry, BufferAttribute, PointsMaterial, AdditiveBlending, CanvasTexture, MathUtils,
} from 'three';

const canvas = document.getElementById('hero3d'), hero = canvas.closest('.hero');
const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
const scene = new Scene(), FOG = new Color(0x1b1015); scene.background = FOG; scene.fog = new Fog(FOG, 7, 58);
const camera = new PerspectiveCamera(64, 1, 0.1, 120);
const RISE = 0.074, cx = (z) => Math.sin(z * 0.045) * 2.2, gy = (z) => -z * RISE;           // the path winds a little and climbs

scene.add(new HemisphereLight(0xffd3a8, 0x20140f, 1.15));
const sun = new DirectionalLight(0xffb070, 1.5); sun.position.set(-6, 9, 8); scene.add(sun);
const lamp = new PointLight(0xffa860, 26, 17, 1.6); scene.add(lamp);

const m4 = new Matrix4(), q = new Quaternion(), e = new Euler(), one = new Vector3(1, 1, 1), pos = new Vector3();
const put = (mesh, i, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => { q.setFromEuler(e.set(0, ry, 0)); m4.compose(pos.set(x, y, z), q, one.set(sx, sy, sz)); mesh.setMatrixAt(i, m4); };
const GATES = 54, GAP = 3.4, Z0 = -4;
const red = new MeshStandardMaterial({ color: 0xd2381a, roughness: 0.55 }), black = new MeshStandardMaterial({ color: 0x15100e, roughness: 0.8 });
const pillar = new CylinderGeometry(0.16, 0.18, 3.4, 10); pillar.translate(0, 1.7, 0);
const base = new CylinderGeometry(0.21, 0.21, 0.5, 10); base.translate(0, 0.25, 0);
const kasagi = new BoxGeometry(3.7, 0.22, 0.55), nuki = new BoxGeometry(3.0, 0.14, 0.2), shimaki = new BoxGeometry(3.3, 0.14, 0.36);
const P = new InstancedMesh(pillar, red, GATES * 2), B = new InstancedMesh(base, black, GATES * 2), K = new InstancedMesh(kasagi, black, GATES), S = new InstancedMesh(shimaki, red, GATES), N = new InstancedMesh(nuki, red, GATES);
for (let i = 0; i < GATES; i++) {
  const z = Z0 - i * GAP, x = cx(z), y = gy(z), ry = Math.atan(0.045 * 2.2 * Math.cos(z * 0.045)), c = Math.cos(ry), s = -Math.sin(ry);
  for (const side of [-1, 1]) { put(P, i * 2 + (side > 0 ? 1 : 0), x + side * 1.3 * c, y, z + side * 1.3 * s, ry); put(B, i * 2 + (side > 0 ? 1 : 0), x + side * 1.3 * c, y, z + side * 1.3 * s, ry); }
  put(K, i, x, y + 3.62, z, ry); put(S, i, x, y + 3.4, z, ry); put(N, i, x, y + 2.7, z, ry);
}
for (const m of [P, B, K, S, N]) { m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; scene.add(m); }

// stone steps
const STEPS = 190, stepGeo = new BoxGeometry(2.7, 0.16, 0.95), stoneMat = new MeshStandardMaterial({ color: 0x6d6a66, roughness: 0.95 }), steps = new InstancedMesh(stepGeo, stoneMat, STEPS);
for (let i = 0; i < STEPS; i++) { const z = 1 - i * 0.95; put(steps, i, cx(z), gy(z) - 0.08, z, Math.atan(0.045 * 2.2 * Math.cos(z * 0.045))); }
steps.instanceMatrix.needsUpdate = true; steps.frustumCulled = false; scene.add(steps);
const ground = new InstancedMesh(new BoxGeometry(40, 0.1, 1.2), new MeshStandardMaterial({ color: 0x18261a, roughness: 1 }), STEPS);   // the slope under the trees, in slabs that follow the climb
for (let i = 0; i < STEPS; i++) { const z = 1 - i * 0.95; put(ground, i, cx(z), gy(z) - 0.22, z); }
ground.instanceMatrix.needsUpdate = true; ground.frustumCulled = false; scene.add(ground);

// cedar trunks and dark crowns on both sides (a deterministic scatter)
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const TREES = 150, trunk = new InstancedMesh(new CylinderGeometry(0.34, 0.5, 16, 7), new MeshStandardMaterial({ color: 0x2a1c14, roughness: 1 }), TREES), crown = new InstancedMesh(new ConeGeometry(2.6, 9, 8), new MeshStandardMaterial({ color: 0x0f2a1a, roughness: 1 }), TREES);
for (let i = 0; i < TREES; i++) { const z = 3 - rnd() * 175, side = rnd() < 0.5 ? -1 : 1, x = cx(z) + side * (4.4 + rnd() * 11), h = 0.8 + rnd() * 0.5; put(trunk, i, x, gy(z) + 8 * h, z, 0, 1, h, 1); put(crown, i, x, gy(z) + 14 * h, z, rnd() * 3, 1 + rnd() * 0.3, h, 1 + rnd() * 0.3); }
for (const m of [trunk, crown]) { m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; scene.add(m); }

// lantern glows and embers
const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,200,130,.5)'); r.addColorStop(1, 'rgba(255,140,60,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new CanvasTexture(c); })();
const glowPos = new Float32Array(2 * 28 * 3); for (let i = 0; i < 28; i++) for (const side of [-1, 1]) { const z = -3 - i * 6.8, k = (i * 2 + (side > 0 ? 1 : 0)) * 3; glowPos[k] = cx(z) + side * 2.0; glowPos[k + 1] = gy(z) + 1.1; glowPos[k + 2] = z; }
const glowGeo = new BufferGeometry(); glowGeo.setAttribute('position', new BufferAttribute(glowPos, 3));
const glow = new Points(glowGeo, new PointsMaterial({ map: dot, color: 0xffb468, size: 1.1, transparent: true, depthWrite: false, blending: AdditiveBlending })); glow.frustumCulled = false; scene.add(glow);
const EM = 140, emPos = new Float32Array(EM * 3), emSeed = new Float32Array(EM * 3); for (let i = 0; i < EM * 3; i++) emSeed[i] = rnd();
const emGeo = new BufferGeometry(); emGeo.setAttribute('position', new BufferAttribute(emPos, 3));
const embers = new Points(emGeo, new PointsMaterial({ map: dot, color: 0xffa050, size: 0.16, transparent: true, depthWrite: false, blending: AdditiveBlending })); embers.frustumCulled = false; scene.add(embers);

let w = 0, h = 0, mx = 0, my = 0, yaw = 0, pit = 0, run = false, last = 0, t = 0;
const resize = () => { const r = hero.getBoundingClientRect(); if (r.width === w && r.height === h) return; w = r.width; h = r.height; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();
addEventListener('pointermove', (ev) => { mx = ev.clientX / innerWidth - 0.5; my = ev.clientY / innerHeight - 0.5; }, { passive: true });
const frame = (now) => {
  if (!run) return; requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; resize();
  const scroll = Math.min(1, scrollY / Math.max(1, hero.offsetHeight)), u = Math.min(120, 2 + t * 0.55 + scroll * 38), z = Z0 - u, ahead = z - 3;
  yaw += (-mx * 0.22 - yaw) * 0.05; pit += (-my * 0.1 - pit) * 0.05;
  camera.position.set(cx(z) + Math.sin(t * 0.4) * 0.12, gy(z) + 1.65 + Math.sin(t * 1.9) * 0.015, z);
  camera.lookAt(cx(ahead) + Math.sin(yaw) * 6, gy(ahead) + 1.5 + 0.8 + pit * 8, ahead); camera.rotateY(0); lamp.position.copy(camera.position).add(new Vector3(0, 0.6, -0.8));
  const a = emGeo.attributes.position.array; for (let i = 0; i < EM; i++) { const k = i * 3, ph = (t * (0.08 + emSeed[k] * 0.12) + emSeed[k + 1]) % 1; a[k] = camera.position.x + (emSeed[k] - 0.5) * 12 + Math.sin(t + emSeed[k + 2] * 9) * 0.4; a[k + 1] = camera.position.y - 1.3 + ph * 5; a[k + 2] = camera.position.z - 2 - emSeed[k + 2] * 22; } emGeo.attributes.position.needsUpdate = true;
  renderer.render(scene, camera);
};
const start = () => { if (run || document.hidden) return; run = true; last = performance.now(); requestAnimationFrame(frame); };
new IntersectionObserver(([en]) => { if (en.isIntersecting) start(); else run = false; }).observe(hero);
document.addEventListener('visibilitychange', () => { if (document.hidden) run = false; else if (hero.getBoundingClientRect().bottom > 0) start(); });
canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); run = false; document.documentElement.classList.remove('hero3d-on'); });
start(); renderer.render(scene, camera); requestAnimationFrame(() => document.documentElement.classList.add('hero3d-on'));
