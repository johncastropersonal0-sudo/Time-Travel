import type { Say } from '../packs/schema';

/**
 * The journal (key J): every line the guardian (and the mother) has spoken, kept in order in this browser only, so the story can be read again.
 * No new story text: it only collects what the pack already says.
 */
const KEY = 'fushimi.journal', MAX = 300;
interface Entry { en: string; ja: string; who: 'g' | 'm' }
export class Journal {
  private list: Entry[] = []; private root: HTMLDivElement; private body: HTMLDivElement;
  constructor(private bilingual: () => boolean) {
    try { this.list = (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Entry[]).filter((e) => typeof e.en === 'string' && typeof e.ja === 'string').slice(-MAX); } catch { /* storage may be unavailable */ }
    const st = document.createElement('style');
    st.textContent = '#journal{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(5,6,8,.6);font-family:ui-monospace,Menlo,monospace}#journal.open{display:flex}#journal .card{width:min(560px,92vw);max-height:84vh;overflow:auto;background:rgba(14,15,18,.95);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:18px 22px;color:#eee}#journal h2{margin:0 0 10px;font-size:16px}#journal p{margin:0 0 12px;font-size:13px;line-height:1.55}#journal p.m{color:#ffd9a6}#journal small{display:block;opacity:.7}#journal .empty{opacity:.6}';
    document.head.append(st);
    this.root = document.createElement('div'); this.root.id = 'journal'; this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-modal', 'true'); this.root.setAttribute('aria-label', 'Journal');
    this.root.innerHTML = '<div class="card"><h2>Journal · 日記 <small>J or Esc to close</small></h2><div id="jbody"></div></div>'; this.body = this.root.querySelector('#jbody') as HTMLDivElement;
    this.root.addEventListener('mousedown', (e) => { if (e.target === this.root) this.close(); });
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
  private toggle(): void { if (this.open) this.close(); else { document.exitPointerLock?.(); this.draw(); this.root.classList.add('open'); } }
  private close(): void { this.root.classList.remove('open'); }
  private draw(): void {
    this.body.textContent = ''; if (!this.list.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'Nothing yet. The guardian will speak when you meet it. · まだ何もない。'; this.body.append(p); return; }
    for (const e of this.list) { const p = document.createElement('p'); if (e.who === 'm') p.className = 'm'; p.textContent = e.en; if (this.bilingual()) { const s = document.createElement('small'); s.textContent = e.ja; p.append(s); } this.body.append(p); }
  }
}
