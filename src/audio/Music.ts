import type { Mood } from '../packs/schema';

/**
 * Very quiet music that nobody has written down: single plucked notes (a koto-like string) and a soft pad, chosen note by note from a scale of the
 * era. It follows the mood of the guardian and the hour: happy plays higher and closer together, sad low and slow, worried leaves notes hanging,
 * night is sparse. It rests often, and steps back while somebody speaks. One timer, a few short-lived nodes, no work per frame while it waits.
 */
const SCALES: readonly (readonly number[])[] = [
  [220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3],            // modern: A minor pentatonic, open and calm
  [220, 233.1, 293.7, 329.6, 349.2, 440, 466.2, 587.3, 659.3],          // Edo: the "in" scale, with its two narrow steps
  [196, 220, 246.9, 293.7, 329.6, 392, 440, 493.9, 587.3],              // Meiji: the bright "yonanuki" major of the school songs
  [207.7, 246.9, 277.2, 329.6, 370, 415.3, 493.9, 554.4, 740],          // 2126: wide and floating
];
interface Feel { gap: number; low: number; high: number; loud: number; hang: number }
const FEEL: Record<Mood, Feel> = {
  calm: { gap: 1.9, low: 0, high: 7, loud: 1, hang: 1 }, happy: { gap: 1.15, low: 2, high: 8, loud: 1.1, hang: 0.8 }, worried: { gap: 2.6, low: 1, high: 6, loud: 0.85, hang: 1.5 },
  sad: { gap: 3.1, low: 0, high: 4, loud: 0.9, hang: 1.8 }, angry: { gap: 1.7, low: 0, high: 3, loud: 1, hang: 0.7 },
};
export class Music {
  /** 0..1, the slider */ level = 0.5;
  private ctx: AudioContext | null = null; private out: GainNode | null = null; private soft: BiquadFilterNode | null = null; private noise: AudioBuffer | null = null;
  private wait = 7; private at = 3; private left = 9; private pad = 3; private era = 0; private mood: Mood = 'calm'; private night = 0;
  start(ctx: AudioContext, dest: AudioNode, noise: AudioBuffer): void {
    this.ctx = ctx; this.noise = noise; this.out = ctx.createGain(); this.out.gain.value = 0; this.soft = ctx.createBiquadFilter(); this.soft.type = 'lowpass'; this.soft.frequency.value = 2600; this.soft.connect(this.out); this.out.connect(dest);
  }
  /** ten times a second: what it follows */
  follow(eras: Float32Array, mood: Mood, night: number, speaking: boolean): void {
    if (!this.ctx || !this.out) return; let e = 0; for (let i = 1; i < 4; i++) if (eras[i] > eras[e]) e = i;
    this.era = e; this.mood = mood; this.night = night; this.out.gain.setTargetAtTime(this.level * (speaking ? 0.3 : 1), this.ctx.currentTime, 0.5);
  }
  update(dt: number): void {
    if (!this.ctx || this.level <= 0.001 || (this.wait -= dt) > 0) return; const F = FEEL[this.mood], sc = SCALES[this.era];
    if (this.left-- <= 0) { this.left = 6 + Math.floor(Math.random() * 9); this.wait = 9 + Math.random() * 10 + this.night * 6; return; }          // a rest between two phrases
    this.at = Math.max(F.low, Math.min(F.high, this.at + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)])); const t = this.ctx.currentTime + 0.03, f = sc[this.at] * (this.mood === 'sad' || this.mood === 'angry' ? 0.5 : 1), v = 0.05 * F.loud * (0.7 + Math.random() * 0.3);
    this.pluck(t, f, v, 2.4 * F.hang); if (Math.random() < 0.2) this.pluck(t + 0.09, f * 2, v * 0.4, 1.6 * F.hang);
    if (this.pad-- <= 0) { this.pad = 4 + Math.floor(Math.random() * 3); this.hum(t, sc[[0, 2, 3][Math.floor(Math.random() * 3)]] / 2, 0.02 * F.loud, this.era === 3 ? 11 : 7); }
    this.wait = F.gap * [0.5, 0.75, 1, 1, 1.5][Math.floor(Math.random() * 5)] * (1 + this.night * 0.5);
  }
  private pluck(t: number, f: number, v: number, d: number): void {
    const c = this.ctx!, g = c.createGain(), a = c.createOscillator(), b = c.createOscillator(), gb = c.createGain(), n = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain(); a.type = 'triangle'; a.frequency.setValueAtTime(f * 1.006, t); a.frequency.exponentialRampToValueAtTime(f, t + 0.08); b.frequency.value = f * 2.003; gb.gain.setValueAtTime(0.4, t); gb.gain.exponentialRampToValueAtTime(0.001, t + d * 0.45);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d); n.buffer = this.noise; nf.type = 'bandpass'; nf.frequency.value = f * 5; nf.Q.value = 2; ng.gain.setValueAtTime(v * 0.6, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    a.connect(g); b.connect(gb); gb.connect(g); g.connect(this.soft!); n.connect(nf); nf.connect(ng); ng.connect(this.soft!); a.start(t); b.start(t); n.start(t, Math.random() * 2); a.stop(t + d + 0.05); b.stop(t + d + 0.05); n.stop(t + 0.08); a.onended = () => { for (const x of [a, b, g, gb, n, nf, ng]) x.disconnect(); };
  }
  private hum(t: number, f: number, v: number, d: number): void {
    const c = this.ctx!, g = c.createGain(), o = [1, 1.5, 2.004].map((r) => { const x = c.createOscillator(); x.frequency.value = f * r; x.connect(g); x.start(t); x.stop(t + d + 0.1); return x; });
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * 0.4); g.gain.linearRampToValueAtTime(0, t + d); g.connect(this.soft!); o[0].onended = () => { for (const x of o) x.disconnect(); g.disconnect(); };
  }
  stop(): void { this.out?.disconnect(); this.soft?.disconnect(); this.ctx = null; this.out = this.soft = null; }
}
