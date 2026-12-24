import { comfort, slowOpen } from '../core/Comfort';
import type * as THREE from 'three';
import type { AudioEngine } from '../audio/Audio';
import type { NamePack, OpeningPack, Say } from '../packs/schema';
import type { Controller } from '../player/Controller';
import type { Speech } from '../ui/Speech';

/**
 * The opening of a new game, through the eyes of someone who wakes up on the stones: black, a voice, slow blinks from blurred to clear,
 * getting up, and the talk with the fire guardian in which they find that their memory is gone. It moves only the camera (through
 * `Controller.scene`), holds every game key back, can be skipped with Enter, and always ends in the same place: on your feet, at the
 * start, with the controls free.
 */
type Key = readonly number[];
/** seconds, how far the eyes are open, blur (see FinishPass.soft; it ends behind shut eyes) */
const EYES: readonly Key[] = [[0, 0, 22], [3.4, 0, 22], [4.6, 0.2, 20], [5.5, 0, 17], [6.2, 0, 17], [7.5, 0.42, 13], [8.7, 0, 10], [9.3, 0, 10], [10.6, 0.75, 7], [11.2, 0.7, 6], [11.6, 0, 5], [11.8, 0, 5], [12.8, 1, 3], [14.5, 1, 2], [14.75, 0, 2], [14.85, 0, 2], [14.86, 0, 0], [15.1, 1, 0]];
/** seconds, height of the eyes over the ground, roll, pitch, turn: on the right side, pushing up, slipping back, on one knee, standing */
const RISE: readonly Key[] = [[0, 0.26, -1.22, 0.1, 0], [1.3, 0.46, -0.8, -0.24, 0.12], [1.9, 0.4, -0.9, -0.16, 0.1], [3.3, 0.88, -0.22, -0.5, 0.06], [4, 0.92, -0.14, -0.44, -0.06], [5.6, 1.66, 0.05, -0.12, 0], [6.4, 1.7, 0, 0, 0]];
const RISEN = RISE[RISE.length - 1][0];
const VOICE_AT = 1.2, CLEAR_AT = 13.2;                                         // when the guardian is first heard; when it is clear enough to talk
const BEATS = [0.5, 1.7, 2.9, 4.2, 5.6, 7.2, 9];                               // heartbeats, fading
/** keys that keep working: labels, sound, settings, performance stats */
const FREE = new Set(['KeyL', 'KeyM', 'KeyO', 'KeyP', 'Escape', 'Tab']);

const CSS = `
#lids{position:fixed;inset:0;width:100%;height:100%;z-index:22;pointer-events:none;display:none}
#skip{position:fixed;right:18px;bottom:16px;z-index:27;display:none;font-size:12px;color:#f1e6d0;opacity:.75;pointer-events:none}
#skip b{display:inline-block;margin-right:7px;padding:1px 7px;border:1px solid rgba(255,255,255,.5);border-bottom-width:2px;border-radius:4px;font-weight:600}
body.opening #lids,body.opening #skip{display:block}body.menu #skip{display:none!important}
body.opening #stage,body.opening #year,body.opening #loc,body.opening #cross,body.opening #prompt{visibility:hidden}
`;

/** value `i` of the keyframes at time `t`, eased between them */
function at(keys: readonly Key[], t: number, i: number): number {
  let k = 1; while (k < keys.length - 1 && keys[k][0] < t) k++;
  const a = keys[k - 1], b = keys[k], u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
  return a[i] + (b[i] - a[i]) * u * u * (3 - 2 * u);
}

export class Opening {
  active = false;
  /** the instructions panel is open: nothing moves on */
  paused = true;
  /** how blurred the eyes see just now */
  onBlur: ((amount: number) => void) | null = null;
  private lids = document.createElement('canvas'); private skipEl = document.createElement('div'); private skipText = document.createTextNode('');
  private part: 'dark' | 'lying' | 'rise' | 'risen' = 'dark';
  private t = 0; private rise = 0; private said = false; private beat = 0; private open = -1; private blur = -1;
  private yaw = 0; private pitch = 0; private turn = 1;                        // where the head looks while talking, against straight ahead
  private line: Say | null = null; private calm = false;
  /** the name: 0 the first two sentences, 1 the box is open, 2 the rest; `asked`: the player has answered the box in this opening */
  private step = 0; private asked = false;

  /** `done`: it is over, finished or skipped, and the player is free */
  constructor(private pack: OpeningPack, private names: NamePack, private ask: (done: (name: string) => void) => void, private boxOpen: () => boolean, private player: Controller, private speech: Speech, private audio: AudioEngine, private done: () => void) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.lids.id = 'lids'; this.lids.width = 128; this.lids.height = 72;        // small on purpose: stretched over the screen its edges become soft
    this.skipEl.id = 'skip'; const b = document.createElement('b'); b.textContent = 'Enter'; this.skipEl.append(b, this.skipText);
    document.body.append(this.lids, this.skipEl);
    addEventListener('keydown', this.onKey, true);
    addEventListener('mousedown', () => { if (this.active && player.locked && !this.boxOpen()) this.next(); });
  }

  /** from the beginning: the eyes are shut at once, the rest waits until the instructions panel is closed */
  start(): void {
    this.active = true; this.part = 'dark'; this.t = this.rise = this.beat = this.yaw = this.pitch = 0; this.step = 0; this.asked = false; this.said = false; this.line = null; this.turn = 1; this.open = this.blur = -1;
    this.calm = document.documentElement.classList.contains('reduce-motion'); this.player.crouch = false; this.player.scene = this.frame;
    document.body.classList.add('opening'); this.look(0, 22);
  }
  /** over, however it came to that: standing at the start, looking where the head looked last, controls free */
  end(): void {
    if (!this.active) return;
    this.active = false; this.speech.stop(); document.body.classList.remove('opening'); this.look(1, 0);
    const p = this.player; p.scene = null; if (this.part === 'risen') { p.yaw += this.yaw; p.pitch = this.pitch; }
    this.done();
    if (!this.asked) { this.asked = true; this.ask(() => { /* skipped the talk: the name is still asked, nothing is said */ }); }   // the name is used all the way to the ending, so skipping does not skip it
  }
  /** language of the label beside the skip key */
  set bilingual(on: boolean) { const text = on ? 'skip スキップ' : 'skip'; if (this.skipText.data !== text) this.skipText.data = text; }
  /** the next sentence begins */
  heard(line: Say): void { this.line = line; if (line.you) this.turn = -this.turn; }

  /** every key is held back before the game sees it, except the few that only change labels, sound and settings */
  private onKey = (e: KeyboardEvent): void => {
    if (!this.active || this.boxOpen() || e.ctrlKey || e.metaKey || /^F\d/.test(e.code) || FREE.has(e.code) || (this.paused && e.target !== document.body)) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (this.paused || e.repeat) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') this.end();
    else if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyH') this.next();
  };
  /** the rest of the sentence, the next one, or on with it */
  private next(): void { if (!this.speech.skip()) this.speech.stop(); }

  /** once per frame instead of walking */
  private frame = (step: number, cam: THREE.PerspectiveCamera): void => {
    const dt = this.paused || this.step === 1 ? 0 : step, p = this.player; this.t += dt;
    if (!this.paused && this.advance(dt)) return;
    // the eyes: the slow blinks, then one more while getting up
    const dizzy = this.part === 'rise' && !comfort.still && !comfort.soft ? Math.exp(-((this.rise - 2) ** 2) * 6) : 0;
    if (comfort.still || comfort.soft) { const o = slowOpen(this.t, 14.86); this.look(o, 22 * (1 - o)); } else this.look(at(EYES, this.t, 1) * (1 - 0.92 * dizzy), at(EYES, this.t, 2));   // one slow opening instead of blinks
    // the head: along the keyframes, then down and away while it is you who speaks, back to the guardian (a little to the right) when it does
    const away = this.part === 'risen' && !!this.line?.you, k = 1 - Math.exp(-dt * 1.8), m = this.calm ? 0.25 : 1;
    if (this.part === 'risen') { this.yaw += ((away ? 0.42 * this.turn * m : -0.14) - this.yaw) * k; this.pitch += ((away ? -0.34 * m : -0.02) - this.pitch) * k; }
    const breath = Math.sin(this.t * 1.7), low = 1 - Math.min(1, this.rise / RISEN);
    cam.position.set(p.pos.x, p.pos.y + at(RISE, this.rise, 1) + 0.008 * breath, p.pos.z);
    cam.rotation.set((at(RISE, this.rise, 3) + 0.012 * breath * low) * m + this.pitch, p.yaw + at(RISE, this.rise, 4) * m + this.yaw, at(RISE, this.rise, 2) * m);
  };

  /** what happens next: heartbeats, the talk, getting up; true when it is over */
  private advance(dt: number): boolean {
    if (this.beat < BEATS.length && this.t > BEATS[this.beat]) this.audio.heart(1 - this.beat++ / BEATS.length);
    if (this.part === 'dark') {
      if (!this.said && this.t > VOICE_AT) { this.said = true; this.speech.say(this.pack.dark); }
      if (this.t > CLEAR_AT && !this.speech.busy) { this.part = 'lying'; this.speech.say(this.pack.lying); }
    } else if (this.part === 'lying') { if (!this.speech.busy && this.t > EYES[EYES.length - 1][0]) { this.part = 'rise'; this.audio.step('earth', 0, 1); } }
    else if (this.part === 'rise') {
      const was = this.rise; this.rise += dt;
      if (was < 2.9 && this.rise >= 2.9) this.audio.step('stone', 0, 2); if (was < 4.9 && this.rise >= 4.9) this.audio.step('stone', 0, 3);
      if (this.rise >= RISEN) { this.part = 'risen'; this.speech.say(this.pack.risen.slice(0, 2)); }   // the guardian asks, the player starts to answer
    } else if (this.step === 0) {
      if (!this.speech.busy) { this.step = 1; this.asked = true; this.ask((name) => { this.step = 2; this.speech.say([...(name ? this.names.slip : this.names.none), ...this.pack.risen.slice(3)]); }); }
    } else if (this.step === 2 && !this.speech.busy) { this.end(); return true; }
    return false;
  }

  /** eyelids (0 shut .. 1 fully open) and blur of the picture */
  look(open: number, blur: number): void {
    if (blur !== this.blur) { this.blur = blur; this.onBlur?.(blur); }
    if (Math.abs(open - this.open) < 0.002) return;
    this.open = open;
    const c = this.lids.getContext('2d')!, w = this.lids.width, h = this.lids.height;
    c.globalCompositeOperation = 'source-over'; c.fillStyle = '#000'; c.clearRect(0, 0, w, h); if (open > 0.995) return;
    c.fillRect(0, 0, w, h); if (open < 0.004) return;
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 0.26;
    for (let i = 0; i < 12; i++) {                                              // one inside the other: lashes and shadow instead of a hard edge
      const r = open * h * 1.62 + 9 - i * 2.2; if (r <= 0) break;
      c.beginPath(); c.moveTo(-0.35 * w, h / 2); c.quadraticCurveTo(w / 2, h / 2 - r, 1.35 * w, h / 2); c.quadraticCurveTo(w / 2, h / 2 + r * 0.9, -0.35 * w, h / 2); c.fill();
    }
    c.globalAlpha = 1;
  }
}
