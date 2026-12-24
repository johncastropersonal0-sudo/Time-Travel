import { comfort, slowOpen } from '../core/Comfort';
import * as THREE from 'three';
import type { EraId } from '../materials/Weathering';
import type { EraTransitionManager } from '../era/Era';
import type { AudioEngine } from '../audio/Audio';
import type { Controller } from '../player/Controller';
import type { World } from '../world/World';
import { HELP_STEPS, type CluePack, type JourneyPack, type Mood, type Place, type Say, type StagePack, type Text } from '../packs/schema';
import { eraSlot } from '../packs/registry';
import type { Aimable } from '../ui/Interact';
import { Speech } from '../ui/Speech';
import { NameBox } from '../ui/NameBox';
import { PlayerName } from './PlayerName';
import type { StageHUD } from '../ui/StageHUD';
import { Foxfire } from './Foxfire';
import { Guardian } from './Guardian';
import { Ending } from './Ending';
import { Flashback, type FlashKind } from './Flashback';
import { Opening } from './Opening';
import { Inscriptions } from './Inscriptions';
import { buildClue, buildMachine, RELIC_Y, type ClueProp, type Machine } from './Props';
import { StageLogic } from './StageLogic';
import { Echoes } from './Echoes';
import { REMARKS, type Sky } from '../data/plusText';

const SAVE = 'fushimi.progress', REACHED = 'fushimi.reached';
/** what the guardian feels in each weather when nothing else moves it */
const WEATHER_MOOD: Record<Sky, Mood> = { rain: 'worried', snow: 'happy', mist: 'calm', night: 'calm', clear: 'happy' };
const REACH = 3.4, AIM_CLUE = 0.86, AIM_PART = 0.93;      // metres; cosines of the aiming cones
const RUN_BEFORE = 1.7;                                    // seconds the solved machine runs before time starts to move
const SHOW = 95;                                           // metres from which the stands are drawn
const STUCK = 30;                                          // seconds without getting any further before the guardian helps by itself
const LEFT = 6;                                            // seconds after the last turn of a drum: a wrong setting now counts as an answer

interface Stand { stage: number; era: EraId; s: number; root: THREE.Group; at: THREE.Vector3; yaw: number }
interface ClueStand extends Stand { clue: CluePack; prop: ClueProp }
interface MachineStand extends Stand { machine: Machine; aims: THREE.Vector3[]; rest: number[]; done: number[] }

const T = (en: string, ja: string): Text => ({ en, ja });
/** the stages whose memory is played out as a scene (see Flashback.ts) */
const FLASHBACKS: Record<string, FlashKind> = { 'stage-modern': 'hands', 'stage-edo': 'bearers', 'stage-meiji': 'wire', 'stage-future': 'flame-out', 'stage-return': 'child' };
/** a scene that begins only with a later sentence of the memory (the first ones are about the gate in front of the player): how many sentences come before it */
const FLASH_AFTER: Record<string, number> = { 'stage-return': 3 };

/**
 * Plays the journey pack: puts its clues and machines into the world, lets the player read and work them, and when a machine is solved
 * starts the time travel to the next stage's era by itself. All stands are built once, belong to their era, and are hidden while it is
 * not showing; only the foxfire, the panel and what can be used follow the current stage. The fire guardian shows the way and gives hints:
 * when asked (H), after a wrong answer, and when the visitor has been stuck for half a minute. The rules are in StageLogic.ts.
 */
/** the stage asked for with ?start=modern|edo|meiji|future, or -1; the parameter is removed from the address once read */
function startStage(pack: JourneyPack): number {
  try {
    const q = new URLSearchParams(location.search), v = q.get('start');
    if (v === null) return -1;
    q.delete('start'); const rest = q.toString(); history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    const at = pack.stages.findIndex((st) => st.id === 'stage-' + v);
    return at >= 0 && at < pack.stages.length - 1 ? at : -1;          // the last stage is the ending, not a place to start
  } catch { return -1; }
}

export class Journey implements Aimable {
  readonly group = new THREE.Group();
  readonly logic: StageLogic;
  readonly guardian: Guardian;
  readonly speech = new Speech();
  readonly opening: Opening;
  readonly ending: Ending;
  /** the memory scenes the guardian's stories play: by stage */
  /** the player chose "Walk the mountain" (the house opens) */
  onWalk: (() => void) | null = null;
  /** a few seconds of waking up in the house after "Walk the mountain": eyelids and blur, ended early by any key or click (nothing is said, no text) */
  private waking = -1;
  wake(): void {
    if (this.waking >= 0) return; this.waking = 0; document.body.classList.add('opening'); this.opening.look(0, 16);
    const skip = (): void => { if (this.waking > 0.25) this.waking = 99; }; addEventListener('keydown', skip); addEventListener('pointerdown', skip);
    this.wakeOff = (): void => { removeEventListener('keydown', skip); removeEventListener('pointerdown', skip); };
  }
  private wakeOff: (() => void) | null = null;
  private wakeStep(dt: number): void {
    if (this.waking < 0) return; this.waking += dt; const t = this.waking, K = [[0, 0, 16], [0.7, 0.3, 11], [1.1, 0.08, 11], [1.9, 0.8, 5], [2.5, 1, 1.5], [3.1, 1, 0]];
    if (t >= 3.1) { this.waking = -1; document.body.classList.remove('opening'); this.opening.look(1, 0); this.wakeOff?.(); this.wakeOff = null; return; }
    let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
    if (comfort.still || comfort.soft) { const o = slowOpen(t, 3); this.opening.look(o, 16 * (1 - o)); return; } this.opening.look(a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
  }
  /** the story has been finished (now or in an earlier visit) */
  get over(): boolean { return this.finished; }
  readonly flash: Flashback; private pend: { kind: FlashKind; left: number } | null = null;
  private nameBox: NameBox;
  /** the name box is open: the mouse was let go on purpose, so the instructions panel must not open */
  get asking(): boolean { return this.nameBox.open; }
  private clues: ClueStand[] = [];
  private machines: MachineStand[] = [];
  private ins = new Inscriptions();
  private fire: Foxfire;
  private owned: THREE.Material[] = [];
  /** idle: exploring. run: the solved machine is working. travel: time is moving. fade: walked out of the last stage into the first */
  private phase: 'idle' | 'run' | 'travel' | 'fade' | 'ending' = 'idle';
  private clock = 0; private run = 0; private retries = 0; private time = 0;
  private aimed = { kind: 'none' as 'none' | 'clue' | 'part', index: -1 };
  private label: Text = T('', ''); private labelKey = '';
  private guideAcc = 1; private guide = new THREE.Vector3(); private targetS = 0; private walkS = 0;
  /** hints: for what, and how many steps were given; wrong answers in this stage */
  private helpFor = ''; private helped = 0; private fails = 0;
  /** seconds without getting further, the closest so far to the next thing (metres of path), seconds since a drum was turned (-1: none) */
  private still = 0; private nearest = 1e9; private turned = -1; private newcomer = false;
  /** the title of the stage waits until the opening is over or the guardian has finished its greeting */
  private titled = false;
  /** the developer panel is open and the guardian is at the owner's service */
  private serving = false;
  /** the ending is over and the player walks the mountain freely: the puzzles and the guardian are gone, a light shines on the summit */
  private finished = false;
  /** calm mode: the mountain without puzzles, guardian and hints; the story waits where it was */
  private resting = false; private get free(): boolean { return this.finished || this.resting; }
  get calm(): boolean { return this.resting; }
  /** the weather now (set from outside); the guardian's quiet mood follows it, and it says something about each kind once */
  sky: Sky = 'clear'; private skyNow: Sky | null = null; private skyT = 0; private told = new Set<Sky>();
  private weatherly(dt: number): void {
    if (this.sky !== this.skyNow) { this.skyNow = this.sky; this.skyT = 0; this.guardian.rest(WEATHER_MOOD[this.sky]); }
    if (this.told.has(this.sky) || this.hud.hold || this.speech.busy || this.titled) { this.skyT = 0; return; }
    if ((this.skyT += dt) > 9 && this.still < STUCK - 12) { this.told.add(this.sky); const s = this.still; this.speech.say([REMARKS[this.sky]]); this.still = s; }
  }
  /** the farthest chapter ever reached in this browser */
  private reached = (() => { try { return Number(localStorage.getItem(REACHED) ?? 0) || 0; } catch { return 0; } })();
  private reach(i: number): void { if (i <= this.reached) return; this.reached = i; try { localStorage.setItem(REACHED, String(i)); } catch { /* storage may be unavailable */ } }
  /** chapter select: which chapters are open, and whose memory was won back */
  chapters(): { title: Text; open: boolean; memory: boolean }[] { const n = this.logic.pack.stages.length, r = this.finished || Ending.state() ? n : Math.max(this.reached, this.logic.index); return this.logic.pack.stages.map((s, i) => ({ title: s.title, open: i <= r, memory: i < r && !!FLASHBACKS[s.id] && s.memory.length > 0 })); }
  /** something of the story is moving: no other scene can begin */
  get still_(): boolean { return this.phase === 'idle' && !this.opening.active && !this.flash.active && !this.era.active; }
  /** begin at a chapter; the place in the story moves there */
  chapter(i: number): boolean { if (!this.still_ || !this.chapters()[i]?.open) return false; this.resting = false; this.newcomer = false; this.jump(i); return true; }
  /** watch a memory again; everything goes back to where it was afterwards */
  recall(i: number): boolean {
    const s = this.logic.pack.stages[i]; if (!this.still_ || !this.chapters()[i]?.memory) return false;
    this.speech.stop(); this.hud.hideCard(); this.titled = false; const scene = FLASHBACKS[s.id]; if (FLASH_AFTER[s.id]) this.pend = { kind: scene, left: FLASH_AFTER[s.id] }; else this.flash.start(scene); this.speech.say(s.memory); return true;
  }
  /** possible only between two scenes of the story */
  rest(on: boolean): boolean {
    if (on === this.resting) return true; if (this.phase !== 'idle' || this.opening.active || this.era.active) return false;
    this.resting = on; this.speech.stop(); this.hud.hideCard();
    if (on) { this.titled = false; this.hud.working(); this.guardian.show(false); } else if (!this.finished) this.begin(); return true;
  }

  constructor(pack: JourneyPack, private world: World, private era: EraTransitionManager, private player: Controller, private audio: AudioEngine, private hud: StageHUD) {
    this.group.name = 'journey';
    let saved: string | null = null; try { saved = localStorage.getItem(SAVE); } catch { /* storage may be unavailable */ }
    this.logic = new StageLogic(pack, saved); this.newcomer = !saved;
    // ?start=edo (the launch page's "Explore the mountain"): the story begins at that era's stage. The opening still plays for a new player. The address is cleaned so a reload keeps the progress instead of starting over.
    const want = startStage(pack);
    if (want >= 0 && want !== this.logic.index) { this.logic.enter(want); if (!this.newcomer) this.store(); }
    const own = <M extends THREE.Material>(m: M): M => { this.owned.push(m); return m; };
    const mats = {
      ...world.matMap(), ink: this.ins.material,
      board: own(new THREE.MeshStandardMaterial({ color: 0xb98f5c, roughness: 0.82 })), iron: own(new THREE.MeshStandardMaterial({ color: 0x2b2927, metalness: 0.75, roughness: 0.5 })),
      jewel: own(new THREE.MeshStandardMaterial({ color: 0xbfe8df, emissive: 0x3fae9c, emissiveIntensity: 0.9, roughness: 0.18 })),
    };
    pack.stages.forEach((st, i) => {
      const era = eraSlot(st.era) as EraId;
      world.colliders.setEra(era);
      for (const clue of st.clues) { const prop = buildClue(clue, this.ins, mats); this.clues.push({ clue, prop, ...this.stand(i, era, clue.place, prop.root, 0.5) }); }
      const machine = buildMachine(st.era, st.machine.puzzle, this.ins, mats), p = st.machine.puzzle, at = this.stand(i, era, st.machine.place, machine.root, machine.foot[0]);
      machine.onSound = (long) => this.audio.tap(long); machine.root.updateMatrixWorld(true);
      this.machines.push({ ...at, machine, aims: machine.aims.map((a) => a.clone().applyMatrix4(machine.root.matrixWorld)), rest: p.kind === 'dials' || p.kind === 'tiles' || p.kind === 'sluice' ? p.start : p.kind === 'restore' ? p.pieces.map(() => 0) : p.kind === 'gate' ? [0] : p.kind === 'parts' ? p.options.map(() => 0) : [], done: p.kind === 'dials' || p.kind === 'tiles' ? p.answer : p.kind === 'sluice' ? p.start.map(() => 1) : p.kind === 'telegraph' ? p.pattern : p.kind === 'restore' ? p.pieces.map(() => 2) : p.kind === 'gate' ? [p.rounds.length] : p.kind === 'parts' ? p.options.map(() => 1) : [] });
      world.colliders.addObb(at.at.x, at.at.z, machine.foot[0], machine.foot[1], at.yaw, 1 << era);
    });
    world.colliders.setEra(this.era.era);
    this.fire = new Foxfire(Math.max(...pack.stages.map((s) => s.clues.length)) + 1);
    this.guardian = new Guardian(world);
    this.group.add(this.fire.points, this.guardian.mesh);
    PlayerName.configure(pack.name); this.speech.fill = (l) => PlayerName.fill(l);
    this.nameBox = new NameBox(pack.name, () => player.enter());       // closing the box takes the mouse back (the click or Enter is the gesture the browser wants)
    this.opening = new Opening(pack.guardian.opening, pack.name, (done) => this.nameBox.ask(done), () => this.nameBox.open, player, this.speech, audio, () => { this.store(); this.progress(); });
    this.ending = new Ending(pack.ending, world, player, this.speech, this.guardian, audio, this.opening, this.group);
    this.ending.onChoose = (what) => this.after(what);
    this.flash = new Flashback(world, player, audio, this.opening, this.group);
    this.speech.onLine = (l) => { this.guardian.feel(l.mood, 600); this.opening.heard(l); if (this.pend && this.pend.left-- <= 0) { this.flash.start(this.pend.kind); this.pend = null; } this.flash.heard(); };
    this.speech.onEnd = (m) => this.guardian.feel(m, 1.2);      // the mood lasts as long as the sentence and a little longer
    this.speech.onLetter = (m) => audio.voice(m);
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

  /** after loading: the saved stage's era and place; a new game starts with the opening */
  begin(): void {
    const st = this.logic.stage, e = eraSlot(st.era) as EraId;
    if (e !== this.era.era) this.era.setImmediate(e);
    this.checkpoint(st, true); if (this.newcomer) this.opening.start(); else this.opening.end();
    this.arrive(false, this.newcomer ? [] : this.logic.pack.guardian.back); this.newcomer = false;
    const over = Ending.state();                                                                                  // a page closed in the ending plays it again from the portal; one closed after it keeps the light
    if (over && this.logic.index === this.logic.pack.stages.length - 1) {
      this.speech.stop(); this.hud.hideCard(); this.hud.working();
      if (over === 'pending') { this.phase = 'ending'; this.ending.begin(); } else { this.finished = true; this.ending.light(true); }
    }
  }

  /** the instructions panel opens or closes */
  menu(open: boolean): void { this.hud.hold = this.opening.paused = open; }

  // ---------------------------------------------------------------- the fire guardian
  /** H: the rest of what it is saying, or the next, more exact hint */
  ask(): void { if (this.phase === 'ending' || this.free || this.hud.hold || this.speech.skip() || this.phase !== 'idle') return; this.tell('calm'); }
  private tell(mood: Mood, first: readonly Say[] = []): void {
    const L = this.logic, c = L.nextClue, m = L.stage.machine, what = c ?? m;
    if (this.helpFor !== what.id) { this.helpFor = what.id; this.helped = 0; }
    const h = what.help[Math.min(this.helped, HELP_STEPS - 1)]; this.helped++; this.still = 0;
    this.audio.flare(); this.speech.say([...first, { mood, en: h.en, ja: h.ja }]);
  }
  /** a wrong answer: it says so, each time in another mood, and gives the next hint */
  private wrong(): void { const w = this.logic.pack.guardian.wrong; this.tell('calm', w.length ? [w[Math.min(this.fails, w.length - 1)]] : []); this.fails++; }
  /** nothing new found and no metre closer for half a minute, or a wrong setting left standing */
  private watch(dt: number): void {
    const L = this.logic;
    if (this.hud.hold || this.speech.busy) { this.still = 0; return; }
    if (this.turned >= 0 && (this.turned += dt) > LEFT) { this.turned = -1; this.wrong(); return; }
    const d = Math.abs(this.targetS - this.walkS);
    if (d < this.nearest - 3) { this.nearest = d; this.still = 0; }
    if ((this.still += dt) < STUCK) return;
    this.still = 0;
    if (L.stage.clues.length && (this.helpFor !== (L.nextClue ?? L.stage.machine).id || this.helped < HELP_STEPS)) this.tell('worried');   // at most once per step; the free walk at the end is left alone
  }
  private progress(): void { this.still = 0; this.nearest = 1e9; this.turned = -1; this.guideAcc = 1; }


  /** developer panel: opens or closes. The guardian stays close by, happy, and gives no hints of its own */
  assist(on: boolean): void { if (on === this.serving) return; this.serving = on; this.speech.stop(); this.guardian.feel(on ? 'happy' : 'calm'); this.progress(); }
  /** developer panel: straight to a stage */
  jump(index: number): void {
    if (this.phase !== 'idle' || this.era.active) return;
    this.finished = false; this.ending.abort(); this.pend = null; this.flash.abort(); Ending.forget(); this.logic.enter(index); this.machines[index].machine.reset(); this.begin();
  }
  /** developer panel: every clue of this stage */
  readAll(): void { const L = this.logic; for (const c of L.stage.clues) L.read(c.id); this.store(); this.hud.stage(L.stage, L.index + 1, L.pack.stages.length, L.found); }
  /** developer panel: what solving the machine does */
  solve(): void { if (this.phase !== 'idle' || this.era.active) return; this.readAll(); this.logic.solved = true; this.finish(); }

  restart(): void {
    if (this.phase === 'travel' || this.phase === 'run' || this.ending.playing) return;
    if (this.finished || Ending.state() === 'done') { this.reach(this.logic.pack.stages.length); Echoes.again(); }                 // the story was finished: this is a second journey
    this.finished = false; this.ending.abort(); this.pend = null; this.flash.abort(); Ending.forget(); PlayerName.clear(); this.phase = 'idle'; this.logic.enter(0); this.newcomer = true; try { localStorage.removeItem(SAVE); } catch { /* storage may be unavailable */ }
    for (const m of this.machines) m.machine.reset();
    this.begin();
  }

  private checkpoint(st: StagePack, move: boolean): void {
    const lm = this.world.landmarks.find((l) => l.id === st.checkpoint.landmark)!, f = this.world.frame(lm.s + st.checkpoint.along, st.checkpoint.side);
    this.player.setStart(f.x, f.z, Math.atan2(-f.tx, -f.tz), move);
  }
  private store(): void {
    const L = this.logic, last = L.index === L.pack.stages.length - 1;                                           // the last stage stays the last one: what follows it is the ending, not the first stage
    try { localStorage.setItem(SAVE, last && L.solved ? JSON.stringify({ journey: L.pack.id, stage: L.stage.id, found: [] }) : L.save()); } catch { /* storage may be unavailable */ }
  }

  /** the stage that is on now has just begun */
  private arrive(closing: boolean, words: readonly Say[] = []): void {
    this.reach(this.logic.index); const st = this.logic.stage, L = this.logic.pack, wait = this.phase === 'travel' ? 2 : 0.6; this.phase = 'idle'; this.run = 0; this.aimed.kind = 'none'; this.labelKey = '';
    this.clues.filter((c) => c.stage === this.logic.index).forEach((c, i) => this.fire.place(i, c.at.x, c.at.y + c.prop.aim.y + 0.85, c.at.z));
    const m = this.machines[this.logic.index]; this.fire.place(this.fire.count - 1, m.at.x, m.at.y + m.machine.top, m.at.z);
    this.fails = 0; this.helpFor = ''; this.progress();
    const p = this.player.pos, y = this.player.yaw; this.guardian.put(p.x - 3 * Math.sin(y), p.y + 1.6, p.z - 3 * Math.cos(y)); this.guardian.feel(this.serving ? 'happy' : 'calm'); this.guardian.show(true);
    this.speech.stop(); if (words.length) this.speech.say(words); else if (!this.opening.active) this.guardian.feel(this.era.era === 3 ? 'sad' : 'happy', this.era.era === 3 ? 14 : 6);
    this.hud.stage(st, this.logic.index + 1, L.stages.length, this.logic.found);
    this.titled = words.length > 0 || this.opening.active;
    if (closing) this.hud.card(L.finale.title, L.finale.text, 11, wait); else if (this.titled) this.hud.hideCard(); else this.hud.card(st.title, st.intro, 9, wait);
    if (!this.opening.active) this.store();                                                                       // a page closed during the opening starts with it again
  }

  // ---------------------------------------------------------------- aiming and using (called by ui/Interact.ts)
  get busy(): boolean { return this.phase !== 'idle' || this.opening.active || this.flash.active; }
  /** what the player is looking at, or null when it is nothing of the journey */
  aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null {
    this.aimed.kind = 'none'; if (this.free) return null;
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
      else if (p.kind === 'restore') {
        const n = p.pieces.length, held = L.state.indexOf(1);
        if (index < n) this.label = L.state[index] === 2 ? T('Back in its place', '元の場所に戻った') : L.state[index] === 1 ? T(`Put down: ${p.pieces[index].en}`, `下ろす：${p.pieces[index].ja}`) : T(`Carry: ${p.pieces[index].en}`, `運ぶ：${p.pieces[index].ja}`);
        else this.label = L.state[p.answer.indexOf(index - n)] === 2 ? T('Restored', '元どおり') : held >= 0 ? T('Place it here', 'ここに置く') : T('Something is missing here', 'ここには何かが足りない');
      }
      else if (p.kind === 'gate') this.label = index ? T('Turn back', '引き返す') : T('Go on', '進む');
      else if (p.kind === 'telegraph') this.label = index === 2 ? T('Listen to the message', '電信を聞く') : index ? T('Tap long', '長く叩く') : T('Tap short', '短く叩く');
      else if (p.kind === 'sluice') this.label = T(`Pull lever ${index + 1}`, `レバー${index + 1}を引く`);
      else if (p.kind === 'tiles') this.label = T(`Turn piece ${index + 1}`, `${index + 1}番目の木片を回す`);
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
      this.hud.read(c.clue.title, c.clue.text, c.clue.mark); this.titled = false;
      if (!fresh) return;
      this.audio.cue('read'); this.store(); this.progress(); this.guardian.feel('happy', 5);
      this.hud.stage(L.stage, L.index + 1, L.pack.stages.length, L.found);
      return;
    }
    const m = this.machines[L.index], r = L.use(i);
    if (r === 'nothing') return;
    if (r === 'sealed') { this.hud.read(L.stage.machine.title, T('It does not move. Find and read the clues of this time first.', '動かない。まず、この時代の手がかりを見つけて読もう。'), ''); this.audio.cue('sealed'); this.guardian.feel('worried', 5); return; }
    m.machine.poke(i);
    if (r === 'ring' && L.stage.machine.puzzle.kind === 'telegraph') this.audio.tap(i === 1); else if (r !== 'listen') this.audio.cue(r === 'solved' ? 'solved' : r === 'wrong' ? 'wrong' : L.stage.machine.puzzle.kind === 'sequence' ? 'ring' : r === 'place' ? 'place' : 'turn', i);
    this.progress();
    if (r === 'wrong') this.wrong(); else if (r === 'turn') this.turned = 0;
    if (r !== 'solved') return;
    this.finish();
  }
  /** the machine starts: the fire guardian tells the memory it gave back, and after that it carries the player to the next stage */
  private finish(): void {
    const s = this.logic.stage; this.phase = 'run'; this.clock = 0; if (this.logic.index === this.logic.pack.stages.length - 1) Ending.mark('pending'); this.store(); this.speech.stop(); this.turned = -1; this.guardian.feel('happy', 600);
    this.hud.card(s.machine.title, s.solved, 5); this.hud.working();
    const scene = FLASHBACKS[s.id]; this.pend = null;
    if (scene && s.memory.length) { if (FLASH_AFTER[s.id]) this.pend = { kind: scene, left: FLASH_AFTER[s.id] }; else this.flash.start(scene); }
    if (s.memory.length) this.speech.say(s.memory);
  }

  // ---------------------------------------------------------------- every frame
  update(dt: number, cam: THREE.Vector3, yaw: number, bilingual: boolean, px: number): void {
    const L = this.logic, E = this.era; this.time += dt;
    if (this.phase === 'run') {
      this.clock += dt; this.run = Math.min(1, this.clock / RUN_BEFORE);
      if (this.clock >= RUN_BEFORE && !this.speech.busy && !this.flash.active) this.leave();                    // time does not move before the memory has been told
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
    this.flames(px); this.lead(dt);
    const talk = this.speech.update(dt, bilingual, this.hud.hold && !this.serving && this.phase !== 'ending');
    this.ending.update(dt, bilingual, talk, cam); this.flash.update(dt, this.speech.busy); this.wakeStep(dt);
    const opening = this.opening.active; this.opening.bilingual = bilingual;
    if (this.titled && !this.speech.busy && !opening) { this.titled = false; this.hud.card(L.stage.title, L.stage.intro, 9, 0.4); }
    if (this.phase === 'idle' && !opening && !this.serving && !this.free && !this.flash.active) { this.watch(dt); this.weatherly(dt); }
    this.guardian.show(!this.free && !this.flash.active && (this.phase === 'idle' || this.phase === 'run' || (this.phase === 'ending' && this.ending.guardianOn)));
    this.guardian.update(dt, cam, yaw, this.guide, this.speech.busy || opening || this.serving, talk);
    this.hud.update(dt, bilingual, this.phase === 'idle' ? Math.abs(this.targetS - this.walkS) : -1, Math.atan2(this.guide.x - cam.x, cam.z - this.guide.z) + yaw);
  }
  private reveal(s: Stand, a: EraId, b: EraId, out: number, into: number, cam: THREE.Vector3): boolean {
    if (this.free) { s.root.visible = false; return false; }
    const k = s.era === a ? (a === b ? 1 : out) : s.era === b ? into : 0;
    s.root.visible = k > 0.01 && s.at.distanceToSquared(cam) < SHOW * SHOW;
    if (s.root.visible) s.root.scale.setScalar(k);
    return s.root.visible;
  }

  /** flames over the clues and the machine */
  private flames(px: number): void {
    const L = this.logic, idle = this.phase === 'idle' && !this.free, M = this.fire.count - 1, n = L.stage.clues.length; this.fire.resize(px);
    for (let i = 0; i < M; i++) { const on = i < n && idle, read = on && L.found.has(L.stage.clues[i].id); this.fire.set(i, read ? 0.2 : 0.58, on ? (read ? (L.stage.clues[i].prop === 'relic' ? 0 : 0.4) : 1) : 0, read ? 1 : 0); }
    this.fire.set(M, 0.34 + 0.5 * this.run + (L.sealed ? 0 : 0.2), this.phase === 'travel' || this.phase === 'fade' || this.phase === 'ending' || this.free ? 0 : L.sealed ? 0.28 : 1 + this.run, 0);
  }
  /** where the guardian floats: ten metres further along the path towards the next thing, and beside it once the visitor is there */
  private lead(dt: number): void {
    this.guideAcc += dt; if (this.guideAcc <= 0.2) return;                                                       // five times a second
    const L = this.logic; this.guideAcc = 0; this.walkS = this.world.path.nearest(this.player.pos.x, this.player.pos.z).s;
    const c = L.nextClue, t = c ? this.clues.find((x) => x.clue === c)! : this.machines[L.index], d = t.s - this.walkS; this.targetS = t.s;
    if (Math.abs(d) < 9) { const r = c ? 1 : this.machines[L.index].machine.foot[0] + 0.75; this.guide.set(t.at.x + Math.cos(t.yaw) * r, t.at.y + 1.6, t.at.z - Math.sin(t.yaw) * r); }
    else { const f = this.world.frame(this.walkS + Math.sign(d) * 10, 0); this.guide.set(f.x, this.world.walkAt(f.x, f.z) + 1.45, f.z); }
  }

  // ---------------------------------------------------------------- from one stage to the next
  private leave(): void {
    const L = this.logic, next = L.pack.stages[L.nextIndex], goal = eraSlot(next.era) as EraId;
    this.retries = 0;
    if (L.index === L.pack.stages.length - 1) { this.phase = 'ending'; this.hud.hideCard(); this.ending.begin(); return; }      // the last memory is told: a portal opens
    if (goal !== this.era.era) { this.phase = 'travel'; this.hud.hideCard(); this.era.travelTo(goal, this.machines[L.index].at); return; }
    this.phase = 'fade'; this.clock = 0; this.hud.fade(true);                                                     // the circle closes: back down to where it begins
  }
  /** a button of the last screen: back to the mountain, or all over again */
  private after(what: 'walk' | 'again'): void {
    this.phase = 'idle';
    if (what === 'again') { this.restart(); return; }
    this.onWalk?.();
    this.finished = true; this.checkpoint(this.logic.stage, true); this.hud.working(); this.hud.hideCard(); this.guardian.show(false); this.speech.stop(); this.ending.light(true); this.progress();
  }
  /** developer panel: the ending from its portal */
  playEnding(): void {
    if (this.phase !== 'idle' || this.era.active) return;
    this.jump(this.logic.pack.stages.length - 1); this.speech.stop(); this.hud.hideCard(); this.phase = 'ending'; this.ending.begin();
  }
  private land(): void {
    const L = this.logic, carry = this.phase === 'fade', to = L.nextIndex;
    L.enter(to);
    if (to === 0) for (const m of this.machines) m.machine.reset();
    this.checkpoint(L.stage, carry);
    this.arrive(to === L.pack.stages.length - 1);
  }

  /** for the automated checks (src/dev/testHook.ts) */
  probe(): { stage: string; index: number; era: number; phase: string; found: string[]; state: number[]; sealed: boolean; opening: boolean; ending: string; clues: { id: string; at: number[] }[]; parts: number[][]; guardian: { mood: Mood; settled: boolean; visible: boolean; at: number[]; says: string } } {
    const L = this.logic, g = this.guardian;
    return {
      opening: this.opening.active, ending: this.ending.where, guardian: { mood: g.mood, settled: g.settled(), visible: g.visible, at: g.place.toArray(), says: this.speech.text },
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

  dispose(): void { this.flash.dispose(); this.ending.dispose(); for (const m of this.machines) m.machine.dispose?.(); this.fire.dispose(); this.guardian.dispose(); this.ins.dispose(); for (const m of this.owned) m.dispose(); this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
