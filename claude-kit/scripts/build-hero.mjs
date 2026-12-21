#!/usr/bin/env node
/** node claude-kit/scripts/build-hero.mjs --out=site-dist : bundles claude-kit/hero/hero3d.js with three.js (only the parts it uses) into <out>/js/hero3d.js. Called by build-site.mjs. */
import { build } from 'vite';
import { resolve } from 'node:path';
const out = resolve((process.argv.find((a) => a.startsWith('--out=')) ?? '--out=site-dist').slice(6), 'js');
await build({ configFile: false, logLevel: 'warn', build: { lib: { entry: resolve('claude-kit/hero/hero3d.js'), formats: ['es'], fileName: () => 'hero3d.js' }, outDir: out, emptyOutDir: false, minify: true, target: 'es2020' } });
console.log('hero3d.js built');
