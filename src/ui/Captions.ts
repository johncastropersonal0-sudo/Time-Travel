/**
 * Subtitles for sounds: a short line at the bottom of the screen, read out politely by screen readers. Several sounds at once are shown one after
 * another (each for at least a second), never more than three waiting, so nothing flashes past.
 */
export class Captions {
  private el = document.createElement('div'); private queue: string[] = []; private timer = 0; private since = 0;
  constructor() {
    const e = this.el; e.id = 'captions'; e.setAttribute('role', 'status'); e.setAttribute('aria-live', 'polite');
    e.style.cssText = 'position:fixed;left:50%;bottom:62px;transform:translateX(-50%);z-index:27;padding:5px 14px;border-radius:8px;background:rgba(0,0,0,.78);color:#fff;font:600 14px/1.5 system-ui,sans-serif;opacity:0;transition:opacity .2s;pointer-events:none;max-width:80vw;text-align:center'; document.body.append(e);
  }
  show(text: string): void {
    if (this.queue.includes(text) || (this.timer && this.el.textContent === text)) return;
    if (this.timer && performance.now() - this.since < 1000) { if (this.queue.length < 3) this.queue.push(text); return; }
    this.put(text);
  }
  private put(text: string): void {
    this.el.textContent = text; this.el.style.opacity = '1'; this.since = performance.now(); clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { const n = this.queue.shift(); if (n) this.put(n); else { this.el.style.opacity = '0'; this.timer = 0; } }, this.queue.length ? 1100 : 2200);
  }
  clear(): void { this.queue.length = 0; clearTimeout(this.timer); this.timer = 0; this.el.style.opacity = '0'; }
}
