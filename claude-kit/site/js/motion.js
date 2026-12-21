/* Step 2 motion: no libraries, no network. Preloader, lantern cursor, magnetic buttons, counters. All skipped under reduced motion. */
(() => {
  'use strict';
  if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => undefined));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now();
  const pre = document.getElementById('pre');
  const hide = () => { if (!pre) return; const wait = Math.max(0, 1100 - (performance.now() - t0)); setTimeout(() => { pre.classList.add('done'); setTimeout(() => pre.remove(), 800); }, wait); };
  if (pre) { if (calm) pre.remove(); else if (document.readyState === 'complete') hide(); else addEventListener('load', hide, { once: true }); }
  const counters = document.querySelectorAll('[data-count]');
  const run = (el) => { const n = Number(el.dataset.count); if (calm) { el.textContent = String(n); return; } const s = performance.now(); const f = (t) => { const k = Math.min(1, (t - s) / 1400); el.textContent = String(Math.round(n * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { run(e.target); io.unobserve(e.target); } }); counters.forEach((c) => io.observe(c)); }
  if (calm || !matchMedia('(pointer: fine)').matches) return;
  const g = document.createElement('div'); g.id = 'glow'; g.setAttribute('aria-hidden', 'true'); document.body.append(g);
  let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
  const tick = () => { x += (tx - x) * 0.22; y += (ty - y) * 0.22; g.style.transform = `translate(${x}px,${y}px)`; raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.3 ? requestAnimationFrame(tick) : 0; };
  addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; g.classList.add('on'); g.classList.toggle('big', !!e.target.closest?.('a,button,.door')); if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
  document.addEventListener('pointerleave', () => g.classList.remove('on'));
  for (const el of document.querySelectorAll('.btn,.door')) {
    el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(), m = el.classList.contains('door') ? 6 : 10; el.style.transform = `translate(${((e.clientX - r.left) / r.width - 0.5) * m}px,${((e.clientY - r.top) / r.height - 0.5) * m}px)`; }, { passive: true });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  }
})();
