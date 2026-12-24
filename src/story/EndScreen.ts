import type { EndingPack, Text } from '../packs/schema';
import { PlayerName } from './PlayerName';
import { ROLL } from '../data/plusText';

/**
 * The last screen: the lit summit stays softly visible behind a sky that slowly turns to deep night with drifting embers; the title, the closing
 * line, the five memories as five lanterns that light one after another, the player's name with its character carved beside it (shown last, and it
 * stays), a quiet credits block and two buttons. Everything is built once as plain page elements; the embers are one small canvas of a few dozen
 * dots moved in place (no allocation per frame). Timings are fixed: `update(dt)` only counts up.
 */
const CSS = `
#endscr{position:fixed;inset:0;z-index:30;display:none;color:#f3e7cf;font-family:ui-serif,Georgia,'Hiragino Mincho ProN','Yu Mincho',serif;--bx:50%;--by:30%}
#endscr.on{display:block}
#endscr .sky{position:absolute;inset:0;background:radial-gradient(ellipse at var(--bx) var(--by),rgba(255,196,110,.22),rgba(12,16,38,0) 22%),linear-gradient(#070b1d,#0d1331 55%,#1a1a30);opacity:0}
#endscr canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 3s}
#endscr .beam{position:absolute;left:var(--bx);top:var(--by);width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:radial-gradient(#fff6d8,#ffd27a 40%,rgba(255,190,90,0) 70%);box-shadow:0 0 40px 18px rgba(255,190,90,.45),0 0 120px 50px rgba(255,170,70,.22);opacity:0;transition:opacity 4s}
#endscr .col{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(8px,1.8vh,18px);padding:2vh 4vw;text-align:center}
#endscr .col>*{opacity:0;transform:translateY(8px);transition:opacity 2.4s,transform 2.4s}
#endscr .col>.in{opacity:1;transform:none}
#endscr h1{margin:0;font:600 clamp(36px,7vw,84px)/1.05 ui-serif,Georgia,serif;letter-spacing:.06em;text-shadow:0 0 30px rgba(255,190,100,.4)}
#endscr .ja{font-size:clamp(16px,2.4vw,28px);letter-spacing:.3em;opacity:.85}
#endscr .close{font:italic 500 clamp(16px,2.2vw,26px)/1.5 ui-serif,Georgia,serif;margin:2px 0 0}#endscr .close span{display:block;font-style:normal;font-size:.82em;opacity:.85}
#endscr .lanterns{display:flex;gap:clamp(10px,2.6vw,36px);align-items:flex-start;justify-content:center;margin:clamp(4px,1.5vh,16px) 0;opacity:1;transform:none}
#endscr .lan{width:clamp(96px,14vw,170px);display:flex;flex-direction:column;align-items:center;gap:8px;opacity:.28;filter:saturate(.3);transition:opacity 2s,filter 2s,transform 2s}
#endscr .lan.lit{opacity:1;filter:none;transform:translateY(-3px)}
#endscr .lamp{width:30px;height:46px;border-radius:10px 10px 14px 14px;background:linear-gradient(#5a1d15,#9c3626 18%,#e8a04c 55%,#9c3626 88%,#5a1d15);box-shadow:0 0 0 2px #2a1610 inset;transition:box-shadow 2s,background 2s;position:relative}
#endscr .lamp::before{content:'';position:absolute;left:11px;top:-14px;width:8px;height:14px;background:#2a1610;border-radius:2px}
#endscr .lan.lit .lamp{box-shadow:0 0 0 2px #2a1610 inset,0 0 26px 10px rgba(255,170,70,.55),0 0 80px 30px rgba(255,150,60,.25)}
#endscr .lan:not(.lit) .lamp{background:linear-gradient(#2c1412,#4c211b 50%,#2c1412)}
#endscr .lan figcaption{font-size:clamp(11px,1.15vw,14.5px);line-height:1.45;opacity:.9}#endscr .lan figcaption span{display:block;opacity:.75;font-size:.92em}
#endscr .name{display:flex;gap:18px;align-items:center;justify-content:center;padding:6px 26px 8px;border-radius:6px;background:linear-gradient(#6e4a2a,#58381e);box-shadow:0 0 0 2px #2c1a0c inset,0 6px 26px rgba(0,0,0,.5)}
#endscr .carved{font:700 clamp(40px,6vw,74px)/1 ui-serif,'Hiragino Mincho ProN','Yu Mincho',serif;color:#3a2210;text-shadow:0 1.5px 0 rgba(255,222,170,.4),0 -1px 1.5px rgba(0,0,0,.75)}
#endscr .roman{font:600 clamp(20px,3vw,36px)/1 ui-serif,Georgia,serif;letter-spacing:.12em;color:#3a2210;text-shadow:0 1px 0 rgba(255,222,170,.4),0 -1px 1px rgba(0,0,0,.7)}
#endscr .credits{font-size:clamp(10.5px,1.1vw,13.5px);line-height:1.7;opacity:.6;letter-spacing:.04em}#endscr .credits.in{opacity:.6}#endscr .credits span{display:block;opacity:.8}
#endscr .btns{display:flex;gap:14px;flex-wrap:wrap;justify-content:center;pointer-events:none}#endscr .btns.in{pointer-events:auto}
#endscr button{font:600 clamp(13px,1.5vw,17px)/1.2 ui-serif,Georgia,serif;color:#f6e9cf;background:rgba(255,200,120,.12);border:1px solid rgba(255,214,150,.55);border-radius:999px;padding:11px 26px;cursor:pointer;letter-spacing:.05em;transition:background .25s,box-shadow .25s}
#endscr button:hover,#endscr button:focus-visible{background:rgba(255,200,120,.28);box-shadow:0 0 24px rgba(255,190,100,.4);outline:none}
#endscr button span{display:block;font-weight:400;font-size:.85em;opacity:.8}
#endscr.mono .ja,#endscr.mono .close span,#endscr.mono figcaption span,#endscr.mono button span,#endscr.mono .credits span{display:none}
@media (max-height:640px){#endscr .lamp{width:22px;height:34px}#endscr .credits{display:none}}
`;
/** seconds after the screen begins: when each part appears */
const AT = { sky: 0, title: 4.5, close: 8, lanterns: 12, step: 1.9, name: 25, credits: 28.5, buttons: 32 };

export class EndScreen {
  private root = document.createElement('div'); private sky = document.createElement('div'); private beam = document.createElement('div'); private canvas = document.createElement('canvas');
  private col = document.createElement('div'); private lanterns: HTMLElement[] = []; private parts: Record<string, HTMLElement> = {};
  private ctx = this.canvas.getContext('2d')!; private t = -1; private seen = new Set<string>(); private cw = 0; private ch = 0;
  private ex: Float32Array; private N: number;
  /** a button was pressed */
  onChoose: ((what: 'walk' | 'again') => void) | null = null; /** the credits roll was asked for, or nobody has pressed anything for a while */ onCredits: (() => void) | null = null;

  private caps: HTMLElement[] = []; private mem: Text[] = []; private bi: (t: Text) => string = () => '';
  constructor(pack: EndingPack) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, to: HTMLElement, html = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; to.append(e); return e; };
    const bi = (t: Text): string => `${esc(t.en)}<span>${esc(t.ja)}</span>`; this.bi = bi; this.mem = pack.memories;
    this.root.id = 'endscr'; this.sky.className = 'sky'; this.beam.className = 'beam'; this.root.append(this.sky, this.canvas, this.beam, this.col); this.col.className = 'col';
    this.parts.title = el('h1', '', this.col, esc(pack.title.en)); this.parts.ja = el('div', 'ja', this.col, esc(pack.title.ja)); this.parts.close = el('p', 'close', this.col, bi(pack.closing));
    const row = el('div', 'lanterns', this.col); for (const m of pack.memories) { const f = el('figure', 'lan', row); f.style.margin = '0'; el('div', 'lamp', f); this.caps.push(el('figcaption', '', f, bi(PlayerName.fill(m)))); this.lanterns.push(f); }
    this.parts.name = el('div', 'name', this.col, '<span class="carved"></span><span class="roman"></span>');
    this.parts.credits = el('div', 'credits', this.col, pack.credits.map(bi).map((s) => `<div>${s}</div>`).join(''));
    const b = el('div', 'btns', this.col); this.parts.btns = b;
    for (const [k, t] of [['walk', pack.walk], ['again', pack.again]] as const) { const x = el('button', '', b, bi(t)); x.type = 'button'; x.addEventListener('click', () => this.onChoose?.(k)); }
    { const x = el('button', '', b, bi(ROLL.open)); x.type = 'button'; x.addEventListener('click', () => { this.seen.add('roll'); this.onCredits?.(); }); }
    document.body.append(this.root);
    this.N = document.documentElement.classList.contains('reduce-motion') ? 18 : 64; this.ex = new Float32Array(this.N * 6);
    for (let i = 0; i < this.N; i++) this.spawn(i, true);
  }
  /** one ember: x, y (0..1), rise speed, sway phase, size, life */
  private spawn(i: number, scatter: boolean): void { const e = this.ex, k = i * 6; e[k] = Math.random(); e[k + 1] = scatter ? Math.random() : 1.05; e[k + 2] = 0.02 + Math.random() * 0.06; e[k + 3] = Math.random() * 6.28; e[k + 4] = 1 + Math.random() * 2.4; e[k + 5] = 0.4 + Math.random() * 0.6; }

  /** begins; (`bx`, `by`) is where the lit summit is on the screen, 0..1 */
  show(bx: number, by: number): void {
    this.refresh();
    this.t = 0; this.seen.clear(); this.root.classList.add('on'); this.root.style.setProperty('--bx', `${(bx * 100).toFixed(1)}%`); this.root.style.setProperty('--by', `${(by * 100).toFixed(1)}%`);
    for (const l of this.lanterns) l.classList.remove('lit'); for (const p of this.col.children) p.classList.remove('in'); this.col.querySelector('.lanterns')?.classList.add('in');
    this.resize(); this.sky.style.opacity = '0'; this.canvas.style.opacity = '0'; this.beam.style.opacity = '0';
  }
  /** the player's own name: on the last lantern and on the plaque (text only, never HTML) */
  private refresh(): void {
    this.caps.forEach((c, i) => { c.innerHTML = this.bi(PlayerName.fill(this.mem[i])); });
    const p = PlayerName.plaque(), [big, small] = this.parts.name.children as unknown as HTMLElement[]; big.textContent = p.name; small.textContent = p.mark;
  }
  hide(): void { this.t = -1; this.root.classList.remove('on'); }
  get shown(): boolean { return this.t >= 0; }
  private resize(): void { const w = Math.max(2, Math.round(innerWidth / 2)), h = Math.max(2, Math.round(innerHeight / 2)); if (w !== this.cw || h !== this.ch) { this.cw = this.canvas.width = w; this.ch = this.canvas.height = h; } }
  private once(key: string, at: number, run: () => void): void { if (this.t >= at && !this.seen.has(key)) { this.seen.add(key); run(); } }

  update(dt: number, bilingual: boolean): void {
    if (this.t < 0) return;
    this.t += dt; this.root.classList.toggle('mono', !bilingual);
    this.sky.style.opacity = String(Math.min(0.94, (this.t / 7) * 0.94));                                         // the sky goes dark slowly; the light of the summit stays
    this.once('fx', 1.5, () => { this.canvas.style.opacity = '1'; this.beam.style.opacity = '1'; });
    this.once('title', AT.title, () => { this.parts.title.classList.add('in'); this.parts.ja.classList.add('in'); }); this.once('close', AT.close, () => this.parts.close.classList.add('in'));
    this.lanterns.forEach((l, i) => this.once(`l${i}`, AT.lanterns + i * AT.step, () => l.classList.add('lit')));
    this.once('name', AT.name, () => this.parts.name.classList.add('in')); this.once('credits', AT.credits, () => this.parts.credits.classList.add('in'));
    this.once('btns', AT.buttons, () => { this.parts.btns.classList.add('in'); (this.parts.btns.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true }); });
    this.once('roll', AT.buttons + 18, () => this.onCredits?.());
    // embers: warm dots drifting up and sideways, fading near the top
    const g = this.ctx, w = this.cw, h = this.ch, e = this.ex; g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.N; i++) {
      const k = i * 6; e[k + 1] -= e[k + 2] * dt; e[k + 3] += dt * 0.9; e[k] += Math.sin(e[k + 3]) * 0.012 * dt;
      if (e[k + 1] < -0.05) this.spawn(i, false);
      const a = Math.min(1, Math.max(0, e[k + 1] * 1.6)) * e[k + 5] * (0.6 + 0.4 * Math.sin(e[k + 3] * 3)), r = e[k + 4];
      g.fillStyle = `rgba(255,${150 + ((e[k + 5] * 90) | 0)},70,${(a * 0.85).toFixed(3)})`; g.beginPath(); g.arc(e[k] * w, e[k + 1] * h, r, 0, 6.2832); g.fill();
    }
  }
  dispose(): void { this.root.remove(); }
}
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
