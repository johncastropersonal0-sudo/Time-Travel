/* Loads the live 3D hero only when it is welcome: a desktop-size screen and a precise pointer, WebGL 2, no reduced-motion request, no data-saver. Otherwise the still picture stays. */
(() => {
  'use strict';
  const nav = navigator, saver = nav.connection && nav.connection.saveData;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || saver || innerWidth < 720 || !matchMedia('(pointer: fine)').matches || (nav.hardwareConcurrency || 4) < 4) return;
  try { if (!document.createElement('canvas').getContext('webgl2')) return; } catch (e) { return; }
  const go = () => import('./hero3d.js').catch(() => undefined);
  addEventListener('load', () => { if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 2500 }); else setTimeout(go, 1200); }, { once: true });
})();
