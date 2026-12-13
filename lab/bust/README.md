# The Bust: chisel mockups (lab)

I'm sealed inside a block. Clicking chisels it away. When the last stone comes off, the head breaks off at the neck and falls, which is where a game would start. This is a test page and nothing on the site links to it.

- `index.html`: a live viewer plus a picker for the look, the ending, the base, the strike count and sound.
- `chisel.html?v=<look>`: one mockup. Options: `end=last|click`, `base=0|1`, `n=<strikes>`, `sound=0`, `neck=<m>` (break height), `res=<grid>` (carving resolution, default 88), `auto=<strikes>` (pre-carve), `bare` (no HUD).
- `chisel.js`: everything else. It uses the scan from `../scan/model/greevy.glb` and three@0.160 from jsDelivr.

Looks: `carrara`, `nero`, `granite`, `sandstone`, `plaster`, `ice`, `gold`, `magic`, `voxel`, `blueprint`.

How the carving works: an unsigned distance field to the bust surface is built on an 88³ grid at load. The block is `min(box, T - distance)`, drawn with three's MarchingCubes (or as cubes for `voxel`). Each strike lowers `T` in a crater around the hit and slightly everywhere else, so the figure is fully revealed after `n` strikes wherever you click. The last strike clears what's left. The head and shoulders are the same mesh clipped at `neck`, and the head falls with simple rigid-body physics.
