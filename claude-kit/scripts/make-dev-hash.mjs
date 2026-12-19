#!/usr/bin/env node
/**
 * node claude-kit/scripts/make-dev-hash.mjs
 *
 * The developer passcodes are "dev" + a registered name, all lowercase (name "jm" -> devjm). The registered names are in claude-kit/dev-names.txt,
 * one per line. This turns each passcode into one line of claude-kit/dev-edition.hash: a salted PBKDF2-SHA256 hash (300,000 rounds). build-site.mjs puts
 * the hashes, never the passcodes, into the hidden /dev/ edition. Run it again after changing the names. The dev server (npm run dev) reads the single
 * passcode in .env.local (VITE_DEV_PASSCODE) instead.
 * NOTE: these passcodes are short and guessable, and the hashes are public once pushed: anyone who guesses "dev" + a name gets the developer panel.
 * The panel holds no secrets (no API key is in the build); it is a convenience, not protection.
 */
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const FILE = 'claude-kit/dev-names.txt';
if (!existsSync(FILE)) { console.error(`No ${FILE}: put one registered name per line in it.`); process.exit(1); }
const names = [...new Set(readFileSync(FILE, 'utf8').split('\n').map((l) => l.trim().toLowerCase()).filter((l) => /^[a-z0-9]+$/.test(l)))];
if (!names.length) { console.error(`${FILE} has no names.`); process.exit(1); }
const iterations = 300000;
const lines = names.map((n) => { const salt = randomBytes(16), hash = pbkdf2Sync(Buffer.from('dev' + n, 'utf8'), salt, iterations, 32, 'sha256'); return `pbkdf2:${iterations}:${salt.toString('hex')}:${hash.toString('hex')}`; });
writeFileSync('claude-kit/dev-edition.hash', lines.join('\n') + '\n');
console.log(`wrote claude-kit/dev-edition.hash for ${names.length} registered names: ${names.join(', ')}  (passcode = "dev" + name)`);
