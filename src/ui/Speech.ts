import type { Mood, Say } from '../packs/schema';
import { keys } from '../core/Keys';

const TINT: Record<Mood, string> = { calm: '70,170,255', happy: '255,200,84', worried: '168,212,255', sad: '78,116,235', angry: '255,92,66' };
const CSS = `
#say{position:fixed;left:50%;bottom:136px;transform:translate(-50%,10px);width:min(560px,86vw);box-sizing:border-box;padding:11px 18px 12px;border-radius:14px;background:rgba(7,13,26,.72);border:1px solid rgba(var(--m),.55);box-shadow:0 0 26px rgba(var(--m),.28);color:#f2f6ff;pointer-events:none;opacity:0;transition:opacity .3s,transform .3s,border-color .6s,box-shadow .6s;z-index:26;--m:70,170,255}
#say.on{opacity:1;transform:translate(-50%,0)}
#say .who{display:flex;justify-content:space-between;font-size:11px;letter-spacing:.05em;color:rgb(var(--m));transition:color .6s;margin-bottom:3px}
#say .key{color:#f2f6ff;opacity:.6}
#say p{margin:0;font:500 16px/1.5 ui-serif,Georgia,serif}#say p+p{font-size:14px;opacity:.82;margin-top:2px}#say .rest{opacity:0}
body.menu #say{opacity:0}
`;
const YOU = '232,222,200', MOM = '255,196,176';
const PACE = 34;                       // letters a second; the finished sentence stays for a moment that grows with its length

/**
 * What the fire guardian says (and the player, in the opening), letter by letter, in a panel at the bottom of the screen. Several lines are said one after the other.
 * The whole sentence is in the page from the start (the part not said yet is transparent), so nothing moves and screen readers get it once.
 */
export class Speech {
  private box = document.createElement('div'); private who = document.createElement('span'); private key = document.createElement('span');
  private parts: { said: Text; rest: Text; full: string }[] = [];
  private queue: Say[] = []; private line: Say | null = null; private typed = 0; private hold = 0; private bi = true; private mouth = 0;
  /** the panel opens: the note at the same place has to go */
  onOpen: (() => void) | null = null;
  /** every line as it is spoken (the journal keeps them) */ onHeard: ((l: Say) => void) | null = null;
  /** a new line begins, one more letter of the guardian that can be heard, and nothing is said any more */
  onLine: ((line: Say) => void) | null = null; onLetter: ((mood: Mood) => void) | null = null; onEnd: ((mood: Mood) => void) | null = null;

  constructor() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.box.id = 'say'; this.box.setAttribute('role', 'status'); this.box.setAttribute('aria-live', 'polite');
    const w = document.createElement('div'); w.className = 'who'; w.append(this.who, this.key); this.box.append(w); this.key.className = 'key';
    for (let i = 0; i < 2; i++) { const p = document.createElement('p'), a = document.createElement('span'), b = document.createElement('span'); b.className = 'rest'; a.append(''); b.append(''); const part = { said: document.createTextNode(''), rest: document.createTextNode(''), full: '' }; a.append(part.said); b.append(part.rest); p.append(a, b); this.box.append(p); this.parts.push(part); }
    document.body.append(this.box);
  }

  get busy(): boolean { return !!this.line; }
  get typing(): boolean { return !!this.line && this.typed < this.line.en.length; }
  /** the sentence on the screen, for the automated checks */
  get text(): string { return this.line?.en ?? ''; }

  /** says these lines instead of whatever was being said */
  say(lines: readonly Say[]): void { this.queue = [...lines]; this.onOpen?.(); this.next(); }
  stop(): void { const l = this.line; this.queue.length = 0; this.line = null; this.box.classList.remove('on'); if (l) this.onEnd?.(l.mood); }
  /** the rest of the sentence at once, or the next sentence; false when there was nothing left to say */
  skip(): boolean {
    if (this.typing) { this.typed = this.line!.en.length; this.draw(); return true; }
    if (this.queue.length) { this.next(); return true; }
    return false;
  }

  /** fills in the player's name where a line has {name} (set by the journey) */
  fill: (<T extends Say>(l: T) => T) | null = null;
  private next(): void {
    const q = this.queue.shift(); if (!q) { this.stop(); return; }
    const l = this.fill ? this.fill(q) : q;
    this.line = l; this.typed = 0; this.hold = 1.5 + l.en.length * 0.035;
    this.box.style.setProperty('--m', l.you ? YOU : l.mom ? MOM : TINT[l.mood]); this.box.classList.add('on'); this.words(); this.onLine?.(l); this.onHeard?.(l);
  }
  private words(): void {
    const you = this.line?.you, mom = this.line?.mom; this.who.textContent = this.bi ? (you ? 'You · わたし' : mom ? 'Mom · お母さん' : 'Fire guardian · 火の守り') : you ? 'You' : mom ? 'Mom' : 'Fire guardian'; this.key.textContent = `${keys.label('hint')} · next${this.bi ? ' 次へ' : ''}`;
    this.parts[0].full = this.line?.en ?? ''; this.parts[1].full = this.bi ? this.line?.ja ?? '' : ''; this.draw();
  }
  private draw(): void {
    const k = this.line ? Math.min(1, this.typed / this.line.en.length) : 0;
    for (const p of this.parts) { const n = Math.round(p.full.length * k); if (p.said.length !== n || p.said.length + p.rest.length !== p.full.length) { p.said.data = p.full.slice(0, n); p.rest.data = p.full.slice(n); } }
  }

  /** `paused`: the instructions panel is open, nobody is reading. Returns how far the mouth is open now, 0..1 */
  update(dt: number, bilingual: boolean, paused: boolean): number {
    if (bilingual !== this.bi) { this.bi = bilingual; this.words(); }
    const l = this.line; if (!l || paused) return 0;
    if (this.typed >= l.en.length) { if ((this.hold -= dt) <= 0) this.next(); return 0; }
    const was = Math.floor(this.typed); this.typed = Math.min(l.en.length, this.typed + dt * PACE); const n = Math.floor(this.typed);
    if (n === was) return this.mouth;
    const c = l.en.charCodeAt(n - 1) | 32, vowel = c === 97 || c === 101 || c === 105 || c === 111 || c === 117, letter = c >= 97 && c <= 122;
    this.mouth = l.you ? 0 : vowel ? 0.85 : letter ? 0.35 : 0.05; if (vowel && !l.you) this.onLetter?.(l.mood);
    this.draw();
    return this.mouth;
  }
}
