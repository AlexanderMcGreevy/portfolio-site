# Clay lettering for The Climb

[Compare all three styles](preview.jpg)

| Atlas | Letter style |
|---|---|
| [Chalk Cream](chalk-cream.webp) | Rounded clay serifs with a warm cream finish |
| [Lavender Round](lavender-round.webp) | Puffy letters with deep lilac edges for big titles |
| [Terracotta Stamp](terracotta-stamp.webp) | Squared monospaced letters for route names and controls |

Each transparent WebP atlas has the same character coverage. The [manifest](manifest.json) includes uppercase and lowercase letters, numerals, printable ASCII punctuation, and additional accented characters and punctuation. Space has an advance and an empty rectangle.

## Drawing a line

Choose an atlas, maintain the pen’s x position, and place each glyph relative to a shared baseline. Its `rect` is the source rectangle in the sprite sheet. Draw it at `penX + offset[0] * scale`, `baselineY + offset[1] * scale`, using `scale = targetEmSize / emSize`. Then advance by `advance * scale`. For tighter spacing, apply the previous/current glyph pair’s `kerning` value to the pen before drawing. Advance the baseline by `lineHeight * scale` for a new line.

Keep meaningful UI labels available to assistive technology using ordinary text or an equivalent accessible name. The atlas entries can be loaded independently.

Outlines were drawn from [Bree Serif](https://github.com/google/fonts/tree/main/ofl/breeserif), [Lilita One](https://github.com/google/fonts/tree/main/ofl/lilitaone), and [Space Mono](https://github.com/google/fonts/tree/main/ofl/spacemono). The atlas artwork has custom clay texture and shading.
