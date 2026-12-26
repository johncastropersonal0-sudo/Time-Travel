import { download } from './PhotoMode';

const DB = 'fushimi', STORE = 'photos', MAX = 40;
interface Photo { id: number; blob: Blob; era: string }
/** The pictures taken in photo mode, kept as small JPEGs in this browser (IndexedDB, the newest 40): look, save or delete. Nothing is sent anywhere. */
export class Gallery {
  private root = document.createElement('div'); private grid = document.createElement('div'); private big = document.createElement('div'); private urls: string[] = []; open = false; count = 0;
  constructor(private closed: () => void) {
    const st = document.createElement('style'); st.textContent = '#gallery{position:fixed;inset:0;z-index:100;display:none;flex-direction:column;background:rgba(8,7,6,.94);color:#f4ead8;font:14px/1.5 system-ui,sans-serif;padding:18px 22px;box-sizing:border-box;overflow:auto}#gallery.open{display:flex}#gallery header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px}#gallery h2{margin:0;font:600 20px ui-serif,Georgia,serif}#gallery .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}#gallery .g button{padding:0;border:1px solid rgba(244,234,216,.25);border-radius:6px;overflow:hidden;background:none;cursor:pointer}#gallery img{display:block;width:100%}#gallery .big{display:none;flex-direction:column;align-items:center;gap:10px}#gallery .big img{max-width:100%;max-height:74vh;width:auto;border-radius:4px}#gallery .act{font:inherit;padding:6px 14px;margin:0 4px;border-radius:8px;border:1px solid rgba(244,234,216,.4);background:rgba(244,234,216,.1);color:inherit;cursor:pointer}#gallery :focus-visible{outline:2px solid #ffd696;outline-offset:2px}.large-text #gallery{font-size:18px}.hi-contrast #gallery{background:#000}'; document.head.append(st);
    const r = this.root, head = document.createElement('header'), h = document.createElement('h2'), x = document.createElement('button'); r.id = 'gallery'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); h.id = 'gallery-h'; r.setAttribute('aria-labelledby', h.id); h.textContent = 'Gallery · アルバム'; x.className = 'act'; x.textContent = 'Close · 閉じる'; x.addEventListener('click', () => this.close()); head.append(h, x); this.grid.className = 'g'; this.big.className = 'big'; r.append(head, this.big, this.grid); document.body.append(r);
    for (const ev of ['mousedown', 'click', 'keyup'] as const) r.addEventListener(ev, (e) => e.stopPropagation());
    r.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { if (this.big.style.display === 'flex') void this.draw(); else this.close(); } else if (e.key === 'Tab') { const b = [...r.querySelectorAll<HTMLButtonElement>('button')].filter((q) => q.offsetParent), i = b.indexOf(document.activeElement as HTMLButtonElement); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus(); } });
    void this.all().then((a) => { this.count = a.length; });
  }
  private db(): Promise<IDBDatabase> { return new Promise((ok, no) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); }
  private async run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> { try { const d = await this.db(); return await new Promise<T>((ok, no) => { const t = d.transaction(STORE, mode), q = f(t.objectStore(STORE)); t.oncomplete = () => { ok(q.result); d.close(); }; t.onabort = t.onerror = () => { no(t.error); d.close(); }; }); } catch { return null; } }       // private windows may refuse storage: the picture was saved as a file anyway
  private async all(): Promise<Photo[]> { return ((await this.run('readonly', (s) => s.getAll() as IDBRequest<Photo[]>)) ?? []).sort((a, b) => b.id - a.id); }
  async keep(blob: Blob, era: string): Promise<void> { await this.run('readwrite', (s) => s.put({ id: Date.now(), blob, era })); const a = await this.all(); for (const p of a.slice(MAX)) await this.run('readwrite', (s) => s.delete(p.id) as IDBRequest<undefined>); this.count = Math.min(MAX, a.length); }
  show(): void { this.open = true; this.root.classList.add('open'); if (document.pointerLockElement) document.exitPointerLock(); void this.draw(); }
  private close(): void { this.root.classList.remove('open'); this.free(); this.closed(); this.open = false; }
  private free(): void { for (const u of this.urls) URL.revokeObjectURL(u); this.urls = []; }
  private img(p: Photo): HTMLImageElement { const i = document.createElement('img'), u = URL.createObjectURL(p.blob); this.urls.push(u); i.src = u; i.alt = `${p.era}, ${new Date(p.id).toLocaleString()}`; return i; }
  private async draw(): Promise<void> {
    const a = await this.all(); this.free(); this.count = a.length; this.big.style.display = 'none'; this.grid.style.display = 'grid'; this.grid.textContent = ''; if (!a.length) { const p = document.createElement('p'); p.textContent = 'No pictures yet. Press K on the mountain, then Enter. · まだ写真がありません。山で K、つづけて Enter を。'; this.grid.append(p); }
    for (const p of a) { const b = document.createElement('button'); b.append(this.img(p)); b.setAttribute('aria-label', `Open · 開く: ${p.era}`); b.addEventListener('click', () => this.one(p)); this.grid.append(b); } this.root.querySelector<HTMLButtonElement>('button')?.focus();
  }
  private one(p: Photo): void {
    this.grid.style.display = 'none'; this.big.style.display = 'flex'; this.big.textContent = ''; const row = document.createElement('div'), act = (l: string, f: () => void): void => { const b = document.createElement('button'); b.className = 'act'; b.textContent = l; b.addEventListener('click', f); row.append(b); };
    act('Back · 戻る', () => void this.draw()); act('Save · 保存', () => download(p.blob, `fushimi-inari-${p.id}.jpg`)); act('Delete · 削除', () => void this.run('readwrite', (s) => s.delete(p.id) as IDBRequest<undefined>).then(() => this.draw())); this.big.append(this.img(p), row); row.querySelector('button')?.focus();
  }
}
