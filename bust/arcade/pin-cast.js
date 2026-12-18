// The shorts use an 800 x 450 stage. Keep the entire action safe on portrait screens.
export const ink = '#211731', cream = '#fff2d9', coral = '#ff5465', gold = '#ffce53', aqua = '#53e5d1';
export function ease(t, a, b) {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

export function stage(g, w, h, t, duration, draw) {
  const scale = Math.min(w / 800, h / 450);
  g.save();
  try {
    g.globalAlpha = ease(t, 0, .14) * (1 - ease(t, duration - .24, duration));
    g.fillStyle = '#100c1d'; g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2); g.scale(scale, scale); g.translate(-400, -225);
    g.beginPath(); g.rect(0, 0, 800, 450); g.clip();
    g.lineJoin = g.lineCap = 'round';
    draw(kit(g));
  } finally { g.restore(); }
}

function kit(g) {
  function paint(fill, stroke, width) {
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
  }
  function box(x,y,w,h,color,r=0,outline=0) {
    g.beginPath(); g.roundRect(x,y,w,h,r); paint(color,outline && ink,outline);
  }
  function oval(x,y,w,h,color,outline=0) {
    g.beginPath(); g.ellipse(x,y,w,h,0,0,Math.PI*2); paint(color,outline && ink,outline);
  }
  function path(points,fill,stroke,width=3) {
    g.beginPath(); g.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2) g.lineTo(points[i],points[i+1]);
    if(fill) g.closePath();
    paint(fill,stroke,width);
  }
  function line(color,width,...points) { path(points,null,color,width); }
  function title(word,x,y,size,k) {
    if(k<=0) return;
    g.save(); g.translate(x,y); g.rotate(-.065); g.scale(k*(1+.18*Math.sin(k*Math.PI)),k);
    g.font='italic 1000 '+size+'px Impact, Arial Black, sans-serif'; g.textAlign='center';
    g.strokeStyle=ink; g.lineWidth=12; g.strokeText(word,0,6);
    g.fillStyle=coral; g.fillText(word,0,6); g.lineWidth=7; g.strokeText(word,0,0);
    g.fillStyle=gold; g.fillText(word,0,0); g.restore();
  }
  // A pin's feet, hands and face all move independently. Positive dir looks right.
  // cry: a running clock for tears; point: the front hand points ahead instead of covering a laugh
  function actor(x,y,height,{dir=1,lean=0,step=0,mood='calm',hat,color=coral,talk=0,reach=0,cry=0,point=false}={}) {
    const stride=Math.sin(step), s=height/200;
    oval(x,y+2,43*s,7*s,'#1b102b50');
    g.save(); g.translate(x,y); g.scale(s*dir,s);
    for(const side of [-1,1]){
      const foot=side*(16+stride*12), lift=step?Math.max(0,side*Math.cos(step))*9:0;
      line(ink,6,side*14,-33,foot,-7-lift);
      oval(foot+3,-5-lift,12,6,color,3);
    }
    g.translate(0,-20-5*Math.abs(stride)); g.rotate(lean);
    // Contour, cool reflected shadow and twin enamel stripes.
    g.beginPath(); g.moveTo(-24,0);
    g.bezierCurveTo(-62,-68,-14,-77,-18,-126);
    g.bezierCurveTo(-42,-194,42,-194,18,-126);
    g.bezierCurveTo(14,-77,62,-68,24,0);
    g.closePath(); paint(cream,ink,4);
    g.save(); g.clip();
    path([-48,-179,-10,-179,-21,-145,-10,-109,-26,-49,-16,-9,42,-9,40,5,-50,5],'#d6c7db');
    box(-36,-117,72,10,coral); box(-36,-102,72,5,coral);
    g.restore();
    if(hat==='cap'){
      box(-30,-186,55,19,color,9,3); box(-23,-172,63,7,color,3,3);
      oval(-3,-187,5,3,cream,2);
    } else if(hat==='bow'){
      path([-36,-188,-3,-168,-5,-192,-32,-171],color,ink); oval(-20,-179,5,5,gold,2);
    } else if(hat==='quiff'){
      path([-26,-158,-31,-188,-18,-183,-14,-197,15,-187,31,-190,22,-168,-12,-171],color,ink);
    } else if(hat==='beanie'){
      box(-28,-190,55,24,color,12,3); box(-31,-175,62,10,color,4,3); oval(0,-193,8,7,gold,3);
    }
    const angry=mood==='angry', sad=mood==='sad', gross=mood==='gross', laugh=mood==='laugh';
    for(const d of [-1,1]){
      const ex=4+d*10;
      if(laugh) line(ink,3,ex-6,-149,ex,-155,ex+5,-149);
      else {
        oval(ex,-151,7,gross?4:9,'white',2);
        oval(ex+3,-150,3,gross?3:5,ink);
      }
      const tilt=angry?-6:sad?5:gross?d*4:0;
      line(ink,3,ex-d*6,-162-tilt/2,ex+d*5,-162+tilt/2);
    }
    if(cry) for(const d of [-1,1]){
      const k=(cry*1.3+(d+1)*.31)%1;
      g.save(); g.globalAlpha*=1-k; oval(4+d*10+d*4,-140+k*58,3.5,5+2*k,aqua,1.5); g.restore();
    }
    if(laugh||talk>0) {
      oval(5,-133,10,laugh?9:3+6*talk,ink); oval(5,-130,5,2,coral);
    } else if(gross) line(ink,3,-7,-134,0,-138,6,-135,12,-138,17,-136);
    else line(ink,3,-4,-134,5,-134+(sad||angry?-4:4),13,-135);
    for(const d of [-1,1]){
      const raised=d===1 && (point||laugh||angry||gross||reach);
      const hx=raised?(point?86:laugh?18:angry?78:gross?57:70):d*(42-stride*10);
      const hy=raised?(point?-112:laugh?-125:angry?-105-talk*18:gross?-89:-56+reach):-36;
      line(ink,6,d*27,-78,d*52,-65,hx,hy);
      if(raised && point) line(ink,5,hx,hy,hx+17,hy-4);
      oval(hx,hy,9,9,cream,3);
    }
    if(hat==='tie') path([-10,-97,10,-97,5,-85,13,-48,0,-35,-12,-48,-5,-85],color,ink);
    g.restore();
  }
  return {box,oval,path,line,title,actor};
}
