/**
 * Procedural audio (Web Audio API, no sound files): wind through the cedar canopy, flowing pond water, rain and drips,
 * distant wooden hyoshigi clappers, surface-aware footsteps (stone / packed earth / gravel) and a resonant bell with a
 * wind shimmer for era travel. Browsers block audio until a user gesture, so the context is only created by `start()`
 * (called from the first click / key press); `M` mutes everything with a short fade. Every one-shot source is disconnected
 * when it ends, so nothing accumulates; `dispose()` tears the whole graph down.
 */
import type { Mood } from '../packs/schema';

export type Surface = 'stone' | 'earth' | 'gravel';

export interface AudioState {
  /** 0..~1.5 wind strength */ wind: number;
  /** metres to the koi pond */ pondDist: number;
  /** 0..1 */ rain: number; wet: number;
  /** 0..1 how enclosed the listener is (inside a hall) */ indoors: number;
  /** 0..1 fraction of the climb (the forest gets windier higher up) */ altitude: number;
  /** 0..1 night / twilight darkness */ night: number;
  /** the era: 0 modern, 1 Edo, 2 Meiji, 3 2126 (its own ambience, crossfaded) */ era: number;
}

/** middle note of the guardian's voice, Hz */
const VOICE: Record<Mood, number> = { calm: 392, happy: 523, worried: 440, sad: 262, angry: 220 };

const CAP: Record<string, [string, string]> = {
  bell: ['[a deep bell rings]', '[深い鐘が鳴る]'], read: ['[paper rustles]', '[紙の音]'], turn: ['[a wheel turns]', '[歯車が回る]'], ring: ['[a bell chimes]', '[鈴が鳴る]'], wrong: ['[a dull knock]', '[にぶい音]'],
  place: ['[something clicks into place]', '[かちりとはまる]'], solved: ['[a bright chime]', '[澄んだ音]'], sealed: ['[a heavy thud]', '[重い音]'], flare: ['[the flame flares]', '[炎がゆらめく]'], clap: ['[distant wooden clappers]', '[遠くの拍子木]'], knock: ['[knocking]', '[ノックの音]'],
};
export class AudioEngine {
  /** called with a short bilingual description of each sound cue (the captions setting shows it) */
  onCaption: ((en: string, ja: string) => void) | null = null;
  private cap(k: string): void { const c = CAP[k]; if (c) this.onCaption?.(c[0], c[1]); }
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private amb!: GainNode; private fx!: GainNode; private insectGain!: GainNode; private cricketGain!: GainNode; private humGain!: GainNode; private townGain!: GainNode;
  private ambLevel = 1; private fxLevel = 1;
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
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.volume; this.master.connect(ctx.destination); this.nodes.push(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = this.ambLevel; this.amb.connect(this.master); this.fx = ctx.createGain(); this.fx.gain.value = this.fxLevel; this.fx.connect(this.master); this.nodes.push(this.amb, this.fx);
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
    loop().connect(wb); wb.connect(wh); wh.connect(this.waterGain); this.waterGain.connect(this.amb); lfo(0.4, 0.02, this.waterGain.gain); lfo(1.9, 300, wb.frequency); this.nodes.push(wb, wh);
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
  }
  /** the sliders: ambience (wind, water, rain, insects) and effects (steps, bells, voice) */
  setAmbience(v: number): void { this.ambLevel = Math.max(0, Math.min(1.5, v)); if (this.ctx) this.amb.gain.setTargetAtTime(this.ambLevel, this.ctx.currentTime, 0.06); }
  setEffects(v: number): void { this.fxLevel = Math.max(0, Math.min(1.5, v)); if (this.ctx) this.fx.gain.setTargetAtTime(this.fxLevel, this.ctx.currentTime, 0.06); }

  /** a hidden tab makes no sound and costs nothing: the context sleeps, and wakes when the tab is shown again */
  hidden(h: boolean): void { const c = this.ctx; if (!c) return; if (h && c.state === 'running') void c.suspend(); else if (!h && c.state === 'suspended') void c.resume(); }
  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.06);
  }
  toggleMute(): boolean { this.setMuted(!this.muted); return this.muted; }
  setVolume(v: number): void { this.volume = Math.max(0, Math.min(1, v)); if (this.ctx && !this.muted) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.06); }

  private now = 0;
  private setParam = (p: AudioParam, v: number): void => { p.setTargetAtTime(v, this.now, 0.4); };

  /** per-frame: blend the ambient layers and schedule the random one-shots */
  update(dt: number, s: AudioState): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
    this.t += dt;
    const now = ctx.currentTime;
    const set = this.setParam; this.now = now;
    const open = 1 - 0.7 * s.indoors;
    set(this.windGain.gain, (0.035 + 0.07 * s.wind + 0.03 * s.altitude) * open * (1 - 0.4 * s.rain));
    set(this.windBand.frequency, 380 + 260 * s.wind);
    set(this.rumbleGain.gain, (0.05 + 0.05 * s.wind) * open);
    const near = Math.max(0, 1 - s.pondDist / 30);
    set(this.waterGain.gain, near * near * 0.22 * (1 - 0.5 * s.indoors));
    set(this.rainGain.gain, s.rain * 0.16 * (1 - 0.55 * s.indoors)); set(this.rainLow.gain, s.rain * 0.12 * (1 - 0.4 * s.indoors));
    const day = 1 - s.night, dry = 1 - s.rain, edoMeiji = s.era === 1 ? 1 : s.era === 2 ? 0.7 : s.era === 0 ? 0.35 : 0;
    set(this.insectGain.gain, 0.05 * day * dry * edoMeiji * open); set(this.cricketGain.gain, 0.03 * s.night * dry * (s.era === 3 ? 0 : 1) * open);
    set(this.humGain.gain, s.era === 3 ? 0.05 : 0); set(this.townGain.gain, s.era === 0 ? 0.05 * open : s.era === 2 ? 0.02 * open : 0);
    // distant hyoshigi: two dry wooden claps, now and then, not in heavy rain or deep night
    this.nextClap -= dt;
    if (this.nextClap < 0) { this.nextClap = 28 + Math.random() * 35; if (s.rain < 0.5 && s.night < 0.8) { this.cap('clap'); this.clap(0); this.clap(0.55 + Math.random() * 0.2); if (Math.random() < 0.5) this.clap(1.2); } }
    // drips when the world is wet
    if (s.wet > 0.3) { this.nextDrip -= dt; if (this.nextDrip < 0) { this.nextDrip = (0.25 + Math.random() * 1.4) / (0.4 + s.wet); this.drip(); } }
  }

  /** call once per frame with the distance walked; plays a step each stride while grounded */
  walk(dist: number, grounded: boolean, speed: number, surface: Surface, wet: number): void {
    if (!this.ctx || !grounded) { this.stride = 0; return; }
    this.stride += dist;
    const len = speed > 4.5 ? 1.9 : speed < 1.6 ? 1.0 : 1.5;
    if (this.stride >= len) { this.stride = 0; this.step(surface, wet, speed); }
  }

  private env(g: GainNode, t0: number, peak: number, decay: number): void { g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay); }
  private burst(t0: number, freq: number, q: number, type: BiquadFilterType, peak: number, decay: number, pan = 0): void {
    const ctx = this.ctx!, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; p.pan.value = pan;
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.fx); this.env(g, t0, peak, decay);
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
    else { for (let i = 0; i < 7; i++) this.burst(t + i * (0.014 + Math.random() * 0.022), 3200 + Math.random() * 1600, 1.4, 'bandpass', 0.09 * v, 0.03, pan); this.burst(t, 900, 0.7, 'lowpass', 0.1 * v, 0.1, pan); }
    if (wet > 0.5) this.burst(t + 0.01, 2600, 0.8, 'bandpass', 0.05 * wet, 0.06, pan);   // splash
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
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 5; f.frequency.setValueAtTime(forward ? 3500 : 7500, t); f.frequency.exponentialRampToValueAtTime(forward ? 7500 : 3500, t + 4.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.8);
    s.connect(f); f.connect(g); g.connect(this.fx); s.start(t, Math.random()); s.stop(t + 5); s.onended = () => { s.disconnect(); f.disconnect(); g.disconnect(); };
  }

  /** the journey: a clue read, a drum turned, season bell `n` struck, a false note, a piece put back, a machine solved or still sealed */
  cue(kind: 'read' | 'turn' | 'ring' | 'wrong' | 'place' | 'solved' | 'sealed', n = 0): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; this.cap(kind);
    const t = ctx.currentTime + 0.01, bell = (at: number, f: number, v: number, d: number): void => { this.tone(at, f, v, d); this.tone(at, f * 2.76, v * 0.4, d * 0.6); this.tone(at, f * 5.4, v * 0.16, d * 0.35); };
    if (kind === 'read') { bell(t, 784, 0.07, 1.6); bell(t + 0.14, 1175, 0.05, 1.8); }
    else if (kind === 'turn') { this.burst(t, 1500, 5, 'bandpass', 0.22, 0.05); this.burst(t + 0.09, 700, 3, 'bandpass', 0.2, 0.07); this.tone(t + 0.09, 190, 0.06, 0.1); }
    else if (kind === 'ring') bell(t, [523, 587, 698, 880][n % 4], 0.12, 2.6);
    else if (kind === 'wrong') { this.tone(t, 233, 0.09, 0.7); this.tone(t, 247, 0.09, 0.7); }
    else if (kind === 'place') { this.burst(t, 420, 1.5, 'lowpass', 0.25, 0.12); bell(t + 0.05, 660, 0.06, 1.4); }
    else if (kind === 'sealed') { this.burst(t, 260, 1, 'lowpass', 0.22, 0.14); this.burst(t + 0.16, 240, 1, 'lowpass', 0.16, 0.14); }
    else [523, 659, 784, 1047].forEach((f, i) => bell(t + i * 0.13, f, 0.08, 2.8));
  }

  /** the house: a switch, a door, a drawer, pouring, a flush, running water, sitting down, a kettle, cloth, a cupboard */
  home(kind: 'click' | 'door' | 'drawer' | 'pour' | 'flush' | 'water' | 'sit' | 'kettle' | 'cloth' | 'cupboard' | 'slide' | 'wind' | 'squash' | 'pop' | 'groan' | 'knock'): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + 0.01;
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
  tap(long: boolean): void { const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + 0.005; this.burst(t, 2600, 3, 'bandpass', 0.2, 0.03); this.tone(t, 640, 0.07, long ? 0.5 : 0.16); this.tone(t, 1280, 0.02, long ? 0.4 : 0.1); }

  /** one heartbeat, heard from inside */
  heart(v: number): void { const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + 0.01; this.tone(t, 52, 0.34 * v, 0.2); this.tone(t + 0.26, 46, 0.24 * v, 0.24); }

  private lastVoice = 0;
  /** the fire guardian's voice: one soft breathy note per syllable, higher or lower with its mood; no words */
  voice(mood: Mood): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || ctx.currentTime - this.lastVoice < 0.1) return;
    const t = (this.lastVoice = ctx.currentTime), f = VOICE[mood] * [1, 1.125, 1.25, 1.5][Math.floor(Math.random() * 4)];
    this.tone(t, f, 0.028, 0.16); this.tone(t, f * 2, 0.007, 0.1); this.burst(t, f * 3, 1.2, 'bandpass', 0.016, 0.12);
  }
  /** it flares up: comes to speak, or appears */
  flare(): void { const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; this.cap('flare'); this.burst(ctx.currentTime, 620, 0.7, 'lowpass', 0.14, 0.5); this.burst(ctx.currentTime + 0.05, 2400, 0.9, 'bandpass', 0.03, 0.35); }

  dispose(): void {
    for (const s of this.sources) { try { s.stop(); } catch { /* already stopped */ } s.disconnect(); }
    for (const n of this.nodes) n.disconnect();
    this.sources = []; this.nodes = [];
    void this.ctx?.close(); this.ctx = null;
  }
}
