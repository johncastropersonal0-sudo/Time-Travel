import { trapTab } from './focus';
import { nameLength, type NamePack } from '../packs/schema';
import { PlayerName } from '../story/PlayerName';

/**
 * The box that asks for the player's name (opening). A page element: nothing is drawn per frame. It lets go of the mouse so the field can be clicked,
 * keeps every key to itself while open (the game, the opening and the ending never see them), and takes the mouse back when it closes.
 * The name goes in only through `textContent` / `.value`, never as HTML.
 */
const CSS = `
#namebox{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(5,6,12,.62);backdrop-filter:blur(3px);font-family:ui-serif,Georgia,'Hiragino Mincho ProN','Yu Mincho',serif;color:#f3e7cf}
#namebox.on{display:flex}
#namebox .card{width:min(440px,90vw);padding:26px 28px 22px;border-radius:14px;background:linear-gradient(#1b1714,#12100f);border:1px solid rgba(255,214,150,.4);box-shadow:0 20px 60px rgba(0,0,0,.6),0 0 60px rgba(255,170,70,.12);text-align:center}
#namebox h2{margin:0;font:600 26px/1.2 ui-serif,Georgia,serif;letter-spacing:.06em}#namebox h2 span{display:block;font-size:15px;opacity:.75;letter-spacing:.25em;margin-top:4px}
#namebox input{box-sizing:border-box;width:100%;margin:18px 0 6px;padding:12px 14px;font:600 22px/1.2 ui-serif,'Hiragino Mincho ProN','Yu Mincho',serif;text-align:center;color:#f6e9cf;background:rgba(255,255,255,.06);border:1px solid rgba(255,214,150,.5);border-radius:8px;outline:none}
#namebox input:focus{border-color:#f0b36a;box-shadow:0 0 0 3px rgba(240,179,106,.25)}
#namebox .err{min-height:20px;margin:0 0 8px;font-size:13px;color:#ffb4a2}
#namebox .btns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
#namebox button{font:600 15px/1.2 ui-serif,Georgia,serif;color:#f6e9cf;background:rgba(255,200,120,.12);border:1px solid rgba(255,214,150,.55);border-radius:999px;padding:10px 20px;cursor:pointer}
#namebox button.ok{background:#d94423;border-color:rgba(255,214,150,.4);color:#fff}
#namebox button:hover,#namebox button:focus-visible{box-shadow:0 0 20px rgba(255,190,100,.4);outline:none}
#namebox button span{display:block;font-weight:400;font-size:.82em;opacity:.8}
#namebox .priv{margin:14px 0 0;font-size:12px;line-height:1.5;opacity:.65}
`;

export class NameBox {
  private root = document.createElement('div'); private input = document.createElement('input'); private err = document.createElement('p');
  private done: ((name: string) => void) | null = null;
  /** the box is on the screen */
  get open(): boolean { return this.done !== null; }

  constructor(private pack: NamePack, private onClose: () => void) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    const bi = (tag: 'h2' | 'span', t: { en: string; ja: string }, to: HTMLElement): HTMLElement => { const e = document.createElement(tag); e.append(t.en); const j = document.createElement('span'); j.textContent = t.ja; if (tag === 'h2') e.append(j); else e.append(document.createElement('br'), j); to.append(e); return e; };
    const card = document.createElement('div'); card.className = 'card'; this.root.id = 'namebox'; this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-modal', 'true'); this.root.setAttribute('aria-label', `${pack.box.title.en} · ${pack.box.title.ja}`);
    bi('h2', pack.box.title, card);
    this.input.type = 'text'; this.input.autocomplete = 'off'; this.input.spellcheck = false; this.input.maxLength = 64; this.input.placeholder = `${pack.box.placeholder.en} · ${pack.box.placeholder.ja}`; this.input.setAttribute('aria-label', `${pack.box.title.en} · ${pack.box.title.ja}`);
    this.err.className = 'err'; this.err.setAttribute('role', 'alert');
    const btns = document.createElement('div'); btns.className = 'btns';
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'ok'; ok.append(pack.box.ok.en); { const s = document.createElement('span'); s.textContent = pack.box.ok.ja; ok.append(s); }
    const no = document.createElement('button'); no.type = 'button'; no.append(pack.box.skip.en); { const s = document.createElement('span'); s.textContent = pack.box.skip.ja; no.append(s); }
    btns.append(ok, no);
    const priv = document.createElement('p'); priv.className = 'priv'; priv.append(pack.box.privacy.en, document.createElement('br'), pack.box.privacy.ja);
    card.append(this.input, this.err, btns, priv); this.root.append(card); document.body.append(this.root);
    ok.addEventListener('click', () => this.submit()); no.addEventListener('click', () => this.finish(''));
    // every key stays in the box: the game's own handlers (move, hint, weather, mute ...) are on the window and never hear it
    for (const t of ['keydown', 'keyup', 'keypress'] as const) this.root.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'keydown') trapTab(this.root, e as KeyboardEvent); if (t === 'keydown' && (e as KeyboardEvent).code === 'Enter' && document.activeElement === this.input && !(e as KeyboardEvent).isComposing) { e.preventDefault(); this.submit(); } });
    this.input.addEventListener('input', () => { this.err.textContent = nameLength(this.input.value.trim()) > this.pack.maxLength ? this.pack.errors.long.en + ' ' + this.pack.errors.long.ja : ''; });
  }

  /** opens the box; `done` gets the cleaned name, or '' for "I do not remember" */
  ask(done: (name: string) => void): void {
    if (this.open) return;
    this.done = done; this.input.value = ''; this.err.textContent = ''; this.root.classList.add('on');
    if (document.pointerLockElement) document.exitPointerLock();
    setTimeout(() => this.input.focus({ preventScroll: true }), 30);
  }
  private submit(): void {
    const raw = this.input.value.trim();
    if (!raw) { this.err.textContent = `${this.pack.errors.empty.en} ${this.pack.errors.empty.ja}`; this.input.focus(); return; }
    if (nameLength(raw) > this.pack.maxLength) { this.err.textContent = `${this.pack.errors.long.en} ${this.pack.errors.long.ja}`; this.input.focus(); return; }
    const kept = PlayerName.set(raw);
    if (!kept) { this.err.textContent = `${this.pack.errors.empty.en} ${this.pack.errors.empty.ja}`; return; }
    this.finish(kept);
  }
  private finish(name: string): void {
    const d = this.done; if (!d) return;
    if (!name) PlayerName.clear();
    this.done = null; this.root.classList.remove('on'); this.input.blur(); this.onClose(); d(name);
  }
  dispose(): void { this.root.remove(); }
}
