# The Bust (idea — not started)

A marble statue of my own head on a plinth. Clicking it destroys it, and the destruction opens into a small 3D game in the spirit of slop3d.

- **Capture the head.** Scan my head into a 3D model with a phone photogrammetry or LiDAR app, or with Polycam or RealityScan. Clean it up and decimate it in Blender. Export it as compressed glTF (`.glb`) so it loads fast on the web.
- **Make it read as marble.** Remove the skin texture and use a white or grey marble material with subtle veining, a bit of subsurface or soft shading, and a rough, chipped edge at the neck. Put it on a plinth. Light it like a museum piece: one key light and soft shadow.
- **Pick the break.** Two options to decide between later:
  - *Explode:* the bust shatters into chunks (pre-fractured in Blender with Cell Fracture, or split in code) that fly outward with physics.
  - *Crumble:* each click cracks the plinth a little more until it gives way. The bust tips, falls, and breaks on the floor.
- **Hand off to the game.** The fall or explosion becomes the game's opening. Either the camera follows the pieces down into the game world, or the shards become the first level. Keep the transition seamless, with no hard cut to a new page.
- **Fit the site.** Use Three.js like `terrain3d.js`. Add a physics library (Rapier or cannon-es) only for the break and the game. Lazy-load the model and physics so they don't slow the rest of the portfolio. Keep a way back to the normal site one click away, as on The Wall.

Open questions: which break looks better, what the game actually is once it starts, and how heavy the scanned model can be before it hurts load time on phones.
