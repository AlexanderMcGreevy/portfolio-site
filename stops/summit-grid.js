// The worker and incremental fallback share the same seeded landscape.
const SummitGrid = (() => {
'use strict';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),lerp=(a,b,t)=>a+(b-a)*t,sstep=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)};
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function mkNoise(seed){const r=rng(seed),p=new Uint8Array(512),a=[];for(let i=0;i<256;i++)a.push(i);for(let i=255;i>0;i--){const j=r()*(i+1)|0;const t=a[i];a[i]=a[j];a[j]=t}for(let i=0;i<512;i++)p[i]=a[i&255];
  const g=(i,j)=>p[p[i&255]+(j&255)]/255,sm=t=>t*t*(3-2*t);const n=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j,u=sm(fx),v=sm(fy);return lerp(lerp(g(i,j),g(i+1,j),u),lerp(g(i,j+1),g(i+1,j+1),u),v)};
  const fbm=(x,y,o=4)=>{let s=0,a2=.5,f=1,t=0;for(let k=0;k<o;k++){s+=a2*n(x*f,y*f);t+=a2;a2*=.5;f*=2.03}return s/t};return {n,fbm}}
const mixc=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
function elevation(SGEO) {
const GEO=(()=>{try{if(!SGEO)return null;const g=SGEO,n=g.n,M=n+1,S=g.size,cell=S/n,h=Float32Array.from(g.heights,v=>v/4);
  const idx=(x,z)=>{let fx=clamp((x+S/2)/cell,0,n-1e-6),fz=clamp((z+S/2)/cell,0,n-1e-6);const i=fx|0,j=fz|0;return [j*M+i,fx-i,fz-j,i,j]};
  const elTri=(x,z)=>{const [k,u,w]=idx(x,z),a=h[k],b=h[k+1],c=h[k+M],d=h[k+M+1];return u+w<=1?a+(b-a)*u+(c-a)*w:d+(c-d)*(1-u)+(b-d)*(1-w)};
  const at=(i,j)=>h[clamp(j,0,n)*M+clamp(i,0,n)];
  const cr=(p0,p1,p2,p3,t)=>p1+.5*t*(p2-p0+t*(2*p0-5*p1+4*p2-p3+t*(3*(p1-p2)+p3-p0)));
  const cubic=(x,z)=>{const fx=(x+S/2)/cell,fz=(z+S/2)/cell,i=Math.floor(fx),j=Math.floor(fz),u=fx-i,w=fz-j,r=[];
    for(let q=-1;q<=2;q++)r.push(cr(at(i-1,j+q),at(i,j+q),at(i+1,j+q),at(i+2,j+q),u));return cr(r[0],r[1],r[2],r[3],w)};
  return {g,n,M,S,cell,h,elTri,cubic,top:elTri(0,0)}}catch(e){console.warn(e);return null}})();

  return GEO;
}
// Area-weighted indexed normals, accumulated in triangle order.
function* normals(pos,ix) {
  const out=new Float32Array(pos.length);
  for(let i=0;i<ix.length;i+=3){
    if(i%60000===0)yield;
    const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3;
    const x=pos[c]-pos[b],y=pos[c+1]-pos[b+1],z=pos[c+2]-pos[b+2];
    const u=pos[a]-pos[b],v=pos[a+1]-pos[b+1],w=pos[a+2]-pos[b+2];
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
    for(let j=0;j<3;j++){
      const k=ix[i+j]*3;
      out[k]+=nx;out[k+1]+=ny;out[k+2]+=nz;
    }
  }
  for(let i=0;i<out.length;i+=3){
    const inv=1/(Math.hypot(out[i],out[i+1],out[i+2])||1);
    out[i]*=inv;out[i+1]*=inv;out[i+2]*=inv;
  }
  return out;
}
function* build(GEO,DET){
  const out={};
  const {n,M,S,cell,h}=GEO,nz=mkNoise(5),nz2=mkNoise(77);
  /* ---- coarse DEM terrain (40 x 40 km), interior lowered under the detailed summit patch ---- */
  const PR=380,PS=2.5,PN=Math.round(PR*2/PS),PM=PN+1;
  {const pos=new Float32Array(M*M*3),col=new Float32Array(M*M*3);const ramp=[[0,[.17,.26,.16]],[1150,[.2,.31,.19]],[1380,[.35,.4,.24]],[1500,[.5,.49,.37]],[1700,[.55,.53,.48]],[1920,[.6,.58,.54]]];
    for(let j=0;j<M;j++){if(j%40===39)yield;for(let i=0;i<M;i++){const k=j*M+i,x=-S/2+i*cell,z=-S/2+j*cell;let y=h[k];if(Math.abs(x)<PR-cell-1&&Math.abs(z)<PR-cell-1)y-=4;pos[k*3]=x;pos[k*3+1]=y;pos[k*3+2]=z;
      const hx=h[j*M+Math.min(n,i+1)]-h[j*M+Math.max(0,i-1)],hz=h[Math.min(n,j+1)*M+i]-h[Math.max(0,j-1)*M+i],sl=Math.hypot(hx,hz)/(2*cell);
      let q=0;while(q<ramp.length-2&&h[k]>ramp[q+1][0])q++;const f=clamp((h[k]-ramp[q][0])/(ramp[q+1][0]-ramp[q][0]),0,1),a=ramp[q][1],b=ramp[q+1][1];
      const rk=sstep(.45,.85,sl)*.75,jit=.9+.2*nz.n(i*.31,j*.31);for(let c3=0;c3<3;c3++)col[k*3+c3]=lerp(a[c3]+(b[c3]-a[c3])*f,[.43,.41,.39][c3],rk)*jit}}
    yield;
    const ix=new Uint32Array(n*n*6);let p=0;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const a=j*M+i,b=a+1,c=a+M,d=c+1;ix[p++]=a;ix[p++]=c;ix[p++]=b;ix[p++]=b;ix[p++]=c;ix[p++]=d}
    Object.assign(out,{pos,col,ix,normals:yield* normals(pos,ix)})}
  yield;
  /* ---- 1 m mask of the real summit layout (paved / trail / building) ---- */
  const MS=PR*2,mcv=typeof OffscreenCanvas==='function'?new OffscreenCanvas(MS,MS):document.createElement('canvas');mcv.width=mcv.height=MS;const mx=mcv.getContext('2d',{willReadFrequently:true});mx.fillStyle='#000';mx.fillRect(0,0,MS,MS);mx.globalCompositeOperation='lighter';
  const mp=p=>[p[0]+PR,p[1]+PR],poly=(P,st)=>{mx.fillStyle=st;mx.beginPath();P.forEach((p,i)=>{const q=mp(p);i?mx.lineTo(q[0],q[1]):mx.moveTo(q[0],q[1])});mx.closePath();mx.fill()},
    line=(P,w,st)=>{mx.strokeStyle=st;mx.lineWidth=w;mx.lineCap='round';mx.lineJoin='round';mx.beginPath();P.forEach((p,i)=>{const q=mp(p);i?mx.lineTo(q[0],q[1]):mx.moveTo(q[0],q[1])});mx.stroke()};
  if(DET){DET.parking.forEach(P=>poly(P,'rgb(160,0,0)'));DET.service.forEach(P=>line(P,4.5,'rgb(200,0,0)'));DET.steps.forEach(P=>line(P,3,'rgb(120,0,0)'));DET.platform.forEach(P=>line(P,6,'rgb(120,0,0)'));
    DET.cog.forEach(P=>line(P,3.5,'rgb(90,0,0)'));DET.trails.forEach(t=>line(t.pts,1.8,'rgb(0,200,0)'));DET.buildings.forEach(b=>poly(b.poly,'rgb(0,0,255)'));DET.deck.forEach(P=>poly(P,'rgb(0,0,255)'))}
  GEO.g.road.forEach(P=>line(P,7,'rgb(230,0,0)'));
  yield;
  const md=mx.getImageData(0,0,MS,MS).data,mask=(x,z,ch)=>{const i=Math.round(x+PR),j=Math.round(z+PR);if(i<0||j<0||i>=MS||j>=MS)return 0;return md[(j*MS+i)*4+ch]/255};
  // soft version of "keep smooth here" for the ground noise
  const SM=new Float32Array(MS*MS);for(let i=0;i<MS*MS;i++)SM[i]=Math.min(1,(md[i*4]+md[i*4+1]*.7+md[i*4+2])/200);
  for(let pass=0;pass<2;pass++){yield;const T=new Float32Array(SM);for(let j=0;j<MS;j++){if(j%90===89)yield;for(let i=0;i<MS;i++){let s=0,c=0;for(let d=-3;d<=3;d++){const q=pass?j+d:i+d;if(q<0||q>=MS)continue;s+=pass?T[q*MS+i]:T[j*MS+q];c++}SM[j*MS+i]=s/c}}}
  const smoothAt=(x,z)=>{const i=Math.round(x+PR),j=Math.round(z+PR);return i<0||j<0||i>=MS||j>=MS?0:SM[j*MS+i]};
  /* ---- the detailed summit patch: 2.5 m grid, smooth DEM + rock roughness, seamed onto the DEM ---- */
  const PH=new Float32Array(PM*PM);
  const pcol=new Float32Array(PM*PM*3),ppos=new Float32Array(PM*PM*3);
  for(let j=0;j<PM;j++){if(j%12===11)yield;for(let i=0;i<PM;i++){const x=-PR+i*PS,z=-PR+j*PS,k=j*PM+i,coarse=GEO.elTri(x,z),w=sstep(PR-80,PR-4,Math.max(Math.abs(x),Math.abs(z)));
    let base=Math.max(GEO.cubic(x,z),coarse);base=lerp(base,coarse,w);const sm=smoothAt(x,z),r=Math.hypot(x,z);
    const rough=(Math.pow(nz.fbm(x*.08+3,z*.08+7,4),1.6)*2.1+nz2.fbm(x*.33,z*.33,3)*.7)*(1-w)*(1-sm*.92)*(r<6?.3:1);
    const y=base+.12+rough;PH[k]=y;ppos[k*3]=x;ppos[k*3+1]=y;ppos[k*3+2]=z;
    const rd=mask(x,z,0),tr=mask(x,z,1),bd=mask(x,z,2),li=nz2.fbm(x*.05+40,z*.05,3),gr=.46+(nz.n(x*.7,z*.7)-.5)*.12;
    let c=[gr,gr*.98,gr*.93];if(li>.56)c=mixc(c,[.42,.45,.3],sstep(.56,.7,li)*.7);if(rough<.35&&r>40)c=mixc(c,[.5,.48,.33],.35);
    if(tr>.1)c=mixc(c,[.62,.58,.52],.8);if(rd>.1)c=mixc(c,rd>.85?[.3,.3,.31]:[.55,.52,.47],.9);if(bd>.1)c=mixc(c,[.5,.5,.5],.9);
    pcol[k*3]=c[0];pcol[k*3+1]=c[1];pcol[k*3+2]=c[2]}}
  yield;
  {const ix=new Uint32Array(PN*PN*6);let p=0;for(let j=0;j<PN;j++)for(let i=0;i<PN;i++){const a=j*PM+i,b=a+1,c=a+PM,d=c+1;ix[p++]=a;ix[p++]=c;ix[p++]=b;ix[p++]=b;ix[p++]=c;ix[p++]=d}
    Object.assign(out,{ppos,pcol,pix:ix,pnormals:yield* normals(ppos,ix),PH,md,PR,PS,PN,PM})}
  return out;
}

function prepare(data) {
  if (!self.Worker || !self.OffscreenCanvas) return data;
  return new Promise(resolve => {
    let worker, timer;
    function finish(grid) {
      clearTimeout(timer);
      worker?.terminate();
      resolve({...data,grid});
    }
    try {
      worker = new Worker('summit-grid.js');
      worker.onmessage = e => finish(e.data);
      worker.onerror = () => finish(null);
      timer = setTimeout(() => finish(null),5000);
      worker.postMessage(data);
    } catch { finish(null); }
  });
}
if (typeof document === 'undefined') {
  self.onmessage = ({data}) => {
    const steps = build(elevation(data.geo),data.detail);
    let result;
    do { result = steps.next(); } while (!result.done);
    const buffers = Object.values(result.value).filter(ArrayBuffer.isView).map(v=>v.buffer);
    self.postMessage(result.value,buffers);
  };
}
return {prepare,build,elevation,rng};
})();
