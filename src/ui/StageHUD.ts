import type { StagePack, Text } from '../packs/schema';
import { keys } from '../core/Keys';

const CSS = `
#stage{position:fixed;top:76px;right:14px;width:min(290px,42vw);padding:11px 14px 12px;border-radius:10px;background:rgba(12,10,8,.5);color:#f1e6d0;font-size:12px;line-height:1.5;pointer-events:none;opacity:0;transition:opacity .5s;z-index:20}
#stage.on{opacity:1}
#stage .sn{font-size:10.5px;letter-spacing:.08em;opacity:.65}
#stage .st{font:600 16px/1.3 ui-serif,Georgia,serif;margin:1px 0 7px}
#stage .sj{font-weight:400;font-size:12px;opacity:.7;margin-left:6px}
#stage ul{list-style:none;margin:0 0 7px;padding:0}
#stage li{display:flex;gap:7px;opacity:.5}#stage li::before{content:'○'}
#stage li.got{opacity:1}#stage li.got::before{content:'●';color:#f2a65a}
#stage .go{display:flex;gap:9px;align-items:center;border-top:1px solid rgba(255,235,200,.18);padding-top:7px}
#stage .ar{flex:none;width:20px;height:20px;display:grid;place-items:center;color:#8fdcff;font-size:17px;line-height:1;will-change:transform}
#stage .ks{display:flex;gap:14px;margin-top:8px;padding-top:7px;border-top:1px solid rgba(255,235,200,.18);font-size:11.5px}
#stage .ks b{display:inline-block;min-width:16px;margin-right:6px;padding:0 4px;border:1px solid rgba(143,220,255,.7);border-bottom-width:2px;border-radius:4px;font-weight:600;text-align:center;color:#8fdcff}
#stage .di{color:#8fdcff;white-space:nowrap;font-variant-numeric:tabular-nums}
#card{position:fixed;left:50%;top:21%;transform:translate(-50%,8px);width:min(600px,84vw);text-align:center;color:#f7ead0;text-shadow:0 1px 14px rgba(0,0,0,.85),0 0 3px rgba(0,0,0,.6);pointer-events:none;opacity:0;transition:opacity .7s,transform .7s;z-index:24}
#card.on{opacity:1;transform:translate(-50%,0)}
#card h2{margin:0 0 2px;font:600 clamp(22px,3vw,34px)/1.2 ui-serif,Georgia,serif;letter-spacing:.04em}
#card .ct{font:500 16px/1.4 ui-serif,Georgia,serif;opacity:.85;margin-bottom:8px}
#card p{margin:4px 0;font:500 15.5px/1.6 ui-serif,Georgia,serif}#card .cj{opacity:.8;font-size:14px}
body.menu #card,body.menu #prompt{opacity:0!important}
#fade{position:fixed;inset:0;background:#f4ead6;opacity:0;transition:opacity .85s;pointer-events:none;z-index:28}#fade.on{opacity:1}
`;

/** The journey's share of the screen: the stage panel (what has been found, where to go), title cards and the fade at the end of the circle. */
export class StageHUD {
  private box = document.createElement('div'); private cardEl = document.createElement('div'); private fadeEl = document.createElement('div');
  private arrow!: HTMLElement; private dist!: HTMLElement;
  private bi = true; private acc = 0; private cardT = 0; private wait = 0; private lastDist = -2;
  /** the instructions panel is open: title cards wait behind it (it is also how the game starts) */
  hold = true;
  private now: { st: StagePack; n: number; of: number; found: ReadonlySet<string> } | null = null;
  private shown: { title: Text; text: Text } | null = null;

  /** `note` shows a longer text at the bottom of the screen (the same panel as the landmark notes) */
  constructor(private note: (title: Text, sub: string, text: Text) => void) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.box.id = 'stage'; this.cardEl.id = 'card'; this.fadeEl.id = 'fade'; this.box.setAttribute('aria-live', 'polite'); this.cardEl.setAttribute('aria-live', 'polite');
    document.body.append(this.box, this.cardEl, this.fadeEl); keys.listeners.push(() => this.draw());
  }
  private el(tag: string, cls: string, text: string, to: HTMLElement): HTMLElement { const e = document.createElement(tag); e.className = cls; e.textContent = text; to.append(e); return e; }

  stage(st: StagePack, n: number, of: number, found: ReadonlySet<string>): void { this.now = { st, n, of, found }; this.draw(); }
  private draw(): void {
    if (!this.now) return;
    const { st, n, of, found } = this.now, bi = this.bi, b = this.box; b.replaceChildren(); b.classList.add('on');
    this.el('div', 'sn', bi ? `Stage ${n} of ${of} · 第${n}段` : `Stage ${n} of ${of}`, b);
    const t = this.el('div', 'st', st.title.en, b); if (bi) this.el('span', 'sj', st.title.ja, t);
    if (st.clues.length) { const ul = this.el('ul', '', '', b); for (const c of st.clues) this.el('li', found.has(c.id) ? 'got' : '', found.has(c.id) ? c.mark : '…', ul); }
    const next = st.clues.find((c) => !found.has(c.id)), h = next ? next.hint : st.machine.hint, what = next ? null : st.machine.text;
    const go = this.el('div', 'go', '', b); this.arrow = this.el('div', 'ar', '↑', go);
    const w = this.el('div', '', '', go); this.el('div', '', h.en, w); if (bi) this.el('div', 'sj', h.ja, w).style.marginLeft = '0';
    if (what) this.el('div', '', what.en, w).style.marginTop = '4px';
    this.dist = this.el('div', 'di', '', w); this.lastDist = -2;
    const ks = this.el('div', 'ks', '', b), key = (k: string, what: string): void => { const d = this.el('div', '', '', ks); this.el('b', '', k, d); d.append(what); };
    key(keys.label('hint'), bi ? 'hint ヒント' : 'hint'); key(keys.label('language'), bi ? '日本語 off' : '日本語 on');
  }
  /** the machine is running: nothing to look for */
  working(): void { this.box.classList.remove('on'); }

  /** large title and text in the upper part of the screen, for `seconds`, after `wait` (the year of the time travel has to clear first) */
  card(title: Text, text: Text, seconds: number, wait = 0): void {
    this.shown = { title, text }; this.cardT = seconds; this.wait = wait;
    if (wait > 0) this.cardEl.classList.remove('on'); else this.fill();
  }
  private fill(): void {
    if (!this.shown) return;
    const { title, text } = this.shown, c = this.cardEl; c.replaceChildren(); c.classList.add('on');
    this.el('h2', '', title.en, c); if (this.bi) this.el('div', 'ct', title.ja, c);
    this.el('p', '', text.en, c); if (this.bi) this.el('p', 'cj', text.ja, c);
  }
  hideCard(): void { this.cardT = 0; this.cardEl.classList.remove('on'); }
  read(title: Text, text: Text, mark: string): void { this.hideCard(); this.note(title, mark, text); }
  fade(on: boolean): void { this.fadeEl.classList.toggle('on', on); }

  /** `distance` along the path in metres (below 0: nothing to find now), `turn` radians to the right of the view */
  update(dt: number, bilingual: boolean, distance: number, turn: number): void {
    if (bilingual !== this.bi) { this.bi = bilingual; this.draw(); if (this.cardT > 0 && this.wait <= 0) this.fill(); }
    if (this.hold) { /* nobody is reading yet */ }
    else if (this.wait > 0) { if ((this.wait -= dt) <= 0 && this.cardT > 0) this.fill(); }
    else if (this.cardT > 0 && (this.cardT -= dt) <= 0) this.cardEl.classList.remove('on');
    this.acc += dt; if (this.acc < 0.1 || !this.now) return; this.acc = 0;
    if (distance < 0) return;
    this.arrow.style.transform = `rotate(${turn.toFixed(2)}rad)`;
    const d = distance < 9 ? 0 : Math.round(distance / 5) * 5;
    if (d !== this.lastDist) { this.lastDist = d; this.dist.textContent = d ? `${d} m` : this.bi ? 'here · この近く' : 'here'; }
  }
}
