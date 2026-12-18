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
  // ---- the era slider: drag through the four times at one viewpoint; the doors open the game in the chosen era ----
  const sl = document.getElementById('slider');
  if (sl) {
    const range = sl.querySelector('#sl-range'), slides = [...sl.querySelectorAll('.slide')], infos = [...sl.querySelectorAll('.einfo')], stops = [...sl.querySelectorAll('.stop')];
    const yearEl = sl.querySelector('#sl-year'), eraEl = sl.querySelector('#d-era'), door = sl.querySelector('[data-door=mountain]'), world = sl.querySelector('[data-door=world]'), story = sl.querySelector('[data-door=story]');
    const ERAS = ['modern', 'edo', 'meiji', 'future'], base = sl.dataset.playBase || 'play/';
    // the real time-travel frames (gates rising, coming down, the forest taking over): loaded when the slider nears the screen
    const seq = sl.querySelector('#sl-seq'), sg = seq.getContext('2d'), verbs = [...sl.querySelectorAll('.verb > span')], NF = parseInt(sl.dataset.frames || '0', 10), dir = sl.dataset.seq || '';
    let frames = null, loading = false, drawn = -1;
    const loadFrames = () => {
      if (loading || !NF) return; loading = true; const all = []; let left = 3 * NF;
      for (let s = 0; s < 3; s++) for (let j = 0; j < NF; j++) {
        const im = new Image(); im.decoding = 'async';
        im.onload = im.onerror = () => { if (--left === 0) { frames = all; drawn = -1; paint(parseFloat(range.value)); } };
        im.src = dir + 't' + s + '-' + String(j).padStart(2, '0') + '.webp'; all[s * NF + j] = im;
      }
    };
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { if (e.isIntersecting) loadFrames(); }, { rootMargin: '500px' }).observe(sl); else loadFrames();
    let shown = -1, tween = 0;
    const paint = (v) => {
      const lo = Math.floor(v), f = v - lo;
      slides.forEach((s, i) => { s.style.opacity = i < lo ? 0 : i === lo ? 1 : i === lo + 1 ? f : 0; });
      range.style.setProperty('--p', (v / 3 * 100).toFixed(1) + '%');
      const mid = frames && lo < 3 && f > 0.015 && f < 0.985;
      if (mid) {
        const idx = lo * NF + Math.round(f * (NF - 1)), im = frames[idx];
        if (idx !== drawn && im && im.naturalWidth) { sg.drawImage(im, 0, 0, seq.width, seq.height); drawn = idx; }
      }
      seq.style.opacity = mid ? 1 : 0; verbs.forEach((e, i) => e.classList.toggle('on', !!mid && i === lo));
      const n = Math.min(3, Math.max(0, Math.round(v)));
      if (n !== shown) {
        shown = n;
        infos.forEach((e, i) => { e.hidden = i !== n; });
        stops.forEach((b, i) => b.classList.toggle('on', i === n));
        yearEl.textContent = infos[n].dataset.year;
        eraEl.innerHTML = infos[n].querySelector('h3').innerHTML;
        door.setAttribute('href', base + '?start=' + ERAS[n]);
        range.setAttribute('aria-valuetext', infos[n].dataset.year + ' ' + infos[n].querySelector('h3').textContent);
      }
    };
    const go = (to) => {
      cancelAnimationFrame(tween); const from = parseFloat(range.value);
      if (still || from === to) { range.value = to; paint(to); return; }
      const t0 = performance.now(), dur = 380 + Math.abs(to - from) * 160;
      const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3), v = from + (to - from) * e; range.value = v; paint(v); if (k < 1) tween = requestAnimationFrame(step); };
      tween = requestAnimationFrame(step);
    };
    range.addEventListener('input', () => { cancelAnimationFrame(tween); paint(parseFloat(range.value)); });
    range.addEventListener('change', () => go(Math.round(parseFloat(range.value))));
    range.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
      if (d) { e.preventDefault(); go(Math.min(3, Math.max(0, Math.round(parseFloat(range.value)) + d))); }
    });
    stops.forEach((b, i) => b.addEventListener('click', () => go(i)));
    story.setAttribute('href', base); world.setAttribute('href', base + '?world');
    paint(0);
  }
})();
