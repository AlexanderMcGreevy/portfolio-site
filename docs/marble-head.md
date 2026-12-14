# The Bust (idea — mockups on the `bust-chisel` branch)

A marble statue of my own head on a plinth. Clicking it destroys it, and the destruction opens into a small 3D game in the spirit of slop3d.

- **Capture the head.** Scan my head into a 3D model with a phone photogrammetry or LiDAR app, or with Polycam or RealityScan. Clean it up and decimate it in Blender. Export it as compressed glTF (`.glb`) so it loads fast on the web.
- **Make it read as marble.** Remove the skin texture and use a white or grey marble material with subtle veining, a bit of subsurface or soft shading, and a rough, chipped edge at the neck. Put it on a plinth. Light it like a museum piece: one key light and soft shadow.
- **Pick the break.** Two options to decide between later:
  - *Explode:* the bust shatters into chunks (pre-fractured in Blender with Cell Fracture, or split in code) that fly outward with physics.
  - *Crumble:* each click cracks the plinth a little more until it gives way. The bust tips, falls, and breaks on the floor.
- **Hand off to the game.** The fall or explosion becomes the game's opening. Either the camera follows the pieces down into the game world, or the shards become the first level. Keep the transition seamless, with no hard cut to a new page.
- **Fit the site.** Use Three.js like `terrain3d.js`. Add a physics library (Rapier or cannon-es) only for the break and the game. Lazy-load the model and physics so they don't slow the rest of the portfolio. Keep a way back to the normal site one click away, as on The Wall.

Open questions: which break looks better, what the game actually is once it starts, and how heavy the scanned model can be before it hurts load time on phones.

## New direction: chisel me out (Dec 2026)

Start from a sealed block instead of a finished bust. Each click chisels it away to reveal the scanned head. On the last strike, or on a click on the head (still to decide), the head snaps off at the neck and falls, and that starts the game. Mockups are in `lab/bust/` with ten materials and effects (Carrara, Nero, granite, sandstone, plaster, ice, gold in rock, obsidian/magic, voxels, blueprint), both endings, an option to leave a rough base, and a choice of strike count. See `lab/bust/README.md`.

## Idea: fall through into the arcade (Dec 2026, not built yet)

After the head is chiselled out and knocked off, it hits the floor and cracks spread across it. Then the floor gives way, and the head drops through into an arcade on the floor below. The arcade is the game hub. For now it has three machines: **bowling**, **plinko** and **pinball** (PINHEAD). Pinball comes first; get it really good before building the arcade.

## The page (Dec 2026, on `bust-chisel` only)

`bust.html` (+ `bust/page.js`, `bust/arcade.js`) is the real page. It opens straight into the marble block, with a minimal gallery label on the left ("Untitled. Self-portrait (unfinished). Carrara marble. Please touch."). Nothing says what's under the floor; the room hints at it instead: a hairline crack near the plinth leaks pink and blue light, and once sound is on a muffled beat comes up through the floor, louder as the floor cracks. The last strike knocks the head off, it lands, cracks spread, the floor gives way and the head drops into The Basement: bowling, PINHEAD and HEAD·INKO. Each machine opens its game with `?from=arcade`, whose back link returns to `bust.html#arcade` (straight into the room). Not linked from the homepage yet.
