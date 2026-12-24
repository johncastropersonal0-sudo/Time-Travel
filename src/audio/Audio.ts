/**
 * Procedural audio (Web Audio API, no sound files): wind through the cedar canopy, flowing pond water, rain and drips,
 * distant wooden hyoshigi clappers, surface-aware footsteps (stone / packed earth / gravel) and a resonant bell with a
 * wind shimmer for era travel. Browsers block audio until a user gesture, so the context is only created by `start()`
 * (called from the first click / key press); `M` mutes everything with a short fade. Every one-shot source is disconnected
 * when it ends, so nothing accumulates; `dispose()` tears the whole graph down.
 *
 * Buses: `amb` (wind, water, rain, insects, chants, flute) runs through a low-pass that closes when the listener is under a roof, and a gain that
 * ducks while the guardian speaks; `fx` (steps, bells, voices); `home` (kettle, clock, rain on the roof: only heard inside); `music`.
 * Water, the nearest lantern, the guardian, the shrine, the kettle and the clock have a place in the world (`place`, `listen`).
 */
import type { Mood } from '../packs/schema';
import { Music } from './Music';

export type Surface = 'stone' | 'earth' | 'gravel' | 'wood' | 'grass' | 'snow';
export type Spot3D = 'water' | 'lantern' | 'guardian' | 'shrine' | 'kettle' | 'clock';

export interface AudioState {
  /** 0..~1.5 wind strength */ wind: number;
  /** metres to the koi pond */ pondDist: number;
  /** 0..1 */ rain: number; wet: number;
  /** 0..1 how enclosed the listener is (inside a hall) */ indoors: number;
  /** 0..1 fraction of the climb (the forest gets windier higher up) */ altitude: number;
  /** 0..1 night / twilight darkness */ night: number;
  /** how much of each era is heard: 0 modern, 1 Edo, 2 Meiji, 3 2126; they cross over while time travels */ eras: Float32Array;
  /** metres to the nearest shrine hall, and to the nearest burning lantern */ shrine: number; lantern: number;
  /** 0..1 inside the little house */ house: number;
  /** the guardian (or the mother) is speaking: everything else steps back */ speaking: boolean;
  /** what the music follows */ mood: Mood;
}

/** middle note of the guardian's voice, Hz */
const VOICE: Record<Mood, number> = { calm: 392, happy: 523, worried: 440, sad: 262, angry: 220 };

const CAP: Record<string, [string, string]> = {
  bell: ['[a deep bell rings]', '[深い鐘が鳴る]'], read: ['[paper rustles]', '[紙の音]'], turn: ['[a wheel turns]', '[歯車が回る]'], ring: ['[a bell chimes]', '[鈴が鳴る]'], wrong: ['[a dull knock]', '[にぶい音]'],
  echo: ['[the bell echoes off the mountain]', '[鐘が山にこだまする]'], flute: ['[a bamboo flute, near the shrine]', '[社の近くで笛の音]'], chant: ['[chanting, far away]', '[遠くの祝詞]'], rain: ['[rain begins]', '[雨が降り出す]'], roof: ['[rain on the roof]', '[屋根を打つ雨]'], cicada: ['[cicadas]', '[蝉の声]'], cricket: ['[crickets]', '[虫の音]'], town: ['[a town, far below]', '[遠い町のざわめき]'], hum: ['[a soft hum]', '[かすかなうなり]'], drizzle: ['[a light drizzle]', '[小雨の音]'], pond: ['[water trickles]', '[水の流れる音]'], drip: ['[drops fall]', '[しずくの音]'], clock: ['[a clock ticks]', '[時計の音]'], kettleOn: ['[a kettle simmers]', '[やかんが沸く]'],
  stone: ['[footsteps on stone]', '[石を踏む足音]'], earth: ['[footsteps on earth]', '[土を踏む足音]'], gravel: ['[footsteps on gravel]', '[砂利を踏む足音]'], wood: ['[footsteps on wood]', '[板を踏む足音]'], grass: ['[footsteps in grass]', '[草を踏む足音]'], snow: ['[footsteps in snow]', '[雪を踏む足音]'], splash: ['[wet footsteps]', '[濡れた足音]'],
  click: ['[a switch clicks]', '[スイッチの音]'], door: ['[a door]', '[戸の音]'], drawer: ['[a drawer slides]', '[引き出しの音]'], pour: ['[tea is poured]', '[お茶を注ぐ]'], flush: ['[water rushes]', '[水が流れる]'], water: ['[running water]', '[水の音]'], sit: ['[sitting down]', '[腰を下ろす]'], kettle: ['[the kettle sings]', '[やかんが鳴る]'], cloth: ['[cloth rustles]', '[衣ずれの音]'], cupboard: ['[a cupboard]', '[戸棚の音]'], slide: ['[a screen slides]', '[障子がすべる]'], wind: ['[a breath of wind]', '[風の音]'], tap: ['[a telegraph key]', '[電鍵の音]'], heart: ['[a heartbeat]', '[心臓の音]'], coin: ['[a coin drops and rings]', '[賽銭の音]'], clapHands: ['[hands clap twice]', '[柏手]'], suzu: ['[the shrine bell rattles]', '[鈴の緒が鳴る]'], bow: ['[a soft chime]', '[かすかな鈴]'], ladle: ['[water from a ladle]', '[柄杓の水]'], birds: ['[wings: birds fly up]', '[鳥が飛び立つ]'], light: ['[a flame catches]', '[火がともる]'],
  place: ['[something clicks into place]', '[かちりとはまる]'], solved: ['[a bright chime]', '[澄んだ音]'], sealed: ['[a heavy thud]', '[重い音]'], flare: ['[the flame flares]', '[炎がゆらめく]'], clap: ['[distant wooden clappers]', '[遠くの拍子木]'], knock: ['[knocking]', '[ノックの音]'],
};
export class AudioEngine {
  /** called with a short bilingual description of each sound cue (the captions setting shows it) */
  onCaption: ((en: string, ja: string) => void) | null = null;
  private lastCap = new Map<string, number>();
  /** `again`: seconds before the same caption may show again (sounds that go on, steps) */
  private cap(k: string, again = 0): void {
    const c = CAP[k]; if (!c || !this.onCaption || this.muted) return; const now = performance.now() / 1000;
    if (again && now - (this.lastCap.get(k) ?? -1e9) < again) return; this.lastCap.set(k, now); this.onCaption(c[0], c[1]);
  }
  /** a step was heard (the pad and the phone tremble with it), a bell was struck */
  onStep: ((surface: Surface) => void) | null = null; onBell: ((strength: number) => void) | null = null;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private amb!: GainNode; private fx!: GainNode; private insectGain!: GainNode; private cricketGain!: GainNode; private humGain!: GainNode; private townGain!: GainNode;
  private ambLevel = 1; private fxLevel = 1;
  private ambLow!: BiquadFilterNode; private duck!: GainNode; private home_!: GainNode; private roofGain!: GainNode; private kettleGain!: GainNode; private fireGain!: GainNode; private drizzleGain!: GainNode;
  private spots = {} as Record<Spot3D, PannerNode>;
  readonly music = new Music();
  private acc = 1; private nextFlute = 6; private nextChant = 14; private nextTick = 0; private tock = false; private lastSurface = '';
  private windGain!: GainNode; private windBand!: BiquadFilterNode; private rumbleGain!: GainNode;
  private waterGain!: GainNode; private rainGain!: GainNode; private rainLow!: GainNode;
  private nodes: AudioNode[] = [];
  private sources: AudioScheduledSourceNode[] = [];
  private nextClap = 18 + Math.random() * 20; private nextDrip = 0; private stride = 0; private t = 0;
  muted = false;
  volume = 0.8;
  get running(): boolean { return !!this.ctx && this.ctx.state === 'running'; }
  get started(): boolean { return !!this.ctx; }

  /** create / resume the audio graph; call from a user gesture */
  start(): void {
    if (this.ctx) { if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => undefined); return; }                // phones also say 'interrupted' after a call
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.volume; this.master.connect(ctx.destination); this.nodes.push(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = this.ambLevel; this.ambLow = ctx.createBiquadFilter(); this.ambLow.type = 'lowpass'; this.ambLow.frequency.value = 19000; this.ambLow.Q.value = 0.3; this.duck = ctx.createGain(); this.amb.connect(this.ambLow); this.ambLow.connect(this.duck); this.duck.connect(this.master);
    this.home_ = ctx.createGain(); this.home_.gain.value = this.ambLevel; this.home_.connect(this.master); this.nodes.push(this.ambLow, this.duck, this.home_); this.fx = ctx.createGain(); this.fx.gain.value = this.fxLevel; this.fx.connect(this.master); this.nodes.push(this.amb, this.fx);
    const spot = (dest: AudioNode, ref: number, roll: number): PannerNode => { const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.connect(dest); this.nodes.push(p); return p; };
    this.spots = { water: spot(this.amb, 9, 0), lantern: spot(this.amb, 1.6, 1.4), guardian: spot(this.fx, 3.5, 0.7), shrine: spot(this.amb, 60, 0.2), kettle: spot(this.home_, 1.4, 1.3), clock: spot(this.home_, 1.4, 1.2) };      // the water's level follows its own curve, so its place only gives the side
    for (const k of Object.keys(this.spots) as Spot3D[]) { const w = this.where.get(k); if (w) this.place(k, w[0], w[1], w[2]); }
    { const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); b.connect(ctx.destination); b.start(); }      // iOS only opens the sound after something has played inside the gesture
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    // 3 s of white noise, shared by every noise-based layer
    const len = ctx.sampleRate * 3, buf = (this.noise = ctx.createBuffer(1, len, ctx.sampleRate)), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const loop = (): AudioBufferSourceNode => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random() * 1.5; s.start(0, Math.random() * 2); this.sources.push(s); return s; };
    const lfo = (hz: number, depth: number, target: AudioParam): void => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz; g.gain.value = depth; o.connect(g); g.connect(target); o.start(); this.sources.push(o); this.nodes.push(g); };
    // wind in the canopy: band-passed noise whose level and centre drift slowly + a low rumble
    this.windBand = ctx.createBiquadFilter(); this.windBand.type = 'bandpass'; this.windBand.frequency.value = 520; this.windBand.Q.value = 0.55;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    loop().connect(this.windBand); this.windBand.connect(this.windGain); this.windGain.connect(this.amb);
    lfo(0.11, 0.05, this.windGain.gain); lfo(0.07, 160, this.windBand.frequency);
    const rum = ctx.createBiquadFilter(); rum.type = 'lowpass'; rum.frequency.value = 170; this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0;
    loop().connect(rum); rum.connect(this.rumbleGain); this.rumbleGain.connect(this.amb); this.nodes.push(rum);
    // pond water: bright babbling band + slow amplitude wobble
    const wb = ctx.createBiquadFilter(); wb.type = 'bandpass'; wb.frequency.value = 1700; wb.Q.value = 0.8;
    const wh = ctx.createBiquadFilter(); wh.type = 'highpass'; wh.frequency.value = 700;
    this.waterGain = ctx.createGain(); this.waterGain.gain.value = 0;
    loop().connect(wb); wb.connect(wh); wh.connect(this.waterGain); this.waterGain.connect(this.spots.water); lfo(0.4, 0.02, this.waterGain.gain); lfo(1.9, 300, wb.frequency); this.nodes.push(wb, wh);
    // rain: broadband hiss + low patter
    const rh = ctx.createBiquadFilter(); rh.type = 'highpass'; rh.frequency.value = 1400; this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    loop().connect(rh); rh.connect(this.rainGain); this.rainGain.connect(this.amb);
    const rl = ctx.createBiquadFilter(); rl.type = 'bandpass'; rl.frequency.value = 380; rl.Q.value = 0.7; this.rainLow = ctx.createGain(); this.rainLow.gain.value = 0;
    loop().connect(rl); rl.connect(this.rainLow); this.rainLow.connect(this.amb); this.nodes.push(rh, rl, this.windGain, this.waterGain, this.rainGain, this.rainLow, this.rumbleGain, this.windBand);
    // era ambience, all faded in and out by `update`: cicadas by day, crickets at dusk and night, a soft hum in 2126, a hush of distant town today
    const ib = ctx.createBiquadFilter(); ib.type = 'bandpass'; ib.frequency.value = 4300; ib.Q.value = 9; const iam = ctx.createGain(); iam.gain.value = 0.5; this.insectGain = ctx.createGain(); this.insectGain.gain.value = 0;
    loop().connect(ib); ib.connect(iam); iam.connect(this.insectGain); this.insectGain.connect(this.amb); lfo(0.23, 0.5, iam.gain); lfo(31, 0.25, iam.gain);
    const cr = ctx.createOscillator(), crg = ctx.createGain(); cr.frequency.value = 4700; crg.gain.value = 0.5; this.cricketGain = ctx.createGain(); this.cricketGain.gain.value = 0; cr.connect(crg); crg.connect(this.cricketGain); this.cricketGain.connect(this.amb); cr.start(); this.sources.push(cr); lfo(13, 0.5, crg.gain); lfo(0.31, 0.3, crg.gain);
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0; this.humGain.connect(this.amb);
    for (const f of [55, 82.6, 110.3]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = f < 60 ? 0.5 : 0.2; o.connect(g); g.connect(this.humGain); o.start(); this.sources.push(o); lfo(0.05 + f / 4000, 0.15, g.gain); }
    const tl = ctx.createBiquadFilter(); tl.type = 'lowpass'; tl.frequency.value = 260; this.townGain = ctx.createGain(); this.townGain.gain.value = 0; loop().connect(tl); tl.connect(this.townGain); this.townGain.connect(this.amb); this.nodes.push(ib, iam, crg, tl, this.insectGain, this.cricketGain, this.humGain, this.townGain);
    // Meiji: a light drizzle in the leaves, far softer than the rain of the weather
    const dz = ctx.createBiquadFilter(); dz.type = 'bandpass'; dz.frequency.value = 5200; dz.Q.value = 0.5; this.drizzleGain = ctx.createGain(); this.drizzleGain.gain.value = 0; loop().connect(dz); dz.connect(this.drizzleGain); this.drizzleGain.connect(this.amb);
    // the nearest lantern: a small flame that flutters
    const ff = ctx.createBiquadFilter(); ff.type = 'lowpass'; ff.frequency.value = 480; const fam = ctx.createGain(); fam.gain.value = 0.6; this.fireGain = ctx.createGain(); this.fireGain.gain.value = 0; loop().connect(ff); ff.connect(fam); fam.connect(this.fireGain); this.fireGain.connect(this.spots.lantern); lfo(5.3, 0.3, fam.gain); lfo(1.7, 0.25, fam.gain);
    // the house: rain on the roof (duller and closer than outside), and the kettle that simmers
    const rr = ctx.createBiquadFilter(); rr.type = 'bandpass'; rr.frequency.value = 760; rr.Q.value = 0.6; this.roofGain = ctx.createGain(); this.roofGain.gain.value = 0; loop().connect(rr); rr.connect(this.roofGain); this.roofGain.connect(this.home_); lfo(0.7, 60, rr.frequency);
    const kb = ctx.createBiquadFilter(); kb.type = 'bandpass'; kb.frequency.value = 2600; kb.Q.value = 2.2; this.kettleGain = ctx.createGain(); this.kettleGain.gain.value = 0; loop().connect(kb); kb.connect(this.kettleGain); this.kettleGain.connect(this.spots.kettle); lfo(3.1, 240, kb.frequency);
    this.nodes.push(dz, ff, fam, rr, kb, this.drizzleGain, this.fireGain, this.roofGain, this.kettleGain);
    this.music.start(ctx, this.master, this.noise);
  }
  /** the sliders: ambience (wind, water, rain, insects) and effects (steps, bells, voice) */
  setAmbience(v: number): void { this.ambLevel = Math.max(0, Math.min(1.5, v)); if (this.ctx) for (const g of [this.amb, this.home_]) g.gain.setTargetAtTime(this.ambLevel, this.ctx.currentTime, 0.06); }
  setMusic(v: number): void { this.music.level = Math.max(0, Math.min(1, v)); }
  private where = new Map<Spot3D, [number, number, number]>();
  /** where something that sounds is (kept even before the sound has been unlocked) */
  place(k: Spot3D, x: number, y: number, z: number): void {
    const w = this.where.get(k); if (w) { w[0] = x; w[1] = y; w[2] = z; } else this.where.set(k, [x, y, z]);
    const p = this.spots[k]; if (!p) return; if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
  }
  /** the ears: position, and the way the head looks (level) */
  listen(x: number, y: number, z: number, fx: number, fz: number): void {
    const l = this.ctx?.listener; if (!l) return;
    if (l.positionX) { l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z; l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz; } else { l.setPosition(x, y, z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
  }
  setEffects(v: number): void { this.fxLevel = Math.max(0, Math.min(1.5, v)); if (this.ctx) this.fx.gain.setTargetAtTime(this.fxLevel, this.ctx.currentTime, 0.06); }

  /** a hidden tab makes no sound and costs nothing: the context sleeps, and wakes when the tab is shown again */
  hidden(h: boolean): void { const c = this.ctx; if (!c) return; if (h && c.state === 'running') void c.suspend(); else if (!h && c.state !== 'running' && c.state !== 'closed') void c.resume().catch(() => undefined); }
  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.06);
  }
  toggleMute(): boolean { this.setMuted(!this.muted); return this.muted; }
  setVolume(v: number): void { this.volume = Math.max(0, Math.min(1, v)); if (this.ctx && !this.muted) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.06); }

  private now = 0;
  private setParam = (p: AudioParam, v: number): void => { p.setTargetAtTime(v, this.now, 0.4); };

  /** per-frame: ten times a second the ambient layers are blended; the random one-shots keep their own time */
  update(dt: number, s: AudioState): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
    this.t += dt; const day = 1 - s.night, dry = 1 - s.rain, E = s.eras, open = 1 - 0.7 * s.indoors, roof = Math.max(s.indoors, s.house);
    if ((this.acc += dt) >= 0.1) {
      this.acc = 0; this.now = ctx.currentTime; const set = this.setParam;
      set(this.ambLow.frequency, 19000 * Math.pow(0.045, roof)); set(this.duck.gain, s.speaking ? 0.42 : 1);
      set(this.windGain.gain, (0.035 + 0.07 * s.wind + 0.03 * s.altitude + 0.02 * E[1]) * open * (1 - 0.4 * s.rain));
      set(this.windBand.frequency, 380 + 260 * s.wind); set(this.rumbleGain.gain, (0.05 + 0.05 * s.wind) * open);
      const near = Math.max(0, 1 - s.pondDist / 30); set(this.waterGain.gain, near * near * 0.24 * (1 - 0.5 * s.indoors)); if (near > 0.35) this.cap('pond', 90);
      set(this.rainGain.gain, s.rain * 0.16 * (1 - 0.55 * s.indoors)); set(this.rainLow.gain, s.rain * 0.12 * (1 - 0.4 * s.indoors)); if (s.rain > 0.4) this.cap(s.house > 0.5 ? 'roof' : 'rain', 60);
      const bugs = 0.05 * day * dry * (0.35 * E[0] + E[1] + 0.7 * E[2]) * open, cr = 0.03 * s.night * dry * (1 - E[3]) * open; set(this.insectGain.gain, bugs); set(this.cricketGain.gain, cr);
      set(this.humGain.gain, 0.05 * E[3]); set(this.townGain.gain, (0.05 * E[0] + 0.02 * E[2]) * open); set(this.drizzleGain.gain, 0.02 * E[2] * dry * open);
      if (E[1] > 0.9 && bugs > 0.02) this.cap('cicada', 150); else if (cr > 0.015) this.cap('cricket', 150); else if (E[0] > 0.9) this.cap('town', 240); else if (E[3] > 0.9) this.cap('hum', 240); else if (E[2] > 0.9 && dry > 0.5) this.cap('drizzle', 240);
      set(this.fireGain.gain, s.lantern < 12 && s.rain < 0.9 ? 0.5 : 0); set(this.roofGain.gain, s.rain * s.house * 0.2); set(this.kettleGain.gain, 0.05 * s.house); if (s.house > 0.8) this.cap('kettleOn', 240);
      this.music.follow(E, s.mood, s.night, s.speaking);
    }
    this.music.update(dt);
    // distant hyoshigi: two dry wooden claps, now and then, not in heavy rain or deep night
    this.nextClap -= dt;
    if (this.nextClap < 0) { this.nextClap = 28 + Math.random() * 35; if (s.rain < 0.5 && s.night < 0.8 && s.house < 0.5) { this.cap('clap'); this.clap(0); this.clap(0.55 + Math.random() * 0.2); if (Math.random() < 0.5) this.clap(1.2); } }
    // drips when the world is wet
    if (s.wet > 0.3) { this.nextDrip -= dt; if (this.nextDrip < 0) { this.nextDrip = (0.25 + Math.random() * 1.4) / (0.4 + s.wet); this.drip(); this.cap('drip', 120); } }
    // near a hall somebody plays the flute, louder with every step towards it; further off prayers are chanted
    const call = Math.max(0, 1 - s.shrine / 85);
    if ((this.nextFlute -= dt) < 0) { this.nextFlute = 11 + Math.random() * 12; if (call > 0.04 && s.rain < 0.6 && E[3] < 0.5 && !s.speaking) { this.cap('flute', 50); this.flute(0.006 + 0.05 * call * call, E); } }
    if ((this.nextChant -= dt) < 0) { this.nextChant = 38 + Math.random() * 30; if (s.shrine > 18 && s.shrine < 260 && E[3] < 0.5 && !s.speaking) { this.cap('chant', 50); this.chant(0.028 * (1 - s.shrine / 300)); } }
    // the clock in the house
    if (s.house > 0.6 && (this.nextTick -= dt) < 0) { this.nextTick = 1; this.tock = !this.tock; const t = ctx.currentTime + 0.01; this.burst(t, this.tock ? 2900 : 2300, 6, 'bandpass', 0.1 * this.ambLevel, 0.03, 0, this.spots.clock); this.tone(t, this.tock ? 910 : 760, 0.012 * this.ambLevel, 0.04, this.spots.clock); this.cap('clock', 240); }
  }

  /** a short phrase on a bamboo flute: breath first, then the note, which sways a little; from where the shrine stands */
  private flute(v: number, eras: Float32Array): void {
    const ctx = this.ctx!, sc = eras[2] > 0.5 ? [587, 659, 784, 880, 1047] : [587, 622, 784, 880, 932], n = 3 + Math.floor(Math.random() * 4); let t = ctx.currentTime + 0.05, i = Math.floor(Math.random() * 3) + 1;
    for (let k = 0; k < n; k++) {
      const d = (k === n - 1 ? 2.2 : 0.5 + Math.random() * 0.9), f = sc[i], o = ctx.createOscillator(), h = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
      o.frequency.setValueAtTime(f * 0.965, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.09); h.frequency.value = f * 2; g2.gain.value = 0.16; l.frequency.value = 4.6; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.007, t + d * 0.7); l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.12); g.gain.setValueAtTime(v, t + d * 0.6); g.gain.linearRampToValueAtTime(0, t + d); o.connect(g); h.connect(g2); g2.connect(g); g.connect(this.spots.shrine);
      for (const x of [o, h, l]) { x.start(t); x.stop(t + d + 0.05); } o.onended = () => { for (const x of [o, h, l, g, g2, lg]) x.disconnect(); };
      this.burst(t, f * 1.5, 2.5, 'bandpass', v * 0.7, 0.22, 0, this.spots.shrine); t += d * 0.92; i = Math.max(0, Math.min(sc.length - 1, i + (Math.random() < 0.55 ? -1 : 1)));
    }
  }
  /** two low voices on nearly one note, vowels drawn in filters; far away, so mostly the hum of it */
  private chant(v: number): void {
    const ctx = this.ctx!, t = ctx.currentTime + 0.05, len = 9, g = ctx.createGain(), a = ctx.createBiquadFilter(), b = ctx.createBiquadFilter(), low = ctx.createBiquadFilter(), notes = [110, 110, 123.5, 110, 98, 110], os: OscillatorNode[] = [];
    a.type = b.type = 'bandpass'; a.Q.value = 5; b.Q.value = 7; low.type = 'lowpass'; low.frequency.value = 900; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 1.6); g.gain.setValueAtTime(v, t + len - 2.4); g.gain.linearRampToValueAtTime(0, t + len);
    notes.forEach((_, k) => { const u = t + (k * len) / notes.length; a.frequency.setTargetAtTime([620, 420, 340, 560, 420, 620][k], u, 0.12); b.frequency.setTargetAtTime([1050, 860, 900, 960, 800, 1050][k], u, 0.12); });
    for (const de of [-3, 4, 0]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = de * 3; notes.forEach((f, k) => o.frequency.setTargetAtTime(de === 0 ? f / 2 : f, t + (k * len) / notes.length, 0.05)); o.connect(a); o.connect(b); o.start(t); o.stop(t + len + 0.1); os.push(o); }
    a.connect(low); b.connect(low); low.connect(g); g.connect(this.spots.shrine); os[0].onended = () => { for (const x of [...os, a, b, low, g]) x.disconnect(); };
  }

  /** where between two footfalls the walk is, 0..1 (the head moves with it) */ phase = 0;
  /** call once per frame with the distance walked; plays a step each stride while grounded */
  walk(dist: number, grounded: boolean, speed: number, surface: Surface, wet: number): void {
    if (!grounded) { this.stride = this.phase = 0; return; }
    this.stride += dist;
    const len = speed > 4.5 ? 1.9 : speed < 1.6 ? 1.0 : 1.5;
    if (this.stride >= len) { this.stride = 0; if (this.ctx) this.step(surface, wet, speed); }
    this.phase = this.stride / len;
  }

  private env(g: GainNode, t0: number, peak: number, decay: number): void { g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay); }
  private burst(t0: number, freq: number, q: number, type: BiquadFilterType, peak: number, decay: number, pan = 0, dest: AudioNode = this.fx): void {
    const ctx = this.ctx!, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; p.pan.value = pan;
    s.connect(f); f.connect(g); g.connect(p); p.connect(dest); this.env(g, t0, peak, decay);
    s.start(t0, Math.random() * 2); s.stop(t0 + decay + 0.05);
    s.onended = () => { s.disconnect(); f.disconnect(); g.disconnect(); p.disconnect(); };
  }
  private tone(t0: number, freq: number, peak: number, decay: number, dest: AudioNode = this.fx): void {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = freq; o.connect(g); g.connect(dest); this.env(g, t0, peak, decay);
    o.start(t0); o.stop(t0 + decay + 0.05); o.onended = () => { o.disconnect(); g.disconnect(); };
  }

  step(surface: Surface, wet: number, speed: number): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.005, v = Math.min(1, 0.55 + speed * 0.08) * (0.9 + Math.random() * 0.2), pan = (Math.random() - 0.5) * 0.2;
    if (surface === 'stone') { this.burst(t, 1700 + Math.random() * 500 - wet * 500, 1.1, 'bandpass', 0.22 * v, 0.075, pan); this.tone(t, 88 + Math.random() * 14, 0.12 * v, 0.09); }
    else if (surface === 'earth') { this.burst(t, 520 + Math.random() * 120, 0.5, 'lowpass', 0.3 * v, 0.12, pan); this.tone(t, 70, 0.1 * v, 0.1); }
    else if (surface === 'wood') { this.burst(t, 420 + Math.random() * 90, 1.6, 'lowpass', 0.3 * v, 0.1, pan); this.tone(t, 128 + Math.random() * 22, 0.14 * v, 0.12); this.tone(t + 0.012, 212, 0.04 * v, 0.07); if (Math.random() < 0.07) this.tone(t + 0.1, 330 + Math.random() * 120, 0.012, 0.22); }      // now and then a board creaks
    else if (surface === 'grass') { for (let i = 0; i < 4; i++) this.burst(t + i * 0.028, 2400 + Math.random() * 1500, 0.7, 'bandpass', 0.055 * v, 0.07, pan); this.burst(t, 260, 0.6, 'lowpass', 0.14 * v, 0.1, pan); }
    else if (surface === 'snow') { for (let i = 0; i < 6; i++) this.burst(t + i * 0.022, 1250 + Math.random() * 500, 2.2, 'bandpass', 0.09 * v, 0.045, pan); this.burst(t, 190, 0.6, 'lowpass', 0.12 * v, 0.14, pan); }
    else { for (let i = 0; i < 7; i++) this.burst(t + i * (0.014 + Math.random() * 0.022), 3200 + Math.random() * 1600, 1.4, 'bandpass', 0.09 * v, 0.03, pan); this.burst(t, 900, 0.7, 'lowpass', 0.1 * v, 0.1, pan); }
    const splash = wet > 0.5 && surface !== 'wood' && surface !== 'snow'; if (splash) { this.burst(t + 0.01, 2600, 0.8, 'bandpass', 0.07 * wet, 0.07, pan); this.burst(t + 0.05, 1100, 1.4, 'bandpass', 0.05 * wet, 0.09, pan); }
    const now_ = splash ? 'splash' : surface; if (now_ !== this.lastSurface) { this.lastSurface = now_; this.cap(now_, 25); } this.onStep?.(surface);
  }

  private lastKnock = 0;
  /** timber seating into timber (`heavy`: a pillar into the ground); at most about 12 a second however many gates land at once */
  knock(distance: number, heavy: boolean): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || ctx.currentTime - this.lastKnock < 0.08) return;
    const t = (this.lastKnock = ctx.currentTime), v = 1 / (1 + distance * 0.09), pan = (Math.random() - 0.5) * 0.8;
    if (heavy) { this.burst(t, 210, 0.8, 'lowpass', 0.32 * v, 0.2, pan); this.tone(t, 62 + Math.random() * 12, 0.22 * v, 0.24); }
    else { this.burst(t, 900 + Math.random() * 500, 4, 'bandpass', 0.2 * v, 0.09, pan); this.tone(t, 320 + Math.random() * 90, 0.08 * v, 0.12); }
  }

  private clap(delay: number): void {
    const ctx = this.ctx!, t = ctx.currentTime + delay, pan = -0.6 + Math.random() * 1.2;
    this.burst(t, 2300, 7, 'bandpass', 0.05, 0.12, pan); this.tone(t, 1050, 0.03, 0.14); this.tone(t, 1620, 0.015, 0.1);
    this.burst(t + 0.16, 1800, 3, 'bandpass', 0.018, 0.22, pan);   // distant echo off the hillside
  }
  private drip(): void {
    const ctx = this.ctx!, t = ctx.currentTime, f = 900 + Math.random() * 1300;
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.05);
    o.connect(g); g.connect(this.fx); this.env(g, t, 0.025, 0.09); o.start(t); o.stop(t + 0.12); o.onended = () => { o.disconnect(); g.disconnect(); };
  }

  /** resonant temple bell with a high wind shimmer; played when an era change starts */
  bell(forward = true): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; this.cap('bell');
    const t = ctx.currentTime + 0.02, f0 = forward ? 196 : 164;
    [[1, 0.2, 7], [2.0, 0.1, 5], [2.76, 0.07, 4.2], [5.4, 0.04, 2.6], [8.93, 0.02, 1.6]].forEach(([r, a, dcy]) => this.tone(t, f0 * r, a, dcy));
    this.echo(t, f0, 0.2); this.onBell?.(1);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 5; f.frequency.setValueAtTime(forward ? 3500 : 7500, t); f.frequency.exponentialRampToValueAtTime(forward ? 7500 : 3500, t + 4.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.8);
    s.connect(f); f.connect(g); g.connect(this.fx); s.start(t, Math.random()); s.stop(t + 5); s.onended = () => { s.disconnect(); f.disconnect(); g.disconnect(); };
  }

  /** the mountain answers a loud bell twice, each time later, duller and from another side */
  private echo(t: number, f0: number, v: number): void {
    const ctx = this.ctx!; [[1.35, 0.26, 900, -0.7], [2.9, 0.11, 560, 0.75]].forEach(([d, k, cut, side]) => {
      const lp = ctx.createBiquadFilter(), p = ctx.createStereoPanner(); lp.type = 'lowpass'; lp.frequency.value = cut; p.pan.value = side; lp.connect(p); p.connect(this.amb); for (const [r, a] of [[1, 1], [2, 0.5], [2.76, 0.35]]) this.tone(t + d, f0 * r, v * k * a, 3.4, lp); setTimeout(() => { lp.disconnect(); p.disconnect(); }, (d + 4) * 1000);
    }); setTimeout(() => this.cap('echo', 20), 1900);
  }
  /** what a visitor does at a shrine: a coin in the box, two claps, the big rattle bell on its rope, a bow, water from the ladle, a lantern lit; and birds that fly up */
  rite(kind: 'coin' | 'clapHands' | 'suzu' | 'bow' | 'ladle' | 'light' | 'birds'): void {
    const ctx = this.ctx; this.cap(kind); if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + 0.01;
    if (kind === 'coin') { [0, 0.16, 0.27, 0.35].forEach((d, i) => { this.tone(t + d, 3100 + i * 160, 0.05 / (i + 1), 0.25); this.tone(t + d, 4870 + i * 90, 0.03 / (i + 1), 0.18); this.burst(t + d, 900, 2, 'bandpass', 0.16 / (i + 1), 0.05); }); this.tone(t + 0.48, 2790, 0.035, 1.3); this.tone(t + 0.48, 5230, 0.014, 0.8); }
    else if (kind === 'clapHands') for (const d of [0, 0.62]) { this.burst(t + d, 1500, 1.1, 'bandpass', 0.42, 0.07); this.burst(t + d, 700, 0.8, 'bandpass', 0.2, 0.1); this.burst(t + d + 0.21, 1200, 1.2, 'bandpass', 0.035, 0.2); }
    else if (kind === 'suzu') { for (let i = 0; i < 9; i++) { const d = i * 0.085 + Math.random() * 0.03, v = 0.09 * (1 - i / 11); this.tone(t + d, 1480 + Math.random() * 190, v, 0.32); this.tone(t + d, 2360 + Math.random() * 260, v * 0.6, 0.22); this.burst(t + d, 3400, 3, 'bandpass', v * 0.8, 0.04); } this.echo(t, 370, 0.1); this.onBell?.(0.6); }
    else if (kind === 'bow') { this.tone(t, 1175, 0.028, 1.5); this.tone(t + 0.02, 2350, 0.01, 0.9); this.burst(t, 700, 0.6, 'bandpass', 0.05, 0.35); }
    else if (kind === 'ladle') { for (let i = 0; i < 12; i++) this.burst(t + i * 0.09, 1500 + (i % 4) * 420, 1.3, 'bandpass', 0.085, 0.13); for (let i = 0; i < 5; i++) this.tone(t + 0.5 + i * 0.13, 1100 + Math.random() * 700, 0.02, 0.08); this.burst(t + 1.3, 500, 1.4, 'lowpass', 0.14, 0.12); }
    else if (kind === 'light') { this.burst(t, 2600, 0.9, 'bandpass', 0.09, 0.14); this.burst(t + 0.06, 520, 0.6, 'lowpass', 0.16, 0.5); }
    else for (let i = 0; i < 16; i++) this.burst(t + i * 0.055 + Math.random() * 0.03, 700 + Math.random() * 700, 0.9, 'bandpass', 0.08 * (1 - i / 20), 0.05, -0.5 + i / 16);
  }

  /** the journey: a clue read, a drum turned, season bell `n` struck, a false note, a piece put back, a machine solved or still sealed */
  cue(kind: 'read' | 'turn' | 'ring' | 'wrong' | 'place' | 'solved' | 'sealed', n = 0): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; this.cap(kind);
    const t = ctx.currentTime + 0.01, bell = (at: number, f: number, v: number, d: number): void => { this.tone(at, f, v, d); this.tone(at, f * 2.76, v * 0.4, d * 0.6); this.tone(at, f * 5.4, v * 0.16, d * 0.35); };
    if (kind === 'read') { bell(t, 784, 0.07, 1.6); bell(t + 0.14, 1175, 0.05, 1.8); }
    else if (kind === 'turn') { this.burst(t, 1500, 5, 'bandpass', 0.22, 0.05); this.burst(t + 0.09, 700, 3, 'bandpass', 0.2, 0.07); this.tone(t + 0.09, 190, 0.06, 0.1); }
    else if (kind === 'ring') { bell(t, [523, 587, 698, 880][n % 4], 0.12, 2.6); this.onBell?.(0.5); }
    else if (kind === 'wrong') { this.tone(t, 233, 0.09, 0.7); this.tone(t, 247, 0.09, 0.7); }
    else if (kind === 'place') { this.burst(t, 420, 1.5, 'lowpass', 0.25, 0.12); bell(t + 0.05, 660, 0.06, 1.4); }
    else if (kind === 'sealed') { this.burst(t, 260, 1, 'lowpass', 0.22, 0.14); this.burst(t + 0.16, 240, 1, 'lowpass', 0.16, 0.14); }
    else [523, 659, 784, 1047].forEach((f, i) => bell(t + i * 0.13, f, 0.08, 2.8));
  }

  /** the house: a switch, a door, a drawer, pouring, a flush, running water, sitting down, a kettle, cloth, a cupboard */
  home(kind: 'click' | 'door' | 'drawer' | 'pour' | 'flush' | 'water' | 'sit' | 'kettle' | 'cloth' | 'cupboard' | 'slide' | 'wind' | 'squash' | 'pop' | 'groan' | 'knock'): void {
    this.cap(kind); const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + 0.01;
    if (kind === 'click') { this.burst(t, 2400, 4, 'bandpass', 0.2, 0.02); this.burst(t + 0.05, 1400, 4, 'bandpass', 0.14, 0.03); }
    else if (kind === 'door') { this.burst(t, 260, 1.2, 'lowpass', 0.3, 0.18); this.burst(t + 0.2, 900, 2, 'bandpass', 0.12, 0.05); this.tone(t, 110, 0.08, 0.2); }
    else if (kind === 'drawer') { this.burst(t, 700, 0.9, 'bandpass', 0.2, 0.3); this.burst(t + 0.28, 300, 1.5, 'lowpass', 0.2, 0.08); }
    else if (kind === 'cupboard') { this.burst(t, 520, 2, 'bandpass', 0.18, 0.06); this.burst(t + 0.12, 380, 1.5, 'lowpass', 0.18, 0.1); this.tone(t + 0.12, 150, 0.06, 0.12); }
    else if (kind === 'pour') { for (let i = 0; i < 9; i++) this.burst(t + i * 0.1, 1800 + (i % 3) * 400, 1.2, 'bandpass', 0.07, 0.12); this.tone(t + 1.0, 880, 0.04, 0.5); }
    else if (kind === 'flush') { for (let i = 0; i < 12; i++) this.burst(t + i * 0.12, 600 + i * 90, 0.7, 'bandpass', 0.13, 0.2); this.burst(t + 1.5, 300, 1, 'lowpass', 0.2, 0.3); }
    else if (kind === 'water') { for (let i = 0; i < 14; i++) this.burst(t + i * 0.1, 3200 + (i % 4) * 600, 0.8, 'highpass', 0.05, 0.14); }
    else if (kind === 'slide') { for (let i = 0; i < 7; i++) this.burst(t + i * 0.06, 400 + i * 60, 0.7, 'bandpass', 0.1, 0.1); this.burst(t + 0.45, 220, 1.5, 'lowpass', 0.22, 0.08); }
    else if (kind === 'squash') { this.tone(t, 70, 0.22, 0.18); this.burst(t, 240, 0.8, 'lowpass', 0.3, 0.12); for (let i = 0; i < 7; i++) this.tone(t + 0.03 + i * 0.035, 1250 * 0.83 ** i, 0.07, 0.05); }      // the developer's giant: a thud and a falling squeak
    else if (kind === 'pop') { for (let i = 0; i < 6; i++) this.tone(t + i * 0.03, 260 * 1.24 ** i, 0.08, 0.05); this.burst(t + 0.18, 1500, 2, 'bandpass', 0.2, 0.04); }      // and back into shape
    else if (kind === 'knock') { this.tone(t, 150, 0.2, 0.09); this.tone(t + 0.01, 420, 0.1, 0.06); this.burst(t, 700, 2, 'bandpass', 0.24, 0.05); for (let i = 0; i < 4; i++) this.tone(t + 0.08 + i * 0.04, 380 * 1.22 ** i, 0.045, 0.05); }      // somebody flown into: a hollow bonk
    else if (kind === 'groan') { const f = 82 + Math.random() * 40; for (let i = 0; i < 9; i++) { const g = f * (1 + 0.16 * Math.sin(i * 0.42)); this.tone(t + i * 0.11, g, 0.07, 0.16); this.tone(t + i * 0.11, g * 2.02, 0.035, 0.14); this.burst(t + i * 0.11, g * 5, 5, 'bandpass', 0.05, 0.14); } }      // a zombie, somewhere
    else if (kind === 'wind') { for (let i = 0; i < 6; i++) this.burst(t + i * 0.4, 700 + (i % 3) * 300, 0.6, 'bandpass', 0.06, 0.9); }
    else if (kind === 'sit') { this.burst(t, 200, 1, 'lowpass', 0.3, 0.14); this.burst(t + 0.08, 140, 1, 'lowpass', 0.2, 0.2); }
    else if (kind === 'kettle') { for (let i = 0; i < 16; i++) this.burst(t + i * 0.1, 5200 + i * 80, 3, 'bandpass', 0.03 + i * 0.004, 0.12); this.tone(t + 1.2, 1320, 0.05, 0.6); }
    else { this.burst(t, 1100, 0.6, 'bandpass', 0.1, 0.25); this.burst(t + 0.15, 800, 0.6, 'bandpass', 0.08, 0.3); }
  }

  /** a telegraph sounder: a dry click and a tone, short or long */
  tap(long: boolean): void { this.cap('tap', 4); const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + 0.005; this.burst(t, 2600, 3, 'bandpass', 0.2, 0.03); this.tone(t, 640, 0.07, long ? 0.5 : 0.16); this.tone(t, 1280, 0.02, long ? 0.4 : 0.1); }

  /** one heartbeat, heard from inside */
  heart(v: number): void { this.cap('heart', 12); const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + 0.01; this.tone(t, 52, 0.34 * v, 0.2); this.tone(t + 0.26, 46, 0.24 * v, 0.24); }

  private lastVoice = 0;
  /** the fire guardian's voice: one soft breathy note per syllable, higher or lower with its mood; no words */
  voice(mood: Mood): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || ctx.currentTime - this.lastVoice < 0.1) return;
    const t = (this.lastVoice = ctx.currentTime), f = VOICE[mood] * [1, 1.125, 1.25, 1.5][Math.floor(Math.random() * 4)];
    const at = this.spots.guardian; this.tone(t, f, 0.034, 0.16, at); this.tone(t, f * 2, 0.0085, 0.1, at); this.burst(t, f * 3, 1.2, 'bandpass', 0.02, 0.12, 0, at);
  }
  /** it flares up: comes to speak, or appears */
  flare(): void { const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; this.cap('flare'); const at = this.spots.guardian; this.burst(ctx.currentTime, 620, 0.7, 'lowpass', 0.17, 0.5, 0, at); this.burst(ctx.currentTime + 0.05, 2400, 0.9, 'bandpass', 0.036, 0.35, 0, at); }

  /** loudness of everything that is heard now (root mean square and peak), for the automated checks */
  meter(): { rms: number; peak: number } {
    if (!this.ctx) return { rms: 0, peak: 0 }; if (!this.probe) { this.probe = this.ctx.createAnalyser(); this.probe.fftSize = 8192; this.master.connect(this.probe); }
    const a = new Float32Array(8192); this.probe.getFloatTimeDomainData(a); let s = 0, p = 0; for (const x of a) { s += x * x; p = Math.max(p, Math.abs(x)); } return { rms: Math.sqrt(s / a.length), peak: p };
  }
  private probe: AnalyserNode | null = null;
  dispose(): void {
    this.music.stop();
    for (const s of this.sources) { try { s.stop(); } catch { /* already stopped */ } s.disconnect(); }
    for (const n of this.nodes) n.disconnect();
    this.sources = []; this.nodes = [];
    void this.ctx?.close(); this.ctx = null;
  }
}
