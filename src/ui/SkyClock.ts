import { SKY_LABEL, SKY_ORDER, type SkyId, type Weather } from '../world/Weather';

const KEY = 'fushimi.sky';
/** hours per second for the moving clock: a whole day in sixteen minutes */
export const SLOW_DAY = 24 / 960;

/**
 * World mode: a small row above the era buttons with the hour of the day (drag it, or let it run) and what is in the air. Kept in the browser.
 * While the clock leads, the light follows it; choosing one of the fixed lights (V or the settings) takes the lead back.
 */
export class SkyClock {
  private slider = document.createElement('input'); private flow = document.createElement('input'); private sky = document.createElement('select'); private out = document.createElement('output');
  constructor(private w: Weather, bar: HTMLElement, private changed: () => void) {
    const row = document.createElement('div'); row.id = 'skyclock'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Time of day and weather · 時刻と天気');
    row.style.cssText = 'position:fixed;left:50%;bottom:58px;transform:translateX(-50%);display:flex;gap:10px;align-items:center;z-index:5;font:600 13px system-ui,sans-serif;color:#f4ead8;text-shadow:0 1px 3px #000;background:rgba(20,16,12,.5);border-radius:999px;padding:4px 16px;white-space:nowrap';
    const s = this.slider; Object.assign(s, { type: 'range', min: '0', max: '23.9', step: '0.1' }); s.id = 'sky-hour'; s.setAttribute('aria-label', 'Hour of the day · 時刻'); s.style.width = '180px';
    this.out.style.cssText = 'min-width:44px;font-variant-numeric:tabular-nums'; this.flow.type = 'checkbox'; this.flow.id = 'sky-flow';
    const fl = document.createElement('label'); fl.append(this.flow, ' Let time pass · 時を流す'); fl.style.cursor = 'pointer';
    this.sky.id = 'sky-air'; this.sky.setAttribute('aria-label', 'Weather · 天気'); this.sky.style.cssText = 'background:rgba(20,16,12,.8);color:inherit;border:1px solid rgba(244,234,216,.35);border-radius:8px;padding:3px 6px;font:inherit';
    for (const id of SKY_ORDER) { const o = document.createElement('option'); o.value = id; o.textContent = SKY_LABEL[id].join(' · '); this.sky.append(o); }
    row.append('Time · 時刻', s, this.out, fl, this.sky); bar.before(row);
    let saved: { hour: number | null; flow: boolean; sky: SkyId } = { hour: null, flow: false, sky: 'auto' };
    try { saved = { ...saved, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') as object }; } catch { /* storage may be unavailable */ }
    if (typeof saved.hour === 'number' && saved.hour >= 0 && saved.hour < 24) w.setHour(saved.hour, true);
    if (SKY_ORDER.includes(saved.sky)) w.setSky(saved.sky, true);
    w.flow = saved.flow ? SLOW_DAY : 0; if (saved.flow && w.hour === null) w.setHour(16.6);
    this.flow.checked = saved.flow; this.sky.value = w.sky; this.show();
    s.addEventListener('input', () => { w.setHour(Number(s.value)); this.after(); });
    this.flow.addEventListener('change', () => { w.flow = this.flow.checked ? SLOW_DAY : 0; if (this.flow.checked && w.hour === null) w.setHour(Number(s.value)); this.after(); });
    this.sky.addEventListener('change', () => { w.setSky(this.sky.value as SkyId); this.after(); });
    for (const e of [this.flow, this.sky]) e.addEventListener('change', () => e.blur());                    // or the walking keys would go on changing it
    s.addEventListener('change', () => s.blur()); setInterval(() => this.show(), 1000); changed();
  }
  private after(): void { this.show(); this.changed(); try { localStorage.setItem(KEY, JSON.stringify({ hour: this.w.hour, flow: this.w.flow > 0, sky: this.w.sky })); } catch { /* storage may be unavailable */ } }
  /** hours at which the fixed lights belong, for the slider while no clock leads */
  private static readonly AT: Record<string, number> = { dawn: 5.6, morning: 7.5, noon: 12, golden: 16.6, sunset: 18.2, twilight: 19.3, moonlit: 21, overcast: 13, rain: 14, sunbeams: 10, goldenfog: 8, mossruin: 15 };
  private show(): void {
    const h = this.w.hour ?? SkyClock.AT[this.w.id] ?? 16.6; if (document.activeElement !== this.slider) this.slider.value = h.toFixed(1);
    this.out.textContent = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  }
}
