// Three optional treatments of the same opening. The normal route keeps the original.
export const introLook = document.documentElement.dataset.intro;

export function lightGallery(key, rim, hemi, fill, scene, renderer) {
  // Same Carrara material throughout. Only the angle and color of light change.
  const settings = {
    veil:     [0xffeed6, 3.65, 0xffd8a1, 1.28, 0xbaa487, .18, .34, .76],
    still:    [0xe6efff, 3.10, 0xbad9ff, 2.20, 0x8192b5, .20, .31, .79],
    darkroom: [0xffe5d2, 3.12, 0xff210b, 2.30, 0xff391b, .28, .26, .75],
  };
  const [warm, power, edge, edgePower, bounce, soft, ambient, exposure] = settings[introLook];
  key.color.setHex(warm); key.intensity = power;
  key.position.set(introLook === 'darkroom' ? 2.3 : -2.4, 3.9, 1.18);
  rim.color.setHex(edge); rim.intensity = edgePower;
  rim.position.set(introLook === 'darkroom' ? -2 : 2,2.35,-2.35);
  fill.color.setHex(bounce); fill.intensity = soft;
  hemi.intensity = .11;
  scene.environmentIntensity = ambient;
  renderer.toneMappingExposure = exposure;
}

export function backdrop() {
  const c = document.createElement('canvas');
  const aspect = innerWidth / Math.max(1,innerHeight), wide = aspect > 1.1;
  const w = c.width = Math.round(1450*Math.min(1,aspect));
  const h = c.height = Math.round(1450*Math.min(1,1/aspect));
  const ctx = c.getContext('2d');
  const x = w * (wide && introLook !== 'still' ? .675 : .5);
  const y = h * (wide ? .46 : .57);
  const r = Math.min(.43*h,.52*w);
  let seed = 450;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function wash(x,y,r,colors) {
    const gradient = ctx.createRadialGradient(x,y,0,x,y,r);
    for (const [t,color] of colors) gradient.addColorStop(t,color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,w,h);
  }
  ctx.fillStyle = '#080808';
  ctx.fillRect(0,0,w,h);
  if (introLook === 'veil') {
    wash(x,y,r*1.68,[[0,'#5a5144'],[.48,'#302b25'],[1,'#0d0c0b']]);
    // Oblique gallery skylight.
    ctx.save(); ctx.translate(x,y); ctx.rotate(.44);
    const rays = ctx.createLinearGradient(-.79*r,0,.48*r,0);
    for (const [t,color] of [[0,'#fff2cd00'],[.29,'#ffe6b414'],[.39,'#fff2cd2b'],[.77,'#ffe5b40a'],[1,'#fff2cd00']]) rays.addColorStop(t,color);
    ctx.fillStyle = rays;
    ctx.fillRect(-w,-2*h,2*w,4*h); ctx.restore();
  } else if (introLook === 'still') {
    wash(x,y,r*1.8,[[0,'#58606c'],[.37,'#27313f'],[.66,'#10151b'],[1,'#07090d']]);
    wash(x,y+.027*h,Math.min(.324*h,.476*w),[[0,'#353e47'],[.89,'#19202a'],[.966,'#252f3b'],[.988,'#69798a'],[.996,'#8796a3'],[1,'#9cabc000']]);
  } else {
    wash(x,y,r*1.8,[[0,'#971e0c'],[.47,'#52120c'],[.81,'#1e0b09'],[1,'#0d0909']]);
    const door = ctx.createLinearGradient(0, y-r, 0, y+r);
    door.addColorStop(0,'#4c080500'); door.addColorStop(.28,'#a01c10'); door.addColorStop(.76,'#ed3016'); door.addColorStop(1,'#610f09');
    ctx.fillStyle = door;
    ctx.fillRect(x-.78*r,y-r,.78*r*2,2.1*r);
  }
  const shade = ctx.createLinearGradient(0,0,0,h);
  const end = introLook === 'still' ? '#06090e' : '#0b0909';
  for (const [t,a] of [[0,'a0'],[.26,'06'],[.6,'00'],[.84,'e3'],[1,'ff']]) shade.addColorStop(t,end+a);
  ctx.fillStyle = shade; ctx.fillRect(0,0,w,h);
  const img = ctx.getImageData(0,0,w,h);
  for (let i=0;i<img.data.length;i+=4) {
    const grain = (rand()-.5)*7;
    for(let j=0;j<3;j++) img.data[i+j] += grain;
  }
  ctx.putImageData(img,0,0);
  if (introLook === 'veil') for(let i=0;i<128;i++) {
    const ax = x + (rand()-.5)*1.84*r;
    const ay = y + (rand()-.5)*2.05*r;
    ctx.fillStyle = 'rgba(255,236,190,' + (.06+rand()*.37) + ')';
    ctx.beginPath(); ctx.arc(ax,ay,rand()*1.4,0,Math.PI*2); ctx.fill();
  }
  return c;
}
