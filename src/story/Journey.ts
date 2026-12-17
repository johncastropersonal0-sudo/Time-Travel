import * as THREE from 'three';
import type { EraId } from '../materials/Weathering';
import type { EraTransitionManager } from '../era/Era';
import type { AudioEngine } from '../audio/Audio';
import type { Controller } from '../player/Controller';
import type { World } from '../world/World';
import type { CluePack, JourneyPack, Place, StagePack, Text } from '../packs/schema';
import { eraSlot } from '../packs/registry';
import type { Aimable } from '../ui/Interact';
import type { StageHUD } from '../ui/StageHUD';
import { Foxfire } from './Foxfire';
import { Inscriptions } from './Inscriptions';
import { buildClue, buildMachine, RELIC_Y, type ClueProp, type Machine } from './Props';
import { StageLogic } from './StageLogic';

const SAVE = 'fushimi.progress';
const REACH = 3.4, AIM_CLUE = 0.86, AIM_PART = 0.93;      // metres; cosines of the aiming cones
const RUN_BEFORE = 1.7;                                    // seconds the solved machine runs before time starts to move
const SHOW = 95;                                           // metres from which the stands are drawn

interface Stand { stage: number; era: EraId; s: number; root: THREE.Group; at: THREE.Vector3; yaw: number }
interface ClueStand extends Stand { clue: CluePack; prop: ClueProp }
interface MachineStand extends Stand { machine: Machine; aims: THREE.Vector3[]; rest: number[]; done: number[] }

const T = (en: string, ja: string): Text => ({ en, ja });

/**
 * Plays the journey pack: puts its clues and machines into the world, lets the player read and work them, and when a machine is solved
 * starts the time travel to the next stage's era by itself. All stands are built once, belong to their era, and are hidden while it is
 * not showing; only the foxfire, the panel and what can be used follow the current stage. The rules are in StageLogic.ts.
 */
export class Journey implements Aimable {
  readonly group = new THREE.Group();
  readonly logic: StageLogic;
  private clues: ClueStand[] = [];
  private machines: MachineStand[] = [];
  private ins = new Inscriptions();
  private fire: Foxfire;
  private owned: THREE.Material[] = [];
  /** idle: exploring. run: the solved machine is working. travel: time is moving. fade: walked out of the last stage into the first */
  private phase: 'idle' | 'run' | 'travel' | 'fade' = 'idle';
  private clock = 0; private run = 0; private retries = 0; private time = 0;
  private aimed = { kind: 'none' as 'none' | 'clue' | 'part', index: -1 };
  private label: Text = T('', ''); private labelKey = '';
  private guideAcc = 1; private guide = new THREE.Vector3(); private wisp = new THREE.Vector3(); private targetS = 0; private walkS = 0;
  private tmp = new THREE.Vector3();

  constructor(pack: JourneyPack, private world: World, private era: EraTransitionManager, private player: Controller, private audio: AudioEngine, private hud: StageHUD) {
    this.group.name = 'journey';
    let saved: string | null = null; try { saved = localStorage.getItem(SAVE); } catch { /* storage may be unavailable */ }
    this.logic = new StageLogic(pack, saved);
    const own = <M extends THREE.Material>(m: M): M => { this.owned.push(m); return m; };
    const mats = {
      ...world.matMap(), ink: this.ins.material,
      board: own(new THREE.MeshStandardMaterial({ color: 0xb98f5c, roughness: 0.82 })), iron: own(new THREE.MeshStandardMaterial({ color: 0x2b2927, metalness: 0.75, roughness: 0.5 })),
      jewel: own(new THREE.MeshStandardMaterial({ color: 0xbfe8df, emissive: 0x3fae9c, emissiveIntensity: 0.9, roughness: 0.18 })),
    };
    const wasFuture = world.future;
    pack.stages.forEach((st, i) => {
      const era = eraSlot(st.era) as EraId;
      world.setFuture(era === 3); world.colliders.setEra(era);
      for (const clue of st.clues) { const prop = buildClue(clue, this.ins, mats); this.clues.push({ clue, prop, ...this.stand(i, era, clue.place, prop.root, 0.5) }); }
      const machine = buildMachine(st.era, st.machine.puzzle, this.ins, mats), p = st.machine.puzzle, at = this.stand(i, era, st.machine.place, machine.root, machine.foot[0]);
      machine.root.updateMatrixWorld(true);
      this.machines.push({ ...at, machine, aims: machine.aims.map((a) => a.clone().applyMatrix4(machine.root.matrixWorld)), rest: p.kind === 'dials' ? p.start : p.kind === 'parts' ? p.options.map(() => 0) : [], done: p.kind === 'dials' ? p.answer : p.kind === 'parts' ? p.options.map(() => 1) : [] });
      world.colliders.addObb(at.at.x, at.at.z, machine.foot[0], machine.foot[1], at.yaw, 1 << era);
    });
    world.setFuture(wasFuture); world.colliders.setEra(this.era.era);
    this.fire = new Foxfire(Math.max(...pack.stages.map((s) => s.clues.length)) + 2);
    this.group.add(this.fire.points);
  }

  /** put a prop beside the path, facing the visitor who comes up; moved a little if something already stands there */
  private stand(stage: number, era: EraId, p: Place, root: THREE.Group, r: number): Stand {
    const W = this.world, lm = W.landmarks.find((l) => l.id === p.landmark)!, s0 = lm.s + p.along;
    let s = s0, lat = p.side, best = 1e9;
    for (let ds = -5; ds <= 5; ds += 0.5) for (let dl = -0.6; dl <= 2; dl += 0.4) {
      const ss = s0 + ds, l = Math.sign(p.side || 1) * (Math.abs(p.side) + dl), cost = Math.abs(ds) + Math.abs(dl) * 1.6;
      if (cost >= best) continue;
      const f = W.frame(ss, l); if (W.colliders.hit(f.x, f.z, r, -1e9) || W.lamps.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < r + 0.7)) continue;
      best = cost; s = ss; lat = l;
    }
    if (best > 1e8) console.warn(`[journey] no free spot near ${p.landmark} ${p.along}/${p.side}`);
    const f = W.frame(s, lat), in_ = -Math.sign(lat), dx = f.rx * in_ * 0.8 - f.tx * 0.6, dz = f.rz * in_ * 0.8 - f.tz * 0.6, yaw = Math.atan2(dx, dz);
    const at = new THREE.Vector3(f.x, W.walkAt(f.x, f.z), f.z);
    root.position.copy(at); root.rotation.y = yaw; root.visible = false; this.group.add(root);
    return { stage, era, s, root, at, yaw };
  }

  /** after loading: the saved stage's era and place, or the first stage */
  begin(): void {
    const st = this.logic.stage, e = eraSlot(st.era) as EraId;
    if (e !== this.era.era) this.era.setImmediate(e);
    this.checkpoint(st, true); this.arrive(false);
  }

  /** the instructions panel opens or closes */
  menu(open: boolean): void { this.hud.hold = open; }

  /** developer panel: straight to a stage */
  jump(index: number): void {
    if (this.phase !== 'idle' || this.era.active) return;
    this.logic.enter(index); this.machines[index].machine.reset(); this.begin();
  }
  /** developer panel: every clue of this stage */
  readAll(): void { const L = this.logic; for (const c of L.stage.clues) L.read(c.id); this.store(); this.hud.stage(L.stage, L.index + 1, L.pack.stages.length, L.found); }
  /** developer panel: what solving the machine does */
  solve(): void { if (this.phase !== 'idle' || this.era.active) return; this.readAll(); this.logic.solved = true; this.finish(); }

  restart(): void {
    if (this.phase === 'travel' || this.phase === 'run') return;
    this.logic.enter(0); this.store();
    for (const m of this.machines) m.machine.reset();
    this.begin();
  }

  private checkpoint(st: StagePack, move: boolean): void {
    const lm = this.world.landmarks.find((l) => l.id === st.checkpoint.landmark)!, f = this.world.frame(lm.s + st.checkpoint.along, st.checkpoint.side);
    this.world.setFuture(this.era.era === 3);
    this.player.setStart(f.x, f.z, Math.atan2(-f.tx, -f.tz), move);
  }
  private store(): void { try { localStorage.setItem(SAVE, this.logic.save()); } catch { /* storage may be unavailable */ } }

  /** the stage that is on now has just begun */
  private arrive(closing: boolean): void {
    const st = this.logic.stage, L = this.logic.pack, wait = this.phase === 'travel' ? 2 : 0.6; this.phase = 'idle'; this.run = 0; this.aimed.kind = 'none'; this.labelKey = '';
    this.clues.filter((c) => c.stage === this.logic.index).forEach((c, i) => this.fire.place(i, c.at.x, c.at.y + c.prop.aim.y + 0.85, c.at.z));
    const m = this.machines[this.logic.index]; this.fire.place(this.fire.count - 2, m.at.x, m.at.y + m.machine.top, m.at.z);
    this.wisp.copy(this.player.pos).y += 1.4; this.guideAcc = 1;
    this.hud.stage(st, this.logic.index + 1, L.stages.length, this.logic.found);
    if (closing) this.hud.card(L.finale.title, L.finale.text, 11, wait); else this.hud.card(st.title, st.intro, 9, wait);
    this.store();
  }

  // ---------------------------------------------------------------- aiming and using (called by ui/Interact.ts)
  get busy(): boolean { return this.phase !== 'idle'; }
  /** what the player is looking at, or null when it is nothing of the journey */
  aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null {
    this.aimed.kind = 'none';
    let best = -1, bc = AIM_CLUE;
    for (let i = 0; i < this.clues.length; i++) {
      const c = this.clues[i]; if (!c.root.visible || (c.prop.kind === 'relic' && !c.prop.mover.visible)) continue;
      const k = this.look(cam, fwd, c.at.x, c.at.y + c.prop.aim.y, c.at.z); if (k > bc) { bc = k; best = i; }
    }
    if (best >= 0) { this.aimed.kind = 'clue'; this.aimed.index = best; }
    const m = this.machines[this.logic.index];
    bc = Math.max(bc, AIM_PART);
    for (let i = 0; i < m.aims.length; i++) { const a = m.aims[i], k = this.look(cam, fwd, a.x, a.y, a.z); if (k > bc) { bc = k; this.aimed.kind = 'part'; this.aimed.index = i; } }
    return this.aimed.kind === 'none' ? null : this.prompt();
  }
  /** cosine between the view and the point, -1 when it is out of reach */
  private look(cam: THREE.Vector3, f: THREE.Vector3, x: number, y: number, z: number): number {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return d > REACH || d < 1e-3 ? -1 : (dx * f.x + dy * f.y + dz * f.z) / d;
  }

  /** the text under the crosshair; built again only when what it says has changed */
  private prompt(): Text {
    const { kind, index } = this.aimed, L = this.logic, key = `${kind}${index}|${L.index}|${L.found.size}|${L.state.join()}`;
    if (key === this.labelKey) return this.label;
    this.labelKey = key;
    if (kind === 'clue') {
      const c = this.clues[index].clue, again = this.clues[index].stage !== L.index || L.found.has(c.id);
      this.label = c.prop === 'relic' ? T(`Take: ${c.title.en}`, `手に取る：${c.title.ja}`) : again ? T(`Read again: ${c.title.en}`, `もう一度読む：${c.title.ja}`) : T(`Read: ${c.title.en}`, `読む：${c.title.ja}`);
    } else {
      const M = L.stage.machine, p = M.puzzle, left = L.stage.clues.length - L.found.size;
      if (L.sealed) this.label = T(`${M.title.en}: sealed, ${left} ${left === 1 ? 'clue' : 'clues'} to find`, `${M.title.ja}：封じられている（手がかり残り${left}）`);
      else if (p.kind === 'dials') { const v = p.options[L.state[index]]; this.label = T(`Turn drum ${index + 1 + p.prefix.length} (shows ${v})`, `${index + 1 + p.prefix.length}番目の筒を回す（${v}）`); }
      else if (p.kind === 'sequence') this.label = T(`Strike the bell ${p.options[index]}`, `「${p.options[index]}」の鈴を鳴らす`);
      else if (p.kind === 'parts') this.label = L.state[index] ? T('In its place', '納まっている') : T(`Put back ${p.options[index]}`, `「${p.options[index]}」を戻す`);
      else this.label = T('Pull the bell rope', '鈴の緒を引く');
    }
    return this.label;
  }

  use(): void {
    if (this.aimed.kind === 'none' || this.phase !== 'idle') return;
    const L = this.logic, i = this.aimed.index;
    if (this.aimed.kind === 'clue') {
      const c = this.clues[i], fresh = c.stage === L.index && L.read(c.clue.id);
      this.hud.read(c.clue.title, c.clue.text, c.clue.mark);
      if (!fresh) return;
      this.audio.cue('read'); this.store();
      this.hud.stage(L.stage, L.index + 1, L.pack.stages.length, L.found);
      return;
    }
    const m = this.machines[L.index], r = L.use(i);
    if (r === 'nothing') return;
    if (r === 'sealed') { this.hud.read(L.stage.machine.title, T('It does not move. Find and read the clues of this time first.', '動かない。まず、この時代の手がかりを見つけて読もう。'), ''); this.audio.cue('sealed'); return; }
    m.machine.poke(i);
    this.audio.cue(r === 'solved' ? 'solved' : r === 'wrong' ? 'wrong' : L.stage.machine.puzzle.kind === 'sequence' ? 'ring' : r === 'place' ? 'place' : 'turn', i);
    if (r === 'wrong') this.hud.read(L.stage.machine.title, T('The note falls flat. Begin again with the first bell.', '音が濁った。はじめの鈴からもう一度。'), '');
    if (r !== 'solved') return;
    this.finish();
  }
  /** the machine starts: in a moment it carries the player to the next stage */
  private finish(): void {
    const s = this.logic.stage; this.phase = 'run'; this.clock = 0; this.store();
    this.hud.card(s.machine.title, s.solved, 5); this.hud.working();
  }

  // ---------------------------------------------------------------- every frame
  update(dt: number, cam: THREE.Vector3, yaw: number, bilingual: boolean, px: number): void {
    const L = this.logic, E = this.era; this.time += dt;
    if (this.phase === 'run') {
      this.clock += dt; this.run = Math.min(1, this.clock / RUN_BEFORE);
      if (this.clock >= RUN_BEFORE) this.leave();
    } else if (this.phase === 'travel' && !E.active) {
      const goal = eraSlot(L.pack.stages[L.nextIndex].era) as EraId;
      if (E.era === goal) this.land();
      else if (this.retries++ < 2) E.travelTo(goal, this.machines[L.index].at);                 // the timelapse was abandoned: try again, then simply arrive
      else { E.setImmediate(goal); this.land(); }
    } else if (this.phase === 'fade') { this.clock += dt; if (this.clock >= 0.9) { this.land(); this.hud.fade(false); } }
    // stands belong to their era: out in the first half of the timelapse, in during the second
    const a = E.era, b = E.active ? E.target : a, p = E.active ? E.progress : 0, out = a === b ? 1 : 1 - THREE.MathUtils.smoothstep(p, 0.28, 0.5), into = a === b ? 0 : THREE.MathUtils.smoothstep(p, 0.55, 0.85);
    for (let i = 0; i < this.clues.length; i++) {
      const c = this.clues[i]; if (!this.reveal(c, a, b, out, into, cam)) continue;
      const m = c.prop.mover, t = this.time + i * 1.7;
      if (c.prop.kind === 'ema' || c.prop.kind === 'scroll') m.rotation.x = 0.045 * Math.sin(t * 1.4) + 0.02 * Math.sin(t * 2.9);
      else if (c.prop.kind === 'relic') { m.rotation.y = t * 0.7; m.position.y = RELIC_Y + 0.03 * Math.sin(t * 1.2); m.visible = !(c.stage === L.index && L.found.has(c.clue.id)); }
    }
    for (let i = 0; i < this.machines.length; i++) {
      const m = this.machines[i]; if (!this.reveal(m, a, b, out, into, cam)) continue;
      m.machine.update(dt, i === L.index ? L.state : i < L.index ? m.done : m.rest, i === L.index ? this.run : 0);
    }
    this.flames(dt, px);
    this.hud.update(dt, bilingual, this.phase === 'idle' ? Math.abs(this.targetS - this.walkS) : -1, Math.atan2(this.guide.x - cam.x, cam.z - this.guide.z) + yaw);
  }
  private reveal(s: Stand, a: EraId, b: EraId, out: number, into: number, cam: THREE.Vector3): boolean {
    const k = s.era === a ? (a === b ? 1 : out) : s.era === b ? into : 0;
    s.root.visible = k > 0.01 && s.at.distanceToSquared(cam) < SHOW * SHOW;
    if (s.root.visible) s.root.scale.setScalar(k);
    return s.root.visible;
  }

  /** flames over the clues and the machine, and the one that shows the way along the path */
  private flames(dt: number, px: number): void {
    const L = this.logic, idle = this.phase === 'idle', M = this.fire.count - 2, G = M + 1, n = L.stage.clues.length; this.fire.resize(px);
    for (let i = 0; i < M; i++) { const on = i < n && idle, read = on && L.found.has(L.stage.clues[i].id); this.fire.set(i, read ? 0.2 : 0.58, on ? (read ? (L.stage.clues[i].prop === 'relic' ? 0 : 0.4) : 1) : 0, read ? 1 : 0); }
    this.fire.set(M, 0.34 + 0.5 * this.run + (L.sealed ? 0 : 0.2), this.phase === 'travel' || this.phase === 'fade' ? 0 : L.sealed ? 0.28 : 1 + this.run, 0);
    this.guideAcc += dt;
    if (this.guideAcc > 0.2) {                                                                                   // five times a second: where along the path the next thing is
      this.guideAcc = 0; this.walkS = this.world.path.nearest(this.player.pos.x, this.player.pos.z).s;
      const c = L.nextClue, t = c ? this.clues.find((x) => x.clue === c)! : this.machines[L.index]; this.targetS = t.s;
      const d = t.s - this.walkS;
      if (Math.abs(d) < 9) this.guide.set(t.at.x, t.at.y + 1.6, t.at.z);
      else { const f = this.world.frame(this.walkS + Math.sign(d) * 10, 0); this.guide.set(f.x, this.world.walkAt(f.x, f.z) + 1.35, f.z); }
    }
    const far = this.tmp.subVectors(this.guide, this.wisp).length(); if (far > 60) this.wisp.copy(this.guide); else this.wisp.addScaledVector(this.tmp, Math.min(1, dt * 1.6));
    const near = Math.abs(this.targetS - this.walkS) < 9 ? 0 : 1, sway = this.time;
    if (near && idle) this.fire.place(G, this.wisp.x + 0.35 * Math.sin(sway * 0.9), this.wisp.y + 0.12 * Math.sin(sway * 1.7), this.wisp.z + 0.35 * Math.cos(sway * 0.7));
    this.fire.set(G, 0.24, near && idle ? 0.75 : 0, 0);
  }

  // ---------------------------------------------------------------- from one stage to the next
  private leave(): void {
    const L = this.logic, next = L.pack.stages[L.nextIndex], goal = eraSlot(next.era) as EraId;
    this.retries = 0;
    if (goal !== this.era.era) { this.phase = 'travel'; this.hud.hideCard(); this.era.travelTo(goal, this.machines[L.index].at); return; }
    this.phase = 'fade'; this.clock = 0; this.hud.fade(true);                                                     // the circle closes: back down to where it begins
  }
  private land(): void {
    const L = this.logic, carry = this.phase === 'fade', to = L.nextIndex;
    L.enter(to);
    if (to === 0) for (const m of this.machines) m.machine.reset();
    this.checkpoint(L.stage, carry);
    this.arrive(to === L.pack.stages.length - 1);
  }

  /** for the automated checks (src/dev/testHook.ts) */
  probe(): { stage: string; index: number; era: number; phase: string; found: string[]; state: number[]; sealed: boolean; clues: { id: string; at: number[] }[]; parts: number[][] } {
    const L = this.logic;
    return {
      stage: L.stage.id, index: L.index, era: this.era.era, phase: this.phase, found: [...L.found], state: [...L.state], sealed: L.sealed,
      clues: this.clues.filter((c) => c.stage === L.index).map((c) => ({ id: c.clue.id, at: [c.at.x, c.at.y + c.prop.aim.y, c.at.z] })),
      parts: this.machines[L.index].aims.map((a) => a.toArray()),
    };
  }
  /** every stand, for the reachability check and close-ups */
  stands(): { id: string; era: number; at: number[]; yaw: number; machine: boolean }[] {
    const of = (id: string, s: Stand, machine: boolean): ReturnType<Journey['stands']>[number] => ({ id, era: s.era, at: s.at.toArray(), yaw: s.yaw, machine });
    return [...this.clues.map((c) => of(c.clue.id, c, false)), ...this.machines.map((m, i) => of(this.logic.pack.stages[i].machine.id, m, true))];
  }

  dispose(): void { this.fire.dispose(); this.ins.dispose(); for (const m of this.owned) m.dispose(); this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
