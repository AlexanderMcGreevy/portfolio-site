# The Wall · four ways up

Four small Foddian climbing games that share an engine. Each one climbs past every portfolio project to a summit flag. Nothing on the site links here yet.

Run a static server from the repo root and open `/lab/`:

```bash
python3 -m http.server 8000
```

| Game | Mechanic | Controls |
|---|---|---|
| [Tether](tether.html) | Grappling rope. The hook bites rock, clinks off ice, and the rope wraps around corners. | Click or Space fires at the cursor, hold to hang. W/S or the wheel reel. A/D swing. |
| [Chalk](chalk.html) | Slingshot. A sticky pebble that sticks to rock but not to ice or ceilings. | Drag back and release, or A/D plus hold Space. |
| [Boing](boing.html) | Pogo stick that never stops bouncing. You launch along the stick. | A/D tilt. Hold Space to sink into the spring. |
| [Twig](twig.html) | A stick that cartwheels end over end. | A/D swing. Space grabs as the free end passes rock. S lets go. |

Every game has R (press twice) to start over, M mute, T live tuning, H help, and Shift+1–7 to skip to a section for testing.

Each climb is saved to localStorage every second and when the tab closes. The save holds the full moving state, so closing the tab mid-fall doesn't rescue you. The start card offers Continue or Start over. Records (best height, summits, fastest summit, fewest falls) are kept per game and shown on the start card, the summit card and the index page. Other shared touches: a height rail on the right edge, hints painted on the wall at the start, "−12.4 m" on a fall followed by how much climbing time it undid, and a wind bed that rises with height and speed.

- `engine.js` contains the polygon terrain (circle collision, raycasts), camera, parallax sky, particles, synthesized sound, signposts, fall tracking, HUD, and the start and summit cards.
- Each game file holds its own physics, level and drawing. Levels come from a fixed seed, so the route is the same every time.
- `dev/solvers.js` contains level solvers that play the real physics with simple input policies, to prove each level can still be finished after a change. Load it in the console on a game page with `await fetch('dev/solvers.js').then(r => r.text()).then(eval); solve()`.
