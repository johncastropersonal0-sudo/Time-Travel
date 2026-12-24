import type { Text } from '../packs/schema';

export interface Choice { text: Text; note?: string; off?: boolean; /** opens another list: the mouse stays free */ sub?: true; run: () => void }
/**
 * A dialog with a list of choices (fast travel, chapters, memories): arrow keys, Tab, the numbers 1 to 9, Enter or the mouse; Esc closes it. The mouse is
 * let go while it is open and taken back afterwards.
 */
export class ListBox {
  private root = document.createElement('div'); private h = document.createElement('h2'); private p = document.createElement('p'); private list = document.createElement('div'); open = false;
  constructor(private bilingual: () => boolean, private closed: () => void) {
    const st = document.createElement('style'); st.textContent = '#listbox{position:fixed;inset:0;z-index:61;display:none;align-items:center;justify-content:center;background:rgba(5,6,8,.5);font:15px/1.5 ui-serif,Georgia,serif;color:#f7ead0}#listbox.open{display:flex}#listbox .card{width:min(470px,92vw);max-height:86vh;overflow:auto;background:rgba(24,18,13,.96);border:1px solid rgba(240,200,140,.35);border-radius:12px;padding:16px 20px}#listbox h2{margin:0 0 4px;font-size:19px}#listbox p{margin:0 0 10px;opacity:.8;font-size:13.5px}#listbox button{display:block;width:100%;text-align:left;font:inherit;margin:5px 0;padding:8px 12px;border-radius:8px;border:1px solid rgba(240,200,140,.3);background:rgba(240,200,140,.08);color:inherit;cursor:pointer}#listbox button:hover:enabled{background:rgba(240,200,140,.2)}#listbox button:disabled{opacity:.42;cursor:default}#listbox small{float:right;opacity:.7}#listbox :focus-visible{outline:2px solid #ffd696;outline-offset:1px}.hi-contrast #listbox .card{background:#000;border:2px solid #fff;color:#fff}.large-text #listbox .card{font-size:19px}';
    document.head.append(st); const c = document.createElement('div'); c.className = 'card'; c.append(this.h, this.p, this.list); this.root.id = 'listbox'; this.h.id = 'listbox-h'; this.root.append(c); this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-modal', 'true'); this.root.setAttribute('aria-labelledby', 'listbox-h'); document.body.append(this.root);
    this.root.addEventListener('mousedown', (e) => { e.stopPropagation(); if (e.target === this.root) this.close(); }); for (const ev of ['keyup', 'click'] as const) this.root.addEventListener(ev, (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation(); const b = [...this.list.querySelectorAll<HTMLButtonElement>('button:enabled')], i = b.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') this.close(); else if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); b[(i + 1) % b.length]?.focus(); } else if (e.key === 'ArrowUp' || e.key === 'Tab') { e.preventDefault(); b[(i - 1 + b.length) % b.length]?.focus(); }
      else if (/^[1-9]$/.test(e.key)) { const n = this.list.children[Number(e.key) - 1] as HTMLButtonElement | undefined; if (n && !n.disabled) n.click(); }
    });
  }
  show(title: Text, hint: Text, items: Choice[]): void {
    const two = this.bilingual(), say = (t: Text): string => (two && t.ja ? `${t.en} · ${t.ja}` : t.en); this.h.textContent = say(title); this.p.textContent = say(hint); this.list.textContent = '';
    items.forEach((it, i) => { const b = document.createElement('button'); b.type = 'button'; b.disabled = !!it.off; b.textContent = `${i < 9 ? i + 1 + '  ' : ''}${say(it.text)}`; if (it.note) { const s = document.createElement('small'); s.textContent = it.note; b.append(s); } b.addEventListener('click', () => { if (!it.sub) this.close(); it.run(); }); this.list.append(b); });
    this.open = true; this.root.classList.add('open'); if (document.pointerLockElement) document.exitPointerLock(); setTimeout(() => this.list.querySelector<HTMLButtonElement>('button:enabled')?.focus(), 30);
  }
  close(): void { if (!this.open) return; this.root.classList.remove('open'); (document.activeElement as HTMLElement | null)?.blur(); this.closed(); this.open = false; }
}
