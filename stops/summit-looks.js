/* summit-looks.js: three ways to draw the summit, each one full-screen pass over the 3D scene (colour + depth).
   - ink:     a field sketchbook. Pen lines over loose watercolour that never quite stays inside them
   - engrave: a copperplate print. Every tone is made of ink lines that swell and thin; they follow the terrain
   - poster:  a national-park screenprint. A few flat inks, big shapes, no outlines
   Every mark is placed from the world position behind the pixel (rebuilt from depth), so it stays on the rock it was
   drawn on as you turn, instead of sliding over the scene like a filter. The sky is drawn here too, from the view
   direction. Each look has a palette per sky (storm / sunset / aurora); summit.html blends them on a change.
   Night (aurora) is dark paper. In all three, I'm out on the cone in my own colours. */
window.SummitLooks=(()=>{
'use strict';
const COMMON=`
precision highp float;
uniform sampler2D tC,tD,tN,tM,tMD;uniform vec2 res,proj;uniform float time,dpr,lf,meOn,nite,expo,storm,sunK;
uniform mat3 camR;uniform vec3 camP,sunD;uniform vec3 pal[12];varying vec2 vUv;
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
float n1(vec2 p){return texture2D(tN,p/256.).r;}
float fbm(vec2 p){return n1(p)*.5+n1(p*2.03+17.)*.26+n1(p*4.1+5.)*.15+n1(p*8.3+41.)*.09;}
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
/* 1 on the summit sign, 0 elsewhere: the lettering has to read in every look */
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
    float a1=smoothstep(.60,.55,t),a2=smoothstep(.34,.28,t),p1=exp(-pow((t-.545)*42.,2.)),p2=exp(-pow((t-.275)*42.,2.));
    vec3 sh=mix(pal[5],vec3(lum(pal[5])),.12);float k=mix(1.,.45,far);
    vec3 T=mix(vec3(1.),pig,clamp(wet*gr,0.,1.));T*=mix(vec3(1.),sh,(a1*.62+p1*.14)*k*gr);T*=mix(vec3(1.),sh*sh,(a2*.66+p2*.16)*k*gr*(1.-flt*.55));
    col=paper*T;
    /* night: dark paper takes body colour, so the light is what gets painted */
    if(nite>.5)col=paper*.8+mix(pig,vec3(lum(pig)),.35)*vec3(.62,.70,.84)*(.10+.24*smoothstep(.12,.34,t)+.30*smoothstep(.40,.50,t)+.24*smoothstep(.72,.80,t))*gr*mix(1.,.55,far);
  }else{
    float e=max(V.y,0.),cl=deck(V,3.4),cs=deck(V+vec3(0.,.05,0.),3.4);
    float cover=mix(.50,.40,storm),body=smoothstep(cover-.03,cover+.06,cl);
    vec3 sky=mix(pal[4],pal[3],smoothstep(.0,.17,e+(fbm(s*.012)-.5)*.10));sky=mix(sky,pal[2],smoothstep(.12,.5,e+(fbm(s*.009+4.)-.5)*.16));
    vec3 glow=vec3(0.);float bloom=.80+.4*fbm(s*.017+30.),rim=exp(-pow((cl-cover+.02)*36.,2.));
    vec3 T=mix(vec3(1.),sky,clamp(bloom*gr*1.04,0.,1.));T*=mix(vec3(1.),sky,rim*.35);
    float under=smoothstep(cover+.03,cover+.24,cs)*mix(.6,1.,storm);
    vec3 cT=mix(vec3(1.),pal[10],under*gr);T=mix(T,cT,body*mix(.86,.96,storm));
    float sd=distance(V,sunD);T=mix(T,mix(vec3(1.),pal[11],.55),sunK*exp(-sd*sd*22.)*.9);T=mix(T,vec3(1.),sunK*smoothstep(.052,.046,sd+(fbm(s*.04)-.5)*.006));
    if(nite>.5){float az=atan(V.x,-V.z),b=.16+.06*sin(az*3.+time*.12)+.03*sin(az*9.-time*.2),cur=smoothstep(b-.02,b+.02,e)*exp(-(e-b)*6.5)*(.35+.9*ring(az,46.,2.+time*.12));glow=pal[11]*cur*gr*.95;
      vec2 sq=vec2(az*70.,e*85.),id=floor(sq);float st=n1(id*7.3+3.),sr=length(fract(sq)-.5);glow+=step(.86,st)*smoothstep(.13,.04,sr)*.75;}
    col=paper*T+glow;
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

/* pal: 0 paper 1 ink 2 tint high 3 tint low 4 ground tint 5 glow 6 far ink */
const ENGRAVE=COMMON+`
/* lines at every whole step of f, about gap pixels apart at any distance: as you near a surface each gap splits in two.
   dark 0..1 sets how much of the gap the line fills */
float ruled(float f,float gap,float dark){float fw=clamp(length(vec2(dFdx(f),dFdy(f))),1e-6,1e5);float lv=log2(fw*gap),b=floor(lv),k=lv-b,sp=exp2(b),x=f/sp;
  float i=floor(x+.5),d=abs(x-i)*2.,odd=mod(i,2.);float th=dark*mix(1.,mix(1.,0.,k),odd)*mix(1.,mix(1.,1.7,k),1.-odd)*.98,aa=fw/sp*1.25;
  return smoothstep(th+aa,th-aa,d)*step(.02,th);}
void main(){
  vec2 s=gl_FragCoord.xy/dpr;surface(vUv);float w=gW;vec3 P=gP,N=gN,V=gV;
  vec3 paper=pal[0]*(.97+.045*grain(s)),col=paper,ink=pal[1];float k=0.;float G=5.4*dpr;
  vec4 c=texture2D(tC,vUv);
  if(w<9e5){
    float L=clamp(lum(c.rgb/max(c.a,.001))*expo,0.,1.),far=smoothstep(300.,1600.,w),haze=smoothstep(1500.,17000.,w);
    float D=pow(1.-smoothstep(.06,.92,L),1.15);if(nite>.5)D=.06+.74*smoothstep(.14,.85,L);D=min(D,.80);D=mix(D,mix(.62,.2,haze)*(.62+.6*(1.-clamp(dot(N,sunD)*.7+.45,0.,1.))),far);
    vec3 tint=mix(pal[4],pal[3],far);col=paper*mix(vec3(1.),tint,mix(.75,.55,haze)*smoothstep(.98,.55,L+far*-.2));
    float bump=(fbm(P.xz*.9)-.5);
    /* ground: rings round the viewer, bent by the lie of the land. Faces: level contours. Far slopes: contours too, a map of themselves */
    float flt=step(.72,N.y)*(1.-step(.5,far));
    float f=flt>.5?length(P.xz-camP.xz)+bump*.5:P.y*1.0+(1.-far)*(.35*dot(P.xz,normalize(vec2(-N.z,N.x)+1e-4))+bump*.06);
    k=ruled(f,G,clamp(D*.92+.05,0.,.9));
    float f2=flt>.5?(P.x-P.z)*.7+bump*.4:dot(P.xz,normalize(vec2(-N.z,N.x)+1e-4))-.45*P.y;
    k=max(k,ruled(f2,G*1.12,clamp((D-.52)*1.35,0.,.62))*(1.-far));
    vec2 e=edges(vUv,1.05*dpr);k=max(k,max(e.x*mix(1.,.8,haze),e.y*.8*exp(-w/130.)));
    ink=mix(pal[1],pal[6],haze*.85);
  }else{
    float e=V.y,cl=deck(V,2.6),cv=smoothstep(.44,.56,cl+storm*.03),shade=smoothstep(.50,.70,deck(V+vec3(0.,.05,0.),2.6));
    float D=mix(.10,.42,smoothstep(.0,.5,e))+storm*.05;D=mix(D,shade*mix(.22,.40,storm),cv);
    float sd=distance(V,sunD);D*=1.-sunK*exp(-sd*sd*9.)*.96;
    float f=e+(cl-.5)*.035*smoothstep(.02,.15,e);
    k=ruled(f,G*1.35,D);
    /* the sun: rays that widen as they leave it */
    if(sunK>.02){vec3 r=V-sunD*dot(V,sunD);vec3 ux=normalize(cross(sunD,vec3(0.,1.,0.))),uy=cross(ux,sunD);float an=atan(dot(r,uy),dot(r,ux)),ry=abs(fract(an*9.5493)-.5)*2.,aw=fwidth(sd)*22./max(sd,.05);
      float rk=smoothstep(.30+aw,.30-aw,ry)*smoothstep(.09,.13,sd)*smoothstep(.62,.16,sd);k=mix(k,max(k*.55,rk*.9),sunK*smoothstep(.64,.4,sd));
      float al=1.2*fwidth(sd);k=mix(k,0.,sunK*smoothstep(.085+al,.085-al,sd));k=max(k,sunK*smoothstep(al*1.4,0.,abs(sd-.085)));}
    col=paper*mix(vec3(1.),mix(pal[3],pal[2],smoothstep(0.,.42,e)),.9*(1.-cv*.72));col=mix(col,paper*mix(vec3(1.),pal[5],.85),sunK*smoothstep(.087,.083,sd));
    if(nite>.5){float az=atan(V.x,-V.z),b=.15+.06*sin(az*3.+time*.1)+.03*sin(az*8.-time*.17),cur=smoothstep(b-.012,b+.012,e)*exp(-(e-b)*5.5);
      float al=ruled(az+.02*sin(e*30.+time*.4),G*.9,clamp(cur*1.15*(.35+.8*ring(az,20.,8.+time*.06)),0.,.85));col=mix(col,pal[5],al*.95);k*=1.-clamp(cur*1.6,0.,1.);
      vec2 sq=vec2(az*60.,e*75.),id=floor(sq),fq=abs(fract(sq)-.5);float st=n1(id*7.3+3.);col=mix(col,pal[1],step(.88,st)*smoothstep(.03,.0,min(fq.x,fq.y))*smoothstep(.22,.05,max(fq.x,fq.y)));}
  }
  k*=.90+.16*n1(s*.5);                                       /* ink that didn't take everywhere */
  col=mix(col,ink,clamp(k,0.,1.));
  vec4 m=meAt(vUv);if(m.a>.5)col=mix(m.rgb*1.1,pal[1],meRim(vUv,1.3*dpr)*.85);
  gl_FragColor=vec4(dither(col),1.);}`;

/* pal: 0 sky top 1 sky 2 sky 3 sky low 4 sun 5 far light 6 far dark 7 lit 8 mid 9 shade 10 deep 11 ground */
const POSTER=COMMON+`
float stp(float e,float x){float a=max(fwidth(x)*.75,1e-5);return smoothstep(e-a,e+a,x);}
void main(){
  vec2 s=gl_FragCoord.xy/dpr;surface(vUv);float w=gW;vec3 P=gP,N=gN,V=gV,col;
  if(w<9e5){
    vec4 c=texture2D(tC,vUv);vec3 a=c.rgb/max(c.a,.001);float l=lum(a),L=clamp(l*expo,0.,1.);
    /* smooth the tone across a pixel or two, so the cut-out shapes have clean edges */
    vec2 o=1.1*dpr/res;L=mix(L,clamp(expo*.25*(lum(texture2D(tC,vUv+o).rgb)+lum(texture2D(tC,vUv-o).rgb)+lum(texture2D(tC,vUv+vec2(o.x,-o.y)).rgb)+lum(texture2D(tC,vUv+vec2(-o.x,o.y)).rgb)),0.,1.),.6);
    float flt=stp(.80,N.y)*step(w,420.);
    vec3 lit=mix(pal[7],pal[11],flt),mid=mix(pal[8],mix(pal[8],pal[11],.62),flt);
    float warm=smoothstep(1.5,2.1,a.r/max(a.b,.02));lit=mix(lit,pal[4],warm*.85);mid=mix(mid,mix(pal[4],pal[10],.35),warm*.8);
    /* the sign: two inks, board and letters */
    float sg=signAt(w,P,N);if(sg>.5)L=mix(.08,.8,stp(.44,L));
    /* on the ground, sedge and gravel as loose flat patches */
    if(flt>.5){float g=fbm(P.xz*.7+11.);L+=(stp(.53,g)*.16-stp(.60,g)*.02-.05)*exp(-w/90.);}
    col=mix(pal[10],pal[9],stp(.15,L));col=mix(col,mid,stp(.34,L));col=mix(col,lit,stp(.60,L));
    /* the ranges behind, one flat ink each, paler the farther they are */
    float z=log2(max(w,1.)),fr=stp(8.9,z);if(fr>0.){float b=clamp((floor((z-8.9)*1.45)+.5)/8.,0.,1.);vec3 fc=mix(pal[6],pal[5],b);fc=mix(fc*.90,fc,stp(.42,dot(N,normalize(sunD+vec3(0.,.5,0.)))));col=mix(col,fc,fr);}
  }else{
    float e=V.y+.012*sin(atan(V.x,-V.z)*7.);
    col=mix(pal[3],pal[2],stp(.075,e));col=mix(col,pal[1],stp(.19,e));col=mix(col,pal[0],stp(.35,e));
    float sd=distance(V,sunD);
    if(sunK>.02){col=mix(col,mix(col,pal[4],.24),sunK*stp(-.36,-sd));col=mix(col,mix(col,pal[4],.34),sunK*stp(-.22,-sd));col=mix(col,pal[4],sunK*stp(-.115,-sd));}
    if(nite>.5){float az=atan(V.x,-V.z);for(int i=0;i<3;i++){float fi=float(i),b=.13+.05*fi+.05*sin(az*(2.+fi)+time*.09+fi*2.)+.02*sin(az*9.-time*.13),h=.17+.05*sin(az*5.+fi);
        float q=(e-b)/h,st=.5+.5*sin(az*23.+fi*2.+time*.1);col=mix(col,mix(pal[4],pal[1],.30*fi+.12),stp(0.,q)*stp(-.70-.30*st,-q)*.8);}
      vec2 sq=vec2(az*55.,e*70.),id=floor(sq);col=mix(col,pal[7],step(.87,n1(id*7.3+3.))*smoothstep(.12,.07,length(fract(sq)-.5)));}
    /* long flat clouds */
    float az=atan(V.x,-V.z),cl=ring(az,6.5,e*34.+6.+time*.008)-abs(e-.2)*.5-sunK*.16*smoothstep(.42,.14,sd);
    float th=mix(.47,.42,storm);col=mix(col,mix(pal[3],pal[2],.35),stp(th,cl)*(1.-nite)*.92);col=mix(col,mix(pal[7],pal[3],.35),stp(th+.055,cl)*(1.-nite));
  }
  vec4 m=meAt(vUv);if(m.a>.5){col=floor(m.rgb*1.25*5.+.5)/5.;col=mix(col,pal[10],meRim(vUv,1.2*dpr)*.8);}
  /* ink on toothy paper */
  float g=grain(s*1.3);col*=.972+.05*g;col=mix(col,pal[7],step(.80,g)*.10);
  gl_FragColor=vec4(dither(col),1.);}`;

const h=s=>s.split(' ').map(x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)/255));
const LOOKS={
  ink:{label:'Watercolour',icon:'✎',fs:INK,light:1,pal:{
    storm: h('#f7f2e6 #22262e #7d93ad #a3b6c8 #d5dfe4 #8b92b4 #dccf9f #b9c39a #92a8c2 #e6ddcf #8794a8 #fff4d6'),
    sunset:h('#fbf4e4 #2b2430 #8fb4d6 #f0b6b4 #ffd59a #9d97c2 #f3d79c #ccd09a #a49ccb #f4e2cb #c9a3bd #ffb768'),
    aurora:h('#1d2740 #f1ead8 #5d6b9c #7084b4 #7fb4b4 #6a76a6 #a7b48c #8aa8a0 #7f98c4 #c0c4cc #8f9cc0 #5fe0a8')},expo:{storm:1.75,sunset:1.95,aurora:3.2}},
  engrave:{label:'Engraving',icon:'≋',fs:ENGRAVE,light:1,pal:{
    storm: h('#f3eee0 #17242f #b9cbd4 #dbe4e2 #e4dcc4 #ffffff #5c7486 #000000 #000000 #000000 #000000 #000000'),
    sunset:h('#f8efda #24202e #f2c9a0 #f8dcae #efd9ae #f0a04b #8a6a86 #000000 #000000 #000000 #000000 #000000'),
    aurora:h('#121c2e #e9e2cc #8ea2c4 #a4c4c4 #9caeb4 #6fe0ae #7f95ad #000000 #000000 #000000 #000000 #000000')},expo:{storm:2.25,sunset:2.5,aurora:2.6}},
  poster:{label:'Park poster',icon:'▲',fs:POSTER,light:0,pal:{
    storm: h('#2d4a63 #456a83 #7497a6 #b3c8c6 #e0693f #b4c6c9 #54748a #f4eddb #a7adab #5d7078 #1d2c3c #c3c48c'),
    sunset:h('#4a3f7a #b4587c #ee8a62 #fbc37a #ff7a3c #e0a3b0 #7a5490 #fbe6bf #d99a6c #7d4f74 #2b2350 #e3b566'),
    aurora:h('#0d1a38 #14304f #1b4a62 #2b6c74 #63e0a6 #3d7f8a #17364f #cfe6d2 #5f8f92 #23495e #0a1428 #4f8478')},expo:{storm:1.6,sunset:1.45,aurora:3.0}}
};
return LOOKS;
})();
