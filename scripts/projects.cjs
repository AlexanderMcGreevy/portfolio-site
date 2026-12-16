// Run from the root after editing content.js. Generate crawlable pages without a runtime dependency.
const fs = require('node:fs');
global.window = {};
require('../content.js');
const base = 'https://alexmcgreevy.com/';
const urls = ['','climb.html','bust.html'];
const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fonts = fs.readFileSync('index.html','utf8').match(/assets\/cache\/fonts\/type-[\da-f]+\.css/)[0];
for (const p of window.CONTENT.projects.filter(p=>p.public === true)) {
  if (!/^[a-z0-9-]+$/.test(p.id)) throw Error('Invalid project ID');
  const path = 'projects/'+p.id+'.html';
  urls.push(path);
  const shots = p.shots || (p.shot ? [p.shot] : []);
  const preview = shots.find(s=>s.kind==='browser') || shots.find(s=>/\.jpg$/.test(s.src));
  const title = esc(p.title)+' · Alexander McGreevy';
  const links = (p.links || []).map(([label,url])=>'<a href="'+esc(url)+'">'+esc(label)+' ↗</a>').join('');
  const pictures = shots.map((s,i)=>'<figure class="'+(s.kind==='browser'?'wide':'')+'"><a href="../'+esc(s.src)+'"><img '+(i?'loading="lazy" ':'')+'src="../'+esc(s.src)+'" alt="'+esc(s.alt || p.title)+'"></a><figcaption>'+esc(s.alt)+'</figcaption></figure>');
  const html = [
    '<!doctype html>','<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>'+title+'</title>',
    '<link rel="canonical" href="'+base+path+'">',
    '<meta name="description" content="'+esc(p.one)+'">',
    '<meta property="og:type" content="website">',
    '<meta property="og:title" content="'+title+'">',
    '<meta property="og:description" content="'+esc(p.one)+'">',
    '<meta property="og:url" content="'+base+path+'">',
    '<meta property="og:image" content="'+base+esc(preview?.src || 'img/og.jpg')+'">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="stylesheet" href="../'+fonts+'">',
    '<link rel="stylesheet" href="style.css">',
    '<script defer src="share.js"></script></head><body><main>',
    '<nav><a href="../index.html#p-'+p.id+'">← All projects</a><span>Alexander McGreevy</span></nav>',
    '<header><small>'+esc(p.when)+'</small><h1>'+esc(p.title)+'</h1><p>'+esc(p.one)+'</p>',
    '<div class="links">'+links+'<button type="button" hidden id="share" aria-live="polite">Share project</button></div></header>',
    ...[p.award,p.what,p.role].filter(Boolean).map(t=>'<p>'+esc(t)+'</p>'),
    '<ul>'+(p.stack || []).map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>',
    '<div class="shots">'+pictures.join('\n')+'</div>',
    '</main></body></html>'
  ];
  fs.writeFileSync(path,html.join('\n')+'\n');
}
fs.writeFileSync('sitemap.xml',['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',...urls.map(u=>'  <url><loc>'+base+u+'</loc></url>'),'</urlset>',''].join('\n'));
