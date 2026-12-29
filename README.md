# Volta Grand Prix
Concept site for a fictional 2026-spec Formula 1 team. Static: open through any web server.

- `src/car.js` the V26, modelled in three.js code (no imported model). Livery is drawn from real circuit outlines.
- `src/stage.js` one WebGL layer and the scroll choreography (`layout()` holds every pose).
- `src/loader.js` the loading screen: the photo shows through the wordmark, then the camera flies through the T.
- `src/lights.js` the LED wall for the start-light game.
- `src/main.js` page logic: Lenis scroll, lap timer, pit clock, lights game, sound.
- Run: `npm run dev`, then open http://localhost:8123. The built `main.js` is included, so it also deploys as a plain static site.
- After editing `src/`: `npm install`, then `npm run bundle`.
- Photos: made in Google Flow, 2720 x 1530 WebP plus a 1360 px `-s` version for small screens.
- People: six fictional portraits made in Google Flow, 1200 x 1600 WebP (`p1` to `p6`).
- Video: `hero.mp4` and `race.mp4` (2560 x 1440), `-s.mp4` (1920 x 1080) under 900 px. Flow clips laid over the full-size photos; they load and play only while on screen, and not with reduced motion.
- Font: Volta Display, a heavier slanted cut of Michroma (SIL OFL), made with `tools/mkfont.py`. Body: Roboto.
- Circuit outlines: github.com/bacinger/f1-circuits (MIT).
- Not affiliated with Formula 1, the FIA or any real team.
