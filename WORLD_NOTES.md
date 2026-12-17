# WORLD_NOTES — Fushimi Inari Taisha (Time Travel)

Evidence levels: **[V]** verified architectural/historical convention · **[U]** uncertain / simplified · **[F]** artistic or fictional invention.

## Milestone 2 contents
| Element | Status | Notes |
|---|---|---|
| Myōjin torii (hashira inward lean, upward-curved kasagi with black end caps, nuki with kusabi wedges, gakuzuka + plaque, black nemaki bottom 0.45 m) | [V] form, [U] exact proportions | Proportions are tuned to the brief (≥2.4 m inner width, ≥3.2 m clearance), not surveyed measurements. |
| Donor kanji on the uphill-facing (reverse) side of pillars | [V] practice, [F] text | Names/dates are generic invented placeholders; no real donors are depicted. |
| Rōmon (two-storey gate) | [V] two storeys, vermilion, tokyō brackets; [U] dimensions | Roof is a simplified symmetric curved gable, not the true irimoya hip-and-gable. |
| Honden / Haiden roof | [V] nagare-zukuri flowing gable, hiwadabuki, bronze katsuogi/chigi; [U] layout | Real Fushimi Inari Honden is a larger complex; this is a stylised single hall. |
| Shimenawa + shide | [V] | Three twisted strands, zigzag paper. |
| Temizuya, saisen-bako | [V] type; [U] placement | Placement is for gameplay readability. |
| Okusha, Ichinomine shrine | [U] | Reuse the scaled Honden model; the real buildings differ. |
| Ishidōrō, Kitsune (jewel / key / scroll / sheaf), omokaru-ishi | [V] iconography; [U] exact forms | Fox is a lathe/spline sculpt, not scanned. |
| Senbon Torii density (≈530 instances: 0.95 m spacing in the tunnel, 1.3 m on the climb to Yotsutsuji, 2.8 m above it) | [U] | The shrine is usually quoted at "over 10,000" gates along a ~4 km route; sources give estimates, not an exact count (a web search found no verified total), and describe two dense parallel rows at the start that thin out higher up. This route is a ~930 m compression, so the spacing and the thinning pattern are matched, not the headline total. The parallel second lane is not built. |
| Path layout, landmark order, elevation (~240 m summit) | [U]/[F] | One persistent centreline; geography is compressed and re-ordered, not survey-accurate. |
| Zen koi garden (walled courtyard, yin-yang pond, karesansui, maples) | [F] | Fictional; not at the real shrine and not historically documented. Koi, birds and butterflies are decoration. |

Later eras (Edo, Meiji), skyline, weather, water and wildlife are not yet built.

## Milestone 3 — eras, time wave, valley
| Element | Status | Notes |
|---|---|---|
| Edo torii: fewer/wider-spaced, matte mineral pigment `#A82E19` (roughness ~0.68), heavy moss | [V] general character; [U] density | Gate density per era (Modern all / Meiji 2 of 3 / Edo 1 of 3) is an artistic ratio, not a survey. |
| Meiji: fresh lacquer, wrought-iron rails, gas-style lanterns, Edo stone monuments retained | [V] Shinbutsu bunri era and early modernisation; [U] specific fixtures | Gas lamp and iron rail designs are generic period styles. |
| Modern: galvanized rails, bilingual signs, electric lamps, cut granite | [V] present-day character | Sign wording is illustrative. |
| Edo kōsatsu edict boards | [V] form; [F] wording | The edict text is invented, not a transcription. |
| Valley: Modern city blocks + Kyoto Tower silhouette; Edo farmsteads/rice fields; Meiji low timber rows, brick chimneys, rail embankment | [U]/[F] | Kyoto Station opened 1877 (Meiji); Tō-ji pagoda shown in all eras (rebuilt 1644). Layout of the valley is illustrative, not mapped. |
| Concrete drainage channels (Modern) | not built | Planned. |

## Rendering assets (Milestone 3 graphics pass)
- `src/assets/textures/sky.hdr`: Poly Haven "Forest Slope" 2K HDRI by Andreas Mischok (CC0), used for image-based lighting only.
- Fern, shrub, grass, moss and cedar-spray textures are generated procedurally at startup (`src/materials/VegTextures.ts`); they are stylised, not photographic scans.

## Landmark notes (E) and era years
- The per-era notes are in the era packs (`notes` in `src/packs/*.pack.ts`). Dates are stated as "traditionally"/"commonly dated" (Rōmon 1589 attributed to Toyotomi Hideyoshi; present main hall commonly dated 1499). Scenery differences between eras are artistic reconstruction and are labelled as such; the Koi Garden is fictional.
- `src/era/EraData.ts`: displayed ranges are approximate (Edo ~1603–1867, Meiji ~1868–1912). The anchor years 1750 and 1895 are only the targets of the rewind counter, not documented dates.

## Data packs and the Reclaimed Future era (~2126)
- Each era is an `EraDataPack` (`src/packs/*.pack.ts`), validated by `src/packs/validator.ts` (bad fields are repaired from safe defaults) and opened with `openDataPack(id)` from `src/packs/registry.ts`, which caches and falls back to the last known-good pack.
- **[F] Fictional:** the Reclaimed Future is an invented speculation, not a documented or predicted fact. Broken gates, vines and the ruined valley are artistic choices.
- Gate states, overgrowth and props are baked when the world is built. Atmosphere, labels and notes are read live.

## Enterable halls, backdrops and the ruined future (one-pass build)
- **[F] Fictional:** the interiors of the Honden, Okusha hall and summit shrine (altar, offering table, lamps, kitsune pair) are an artistic reconstruction. Real Honden sanctuaries are normally closed to the public; the open worship hall here is a gameplay choice, not a documented layout.
- **[U] Uncertain:** per-era lamp styles inside the halls (electric / paper chōchin / gas) are generic period styles; the tatami, benches and carpet are illustrative.
- **[F] Fictional:** the Reclaimed Future interior (cave-in roof, fallen beams, rotted boards, vines, moss), the broken street lights, toppled lanterns, cracked paving, hanging moss on the cedars and the pollen are all invented speculation about 2126.
- Distant backgrounds are silhouette strips: Edo machiya and temple roofs, Meiji brick and chimneys, a Modern Kyoto skyline, and vine-covered ruined towers in 2126. They are illustrative, not mapped.

## Garden, weather, wildlife and audio (Milestone 4)
- **[F] Fictional:** the Zen sanctuary garden (`src/world/Garden.ts`): the raised yin-yang pond, its S-ridge and islets, the moss lawn, clipped azaleas and rock groups, karesansui bed, maples, lily pads and lotus. A taiko-bashi is normally a steep *wooden* arch; the stone version here is a design choice. Karesansui and yin-yang ponds are real Japanese garden ideas, but this layout is invented.
- **[F] Fictional:** the weather cycle (overcast, morning, golden hour, sunset, twilight, rain) is applied on top of every era, including Edo, Meiji and the future. Colour temperatures in the labels (6200 K, 3600 K, 12000 K, 2200 K lantern glow) are artistic targets, not photometric measurements.
- **[U] Uncertain:** crows and songbirds, butterflies and koi are generic; no species-level accuracy is claimed. Procedural audio (wind, water, rain, hyoshigi clappers, footsteps, bell) is synthesised, not recorded.

## The journey and the moving valley
- **[F] Fictional:** the story, the five stages, the plaques, verses, letters, relics and all machines (clockwork shrine, season bells, telegraph clock, ring of time, circle bell). No such objects exist at the shrine, and the texts are invented, not quotations.
- **[V] Verified:** Inari's foxes carry a sheaf of rice, a granary key, a jewel and a scroll. Inari Station opened in 1879 (the answer of the telegraph clock). That the mountain god comes down to the fields in spring and goes home in autumn is a widespread folk belief; the verses that use it are invented.
- **[F] Fictional:** the side path, its signposts, the second garden gate and the valley lookout with its single torii. Carp streamers (koinobori) are a real custom that grew up in the Edo period, but they belong to early May and to families with children, not to this shrine; here they only show the way to the koi.
- **[F] Fictional:** gates going up in seconds, and the order of their building; donated gates are really put up one at a time by carpenters, and worn ones are replaced.
- **[U]/[F]:** the trains, the viaduct, the chimney smoke, hearth smoke, river mist and lit windows in the valley are illustrative. Their routes and positions are not mapped.
