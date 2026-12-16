// Run from the repository root with Node and ImageMagick after gallery changes.
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
global.window = {};
require('../content.js');
const dir = 'assets/cache/gallery', map = {};
fs.mkdirSync(dir,{recursive:true});
for (const p of window.CONTENT.projects) {
  if (p.public === false) continue;
  for (const {src} of p.shots || (p.shot ? [p.shot] : [])) {
    if (!src || src.endsWith('.svg') || map[src]) continue;
    const data = execFileSync('magick',[src,'-thumbnail','108x108>','-strip','-quality','74','webp:-']);
    const hash = createHash('sha256').update(data).digest('hex').slice(0,12);
    map[src] = dir+'/'+hash+'.webp';
    fs.writeFileSync(map[src],data);
  }
}
fs.writeFileSync('data/gallery.js','window.galleryThumbs = '+JSON.stringify(map,null,2)+';\n');
