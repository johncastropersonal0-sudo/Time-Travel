import { trapTab } from './focus';
import type { Say } from '../packs/schema';

/**
 * The journal (key J): every line the guardian (and the mother) has spoken, kept in order in this browser only, so the story can be read again.
 * No new story text: it only collects what the pack already says.
 */
const KEY = 'fushimi.journal', MAX = 300;
interface Entry { en: string; ja: string; who: 'g' | 'm' }
export class Journal {
  /** what has been done on the visit (story/Charm.ts) */ visit: (() => { text: { en: string; ja: string }; done: boolean; more: string }[]) | null = null;
  private list: Entry[] = []; private root: HTMLDivElement; private body: HTMLDivElement;
  constructor(private bilingual: () => boolean) {
    try { this.list = (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Entry[]).filter((e) => typeof e.en === 'string' && typeof e.ja === 'string').slice(-MAX); } catch { /* storage may be unavailable */ }
    const st = document.createElement('style');
    st.textContent = '#journal{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(5,6,8,.6);font-family:ui-monospace,Menlo,monospace}#journal.open{display:flex}#journal .card{width:min(560px,92vw);max-height:84vh;overflow:auto;background:rgba(14,15,18,.95);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:18px 22px;color:#eee}#journal h2{margin:0 0 10px;font-size:16px}#journal p{margin:0 0 12px;font-size:13px;line-height:1.55}#journal p.m{color:#ffd9a6}#journal small{display:block;opacity:.7}#journal p b{display:block;font-size:11px;font-weight:600;opacity:.6;letter-spacing:.04em}#journal .empty{opacity:.6}#journal h3{font-size:13.5px;margin:12px 0 6px;color:#ffd9a6}#journal .visit{list-style:none;margin:0 0 14px;padding:0;font-size:13px;line-height:1.75;opacity:.75}#journal .visit .done{opacity:1;color:#cfe8b8}';
    document.head.append(st);
    this.root = document.createElement('div'); this.root.id = 'journal'; this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-modal', 'true'); this.root.setAttribute('aria-label', 'Journal · 日記');
    this.root.innerHTML = '<div class="card"><h2>Journal · 日記 <button type="button" id="j-close">Close (Esc) · 閉じる</button></h2><div id="jbody" tabindex="0" role="document" aria-label="Journal · 日記"></div></div>'; this.body = this.root.querySelector('#jbody') as HTMLDivElement;
    this.root.addEventListener('mousedown', (e) => { if (e.target === this.root) this.close(); }); this.root.querySelector('#j-close')!.addEventListener('click', () => this.close());
    this.root.addEventListener('keydown', (e) => { if (e.code === 'KeyJ' || e.code === 'Escape') return; trapTab(this.root, e); e.stopPropagation(); });   // the arrow keys scroll the page instead of turning the head
    document.body.append(this.root);
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.repeat) return; if (e.code === 'KeyJ') this.toggle(); else if (e.code === 'Escape' && this.open) this.close(); });
  }
  get open(): boolean { return this.root.classList.contains('open'); }
  /** a line was spoken; the player's own lines and repeats are not kept */
  add(l: Say): void {
    if (l.you || !l.en) return; const last = this.list[this.list.length - 1]; if (last && last.en === l.en) return;
    if (this.list.some((e) => e.en === l.en)) return;
    this.list.push({ en: l.en, ja: l.ja, who: l.mom ? 'm' : 'g' }); if (this.list.length > MAX) this.list.shift();
    try { localStorage.setItem(KEY, JSON.stringify(this.list)); } catch { /* storage may be unavailable */ }
  }
  toggle(): void { if (this.open) this.close(); else { document.exitPointerLock?.(); this.back = document.activeElement as HTMLElement | null; this.draw(); this.root.classList.add('open'); this.body.focus({ preventScroll: true }); } }
  private back: HTMLElement | null = null;
  private close(): void { if (!this.open) return; this.root.classList.remove('open'); const b = this.back; this.back = null; if (b && b !== document.body && b.offsetParent) b.focus(); else (document.activeElement as HTMLElement | null)?.blur(); }
  private draw(): void {
    this.body.textContent = '';
    if (this.visit) {
      const h = document.createElement('h3'), ul = document.createElement('ul'), all = this.visit(); h.textContent = `Your visit${this.bilingual() ? ' · 参拝の記録' : ''}  ${all.filter((v) => v.done).length} / ${all.length}`; ul.className = 'visit';
      for (const v of all) { const li = document.createElement('li'); li.className = v.done ? 'done' : ''; li.setAttribute('aria-label', `${v.text.en}: ${v.done ? 'done' : 'not yet'}`); li.textContent = `${v.done ? '✓' : '○'} ${v.text.en}${this.bilingual() ? ' · ' + v.text.ja : ''}${v.more ? '  ' + v.more : ''}`; ul.append(li); }
      this.body.append(h, ul); const g = document.createElement('h3'); g.textContent = this.bilingual() ? 'What was said · 聞いた言葉' : 'What was said'; this.body.append(g);
    }
    if (!this.list.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'Nothing yet. The guardian will speak when you meet it. · まだ何もない。'; this.body.append(p); return; }
    for (const e of this.list) { const p = document.createElement('p'); if (e.who === 'm') p.className = 'm'; const w = document.createElement('b'); w.textContent = e.who === 'm' ? (this.bilingual() ? 'Mom · お母さん' : 'Mom') : this.bilingual() ? 'Fire guardian · 火の守り' : 'Fire guardian'; p.append(w, e.en); if (this.bilingual()) { const s = document.createElement('small'); s.textContent = e.ja; p.append(s); } this.body.append(p); }
  }
}
