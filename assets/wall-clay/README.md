# The Wall clay asset pack

Three original climbing obstacles for a handmade stop-motion look. Each PNG is a separate, tightly cropped sprite with transparency. This pack supplies the artwork and suggested rig points.

![Sprite index with yellow grab points and cyan pivot and mount markers](rig-preview.jpg)

## Using the sprites

[manifest.json](manifest.json) lists each image, its native size, a pivot, and suggested grab points. Coordinates are normalized to the corresponding PNG, with origin at the upper-left. Convert each grab point to object-local pixels, then apply the same transform you use to draw its sprite. An attached hand should follow that transformed point as the object moves.

Set the relative sizes of the pieces before tuning jump distances. The PNG dimensions are export sizes and do not define world scale. The grab types describe intended hand or foot contact. The points and timings are starting values for playtesting.

## Clast · orbiting transfer

Use the lavender planet as the first platform and the coral planet as the destination. Start with the ring at 1.6× the lavender planet's width and the moon at about 0.35× that planet's width. Put the Saturn ring around the lavender planet. For depth, draw the upper half of the ring behind the planet and the lower half in front. Both halves share the complete ring's dimensions and pivot, so they rotate together. Treat the grab points on the complete ring as the shared rig.

Give the moon an orbit around the lavender planet. Rotate the moon's position around that planet's pivot while keeping its sprite upright, then move its grab points with it. Start with a slow orbit of about seven seconds and a safe moon transfer near the top of the arc. Keep the orbiting transfer readable before the player commits.

## Obscurafy · flash-revealed route

Use the camera body's `lens` and `shutter` mounts from the manifest. Start with the lens drawn at 52% of the body width and the shutter at 19%. The camera body is a fixed platform. The lens rim is a grab surface. Give the shutter a quick vertical squash around its pivot and pop the flash-burst sprite by the lens. Reveal a route of amber crimps for about four seconds, then fade the guide. Keep any already-grabbed contact available until the limb releases. For reduced motion, a steady reveal cue can replace the burst.

## Mowglis · weight-shift crossing

Place the rock jug below the canoe as the entry hold and use the paddle and life ring as separate transitions. Rotate the canoe as a single rigid assembly around its pivot. Let its grab points rotate with it. Ease it toward the side the player's weight loads, about 18 degrees to either side to start. A small wobble before it tips helps players read the motion. Put one exit within reach near each end of the tilt.

## Shared pieces

Use the clay jug as ordinary route filler. The chalk puff can mark a grab, a foot slip, or a landing. Keep these effects small enough that the underlying holds stay visible.
