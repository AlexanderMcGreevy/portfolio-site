// Run from the repo root with Node and ImageMagick after replacing gallery art.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
global.window = {};
require('../content.js');
const dir = 'assets/cache/thumbs', thumbs = {};
fs.mkdirSync(dir, {recursive:true});
for (const project of window.CONTENT.projects) {
  if (project.public === false) continue;
  const shots = project.shots || (project.shot ? [project.shot] : []);
  const first = shots[0];
  if (!first) continue;
  const phones = shots.filter(s => !['browser','logo'].includes(s.kind));
  const shown = first.kind === 'browser' ? [first] : first.kind === 'logo'
    ? [first, ...(phones.length ? phones.slice(0,2) : shots.filter(s => s.kind === 'browser').slice(0,1))]
    : phones.slice(0,3);
  for (const {src, kind} of shown) {
    if (!/^img\/projects\/[\w-]+\.jpg$/.test(src) || thumbs[src]) continue;
    const width = kind === 'browser' ? 800 : kind === 'logo' ? 320 : 360;
    const bytes = execFileSync('magick',[src,'-resize',width+'x>','-strip','-quality','86','webp:-']);
    if (bytes.length >= fs.statSync(src).size) continue;
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0,12);
    thumbs[src] = dir+'/'+hash+'.webp';
    fs.writeFileSync(thumbs[src], bytes);
  }
}
fs.writeFileSync('data/project-thumbs.js','window.PROJECT_THUMBS = '+JSON.stringify(thumbs,null,2)+';\n');
