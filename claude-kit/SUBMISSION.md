# Submission pack

Prepared material for Awwwards, CSS Design Awards, FWA and the three.js showcase. **Nothing has been submitted and no account has been created.** Read "What you must do by hand" first.

Live site: https://johncastropersonal0-sudo.github.io/Time-Travel/  ·  Game: /play/  ·  Credits: /credits.html  ·  Making-of: /making-of.html  ·  Press kit: /press.html (zip: /press-kit.zip)

## One-line pitch
One mountain, four hundred years, and the name you lost: a first-person walk up Fushimi Inari through the Edo period, the Meiji era, today and an imagined 2126, in your browser.

## 100 words
Fushimi Inari · Time Travel is a fan-made, fictional first-person walk up one mountain in four times. You wake with no memory and follow a small fire guardian through five memories and five machines to find your name. The same land and the same 1900 trees carry four data-driven eras (Edo, Meiji, modern, 2126); gates rise and fall as time runs. English and Japanese throughout, with a gamepad, captions, photo mode, a minimap and a free-walk mode with a little house. Built with three.js; textures and sound are generated in code. No account, no tracking.

## 300 words
Fushimi Inari · Time Travel is a fan-made, fictional walk through a compressed version of the mountain shrine at Fushimi Inari in Kyoto. It is not made by, approved by or connected to the shrine.

You wake on old stones with no memory. A small fire guardian floats ahead and speaks to you in five moods. Five memories and five machines lead you through the Edo period (1603–1867), the Meiji era (1868–1912), the modern day and an imagined, reclaimed 2126. Each machine starts a time travel: thousands of gates are built or taken down along the path as the years run. At the end you wake in a small house, and the mother says your name. Afterwards the house stays on the mountain, reached by a stone lift, and you can walk the whole world freely.

The technical idea is that the land, the path and the 1900 trees never change; only data does. Every era is a plain data pack (light, gates, overgrowth, props, decay, skyline, ambience, notes) checked by a validator with 659 automated checks, and a broken pack falls back to the last good one. Three quality tiers and adaptive resolution keep the frame time in check; settings let players cap the render scale and the frame rate.

Details of care: English and Japanese in everything; a journal of every line spoken; a gamepad; sound captions; high contrast and large text; reduced motion; a photo mode that saves a postcard; a minimap; hidden foxes; a developer panel kept behind hashed passcodes. Textures and sound are generated in code, and the page and game make no outside requests and set no cookies. The site is an installable, offline-capable web app.

Honest limits: on the one (busy) machine measured, the game reaches about 40 fps on high and medium and 60–70 on low at 1920×1080, well under 180 fps. Three models still need confirmed licences.

## Tech list
three.js 0.187, postprocessing, n8ao, TypeScript, Vite; Web Audio (generated sound); Playwright for automated checks; GitHub Pages for hosting; no frameworks on the landing page, system fonts only.

## Credits and licences
See /credits.html. Confirmed: three.js (MIT), postprocessing (Zlib), n8ao (ISC), "Forest Slope" HDR (CC0, Andreas Mischok, Poly Haven). **Unconfirmed: the shrine lantern, the torii gate and the koi models** (no author or licence recorded). Resolve before submitting anywhere.

## Files to upload (paths in the repo)
- Open Graph image 1200×630: `claude-kit/site/img/og-image.jpg`
- Screenshots: `claude-kit/site/img/hero.jpg`, `slide-edo.jpg`, `slide-meiji.jpg`, `slide-modern.jpg`, `slide-future.jpg`, `guardian.jpg`, `lookout.jpg`
- Everything in one file: `/press-kit.zip` on the live site
- Trailer: `claude-kit/site/media/trailer.webm` (30 s, silent, 1280x720 WebM, 5.6 MB; poster `trailer-poster.jpg`). Some sites want MP4 or sound; convert and add music yourself if needed
- Frame-rate proof and numbers: `/making-of.html`

## What each site's form usually needs
(Check each site's current form; these are from general knowledge and may be out of date.)
- **Awwwards**: site URL, title, description, a screenshot or video, technology list, credits; a paid submission fee; an account. Judged on design, usability, creativity and content, plus developer scores.
- **CSS Design Awards**: account, site URL, screenshots, description, a short list of technologies; a submission fee.
- **FWA**: account, URL, description, credits, sometimes a video and a fee.
- **three.js showcase / forum**: a link to the live project and a short description, posted on the three.js community channels; a clear, working demo and the source link help.

## What you must do by hand
1. **Licences**: confirm the author and licence of the lantern, torii and koi models (or replace them), then add them to `claude-kit/site/credits.html`. Choose a licence for the project's own code and add a `LICENSE` file.
2. **Accounts and payment** on each award site, and the actual submissions.
3. **Trailer**: watch it; add music or convert to MP4 if a site needs it.
4. **Performance proof** on real devices: a phone, an older laptop and a 180 Hz desktop; replace the single-machine table in `making-of.html`.
5. **Custom domain** (optional): buy it, point DNS at GitHub Pages, set it in the repository's Pages settings, rebuild with `--url=` of the new address.
6. **Outside testers**: have 5 to 10 people play and fix the top three problems.
7. **Review all text** for claims you are not comfortable with, especially the fan-made notice.
