/* Launch page script: language, scroll polish, embers, WebGL 2 check. No libraries, no network, no cookies. */
(() => {
  'use strict';
  const root = document.documentElement;
  const KEY = 'site.lang';

  // ---- language: saved choice, else the browser's language; <span lang="en|ja"> pairs are shown by CSS ----
  const store = {
    get() { try { return localStorage.getItem(KEY); } catch { return null; } },
    set(v) { try { localStorage.setItem(KEY, v); } catch { /* storage may be off */ } },
  };
  const setLang = (l) => { root.dataset.lang = l; root.lang = l; };
  setLang(store.get() ?? ((navigator.language || '').toLowerCase().startsWith('ja') ? 'ja' : 'en'));
  document.getElementById('lang')?.addEventListener('click', () => { const l = root.dataset.lang === 'ja' ? 'en' : 'ja'; setLang(l); store.set(l); });

  // ---- the play address lives in one place: <body data-play="play/"> ----
  const play = document.body.dataset.play || 'play/';
  document.querySelectorAll('[data-play-link]').forEach((a) => { a.setAttribute('href', play); });

  // ---- the game needs WebGL 2: say so before someone clicks and sees a black screen ----
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) throw new Error('no webgl2');
  } catch {
    document.getElementById('nogl')?.removeAttribute('hidden');
  }

  // ---- the top bar turns solid after the hero ----
  const nav = document.querySelector('.nav');
  const onScroll = () => nav?.classList.toggle('solid', scrollY > innerHeight * 0.6);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // ---- reveal on scroll ----
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still && 'IntersectionObserver' in window) {
    root.classList.add('js');
    const targets = document.querySelectorAll('.era, .cards li, .split > *, .two > *, .about .wrap > *, .lead, h2');
    targets.forEach((t) => t.classList.add('rv'));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    targets.forEach((t) => io.observe(t));
  }

  // ---- embers over the hero: a few dozen dots, drawn only while the hero is on screen, none with reduced motion ----
  const cv = document.getElementById('embers');
  if (cv && !still) {
    const g = cv.getContext('2d'); const N = 34; let w = 0, h = 0, dpr = 1, run = false, last = 0;
    const dots = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.8, v: 0.015 + Math.random() * 0.05, s: Math.random() * 6.28, a: 0.25 + Math.random() * 0.6 }));
    const fit = () => { dpr = Math.min(devicePixelRatio || 1, 2); w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const frame = (t) => {
      if (!run) return;
      const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; g.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.y -= d.v * dt; d.s += dt * 0.8; if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
        const x = (d.x + Math.sin(d.s) * 0.012) * w, y = d.y * h, k = d.a * (0.6 + 0.4 * Math.sin(d.s * 2.3));
        const gr = g.createRadialGradient(x, y, 0, x, y, d.r * 5); gr.addColorStop(0, `rgba(255,214,150,${k})`); gr.addColorStop(1, 'rgba(255,170,70,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, d.r * 5, 0, 6.2832); g.fill();
      }
      requestAnimationFrame(frame);
    };
    fit(); addEventListener('resize', fit);
    new IntersectionObserver(([e]) => { const on = e.isIntersecting && !document.hidden; if (on && !run) { run = true; last = performance.now(); requestAnimationFrame(frame); } else if (!on) run = false; }).observe(cv);
    document.addEventListener('visibilitychange', () => { if (document.hidden) run = false; });
  }
})();
