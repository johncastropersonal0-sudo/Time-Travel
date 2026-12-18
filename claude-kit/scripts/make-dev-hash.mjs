#!/usr/bin/env node
/**
 * node claude-kit/scripts/make-dev-hash.mjs
 *
 * Turns the developer passcode in .env.local (VITE_DEV_PASSCODE) into claude-kit/dev-edition.hash: a salted PBKDF2-SHA256 hash
 * (300,000 rounds). build-site.mjs puts that hash, never the passcode, into the hidden /dev/ edition. The hash is public once it is pushed,
 * so a short or common passcode can still be guessed from it: use a long one. Run this again after changing the passcode.
 */
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
if (!existsSync('.env.local')) { console.error('No .env.local here. Put  VITE_DEV_PASSCODE="your passcode"  in it first.'); process.exit(1); }
let pass = readFileSync('.env.local', 'utf8').match(/^VITE_DEV_PASSCODE=(.*)$/m)?.[1]?.trim() ?? '';
if (/^(".*"|'.*')$/.test(pass)) pass = pass.slice(1, -1);
if (!pass) { console.error('VITE_DEV_PASSCODE is empty in .env.local.'); process.exit(1); }
const iterations = 300000, salt = randomBytes(16), hash = pbkdf2Sync(Buffer.from(pass, 'utf8'), salt, iterations, 32, 'sha256');
writeFileSync('claude-kit/dev-edition.hash', `pbkdf2:${iterations}:${salt.toString('hex')}:${hash.toString('hex')}\n`);
console.log(`wrote claude-kit/dev-edition.hash for a passcode of ${pass.length} characters.${pass.length < 12 ? '\nWARNING: that is short. Once this hash is pushed, anyone can try guesses against it offline. Use 12+ characters.' : ''}`);
