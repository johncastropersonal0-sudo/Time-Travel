# Prompt for Claude Code: Fushimi Inari · Time Travel

Paste everything below the line into Claude Code, with the working folder set to the project root.

---

You are continuing the project in this folder (`Time Travel`, a Three.js game). Read `PROGRESS.md` (the last section, "6 The ending"), `README.md` and `claude-kit/README.md` first.

## Rules (they apply to every step)
1. Change only what the step asks for.
2. Tree count stays **1900 in every era**. Keep the frame rate high: nothing new per frame, no new lights, no new post-processing. Page elements and canvases are repainted only when their content changes.
3. Work **one step at a time**. After each step: run the game, check for errors, tell me in a few lines how to test it by hand, then **stop and wait for my OK**. Only then commit locally.
4. Log every decision in `PROGRESS.md` (a new section per step).
5. **Ask before pushing to GitHub.** Never push on your own.
6. Keep replies short. Story text (any line a character says) is shown to me before it is written into the game.

## Step 0: where we are (report in a few lines, change nothing)
I believe the ending (portal, bedroom, mother, the guardian's farewell, last screen) is built, committed and pushed. The player's own name and the launch website are not built. Check `git status`, `git log`, and `git diff origin/main`, then run:

```
npm run typecheck
npm run build
npm run test:packs
npm run verify:journey                                   # full play-through, about 2 minutes
npm run verify:visual -- --gpu --quality=low --size=1280x720   # tree count must read 1900 in every era
```
Last known state (2026-12-18): typecheck, build and test:packs (647 checks) pass, the build contains no developer code, and the screenshot run showed 1900 trees in every era. `verify:journey` had not been re-run. Tell me what is done, what is not, and what fails. Fix anything in the ending that fails **before** going on. Do not start step 1 until I say so.

## Step 1: the player's own name
Staged material is in `claude-kit/name/` (read its header first). Nothing in it is wired in yet.

**What it must do**
- The name is asked in the opening, right after the player's line "My name? My name is…". A small box opens (title, one text field, buttons "This is my name" and "I do not remember", one line saying the name stays in this browser). Enter submits. After a typed name the guardian-side story line is `namePack.slip` (the letters come apart, the memory is gone); after "I do not remember" it is `namePack.none` (today's line).
- It is kept **only in the browser** (`localStorage` key `fushimi.name`, inside try/catch; if storage is off, keep it in memory for the session). Nothing is sent anywhere. `Begin again` / `restart()` clears it.
- It is **carved on the last gate** (`paintGate` in `src/story/Props.ts`): the name large, a small 光 beside it, carved look (light offset line plus dark line, as in the `.carved` style of `EndScreen.ts`). Long names shrink to fit (`measureText`). The plaque board may use `claude-kit/name/textures/plaque_board.png` if present, otherwise keep today's gold.
- Used by the mother and the ending screen, and by the guardian's lines at the summit: replace the five lines listed in `NAME_LINES` (they use `{name}` / `{mark}`), through `fillName`.
- No name given (skipped, or an older saved game): `namePack.fallback` ("Hikaru") is used, so the story plays as it does today.

**Things that will break if you miss them**
- `Opening.ts` holds back every key in the capture phase and Enter skips the whole opening. While the name field has focus, letters, Space, Enter and Backspace must reach it, and the game must not react to its own keys (L M O H R Q V F C P E). Check the other global key handlers too (`main.ts`, `Journey`, `Ending`, `DevPanel`): ignore events whose target is an input.
- Pointer lock: the game captures the mouse. Release it when the box opens (`document.exitPointerLock()`) so the player can click the field, and make the click back into the game take it again. Esc must not leave the opening stuck.
- Skipping the opening with Enter: decide with me. My recommendation: the name box still appears (it is the one part that cannot be skipped), because the name is used all the way to the ending.
- Safety: show the name only through `textContent` or canvas `fillText`, never `innerHTML` (`EndScreen.ts` builds HTML with `esc()`; change that spot to `textContent`). `cleanName()` strips control and direction characters; `maxLength` is counted in user-perceived characters.
- Wrong-way tests (`scripts/test-packs.mjs` lines about the name and the mother) must be updated to check the placeholder form and, after `fillName` with the fallback, the old behaviour. Keep `puzzle.name` as the mark/fallback source and keep the test that the memory text and the gate agree.
- Both languages for every new string. Japanese names, emoji, very long names, right-to-left names and an empty name must all look right on the gate, in the speech panel and on the last screen.

**Done when:** typecheck, build, `test:packs`, `verify:journey` (extend it to type a name in the opening and expect it on the gate and the last screen), `verify:visual` (1900 trees everywhere) pass, and I have seen screenshots of: the name box, the gate with a short, a long and a Japanese name, and the last screen. Run `node claude-kit/name/check.mjs` before wiring and after.

## Step 2: make the game safe to host in a folder
Five places load textures from `/textures/…` (absolute), so the game only works at the root of a domain, not at `https://<user>.github.io/Time-Travel/`: `src/materials/Weathering.ts:38`, `src/world/EraProps.ts:142`, `src/world/ContactBlobs.ts:23`, `src/world/Backdrop.ts:29`, `src/world/Interiors.ts:58`. Other loaders already use `import.meta.env.BASE_URL`. Change those five to `import.meta.env.BASE_URL + 'textures/…'` and nothing else. Tell me first, because it touches game files. Done when `node claude-kit/scripts/build-site.mjs --no-game` is not needed and a build served from a sub-folder starts with no 404 (`node claude-kit/scripts/check-site.mjs --dir=site-dist --play`).

## Step 3: the launch website
Staged and already tested in `claude-kit/site/` (one page, English and Japanese, no outside requests, no cookies, no analytics, no web fonts) with pictures in `claude-kit/site/img/`. Your job:
1. Ask me for the real address (`--url`) and where it will be hosted.
2. Re-take the pictures if the game changed: `node claude-kit/scripts/capture-site-shots.mjs --gpu` (it fails unless trees are 1900 in every era). Add one picture of the name gate once step 1 is done, and a line about it on the page only if I want it.
3. Build and check: `node claude-kit/scripts/build-site.mjs --url=<address>` then `node claude-kit/scripts/check-site.mjs --dir=site-dist --play`.
4. **Licences block publishing.** The lantern, torii and koi models have no confirmed licence (`src/assets/README.md`). Ask me what to do (credit them, or swap them) and fill the `LICENCE-CHECK` comment in `claude-kit/site/index.html`. Do not claim the models are original.
5. Check with me whether phones are really unsupported, and whether "about 45 MB" is still right (`site-dist/play`).
6. Do not publish or push. Hand me `site-dist/` and the exact upload steps for the host I choose.

Start with Step 0 and report.
