# claude-kit

Everything staged for the next two jobs: the player's name and the launch website. Nothing here is imported by the game, and it is not committed.

| Path | What |
|---|---|
| `PROMPT.md` | The prompt to paste into Claude Code (steps 0 to 3, rules, traps) |
| `name/name.pack.ts` | Data pack: types, `cleanName`, `fillName`, all new text (EN/JA), and the five story lines that change |
| `name/check.mjs` | `node claude-kit/name/check.mjs`: typecheck, 45 checks, confirms every replaced line exists today |
| `site/` | The launch page: `index.html`, `css/site.css`, `js/site.js`, favicon, touch icon, `404.html`, `robots.txt`, `sitemap.xml` |
| `site/img/` | Renders: `hero`, `guardian`, four era pictures, `lookout`, `og-image` (1200x630). 1900 trees in every era when taken |
| `scripts/capture-site-shots.mjs` | Re-takes the pictures from the running game (HUD hidden) |
| `scripts/build-site.mjs` | Builds `site-dist/` (page plus game in `play/`) and scans for developer code and the passcode |
| `scripts/check-site.mjs` | Serves and tests the page at 3 sizes, flags outside requests, broken images, language toggle |
| `site-check/` | Screenshots from the last check |

Not made: a carved-plaque texture and a name-box mockup (the gate is drawn on a canvas; step 1 may add `name/textures/plaque_board.png` if wanted).
Open items: licences of the lantern, torii and koi models; the real site address.
