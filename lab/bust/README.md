# The Bust: chisel mockups (lab)

I'm sealed inside a block. Clicking chisels it away. When the last stone comes off, the head breaks off at the neck and falls, which is where a game would start. This is a test page and nothing on the site links to it.

- `index.html`: a live viewer plus a picker for the look, the ending, the base, the strike count and sound.
- `chisel.html?v=<look>`: one mockup. Options: `end=last|click`, `base=0|1`, `n=<strikes>`, `sound=0`, `neck=<m>` (break height), `res=<grid>` (carving resolution, default 88), `auto=<strikes>` (pre-carve), `bare` (no HUD).
- `chisel.js`: everything else, built on three@0.160 from jsDelivr.
- `../../bust/model/bust.glb` (1.9 MB, moved out of the lab with the arcade): just the bust, cropped from the full-res scan (104k triangles, about 3× the old whole-body model's detail in this area). It's lightly smoothed, and the front of the face is relaxed so the scan's pits at the eyes and mouth don't read as black holes. The procedural materials use the embedded 1024px photo to suggest brows and eyes. The model is rebuilt by `body-scan/work/bust.py` (`work/bust.py <repo>/bust/model/bust.glb 8 1024 82 20`). Use `?model=../scan/model/greevy.glb` to compare with the old one, and `?detail=0..1` to set how much of the photo is pressed into procedural stone.
- The Carrara reveal and arcade games use `bust/model/carrara-satin.jpg` (loaded by `bust/carrara.js`) (4096 × 3424) on the existing `bust.glb` UVs. The marble and facial shading are baked into the image, so `detail` only affects the procedural materials. Other models and a failed image load fall back to the procedural finish.

Looks: `carrara`, `nero`, `granite`, `sandstone`, `plaster`, `ice`, `gold`, `magic`, `voxel`, `blueprint`.

How the carving works: an unsigned distance field to the bust surface is built on an 88³ grid at load. The block is `min(box, T - distance)`, drawn with three's MarchingCubes (or as cubes for `voxel`). Each strike lowers `T` in a crater around the hit and slightly everywhere else, so the figure is fully revealed after `n` strikes wherever you click. The last strike clears what's left. The head and shoulders are the same mesh clipped at `neck`, and the head falls with simple rigid-body physics.

## Games (`game/`)

What happens after the head falls off. These are thirteen comedic mockups. The first four open with the Carrara head bonking down next to its plinth; the rest take it outside:

- `roll.html` **Gallery Run**: roll around a sculpture hall collecting 12 bits of your face against the clock.
- `golf.html` **Head Golf**: three holes of museum mini golf. Drag back and let go.
- **Bust Bowling** (now `bust/arcade/bowl.html`, in the BlockHead arcade): you're the ball, and ten tiny plaster busts of you are the pins. Five frames.
- `slope.html` **Out the Window**: roll through the gallery window onto an endless marble slide (in the style of Slope). It uses its own lightweight movement instead of cannon-es.
- `skip.html` **Stone Skip**: skip the head across a White Mountains lake. Five throws, plus a loon.
- `keepy.html` **Keepy-Uppy**: click the head to keep it off a backyard lawn while gravity and wind ramp up and a garden gnome judges.
- `hoops.html` **Head Hoops**: flick the head at a basketball hoop. Ten shots; the hoop moves after a few makes.
- `whack.html` **Whack-a-Head**: bonk the little plaster heads popping out of a lawn, not the gnome. Thirty seconds.
- `stack.html` **Plinth Stack**: drop sliding marble slabs to build the head a new plinth; overhang is sliced off.
- **HEAD·INKO** (now `bust/arcade/plinko.html`, in the BlockHead arcade): a pachinko-style cabinet. Launch rail, pins, windmills, bumpers, tulips, a reel screen with REACH and FEVER, chasing bulbs, neon and bloom. The narrow edge slots win A BODY.
- **PINHEAD** (now `bust/arcade/pinball.html`, in the BlockHead arcade): a full machine, seen from the player's spot. Painted vintage playfield, comic plastics of the face (the scan rendered once and posterized), cabinet, backglass, dot-matrix display, toppers, searchlights, inserts with glow, GI, flashers and light shows. Four flippers (two main, two staggered upper ones), spinner orbit, wire ramp, N-O-S-E drop targets, lock scoop and multiball, P-I-N-H-E-A-D letters for PINHEAD MODE (x3, and the giant bust at the back shrinks to a pinhead). Light all three bumpers and shoot the ramp to feed the head (the bust eats the ball, chews, spits it out). Eye lasers in multiball (they zap heads they touch), nudge and TILT, skill shot, extra head. A ramp combo of 3 lights HEAD JUMP: the next ramp launches the head into the air with a ball cam. Multiball heads come in other stones (nero, jade, rose quartz, ice, chrome); in PINHEAD MODE every head turns gold and a disco ball drops in. N-O-S-E makes the giant bust sneeze (every head gets blown up the table); a spit-out starts BUMPER FRENZY (bumpers 1000, lightning between them); the ramp catches fire during combos. Each head has an ink outline and a contact shadow so it reads on the bright table. Hand-rolled 2D physics. Arcade initials + top 10 at game over.

`bust/arcade/leaderboard.js` stores scores in this browser. To make the board global, point it at a scores API (`window.BUST_SCORES_URL` or `?scores=<url>`): `GET <url>?game=<id>` returns `[{name, score, at}]` best first, `POST <url>` takes `{game, name, score}`.
- `fling.html` **Fling It**: throw the head around a china shop for 45 seconds and run up the bill (cannon-es).
- `sisyphus.html` **Sisyphus**: a guy pushes a 2 m marble head up a narrowing ridge; hold to push, steer to keep it balanced (an unstable balance with wind). Reach the temple and more hill appears.

Bust Bowling, PINHEAD and HEAD·INKO graduated to the BlockHead arcade in `bust/arcade/`; the old lab addresses redirect there (`vercel.json`). The other mockups stay here.

`bust/arcade/kit.js` (with `game.css` and `music.js`) is shared by the arcade games and these mockups: the head (split from `model/bust.glb` at the neck), the materials, cannon-es physics (the head is a sphere as far as physics knows), dust, sounds and the head's speech bubble. Add `?sound=0` to mute. The chisel page's end screen links to the three games.

Performance: every marble or stone pattern is computed once into a texture at load (`bakeStone` / `bakeUV` in `kit.js`), then drawn as a plain textured surface. Computing it per pixel every frame was what made the games run at about 7 fps. Resolution is capped at 1.5× and drops automatically if frames get slow. Each game measured about 3–9 ms of rendering per frame at 2160×1350.
