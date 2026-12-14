// All four openings use the same materials, lighting and black room.
// The eye point, distance to the plinth and typography change.
const look = document.documentElement.dataset.intro;
export function framingFor(w,h) {
  const wide = w/h > 1.1;
  const framing = {
    veil:    [[.691,.497,1.35,.366,.32],[.50,.616,1.61,.406,.31]],
    split:   [[.500,.481,1.47,.342,.14],[.50,.50,1.58,.418,.15]],
    gallery: [[.500,.548,1.88,.395,.30],[.50,.552,1.91,.506,.30]],
    close:   [[.682,.606,1.035,.348,.285],[.50,.662,1.42,.354,.28]],
    base:    [[.710,.500,1.32,.420,0],[.50,.65,1.60,.42,0]],
  };
  const [x,y,scale,width,yaw] = framing[look || 'base'][wide ? 0 : 1];
  return {x,y,scale,width,yaw};
}

export function lightGallery(key,rim,hemi,fill,scene,renderer) {
  key.color.setHex(0xfff3e2); key.intensity=3.33;
  key.position.set(-2.6,3.9,1.08);
  rim.color.setHex(0xf8ebd9); rim.intensity=1.34;
  rim.position.set(2,2.3,-2.35);
  fill.color.setHex(0xcfc6ba); fill.intensity=.16;
  hemi.intensity=.09;
  scene.environmentIntensity=.29;
  renderer.toneMappingExposure=.745;
}

export function backdrop() {
  const c = document.createElement('canvas');
  const aspect = Math.max(1,innerWidth)/Math.max(1,innerHeight);
  const w = c.width = Math.max(1,Math.round(1540*Math.min(1,aspect)));
  const h = c.height = Math.max(1,Math.round(1540*Math.min(1,1/aspect)));
  const ctx=c.getContext('2d');
  const frame=framingFor(w,h);
  const x = w*frame.x, y = h*(frame.y-.053);
  const r = Math.min(h*.596/frame.scale,w*.55);
  let seed=7329;
  const rand=() => (seed = seed*16807 % 2147483647)/2147483647;
  ctx.fillStyle='#060606'; ctx.fillRect(0,0,w,h);
  const wash=ctx.createRadialGradient(x,y,0,x,y,1.75*r);
  wash.addColorStop(0,'#514c44'); wash.addColorStop(.45,'#252320');
  wash.addColorStop(.79,'#0d0d0c'); wash.addColorStop(1,'#070707');
  ctx.fillStyle=wash; ctx.fillRect(0,0,w,h);
  if (look === 'gallery') {
    // Distant flat back wall and two unlit returns in perspective.
    const edge = Math.max(.085*w,.5*w-.84*h), roof = .166*h, ground = .758*h;
    ctx.save();
    ctx.beginPath(); ctx.rect(edge,roof,w-2*edge,ground-roof); ctx.clip();
    const overhead=ctx.createLinearGradient(0,roof,0,ground);
    overhead.addColorStop(0,'#0c0b0ae8');
    overhead.addColorStop(.6,'#18181670'); overhead.addColorStop(1,'#5d585039');
    ctx.fillStyle=overhead; ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#00000039';
    for(let i=1;i<6;i++)ctx.fillRect(edge+(w-2*edge)*i/6,roof,1,ground-roof);
    ctx.restore();
    for(let i=0;i<2;i++){
      ctx.save();
      if (i) { ctx.translate(w,0); ctx.scale(-1,1); }
      const wall=ctx.createLinearGradient(0,0,edge,0);
      wall.addColorStop(0,'#060606');wall.addColorStop(1,'#171715');
      ctx.fillStyle=wall; ctx.beginPath();ctx.moveTo(0,roof-edge*.41);
      ctx.lineTo(edge,roof); ctx.lineTo(edge,ground); ctx.lineTo(0,ground+edge*.29);
      ctx.closePath();ctx.fill();ctx.restore();
    }
  } else {
    ctx.save(); ctx.translate(x,y); ctx.rotate(.46);
    const rays=ctx.createLinearGradient(-r,0,.54*r,0);
    for(const [t,a] of [[0,0],[.32,.027],[.38,.093],[.83,.015],[1,0]]) rays.addColorStop(t,'rgba(242,225,204,'+a+')');
    ctx.fillStyle=rays; ctx.fillRect(-w,-2*h,2*w,4*h); ctx.restore();
  }
  const shade=ctx.createLinearGradient(0,0,0,h);
  for(const [t,a] of [[0,'ac'],[.26,'08'],[.61,'00'],[.82,'e9'],[1,'ff']]) shade.addColorStop(t,'#060606'+a);
  ctx.fillStyle=shade; ctx.fillRect(0,0,w,h);
  const img=ctx.getImageData(0,0,w,h);
  for(let i=0;i<img.data.length;i+=4){
    const grain=(rand()-.5)*6;
    for(let j=0;j<3;j++)img.data[i+j]+=grain;
  }
  ctx.putImageData(img,0,0);
  for(let i=0;i<82;i++){
    const ax=x+(rand()-.5)*1.9*r, ay=y+(rand()-.5)*2.05*r;
    ctx.fillStyle='rgba(253,245,220,'+(.04+rand()*.27)+')';
    ctx.beginPath();ctx.arc(ax,ay,rand()*1.34,0,Math.PI*2);ctx.fill();
  }
  return c;
}
