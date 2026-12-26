import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FORTUNES, LOW_GATES, POEM, THOUSAND, VISIT } from '../data/charmText';
import { ERA_BITS, sharedUniforms, type EraId } from '../materials/Weathering';
import type { Text } from '../packs/schema';
import type { AskBox } from '../ui/AskBox';
import type { Things } from '../ui/Things';
import type { World } from '../world/World';

const STORE = 'fushimi.visit', MAX_SLIPS = 36;
interface Kept { done: string[]; slips: number; wish: string; lines: number[] }
export interface CharmHooks { read: (t: Text, sub: string, x: Text) => void; toast: (s: string, sec?: number) => void; sound: (k: 'coin' | 'light' | 'bow' | 'suzu') => void; chime: () => void; bilingual: () => boolean; figures: THREE.Texture; foxes: () => [number, number] }

/**
 * The small pleasures of a visit: fortune slips tied to a rack, a wish board, foxes of stone that nod to who passes, the number of the gate one is
 * walking under, six lines of a poem on the back of six pillars, what happens at the thousandth gate, and the list of what has been done. Everything
 * the visitor leaves behind stays in this browser.
 */
export class Charm {
  readonly group = new THREE.Group();
  private kept: Kept = { done: [], slips: 0, wish: '', lines: [] };
  private slips!: THREE.InstancedMesh; private plaque = document.createElement('canvas'); private plaqueTex = new THREE.CanvasTexture(this.plaque);
  private line: { s: number; x: number; y: number; z: number; rx: number; rz: number; tx: number; tz: number }[][] = [[], [], [], []];
  /** where the rack and the board stand: nothing grows there */ readonly clear: { x: number; z: number; r: number }[] = [];
  private poemAt = POEM.map(() => new THREE.Vector3(0, -999, 0)); private paper: THREE.InstancedMesh; private poemEra = -1;
  private el = document.createElement('div'); private shown = -1; private elT = 0; private passed = false;
  private throng: THREE.InstancedMesh; private throngT = -1; private throngU = { uMap: { value: null as THREE.Texture | null }, uK: { value: 0 }, uTime: sharedUniforms.uTime };
  private nod = { value: [new THREE.Vector4(), new THREE.Vector4()] }; private nods: { i: number; t: number }[] = [{ i: -1, t: 9 }, { i: -1, t: 9 }]; private rested: Float32Array;

  constructor(private world: World, things: Things, ask: AskBox, private h: CharmHooks) {
    this.group.name = 'charm'; try { this.kept = { ...this.kept, ...JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Kept> }; } catch { /* storage may be unavailable */ }
    const mats = world.matMap(), wood = mats.wood, paperMat = new THREE.MeshStandardMaterial({ color: 0xf3ede0, roughness: 0.9, side: THREE.DoubleSide });
    // ---- the fortune box and its rack, and the wish board: beside the forecourt of the main hall ----
    const A = this.site(1.5), box = (w: number, hh: number, d: number, x: number, y: number, z: number, ry = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, hh, d).toNonIndexed().rotateY(ry).translate(x, y, z);
    const rack = new THREE.Group(), R = mergeGeometries([box(0.09, 1.9, 0.09, -0.9, 0.95, 0), box(0.09, 1.9, 0.09, 0.9, 0.95, 0), ...[0.75, 1.1, 1.45].map((y) => box(1.8, 0.03, 0.03, 0, y, 0)), box(2.3, 0.07, 0.5, 0, 1.93, 0), box(0.44, 0.05, 0.4, 0, 0.98, 0.62), box(0.36, 0.34, 0.3, 0, 1.17, 0.62), box(0.08, 0.96, 0.08, -0.14, 0.48, 0.62), box(0.08, 0.96, 0.08, 0.14, 0.48, 0.62)])!, rm = new THREE.Mesh(R, wood); rm.castShadow = rm.receiveShadow = true; rack.add(rm);
    const slipGeo = mergeGeometries([new THREE.PlaneGeometry(0.035, 0.17).translate(-0.02, -0.07, 0.022).rotateZ(0.16), new THREE.PlaneGeometry(0.035, 0.15).translate(0.02, -0.06, 0.026).rotateZ(-0.2), new THREE.BoxGeometry(0.05, 0.035, 0.05)])!;
    this.slips = new THREE.InstancedMesh(slipGeo, paperMat, MAX_SLIPS); const m = new THREE.Matrix4(); for (let i = 0; i < MAX_SLIPS; i++) this.slips.setMatrixAt(i, m.makeRotationY((i * 7 % 5 - 2) * 0.12).setPosition(-0.78 + (i * 5 % 12) * 0.142, [1.45, 1.1, 0.75][Math.floor(i / 12)], 0)); this.slips.count = Math.min(MAX_SLIPS, 5 + this.kept.slips); rack.add(this.slips);
    this.stand(rack, A, 1.0, 0.35);
    things.add({ at: rack.localToWorld(new THREE.Vector3(0, 1.17, 0.62)), reach: 3.4, aim: 0.92, text: { en: 'Draw a fortune slip', ja: 'おみくじを引く' }, use: () => this.draw() });
    const B = this.site(1.6, A), board = new THREE.Group(), bg = mergeGeometries([box(0.1, 2.1, 0.1, -1.05, 1.05, 0), box(0.1, 2.1, 0.1, 1.05, 1.05, 0), box(2.1, 1.05, 0.05, 0, 1.3, 0), box(2.7, 0.06, 0.55, 0, 2.2, 0.12), box(2.5, 0.06, 0.3, 0, 2.27, 0.08)])!, bm = new THREE.Mesh(bg, wood); bm.castShadow = bm.receiveShadow = true; board.add(bm);
    const shape = (w: number, hh: number): THREE.BufferGeometry => { const s = new THREE.Shape(); s.moveTo(-w, -hh); s.lineTo(w, -hh); s.lineTo(w, hh * 0.55); s.lineTo(0, hh * 1.25); s.lineTo(-w, hh * 0.55); s.closePath(); const g = new THREE.ShapeGeometry(s), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * w) + 0.5, (p.getY(i) + hh) / (2.25 * hh)); return g; };
    const small = new THREE.InstancedMesh(shape(0.13, 0.09), new THREE.MeshStandardMaterial({ map: this.others(), roughness: 0.8 }), 9); for (let i = 0; i < 9; i++) { const c = i % 5, r = Math.floor(i / 5); small.setMatrixAt(i, m.makeRotationZ((i * 3 % 5 - 2) * 0.03).setPosition(-0.8 + c * 0.4 + r * 0.2, 1.62 - r * 0.62, 0.05 + 0.006 * (i % 3))); } board.add(small);
    const mine = new THREE.Mesh(shape(0.27, 0.17), new THREE.MeshStandardMaterial({ map: this.plaqueTex, roughness: 0.75 })); mine.position.set(0, 1.3, 0.075); board.add(mine); this.plaqueTex.colorSpace = THREE.SRGBColorSpace; this.paint();
    this.stand(board, B, 1.2, 0.3);
    things.add({ at: board.localToWorld(new THREE.Vector3(0, 1.35, 0.1)), reach: 3.6, aim: 0.92, text: () => this.kept.wish ? { en: 'Your wish hangs here. Write another', ja: 'あなたの絵馬。書き直す' } : { en: 'Write a wish on a wooden plaque', ja: '絵馬に願いを書く' }, use: () => ask.ask({ en: 'Your wish', ja: 'あなたの願い' }, { en: 'One line. It hangs on this board and stays only in this browser.', ja: '一行だけ。この絵馬掛けに掛かり、このブラウザーにのみ残ります。' }, this.kept.wish, 48, (v) => { if (v === null) return; this.kept.wish = v; this.save(); this.paint(); if (v) { this.h.sound('light'); this.mark('wish'); } }) });
    // ---- the gates in the order one walks through them ----
    for (let e = 0; e < 4; e++) this.line[e] = world.gateLine.filter((g) => g.mask & ERA_BITS[e as EraId]).sort((a, b) => a.s - b.s);
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.42), new THREE.MeshStandardMaterial({ map: this.slipTex(), roughness: 0.9, side: THREE.DoubleSide }), POEM.length); this.paper.frustumCulled = false; this.group.add(this.paper);
    POEM.forEach((p, i) => things.add({ at: this.poemAt[i], reach: 3.2, aim: 0.93, mask: 7, text: { en: 'Read the slip on the back of the pillar', ja: '柱の裏の紙を読む' }, use: () => { if (!this.kept.lines.includes(i)) this.kept.lines.push(i); this.save(); this.h.chime(); this.h.read({ en: `Gate ${p.n}`, ja: `${p.n}本目の鳥居` }, `${this.kept.lines.length} / ${POEM.length}`, p.line); if (this.kept.lines.length === POEM.length) this.mark('poem'); } }));
    const e = this.el; e.id = 'gateno'; e.setAttribute('aria-hidden', 'true'); e.style.cssText = 'position:fixed;left:50%;top:22px;transform:translateX(-50%);font:500 15px/1.4 ui-serif,Georgia,serif;letter-spacing:.05em;color:#f7ead0;text-shadow:0 1px 6px #000,0 0 2px #000;opacity:0;transition:opacity .8s;pointer-events:none;z-index:6;text-align:center'; document.body.append(e);
    // ---- everyone who ever put up a gate, for a moment ----
    const g = new THREE.PlaneGeometry(1, 2).translate(0, 1, 0); this.throngU.uMap.value = h.figures;
    this.throng = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: this.throngU, side: THREE.DoubleSide,
      vertexShader: 'uniform float uTime; varying vec2 vP; varying float vY; void main() { vec3 c = instanceMatrix[3].xyz; float id = float(gl_InstanceID); vec2 f = normalize(cameraPosition.xz - c.xz); vec3 r = vec3(f.y, 0.0, -f.x); vec3 p = c + r * position.x + vec3(0.0, position.y + 0.03 * sin(uTime + id), 0.0); vY = position.y; vP = vec2((uv.x + mod(id * 2.0, 4.0)) / 4.0, (uv.y + mod(id, 4.0)) / 4.0); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform sampler2D uMap; uniform float uK; varying vec2 vP; varying float vY; void main() { float a = texture2D(uMap, vP).a * uK * smoothstep(0.0, 0.9, vY); if (a < 0.01) discard; gl_FragColor = vec4(vec3(1.0, 0.72, 0.36) * a * 0.55, 1.0); }' }), 30);
    this.throng.frustumCulled = false; this.throng.visible = false; this.group.add(this.throng);
    // ---- the stone foxes bend their necks (in the vertex shader of the granite they are cut from) ----
    this.rested = new Float32Array(world.kitsune.length); const gr = mats.granite, was = gr.onBeforeCompile, key = gr.customProgramCacheKey.bind(gr);
    gr.customProgramCacheKey = () => key() + '|nod'; gr.onBeforeCompile = (sh, r) => {
      was.call(gr, sh, r); sh.uniforms.uNod = this.nod;
      sh.vertexShader = 'uniform vec4 uNod[2];\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifndef USE_INSTANCING
for (int i = 0; i < 2; i++) if (uNod[i].w > 0.0 && distance(modelMatrix[3].xz, uNod[i].xy) < 0.3) { float nk = smoothstep(1.2, 1.46, transformed.y) * uNod[i].w, nc = cos(nk), ns = sin(nk); vec2 nq = transformed.yz - vec2(1.3, 0.05); transformed.yz = vec2(1.3, 0.05) + vec2(nc * nq.x - ns * nq.y, ns * nq.x + nc * nq.y); }
#endif`);
    }; gr.needsUpdate = true;
  }

  /** an even spot free of everything beside the forecourt of the main hall, near the path and facing it */
  private site(r: number, not?: { x: number; z: number }): { x: number; z: number; yaw: number } {
    const W = this.world, s0 = W.landmarks.find((l) => l.id === 'honden')!.s; let best = { x: 0, z: 0, yaw: 0 }, bc = 1e9;
    for (let ds = -34; ds <= 34; ds += 2) for (const side of [-1, 1]) for (let l = 4; l <= 15; l += 1) {
      const f = W.frame(s0 + ds, side * l), y = W.groundAt(f.x, f.z), c = Math.abs(ds) * 0.25 + l * 0.6 + (Math.abs(ds) < 9 ? 7 : 0);       // not in front of the hall
      if (c >= bc || (not && Math.hypot(not.x - f.x, not.z - f.z) < 4)) continue;
      let free = W.path.nearest(f.x, f.z).d > W.path.nearest(f.x, f.z).hw + r * 0.8; for (let a = 0; a < 6 && free; a++) free = Math.abs(W.groundAt(f.x + Math.cos(a) * r, f.z + Math.sin(a) * r) - y) < 0.16; for (let e = 0; e < 4 && free; e++) { W.colliders.setEra(e); free = !W.colliders.hit(f.x, f.z, r + 0.5, y); }
      if (free) { bc = c; best = { x: f.x, z: f.z, yaw: Math.atan2(-f.rx * side, -f.rz * side) }; }
    }
    W.colliders.setEra(sharedUniforms.uEraA.value); if (bc > 1e8) console.warn('[charm] no free spot'); return best;
  }
  private stand(g: THREE.Group, at: { x: number; z: number; yaw: number }, hx: number, hz: number): void { g.position.set(at.x, this.world.groundAt(at.x, at.z), at.z); g.rotation.y = at.yaw; g.updateMatrixWorld(true); this.clear.push({ x: at.x + Math.sin(at.yaw) * 0.5, z: at.z + Math.cos(at.yaw) * 0.5, r: 2.1 }); this.group.add(g); this.world.colliders.addObb(at.x, at.z, hx, hz, at.yaw); }
  private canvas(w: number, hh: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture { const c = document.createElement('canvas'); c.width = w; c.height = hh; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  private slipTex(): THREE.Texture { return this.canvas(32, 128, (g) => { g.fillStyle = '#efe6cf'; g.fillRect(0, 0, 32, 128); g.strokeStyle = '#3a2c22'; g.lineWidth = 2.4; for (let y = 14; y < 112; y += 11) { g.beginPath(); g.moveTo(10, y); g.quadraticCurveTo(18, y - 4, 22, y + 3); g.moveTo(16, y - 3); g.lineTo(15, y + 6); g.stroke(); } g.fillStyle = '#c8321f'; g.fillRect(9, 115, 13, 9); }); }
  private others(): THREE.Texture { return this.canvas(128, 96, (g) => { g.fillStyle = '#c99e66'; g.fillRect(0, 0, 128, 96); g.strokeStyle = 'rgba(90,55,25,.28)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(0, i * 11 + 4); g.bezierCurveTo(40, i * 11, 80, i * 11 + 9, 128, i * 11 + 3); g.stroke(); } g.fillStyle = '#f3ead8'; g.beginPath(); g.moveTo(36, 72); g.lineTo(52, 30); g.lineTo(60, 44); g.lineTo(68, 44); g.lineTo(76, 30); g.lineTo(92, 72); g.closePath(); g.fill(); g.strokeStyle = '#c8321f'; g.lineWidth = 4; g.beginPath(); g.moveTo(52, 58); g.lineTo(58, 55); g.moveTo(76, 58); g.lineTo(70, 55); g.stroke(); }); }
  /** the visitor's own plaque, with the wish in ink */
  private paint(): void {
    const c = this.plaque; c.width = 512; c.height = 360; const g = c.getContext('2d')!; g.fillStyle = '#d8b078'; g.fillRect(0, 0, 512, 360); g.strokeStyle = 'rgba(100,60,25,.25)'; g.lineWidth = 2; for (let i = 0; i < 18; i++) { g.beginPath(); g.moveTo(0, i * 21); g.bezierCurveTo(160, i * 21 - 12, 330, i * 21 + 16, 512, i * 21 + 2); g.stroke(); }
    g.strokeStyle = '#c8321f'; g.lineWidth = 6; g.beginPath(); g.moveTo(256, 40); g.lineTo(256, 78); g.stroke(); g.fillStyle = '#2a1c12'; g.textAlign = 'center'; g.font = '600 28px ui-serif,Georgia,serif'; g.fillText('願', 256, 120);
    const w = this.kept.wish || '…', out: string[] = ['']; g.font = '500 38px ui-serif,Georgia,serif'; for (const ch of w) { if (g.measureText(out[out.length - 1] + ch).width > 420) { const i = out[out.length - 1].lastIndexOf(' '); if (i > 0 && ch !== ' ') { out.push(out[out.length - 1].slice(i + 1) + ch); out[out.length - 2] = out[out.length - 2].slice(0, i); continue; } out.push(''); } out[out.length - 1] += ch; }
    out.slice(0, 4).forEach((l, i) => g.fillText(l, 256, 180 + i * 46)); this.plaqueTex.needsUpdate = true;
  }

  private draw(): void {
    const f = FORTUNES[Math.floor(Math.random() * FORTUNES.length)]; this.h.sound('coin'); this.kept.slips++; this.slips.count = Math.min(MAX_SLIPS, 5 + this.kept.slips); this.save(); this.mark('fortune');
    this.h.read(f.rank, this.h.bilingual() ? 'Your fortune, now tied to the rack · おみくじを結びました' : 'Your fortune, now tied to the rack', f.line);
  }
  private save(): void { try { localStorage.setItem(STORE, JSON.stringify(this.kept)); } catch { /* storage may be unavailable */ } }
  /** something of the visit is done for the first time */
  mark(id: string): void {
    if (this.kept.done.includes(id)) return; const v = VISIT.find((x) => x.id === id); if (!v) return; this.kept.done.push(id); this.save();
    this.h.toast(`✓ ${v.text.en}${this.h.bilingual() ? ' · ' + v.text.ja : ''}   ${this.kept.done.length} / ${VISIT.length}`, 3);
  }
  lowGates(): void { this.h.read({ en: 'The low gates', ja: '低い鳥居' }, '', LOW_GATES); this.mark('low'); }
  /** for the journal */
  list(): { text: Text; done: boolean; more: string }[] { const [f, of] = this.h.foxes(); return VISIT.map((v) => ({ text: v.text, done: this.kept.done.includes(v.id), more: v.id === 'poem' ? `${this.kept.lines.length} / ${POEM.length}` : v.id === 'foxes' ? `${f} / ${of}` : '' })); }
  probe(): { gate: number; done: string[]; slips: number; wish: string; lines: number; poem: number[][]; nod: number; throng: boolean } { return { gate: this.shown, done: this.kept.done, slips: this.kept.slips, wish: this.kept.wish, lines: this.kept.lines.length, poem: this.poemAt.map((p) => p.toArray()), nod: Math.max(this.nod.value[0].w, this.nod.value[1].w), throng: this.throngT >= 0 }; }

  /** `s`, `off`: where along the path the visitor is, and how far beside it */
  update(dt: number, era: EraId, travelling: boolean, at: THREE.Vector3, s: number, off: number, still: boolean): void {
    const L = this.line[era];
    if (era !== this.poemEra) {
      this.poemEra = era; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
      POEM.forEach((p, i) => { const g = L[Math.min(L.length - 1, Math.round(p.n / 1000 * L.length) - 1)], side = i % 2 ? 1 : -1; if (!g || era === 3) { this.poemAt[i].y = -999; this.paper.setMatrixAt(i, m.makeScale(0, 0, 0)); return; } this.poemAt[i].set(g.x + g.rx * side * 1.45 + g.tx * 0.2, g.y + 1.45, g.z + g.rz * side * 1.45 + g.tz * 0.2); this.paper.setMatrixAt(i, m.compose(this.poemAt[i], q.setFromAxisAngle(up, Math.atan2(g.tx, g.tz)), one)); });
      this.paper.instanceMatrix.needsUpdate = true; this.shown = -1;
    }
    // the number of the gate
    let lo = 0, hi = L.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (L[mid].s < s) lo = mid + 1; else hi = mid; }
    const nearGate = !travelling && off < 1.6 && lo > 0 && lo <= L.length && s - L[lo - 1].s < 7 && Math.abs(L[lo - 1].y - at.y) < 3, n = nearGate ? Math.max(1, Math.round(lo / L.length * 1000)) : -1;
    if (n > 0 && n !== this.shown) { this.shown = n; this.elT = 3.2; this.el.textContent = this.h.bilingual() ? `Gate ${n} of 1000 · 千本のうち${n}本目` : `Gate ${n} of 1000`; this.el.style.opacity = '1'; }
    else if (this.elT > 0 && (this.elT -= dt) <= 0) this.el.style.opacity = '0';
    if (n === 1000 && !this.passed && s - L[L.length - 1].s < 4) this.thousandth(at); else if (n > 0 && n < 900) this.passed = false;
    if (this.throngT >= 0) { this.throngT += dt; const t = this.throngT, k = Math.min(1, t / 2.2) * Math.min(1, Math.max(0, (11 - t) / 3)); this.throngU.uK.value = k; if (t > 11) { this.throngT = -1; this.throng.visible = false; } }
    // the foxes of stone
    const K = this.world.kitsune; for (let i = 0; i < K.length; i++) { this.rested[i] = Math.max(0, this.rested[i] - dt); if (this.rested[i] > 0 || still) continue; const dx = K[i].x - at.x, dz = K[i].z - at.z; if (dx * dx + dz * dz > 22) continue; const free = this.nods.findIndex((x) => x.t > 2.4); if (free < 0) break; this.nods[free] = { i, t: 0 }; this.rested[i] = 25; }
    this.nods.forEach((d, k) => { d.t += dt; const v = this.nod.value[k]; if (d.i < 0 || d.t > 2.4) { v.w = 0; return; } v.set(K[d.i].x, K[d.i].z, 0, 0.42 * Math.sin(Math.PI * d.t / 2.4) ** 2); });
  }
  private thousandth(at: THREE.Vector3): void {
    this.passed = true; this.h.chime(); this.h.sound('suzu'); this.h.read(THOUSAND.title, '1000 / 1000', THOUSAND.text); this.mark('thousand');
    const m = new THREE.Matrix4(); for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283 + (i % 3) * 0.11, r = 5 + (i % 3) * 1.7, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r; this.throng.setMatrixAt(i, m.makeTranslation(x, this.world.groundAt(x, z), z)); } this.throng.instanceMatrix.needsUpdate = true; this.throng.visible = true; this.throngT = 0;
  }
}

/** the season of today's date: a sakura fortnight in spring, red leaves in late autumn */
export function seasonOf(choice: 'auto' | 'off' | 'sakura' | 'autumn', d = new Date()): 'none' | 'sakura' | 'autumn' {
  if (choice === 'sakura' || choice === 'autumn') return choice; if (choice === 'off') return 'none';
  const k = (d.getMonth() + 1) * 100 + d.getDate(); return k >= 320 && k <= 415 ? 'sakura' : k >= 1110 && k <= 1212 ? 'autumn' : 'none';
}
