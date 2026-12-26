import type { Text } from '../packs/schema';
import { ROLL } from '../data/plusText';
import { PlayerName } from './PlayerName';

/**
 * The credits roll: the pack's own credits, the chapters, what was done on the way, and at the end the last gate with the player's name carved into its pillar.
 * It scrolls by itself (with reduced motion it stands still and is scrolled by hand); any key or a click ends it.
 */
export class Credits {
  private root = document.createElement('div'); private roll = document.createElement('div'); private t = -1; private done: (() => void) | null = null; private y = 0;
  constructor(private bilingual: () => boolean) {
    const st = document.createElement('style'); st.textContent = `#roll{position:fixed;inset:0;z-index:70;display:none;overflow:hidden;background:linear-gradient(#05070f,#0d1022 60%,#1a130f);color:#f3e7cf;font-family:ui-serif,Georgia,'Hiragino Mincho ProN','Yu Mincho',serif;text-align:center}#roll.on{display:block}#roll .in{position:absolute;left:0;right:0;top:0;will-change:transform;padding:0 6vw}#roll.still{overflow:auto}#roll.still .in{position:static;padding:10vh 6vw}
#roll h2{font:600 clamp(28px,4.6vw,54px)/1.2 inherit;font-family:inherit;margin:0 0 6vh;letter-spacing:.05em}#roll h3{font-size:clamp(13px,1.5vw,18px);letter-spacing:.22em;opacity:.7;font-weight:500;margin:11vh 0 2.4vh}#roll p{margin:0 0 2vh;font-size:clamp(16px,2vw,25px);line-height:1.5}#roll span{display:block;font-size:.78em;opacity:.78}#roll.mono span{display:none}
#roll .gate{position:relative;width:min(560px,80vw);height:min(520px,74vh);margin:16vh auto 12vh}#roll .gate i{position:absolute;background:linear-gradient(90deg,#8e2310,#e0482a 35%,#c93a1e 70%,#7d1c0c);box-shadow:0 10px 40px rgba(0,0,0,.5)}#roll .gate .p{top:13%;bottom:0;width:15%}#roll .gate .p1{left:12%}#roll .gate .p2{right:12%}#roll .gate .k{left:0;right:0;top:0;height:8%;border-radius:4px;background:linear-gradient(#1b1512,#1b1512 34%,#d6442a 35%,#a62d17);transform:perspective(500px) rotateX(-12deg)}#roll .gate .n{left:7%;right:7%;top:21%;height:6%;background:linear-gradient(#e0482a,#9b2915)}#roll .gate .f{bottom:0;height:12%;width:17%;background:linear-gradient(90deg,#0e0b0a,#2c2421 40%,#0e0b0a)}#roll .gate .f1{left:11%}#roll .gate .f2{right:11%}
#roll .gate b{position:absolute;right:12%;width:15%;top:31%;height:54%;display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;text-orientation:mixed;font-weight:700;color:#210804;text-shadow:0 1px 0 rgba(255,180,140,.45),0 -1px 1px rgba(0,0,0,.7);letter-spacing:.08em;white-space:nowrap}
#roll .end{position:fixed;right:18px;bottom:14px;font:13px system-ui,sans-serif;opacity:.6}`;
    document.head.append(st); this.root.id = 'roll'; this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-label', 'Credits · クレジット'); this.root.tabIndex = -1; this.roll.className = 'in'; this.root.append(this.roll); document.body.append(this.root);
    this.root.addEventListener('keydown', (e) => { e.stopPropagation(); if (this.t < 0.8) return; if (/^Arrow|^Page|^Space$|^Home$|^End$/.test(e.code) && this.root.classList.contains('still')) return; e.preventDefault(); this.close(); }); this.root.addEventListener('click', (e) => { e.stopPropagation(); if (this.t > 0.8) this.close(); });
  }
  get on(): boolean { return this.t >= 0; }
  show(credits: readonly Text[], chapters: readonly Text[], visit: readonly Text[], still: boolean, done: () => void): void {
    const r = this.roll; r.textContent = ''; this.done = done; this.root.classList.toggle('mono', !this.bilingual()); this.root.classList.toggle('still', still);
    const add = (tag: string, t: Text): void => { const e = document.createElement(tag), s = document.createElement('span'); e.append(t.en, s); s.textContent = t.ja; r.append(e); };
    add('h2', ROLL.head); for (const c of credits.slice(0, -1)) add('p', c); add('h3', ROLL.chapters); for (const c of chapters) add('p', c); if (visit.length) { add('h3', ROLL.kept); for (const v of visit) add('p', v); } add('h3', ROLL.thanks); add('h3', ROLL.last);
    const g = document.createElement('div'), n = document.createElement('b'), { name, mark } = PlayerName.plaque(); g.className = 'gate'; for (const c of ['p p1', 'p p2', 'n', 'k', 'f f1', 'f f2']) { const i = document.createElement('i'); i.className = c; g.append(i); } n.textContent = mark ? `${mark} ${name}` : name; n.style.fontSize = `${Math.min(58, 330 / Math.max(4, n.textContent.length))}px`; g.append(n); r.append(g); if (credits.length) add('p', credits[credits.length - 1]);
    const k = document.createElement('div'); k.className = 'end'; k.textContent = this.bilingual() ? `${ROLL.skip.en} · ${ROLL.skip.ja}` : ROLL.skip.en; r.append(k); this.root.classList.add('on'); this.t = 0; this.y = still ? 0 : innerHeight; r.style.transform = still ? '' : `translateY(${this.y}px)`; this.root.scrollTop = 0; this.root.focus({ preventScroll: true });
  }
  close(): void { if (this.t < 0) return; this.t = -1; this.root.classList.remove('on'); const d = this.done; this.done = null; d?.(); }
  /** rolls about a screen in nine seconds and rests a while with the gate in the middle */
  update(dt: number): void {
    if (this.t < 0) return; this.t += dt; if (this.root.classList.contains('still')) return; const g = this.roll.querySelector<HTMLElement>('.gate')!, stop = innerHeight / 2 - g.offsetTop - g.offsetHeight / 2, left = this.y - stop;
    this.y = Math.max(stop, this.y - dt * innerHeight / 9 * Math.min(1, 0.05 + left / (innerHeight * 0.3))); this.roll.style.transform = `translateY(${this.y.toFixed(1)}px)`;
  }
}
