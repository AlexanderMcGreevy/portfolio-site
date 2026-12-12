# Scan FX (lab)

A phone scan of me rendered twenty ways. Test page only: nothing on the site links here.

- `index.html`: the gallery, one section per part of the site (museum, the Climb, magic, code, the Wall), with a live viewer at the top.
- `viewer.html?fx=<look>`: renders one look. Add `&orbit` to drag the figure around, `&live` to animate and slowly spin, and `&w=`/`&h=` to set the canvas size (default 1200x1500).
- `fx.js`: every look. Each one is an entry in `LOOKS`, built on a single three.js scene (three@0.160 from jsDelivr).
- `model/greevy.glb`: the scan with the room removed, smoothed, simplified to 68k triangles and compressed (meshopt + WebP texture), 750 KB. `model/greevy-lowpoly.glb` (2.7k triangles) is only used by the low-poly look.
- `img/`: stills (960x1200 WebP) and turntables (`turn-*.webp`), rendered at full resolution from the unsimplified mesh.

Looks: `stone-carrara`, `stone-nero`, `stone-gold`, `stone-granite`, `stone-sandstone`, `stone-plaster`, `topo`, `sketch`, `watercolor`, `slices`, `magic`, `constellation`, `ascii`, `points`, `blueprint`, `thermal`, `voxel`, `comic`, `riso`, `lowpoly`.
