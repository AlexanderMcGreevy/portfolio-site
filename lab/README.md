# The Wall · mechanics lab

Four Foddian movement prototypes that climb the same portfolio route, from base camp through Obscurafy, Clast, Whoosh, EcoPrompt and Harbor Lights to South Peak. Nothing on the site links here. Serve the repo root and open `/lab/`, for example with `python3 -m http.server` and then `http://localhost:8000/lab/`. The pages fetch the asset manifest, so opening the files directly from disk won't work.

| Mockup | Lineage | Controls |
|---|---|---|
| [Reach](reach.html) | A Difficult Game About Climbing | LMB/RMB (or A/D) close a hand, and the mouse moves it. When that hand is holding, the mouse moves your body. |
| [Axe](hammer.html) | Getting Over It | The mouse swings an ice axe that bites into any solid sprite. |
| [Charge](jump.html) | Jump King | ←/→ walk. Hold Space to charge, release to jump. No air control, and the camera cuts between fixed screens. |
| [Swing](swing.html) | Dyno / pendulum | Hold Space to hang. ←/→ pump, ↑ pulls up. Release, then press again to catch. Some holds move. |

Every page has a live tuning panel (`T`), section skipping for testing (`⇧1`–`⇧7`), restart (`R`) and help (`H`).

- `shared.js` builds a signed distance field from each clay sprite's alpha channel, so collision matches the art. It also handles the portfolio route skeleton, camera, HUD, project reveals, fall tracking, the tuning panel and the climber rig.
- Each game file holds only its own physics, level generator and drawing. Routes come from a fixed seed, so every attempt plays the same route.
- `window.__lab.advance(seconds)` steps the simulation without the display, which is useful for scripted checks.
