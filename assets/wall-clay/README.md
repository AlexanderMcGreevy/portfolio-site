# The Wall clay asset pack

The Wall's handmade clay sprite library spans tiny footholds, gym holds, tabletop contraptions, and landmarks. Every portfolio project has an asset entry.

- [Clay lettering](lettering/README.md) has three alphabets with sprite coordinates, spacing, and baseline metrics.
- [Library contact sheet](library-preview.jpg) shows the expansion, including the baby-head hold, its clay colors, and angled views.
- [Portfolio mechanisms sheet](mechanisms-preview.jpg) shows the second set of project obstacles and moving parts.
- [Studio, trail, and device props](studio-trail-preview.jpg) shows the new project holds and large landmarks.
- [White Mountains dawn](backgrounds/white-mountains-dawn.webp) and [Harbor Lights dusk](backgrounds/harbor-lights-dusk.webp) are full-screen scene backgrounds.
- [Angle studies](angles-preview.jpg) show the planet, camera, and canoe from different sides.
- [Scale lineup](scale-preview.jpg) compares handholds, footholds, and oversized objects at their proposed in-game sizes.
- [Project index](project-index.md) links each portfolio project to its pieces.
- [Starter rig preview](rig-preview.jpg) shows the first three obstacles with their grab, pivot, and mount markers.

## Using the sprites

[manifest.json](manifest.json) lists each image, its native size, suggested world size, a pivot, and any suggested grab points. The first set uses PNG; the expansion uses transparent WebP. Coordinates are normalized to the corresponding PNG, with origin at the upper-left. The same coordinates apply to the WebP sprites. Convert each grab point to object-local pixels, then apply the same transform you use to draw its sprite. An attached hand should follow that transformed point as the object moves.

Use `worldSize` as the proposed width and height with the standing climber set to 100 game units tall. The toe chip is 10 units across and the Presidential Ridge is 680 units wide. Image dimensions describe the source files. Tune jump distances after choosing the world scale. The grab types describe intended hand or foot contact. The points and timings are starting values for playtesting.

## Alternate views

A `variantOf` entry points to the original sprite. Use the views for fixed perspectives or discrete pose swaps. For continuous motion, rotate or translate the rigged sprite and its grab points together. Place view-specific grabs when using an alternate silhouette for gameplay.

The baby-head set includes a reference-matched mint sprite, two three-quarter views, and blue, yellow, and magenta colorways. Use the forehead as a sloper and the cheeks as pinches. Use the mint sprite’s `scalePresets.giant` to make a climbable landmark.

## Extra moving pieces

Start the wheel and cog at their center pivots. Use the beam's axle for weight shifts and the trapeze and pendulum's upper pivots for swings. The brake lever can act as the wheel's stop trigger. Treat each piece as a rigid sprite with object-local grab points. For spring and bounce props, squash around the lower pivot before the rebound.

## Clast · orbiting transfer

[Download the lavender planet GLB](models/clast-lavender.glb) · [Front and three-quarter renders](models/clast-lavender-preview.jpg)

The GLB embeds a lavender base-color texture and material tint. The model has its pivot at the planet center, a nominal diameter of 2 model units, and a +Z front. The three handholds and lower foothold are named children of the `clast_planet` root. Rotate that root to carry the handholds with the mesh. The rear surface and crater depths are sculpted estimates based on the sprite.

Use the lavender planet as the first platform and the coral planet as the destination. Start with the ring at 1.6× the lavender planet's width and the moon at about 0.35× that planet's width. Put the Saturn ring around the lavender planet. For depth, draw the upper half of the ring behind the planet and the lower half in front. Both halves share the complete ring's dimensions and pivot, so they rotate together. Treat the grab points on the complete ring as the shared rig.

Give the moon an orbit around the lavender planet. Rotate the moon's position around that planet's pivot while keeping its sprite upright, then move its grab points with it. Start with a slow orbit of about seven seconds and a safe moon transfer near the top of the arc. Keep the orbiting transfer readable before the player commits.

## Obscurafy · flash-revealed route

Use the camera body's `lens` and `shutter` mounts from the manifest. Start with the lens drawn at 52% of the body width and the shutter at 19%. The camera body is a fixed platform. The lens rim is a grab surface. Give the shutter a quick vertical squash around its pivot and pop the flash-burst sprite by the lens. Reveal a route of amber crimps for about four seconds, then fade the guide. Keep any already-grabbed contact available until the limb releases. For reduced motion, a steady reveal cue can replace the burst.

## Mowglis · weight-shift crossing

Place the rock jug below the canoe as the entry hold and use the paddle and life ring as separate transitions. Rotate the canoe as a single rigid assembly around its pivot. Let its grab points rotate with it. Ease it toward the side the player's weight loads, about 18 degrees to either side to start. A small wobble before it tips helps players read the motion. Put one exit within reach near each end of the tilt.

## Portfolio mechanisms

The `assemblies` entries in [manifest.json](manifest.json) suggest how to attach separate 2D parts. Match the child sprite’s pivot to the named mount on the base, after applying its world size. Players holding the part should follow that part’s transform.

- **Clast lock gate.** Hang the padlock across the phone frame and swing the key into reach. The stepped progress drum can serve as a separate rotating transfer.
- **Obscurafy film feed.** Mount the reel over the film ladder. A pull of the shutter arm can move the tile stack exactly one frame height.
- **Marina drawbridge.** Place the deck’s left pivot on the tower hinge and lower it with the separate winch. Use the fender drum and buoy for a route below the deck.
- **EcoPrompt meter.** Attach the needle’s tail to the center axle of the gauge. Its tip can carry a temporary foothold as the dial moves.
- **South Peak lift.** Sway the climbing cabin below its hanging bracket while translating it past the pylon’s ledges.

## Shared pieces

Use the clay jug as ordinary route filler. The chalk puff can mark a grab, a foot slip, or a landing. Keep these effects small enough that the underlying holds stay visible.

## Backgrounds and screen effects

The `backgrounds` array lists full-screen images. Size them to cover the viewport and place the climbing route on top. The lighthouse beam, wind gust, splash, and impact burst are transparent overlays with suggested placement sizes and pivots. The beam's offset pivot sits near its narrow end for a lighthouse sweep. Draw these effects separately so they can move or fade without changing the wall.

The ticket booth, lantern cage, and camp bell have suggested long edges of 520, 410, and 390 game units. Use them as landmarks alongside smaller handholds. The scale reference is a 100-unit standing climber.

## Repeating walls

The `wallTiles` entries point to 512-pixel square materials that repeat horizontally and vertically. Keep the route and handholds on top as separate objects. [Tiled wall preview](wall-tiles-preview.jpg)

## Procedural gym holds

The `proceduralHoldPool` in the manifest groups ordinary climbing grips by type. Each ID resolves to a transparent sprite, a suggested world size, and one or more grab points. The sizes range from small toe chips to large volumes. Treat the points as placement hints and rotate them with the sprite. For a reachable route, place a sequence of hand and foot contacts first, then choose artwork from the matching pools. [Gym hold contact sheet](procedural-holds-preview.jpg)
