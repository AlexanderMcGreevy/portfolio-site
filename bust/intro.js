// Optional treatments of the same opening. The normal route keeps the original.
export const introLook = document.documentElement.dataset.intro;

export function lightGallery(key, rim, hemi, fill, scene, renderer) {
  // Same Carrara material throughout. Only the angle and color of light change.
  const settings = {
    veil:     [0xffeed6, 3.65, 0xffd8a1, 1.28, 0xbaa487, .18, .34, .76],
    ash:      [0xeeeadd, 3.24, 0xdbe5dd, 1.34, 0x90a099, .17, .24, .72],
    umber:    [0xffe0b6, 3.08, 0xffbd70, 1.63, 0xdea467, .23, .22, .77],
    vault:    [0xfff1df, 3.14, 0xffdda6, 1.72, 0xe3d0bc, .16, .27, .76],
    still:    [0xe6efff, 3.10, 0xbad9ff, 2.20, 0x8192b5, .20, .31, .79],
    darkroom: [0xffe5d2, 3.12, 0xff210b, 2.30, 0xff391b, .28, .26, .75],
  };
  const [warm, power, edge, edgePower, bounce, soft, ambient, exposure] = settings[introLook];
  key.color.setHex(warm); key.intensity = power;
  key.position.set(introLook === 'darkroom' ? 2.3 : -2.4, 3.9, 1.18);
  if (introLook === 'ash') key.position.set(-3.5,3.35,.75);
  if (introLook === 'umber') key.position.set(-2.8,4.65,.81);
  if (introLook === 'vault') key.position.set(-2.12,4.5,.95);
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
  } else if (introLook === 'ash') {
    wash(x,y,r*1.96,[[0,'#51534c'],[.45,'#272925'],[.85,'#0c0f0d'],[1,'#090b0b']]);
    // Two strips of pale light through a high window.
    ctx.save(); ctx.translate(x,y); ctx.rotate(.64);
    const shafts = ctx.createLinearGradient(-.98*r,0,.83*r,0);
    for (const [t,a] of [[0,0],[.22,0],[.3,.14],[.52,.082],[.55,.015],[.59,0],[.65,.043],[.78,0],[1,0]]) {
      shafts.addColorStop(t,'rgba(246,247,217,'+a+')');
    }
    ctx.fillStyle = shafts; ctx.fillRect(-w,-2*h,2*w,4*h); ctx.restore();
  } else if (introLook === 'umber') {
    wash(x,y+.23*r,r*1.95,[[0,'#795034'],[.34,'#553826'],[.73,'#221713'],[1,'#100c0a']]);
    wash(x-.41*r,y-.08*r,1.31*r,[[0,'#ffdb9b68'],[.56,'#deb1742b'],[1,'#cd9c6000']]);
    // Narrow, low light on the back wall.
    const horizon = ctx.createLinearGradient(0,y-.55*r,0,y+.68*r);
    horizon.addColorStop(0,'#ffb15b00'); horizon.addColorStop(.85,'#eaae7321'); horizon.addColorStop(1,'#df945700');
    ctx.fillStyle = horizon; ctx.fillRect(0,0,w,h);
  } else if (introLook === 'vault') {
    wash(x,y,r*2.1,[[0,'#39312a'],[.6,'#1a1613'],[1,'#0d0b09']]);
    const radius = Math.min(r*.854,w*.484);
    const spring = wide ? h*.425 : y-.22*r;
    function arch(size,fill,stroke) {
      ctx.beginPath(); ctx.moveTo(x-size,h); ctx.lineTo(x-size,spring);
      ctx.arc(x,spring,size,Math.PI,2*Math.PI);
      ctx.lineTo(x+size,h);
      ctx.fillStyle=fill; ctx.fill();
      ctx.strokeStyle=stroke; ctx.lineWidth=1.3; ctx.stroke();
    }
    arch(radius*1.043,'#17130f','#4b4031');
    arch(radius,'#0e0c0b','#635541');
    ctx.save(); ctx.clip();
    wash(x,y,r*1.27,[[0,'#a99270'],[.5,'#534637'],[.82,'#251e17'],[1,'#100f0e']]);
    ctx.restore();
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
  if (['veil','ash','umber','vault'].includes(introLook)) for(let i=0;i<128;i++) {
    const ax = x + (rand()-.5)*1.84*r;
    const ay = y + (rand()-.5)*2.05*r;
    ctx.fillStyle = 'rgba(255,236,190,' + (.06+rand()*.37) + ')';
    ctx.beginPath(); ctx.arc(ax,ay,rand()*1.4,0,Math.PI*2); ctx.fill();
  }
  return c;
}
