/* summit-ink.js: paints the summit as a page from a field sketchbook, in one full-screen pass over the 3D scene (colour +
   depth). Pen lines over loose watercolour that never quite stays inside them.
   Every mark is placed from the world position behind the pixel (rebuilt from depth), so it stays on the rock it was
   drawn on as you turn, instead of sliding over the scene like a filter. The sky is painted here too, from the view
   direction. One palette per sky (storm / sunset / aurora); summit.html blends them on a change. Night is dark paper.
   I'm out on the cone in my own colours. */
window.SummitInk=(()=>{
'use strict';
const COMMON=`
precision highp float;
uniform sampler2D tC,tD,tN,tF,tM,tMD;uniform vec2 res,proj;uniform float time,dpr,lf,meOn,nite,expo,storm,sunK,flash;
uniform mat3 camR;uniform vec3 camP,sunD;uniform vec3 pal[12];varying vec2 vUv;
float sqr(float x){return x*x;}   /* not pow(x,2.): GLSL leaves that undefined below zero, and some phones draw black */
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
float n1(vec2 p){return texture2D(tN,p/256.).r;}
float fbm(vec2 p){return texture2D(tF,p/256.).r;}
float W(vec2 uv){float d=texture2D(tD,uv).r;return d>.99999?1e6:exp2(d*lf)-1.;}
vec3 V3(vec2 uv,float w){return vec3((uv*2.-1.)*proj*w,-w);}
/* what's behind this pixel: view depth, world position (the sign is the origin), world normal, view direction */
float gW;vec3 gP,gN,gV;
void surface(vec2 uv){vec2 px=1./res;float w=W(uv);gW=w;
  float r=W(uv+vec2(px.x,0.)),l=W(uv-vec2(px.x,0.)),u=W(uv+vec2(0.,px.y)),d=W(uv-vec2(0.,px.y));vec3 p=V3(uv,w);
  vec3 dx=abs(r-w)<abs(w-l)?V3(uv+vec2(px.x,0.),r)-p:p-V3(uv-vec2(px.x,0.),l),dy=abs(u-w)<abs(w-d)?V3(uv+vec2(0.,px.y),u)-p:p-V3(uv-vec2(0.,px.y),d);
  gP=camP+camR*p;gN=camR*normalize(cross(dx,dy));gV=normalize(camR*vec3((uv*2.-1.)*proj,-1.));}
/* outlines. x: where something stands in front of something else; y: creases on one surface */
vec2 edges(vec2 uv,float rad){vec2 o=rad/res;float w=W(uv),l=W(uv-vec2(o.x,0.)),r=W(uv+vec2(o.x,0.)),d=W(uv-vec2(0.,o.y)),u=W(uv+vec2(0.,o.y));
  float mx=max(max(l,r),max(d,u)),sil=smoothstep(.10,.34,log2(max(mx,1e-3)/max(w,1e-3))),iw=1./w;
  float lap=(abs(1./l+1./r-2.*iw)+abs(1./d+1./u-2.*iw))*min(w,1e5);
  return w>9e5?vec2(0.):vec2(sil,smoothstep(.022,.1,lap/(1.+w/90.)));}
/* clouds on a flat deck far above, so they flatten toward the horizon, and thin out into clear haze just over it (from
   up here the ranges sit below eye level, so there's sky down there with no deck above it) */
float deck(vec3 v,float s){vec2 q=v.xz/(max(v.y,0.)+.2)*s+vec2(time*.05,0.);return mix(.28,fbm(q*vec2(1.,1.5)+3.),smoothstep(.015,.13,v.y));}
/* noise round the compass, blended across due south where the angle wraps, so there's no seam */
float ring(float az,float k,float y){return mix(fbm(vec2(az*k,y)),fbm(vec2((az-6.28319)*k,y)),smoothstep(2.3,3.1416,az));}
/* 1 on the summit sign, 0 elsewhere: the lettering has to read */
float signAt(float w,vec3 P,vec3 N){return smoothstep(2.6,1.7,length(P.xz))*step(w,60.)*smoothstep(.35,.2,abs(N.y));}
float grain(vec2 s){return n1(s*.9)*.5+n1(s*.37+9.)*.5;}
vec3 dither(vec3 c){return c+(fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5)/255.;}
/* me: my own colours, wherever nothing stands in front */
vec4 meAt(vec2 uv){if(meOn<.5)return vec4(0.);vec4 m=texture2D(tM,uv);return m.a>.5&&texture2D(tMD,uv).r<=texture2D(tD,uv).r+1e-4?m:vec4(0.);}
float meRim(vec2 uv,float r){float e=0.;vec2 o=r/res;for(int k=0;k<4;k++){float a=float(k)*1.5708;e=max(e,1.-texture2D(tM,uv+vec2(cos(a),sin(a))*o).a);}return e;}
`;

/* pal: 0 paper 1 ink 2 sky high 3 sky mid 4 sky low 5 shadow wash 6 ground a 7 ground b 8 far 9 rock 10 cloud shade 11 glow */
const INK=COMMON+`
void main(){
  vec2 s=gl_FragCoord.xy/dpr,px=dpr/res;
  float tq=floor(time*3.)/3.;                                  /* the pen line is redrawn a few times a second */
  vec2 wob=(vec2(n1(s*.045+tq*3.1),n1(s*.045+vec2(31.,7.)-tq*2.3))-.5)*2.6*px;
  surface(vUv);float w=gW;vec3 P=gP,N=gN,V=gV;
  vec3 paper=pal[0]*(.965+.05*grain(s));
  /* the brush: the washes sit a few pixels off the lines, wandering */
  float sg=signAt(w,P,N);   /* a steady hand on the sign */
  vec2 bl=(vec2(fbm(s*.05),fbm(s*.05+50.))-.5)*mix(16.,2.,sg)*px;vec4 c=texture2D(tC,vUv+bl);float wb=W(vUv+bl);bool geo=wb<9e5;
  vec3 col=paper;float gr=.84+.32*fbm(s*.35);
  if(geo){
    vec3 a=c.rgb/max(c.a,.001);float L=clamp(lum(a)*expo,0.,1.);vec3 hue=clamp(mix(vec3(1.),a/max(lum(a),.03),mix(.95,.55,nite)),.45,1.35);
    float far=smoothstep(250.,2600.,wb),flt=smoothstep(.62,.9,N.y)*(1.-far);
    /* tone wanders with the ground, not the screen, so blooms stay put as you turn */
    float t=L+(fbm(P.xz*1.7+P.y*1.3+7.)-.5)*mix(.14,.07,flt)*exp(-wb/140.);t=mix(t,.40+.42*clamp(dot(N,normalize(sunD+vec3(0.,.35,0.))),0.,1.)+.16*smoothstep(2500.,15000.,wb),far);
    vec3 gc=mix(pal[6],pal[7],smoothstep(.38,.62,fbm(P.xz*.55+20.)));
    vec3 pig=mix(pal[9]*mix(vec3(1.),hue,.8),gc,flt*.85);pig=mix(pig,mix(pal[8],pal[4],smoothstep(3500.,17000.,wb)*.62),far);
    /* first wash, leaving bare paper where the light is strongest */
    float wet=max(smoothstep(.95,.74,t)*.92,max(far*.85,flt*.55));
    /* two more, each with a darker rim where the pigment pooled as it dried */
    float a1=smoothstep(.60,.55,t),a2=smoothstep(.34,.28,t),p1=exp(-sqr((t-.545)*42.)),p2=exp(-sqr((t-.275)*42.));
    vec3 sh=mix(pal[5],vec3(lum(pal[5])),.12);float k=mix(1.,.45,far);
    vec3 T=mix(vec3(1.),pig,clamp(wet*gr,0.,1.));T*=mix(vec3(1.),sh,(a1*.62+p1*.14)*k*gr);T*=mix(vec3(1.),sh*sh,(a2*.66+p2*.16)*k*gr*(1.-flt*.55));
    col=paper*T;
    /* night: dark paper takes body colour, so the light is what gets painted */
    if(nite>.5)col=paper*.8+mix(pig,vec3(lum(pig)),.35)*vec3(.62,.70,.84)*(.10+.24*smoothstep(.12,.34,t)+.30*smoothstep(.40,.50,t)+.24*smoothstep(.72,.80,t))*gr*mix(1.,.55,far);
  }else{
    float e=max(V.y,0.),cl=deck(V,3.4),cs=deck(V+vec3(0.,.05,0.),3.4);
    float cover=mix(.50,.40,storm),body=smoothstep(cover-.03,cover+.06,cl);
    vec3 sky=mix(pal[4],pal[3],smoothstep(.0,.17,e+(fbm(s*.012)-.5)*.10));sky=mix(sky,pal[2],smoothstep(.12,.5,e+(fbm(s*.009+4.)-.5)*.16));
    vec3 glow=vec3(0.);float bloom=.80+.4*fbm(s*.017+30.),rim=exp(-sqr((cl-cover+.02)*36.));
    vec3 T=mix(vec3(1.),sky,clamp(bloom*gr*1.04,0.,1.));T*=mix(vec3(1.),sky,rim*.35);
    float under=smoothstep(cover+.03,cover+.24,cs)*mix(.6,1.,storm);
    vec3 cT=mix(vec3(1.),pal[10],under*gr);T=mix(T,cT,body*mix(.86,.96,storm));
    float sd=distance(V,sunD);T=mix(T,mix(vec3(1.),pal[11],.55),sunK*exp(-sd*sd*22.)*.9);T=mix(T,vec3(1.),sunK*smoothstep(.052,.046,sd+(fbm(s*.04)-.5)*.006));
    if(nite>.5){float az=atan(V.x,-V.z),b=.16+.06*sin(az*3.+time*.12)+.03*sin(az*9.-time*.2),cur=smoothstep(b-.02,b+.02,e)*exp(-(e-b)*6.5)*(.35+.9*ring(az,46.,2.+time*.12));glow=pal[11]*cur*gr*.95;
      vec2 sq=vec2(az*70.,e*85.),id=floor(sq);float st=n1(id*7.3+3.),sr=length(fract(sq)-.5);glow+=step(.86,st)*smoothstep(.13,.04,sr)*.75;}
    col=paper*T+glow;col=mix(col,vec3(.97,.98,1.),flash*storm*.45);   /* lightning, behind the clouds */
  }
  /* the pen: heavy where near things stand out, fine on creases, breaking off here and there */
  vec2 e1=edges(vUv+wob,1.25*dpr),e2=edges(vUv-wob*1.5+px*.7,.8*dpr);float near=exp(-w/60.),press=.55+.7*n1(s*.021+11.);
  float line=max(e1.x*mix(.62,1.,near),e1.y*.62*smoothstep(.24,.5,n1(s*.06+3.)+near*.3));line=max(line,e2.x*.45*near);
  /* a few quick strokes in the deepest shade, slanting down each face */
  if(w<9e5){vec4 cc=texture2D(tC,vUv);float L=clamp(lum(cc.rgb/max(cc.a,.001))*expo,0.,1.);
    float f=(N.y>.7?P.x*.8+P.z*.6:P.y*.8+dot(P.xz,vec2(-N.z,N.x)))+(n1(s*.03)-.5)*.02,fw=max(length(vec2(dFdx(f),dFdy(f))),1e-4);
    float lv=log2(fw*7.*dpr),sp=exp2(floor(lv)+1.),x=f/sp,dd=abs(fract(x)-.5)*2.,aa=fw/sp*2.;
    line=max(line,smoothstep(.17+aa,.17-aa,dd)*smoothstep(.24,.12,L)*.72*(1.-sg*.8)*(1.-nite)*exp(-w/160.)*smoothstep(.3,.5,n1(vec2(floor(x)*7.7,s.x*.02+s.y*.02))));}
  col=mix(col,pal[1],clamp(line*press,0.,.94));
  vec4 m=meAt(vUv);if(m.a>.5){col=mix(mix(pal[0],m.rgb*1.12,.9)*gr*1.04,pal[1],meRim(vUv,1.3*dpr)*.8);}
  /* unpainted deckle round the sheet */
  vec2 q=min(vUv,1.-vUv)*res/dpr;float ed=min(q.x,q.y)+(fbm(s*.03)-.5)*26.;col=mix(paper,col,mix(1.,smoothstep(2.,9.,ed),1.-nite));
  gl_FragColor=vec4(dither(col),1.);}`;

const h=s=>s.split(' ').map(x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)/255));
return {fs:INK,pal:{
    storm: h('#f7f2e6 #22262e #7d93ad #a3b6c8 #d5dfe4 #8b92b4 #dccf9f #b9c39a #92a8c2 #e6ddcf #8794a8 #fff4d6'),
    sunset:h('#fbf4e4 #2b2430 #8fb4d6 #f0b6b4 #ffd59a #9d97c2 #f3d79c #ccd09a #a49ccb #f4e2cb #c9a3bd #ffb768'),
    aurora:h('#1d2740 #f1ead8 #5d6b9c #7084b4 #7fb4b4 #6a76a6 #a7b48c #8aa8a0 #7f98c4 #c0c4cc #8f9cc0 #5fe0a8')},
  expo:{storm:1.75,sunset:1.95,aurora:3.2}};
})();
