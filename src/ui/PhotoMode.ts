/**
 * Photo mode (K): hides every bit of the interface so only the picture is left; Enter saves a PNG postcard (with the era and place written on a
 * thin band), S shares it where the browser can, Esc or K leaves. Costs nothing while off; one canvas copy on the frame of the shot.
 */
const CSS = 'body.photo>*:not(canvas):not(#photohint){visibility:hidden!important}#photohint{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99;padding:7px 16px;border-radius:999px;background:rgba(20,16,12,.7);color:#f4ead8;font:600 13px system-ui,sans-serif;display:none;pointer-events:none}body.photo #photohint{display:block;animation:ph 4s forwards}@keyframes ph{0%,70%{opacity:1}100%{opacity:0}}@media (prefers-reduced-motion:reduce){body.photo #photohint{animation:none}}';
export class PhotoMode {
  on = false; private want: 'save' | 'share' | null = null;
  constructor(private canvas: HTMLCanvasElement, private caption: () => string, private toast: (s: string) => void) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    const h = document.createElement('div'); h.id = 'photohint'; h.textContent = 'Photo mode · 写真モード   Enter: save   S: share   K / Esc: back'; document.body.append(h);
    addEventListener('keydown', (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey) return;
      if (e.code === 'KeyK' || (this.on && e.code === 'Escape')) { this.on = e.code === 'KeyK' ? !this.on : false; document.body.classList.toggle('photo', this.on); if (this.on) { h.style.animation = 'none'; void h.offsetWidth; h.style.animation = ''; } }
      else if (this.on && e.code === 'Enter') this.want = 'save';
      else if (this.on && e.code === 'KeyS') this.want = 'share';
    });
  }
  /** call right after the frame is drawn: copies it (same task, so the buffer is still there) when a shot was asked for */
  afterRender(): void {
    if (!this.want) return;
    const how = this.want; this.want = null; const c = this.canvas, o = document.createElement('canvas'), band = Math.round(c.height * 0.045); o.width = c.width; o.height = c.height + band;
    const g = o.getContext('2d')!; g.drawImage(c, 0, 0); g.fillStyle = '#14100c'; g.fillRect(0, c.height, o.width, band);
    g.fillStyle = '#f4ead8'; g.font = `600 ${Math.round(band * 0.5)}px system-ui,sans-serif`; g.textBaseline = 'middle'; g.fillText(this.caption(), band * 0.5, c.height + band / 2);
    o.toBlob((b) => {
      if (!b) return; const f = new File([b], 'fushimi-inari.png', { type: 'image/png' });
      if (how === 'share' && navigator.canShare?.({ files: [f] })) { navigator.share({ files: [f], title: 'Fushimi Inari · 伏見稲荷' }).catch(() => undefined); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); this.toast('Photo saved · 保存しました');
    }, 'image/png');
  }
}
