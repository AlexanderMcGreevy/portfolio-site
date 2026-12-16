// Convex marble fragments. Cut the actual polyhedra on release and contact,
// keeping their vertices in world space until they become moving bodies.
import * as THREE from 'three';
const V = THREE.Vector3, Q = THREE.Quaternion;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const delta=(a,b)=>new V().subVectors(a,b);
const density=2700;
const gravity=9.81;
const step=1/120;
const fadeStart=1.1, fadeEnd=4.6; // seconds since a chip settled

export function measure(faces) {
  const base=faces[0].points[0], a=new V(), b=new V(), c=new V();
  let v=0;
  for(const {points} of faces) {
    a.subVectors(points[0],base);
    for(let j=2;j<points.length;j++) {
      b.subVectors(points[j-1],base);
      c.subVectors(points[j],base);
      v+=a.dot(b.cross(c));
    }
  }
  return Math.abs(v)/6;
}

// Rasterise upward-facing stone faces into short columns once. Each entry
// refers to the original cell, so carving away a ledge also removes its collider.
function contacts(pieces,surface,bounds,plinth,bottom,floor) {
  const pitch=.013, N=86, cells=Array.from({length:N*N},()=>[]);
  const scan=new Float32Array(N*N);
  const width=192, pile=new Float32Array(width*width);
  const ix=x=>Math.floor(x/pitch)+N/2;
  const mid=i=>(i+.5-N/2)*pitch;
  const grid=(x,z)=>ix(x)+N*ix(z);
  const pileAt=(x,z)=>{
    const i=width/2+Math.floor(x/.018), j=width/2+Math.floor(z/.018);
    return i<0 || j<0 || i>=width || j>=width ? -1 : i+j*width;
  };
  const {cx,cz,hx,hz}=bounds;
  const hw=plinth.w*.5, hd=plinth.d*.5;
  for(const v of surface) {
    const key=grid(v.x,v.z);
    scan[key]=Math.max(scan[key],v.y);
  }
  for(const p of pieces) for(const face of p.faces) {
    const pts=face.points;
    const n=delta(pts[1],pts[0]).cross(delta(pts[2],pts[0]));
    if(n.y<1e-9) continue;
    const left=ix(Math.min(...pts.map(v=>v.x))), right=ix(Math.max(...pts.map(v=>v.x)));
    const near=ix(Math.min(...pts.map(v=>v.z))), far=ix(Math.max(...pts.map(v=>v.z)));
    for(let i=left;i<=right;i++) for(let j=near;j<=far;j++) {
      const x=mid(i), z=mid(j);
      let prev=pts.at(-1), inside=true;
      for(const v of pts) {
        if((v.z-prev.z)*(x-prev.x)-(v.x-prev.x)*(z-prev.z)<-1e-9) {inside=false;break;}
        prev=v;
      }
      if(inside) cells[i+j*N].push({owner:p, y:(n.dot(pts[0])-n.x*x-n.z*z)/n.y});
    }
  }
  for(const column of cells) column.sort((a,b)=>b.y-a.y);
  const result={};
  function below(at, ceiling) {
    const {x,z}=at;
    if(Math.abs(x-cx)<hx && Math.abs(z-cz)<hz) {
      const k=grid(x,z);
      let high=scan[k]<=ceiling ? Math.max(bottom,scan[k]) : bottom;
      let kind=high>bottom+.003?'portrait':'base';
      for(const entry of cells[k]) {
        if(entry.y<high) break;
        if(!entry.owner.broken && entry.y<=ceiling) {
          high=entry.y; kind='stone'; break;
        }
      }
      if(high<=ceiling) {result.y=high;result.kind=kind;return result;}
    }
    if(Math.abs(x)<hw && Math.abs(z)<hd && plinth.top<=ceiling) {
      result.y=plinth.top;result.kind='ledge';return result;
    }
    if(Math.abs(x)<plinth.step.w/2 && Math.abs(z)<plinth.step.d/2 && floor+plinth.step.h<=ceiling) {
      result.y=floor+plinth.step.h;result.kind='step';return result;
    }
    const height=pile[pileAt(x,z)]||0;
    result.kind=height>.003?'rubble':'floor';
    result.y=Math.max(floor,Math.min(ceiling,floor+height));
    return result;
  }
  // A low resolution bed supports later chips on settled rubble. Once
  // deposited, a fragment never costs another physics step.
  function deposit(p) {
    const {x,y,z}=p.at, k=pileAt(x,z);
    if(k<0) return;
    const reach=Math.ceil(p.size*.42/.018);
    // Compact the bed as finer chips fill gaps between the wedges.
    const top=Math.min(.064,y-floor+p.size*.14);
    for(let i=-reach;i<=reach;i++) for(let j=-reach;j<=reach;j++) {
      const h=top-Math.hypot(i,j)*.016;
      const index=k+i+j*width;
      if(k%width+i<0 || k%width+i>=width) continue;
      if(h>pile[index] && Math.hypot(i,j)*.018<p.size*.51) pile[index]=h;
    }
  }
  return {below,deposit,reset:()=>pile.fill(0)};
}

// Write whole triangles into one stream. The list of moving bodies changes
// whenever a piece splits or settles. No triangle can reference a vertex
// in another piece, even when a different body takes its place next frame.
function batch(parent,material,initial,clock=null,settled=true) {
  const mesh=new THREE.Mesh(new THREE.BufferGeometry(),material);
  mesh.frustumCulled=false;
  mesh.receiveShadow=true;
  mesh.castShadow=!clock;
  parent.add(mesh);
  let first=0, used=0, sent=0, stream;
  const stride=clock ? 7 : 6; // position, flat normal, optional landing time
  // Retain only the vertex range and a bounding sphere per settled piece.
  // The physics bodies and their collision hulls can still be collected.
  let spans=[];
  function reserve(count) {
    const before=mesh.geometry, geometry=new THREE.BufferGeometry();
    const data=new Float32Array(count*stride);
    if(used) data.set(stream.array.subarray(0,used*stride));
    stream=new THREE.InterleavedBuffer(data,stride).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(stream,3,0));
    geometry.setAttribute('normal',new THREE.InterleavedBufferAttribute(stream,3,3));
    if(clock) geometry.setAttribute('landedAt',new THREE.InterleavedBufferAttribute(stream,1,6));
    geometry.setDrawRange(0,0);
    mesh.geometry=geometry;
    before.dispose();
    sent=0;
  }
  reserve(initial);
  function clear() {
    spans.length=0;
    first=used=sent=0;
    mesh.geometry.setDrawRange(0,0);
  }
  const matrix=new THREE.Matrix4(), normal=new V(), center=new V(), rotation=new Q();
  const world=[];
  function append(part,alpha=1) {
    // Reuse the expired prefix in large blocks, never repack every frame.
    if(used+part.triangles.length>stream.count && first>stream.count/3) {
      stream.array.copyWithin(0,first*stride,used*stride);
      spans=spans.filter(span=>span.start>=first);
      for(const span of spans) {span.start-=first;span.end-=first;}
      used-=first;
      first=sent=0;
    }
    const end=used+part.triangles.length;
    if(end>stream.count) reserve(Math.max(end,2*stream.count));
    // Interpolate the rigid pose, never the individual vertices. A newly
    // cleaved piece starts at its own cut face, not at its parent's centre.
    center.lerpVectors(part.previousAt,part.at,alpha);
    rotation.slerpQuaternions(part.previousQ,part.q,alpha);
    matrix.makeRotationFromQuaternion(rotation).setPosition(center);
    for(let i=0;i<part.vertices.length;i++) {
      (world[i]??=new V()).copy(part.vertices[i]).applyMatrix4(matrix);
    }
    const data=stream.array, tri=part.triangles;
    let k=used*stride;
    for(let i=0;i<tri.length;i+=3) {
      THREE.Triangle.getNormal(world[tri[i]],world[tri[i+1]],world[tri[i+2]],normal);
      for(let j=i;j<i+3;j++) {
        const v=world[tri[j]];
        data[k++]=v.x; data[k++]=v.y; data[k++]=v.z;
        data[k++]=normal.x; data[k++]=normal.y; data[k++]=normal.z;
        if(clock) data[k++]=clock.value;
      }
    }
    if(settled) spans.push({start:used,end,center:center.clone(),radius:part.extent});
    used=end;
  }
  function flush() {
    if(clock && used) {
      // Landing times are ordered. Retire whole triangles from the draw
      // range as soon as they're invisible, even with no new strikes.
      const cutoff=clock.value-fadeEnd;
      while(first<used && stream.array[first*stride+6]<=cutoff) first+=3;
      if(first===used) return clear();
    }
    if(used!==sent) {
      if(!sent) stream.clearUpdateRanges();
      stream.addUpdateRange(stride*sent,stride*(used-sent));
      stream.needsUpdate=true;
      sent=used;
    }
    mesh.geometry.setDrawRange(first,used-first);
  }
  function prepareCollapse(slabAt,frustum) {
    if(!used) return;
    // Assign loose chunks to their supporting slabs before the drop.
    flush();
    const falling=new Map(), retained=new Uint32Array(used-first);
    const stationary=[];
    for(const span of spans) {
      if(span.start<first) continue;
      const {start,end,center}=span;
      const slab=slabAt(center.x,center.z);
      if(slab) {
        if(!falling.has(slab)) falling.set(slab,[]);
        const indices=falling.get(slab);
        for(let i=start;i<end;i++) indices.push(i);
      } else stationary.push(span);
    }
    // Change only the indices. All slabs share the already uploaded stone
    // vertices and retire together with the gallery below the ceiling.
    for(const [slab,indices] of falling) {
      const geo=new THREE.BufferGeometry();
      for(const [name,attr] of Object.entries(mesh.geometry.attributes)) geo.setAttribute(name,attr);
      geo.setIndex(indices);
      // Sorting otherwise scans the entire shared vertex buffer for every slab.
      geo.boundingSphere=new THREE.Sphere(slab.position.clone(),1);
      const rubble=new THREE.Mesh(geo,material);
      rubble.frustumCulled=false;
      rubble.position.copy(slab.position).negate();
      slab.add(rubble);
    }
    function visibleIndex(view) {
      let kept=0;
      for(const span of stationary) {
        if(!view.intersectsSphere(span)) continue;
        for(let i=span.start;i<span.end;i++) retained[kept++]=i;
      }
      return new THREE.BufferAttribute(retained.subarray(0,kept),1);
    }
    const prepared=visibleIndex(frustum);
    // Keep the original triangles visible until the slabs enter the scene.
    return changedView => {
      const index=changedView ? visibleIndex(changedView) : prepared;
      spans.length=0;
      mesh.geometry.setIndex(index);
      mesh.geometry.setDrawRange(0,index.count);
    };
  }
  return {clear,append,flush,prepareCollapse};
}

function roughStone(floor,clock=null) {
  const mat=new THREE.MeshStandardMaterial({color:0xf4f2ec,roughness:.86,flatShading:true,envMapIntensity:.62});
  mat.transparent=!!clock;
  mat.depthWrite=!clock;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.floorY={value:floor};
    shader.vertexShader='varying vec3 rock;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nrock = position;');
    shader.fragmentShader='varying vec3 rock;uniform float floorY;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float h=rock.y-floorY;
      float grain = fract(52.982*fract(dot(floor(rock*1060.),vec3(.06711,.005838,.0459))));
      float glow=.035+.13*smoothstep(.01,.115,h)+.835*smoothstep(.135,.34,h);
      outgoingLight *= (.88+.15*grain)*glow;
      #include <opaque_fragment>`);
    if(clock) {
      shader.uniforms.debrisTime=clock;
      shader.vertexShader='attribute float landedAt; uniform float debrisTime; varying float visibility;\n'+
        shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          visibility=1.-smoothstep(${fadeStart},${fadeEnd},debrisTime-landedAt);`);
      shader.fragmentShader='varying float visibility;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
        'diffuseColor.a *= visibility;\n#include <opaque_fragment>');
    }
  };
  return mat;
}

function body(faces,volume) {
  const vertices=[],triangles=[],polygons=[],at=new V();
  for(const face of faces) {
    const poly=[];
    for(const v of face.points) {
      let i=vertices.findIndex(w=>w.distanceToSquared(v)<1e-15);
      if(i<0) { i=vertices.length; vertices.push(v); at.add(v); }
      poly.push(i);
    }
    for(let j=2;j<poly.length;j++) triangles.push(poly[0],poly[j-1],poly[j]);
    polygons.push(poly);
  }
  at.divideScalar(vertices.length);
  const local=vertices.map(v=>delta(v,at));
  const extent=Math.sqrt(Math.max(...local.map(v=>v.lengthSq())));
  return {at,vertices:local,triangles,polygons,volume,size:Math.cbrt(volume),mass:density*volume,
    previousAt:at.clone(),previousQ:new Q(),q:new Q(),extent,
    v:new V(),omega:new V(),low:new V(),rest:0,age:0,depth:0,contact:null};
}

function polygonsAt(p) {
  const points=p.vertices.map(v=>v.clone().applyQuaternion(p.q).add(p.at));
  return p.polygons.map(poly=>({points:poly.map(i=>points[i])}));
}

const scratch=new V(), turn=new Q();
function support(p) {
  // Only the vertical component is needed to find the lowest vertex.
  const {x,y,z,w}=p.q;
  const a=2*(x*y+w*z), b=1-2*(x*x+z*z), c=2*(y*z-w*x);
  let low=Infinity, vertex;
  for(const v of p.vertices) {
    const h=a*v.x+b*v.y+c*v.z;
    if(h<low) {low=h;vertex=v;}
  }
  p.low.copy(vertex).applyQuaternion(p.q);
  return p.at.y+p.low.y;
}

export function createFragments({mesh,pieces,bounds,surface,bottom,floor,plinth,trim,onLand,onCrumble}) {
  const supports=contacts(pieces,surface,bounds,plinth,bottom,floor);
  const surfaceMat=roughStone(floor);
  const live=batch(mesh,surfaceMat,49152,null,false), bed=batch(mesh,surfaceMat,196608);
  const clock={value:0};
  const fines=batch(mesh,roughStone(floor,clock),49152,clock);
  const moving=new Set();
  let frameTime, fadeBudget;
  let lastHit, drift, shove;
  let cfg, seed, pathSeed, elapsed, residual, finishing, lastLand, lastDust, loudest, stats;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const jitter=()=>2*random()-1;
  const randomAxis=()=>new V(jitter(),jitter(),jitter()).normalize();
  function reset(profile) {
    cfg=profile;seed=2753;pathSeed=1+Math.floor(Math.random()*2147483645);
    lastHit=null;elapsed=residual=0;finishing=false;lastLand=lastDust=-1;loudest=null;
    moving.clear();bed.clear();live.clear();fines.clear();supports.reset();
    frameTime=1/60;clock.value=fadeBudget=0;
    stats={released:0,collisions:0,broken:{},settled:0,settledVolume:0,temporary:0,fine:0,coarse:0,peak:0};
  }

  // Shear the largest remaining region along irregular planes. Thin planes
  // parallel to the free face produce flakes. Impact cuts pass near a corner.
  function split(faces,volume,count,bias,impact) {
    const parts=[{faces,volume}];
    while(parts.length<count) {
      let largest=parts[0], score=0;
      for(const part of parts) {
        const weight=part.volume*(.65+random());
        if(weight>score) {score=weight;largest=part;}
      }
      if(largest.volume<.000002) break;
      let n=randomAxis();
      const layered=!impact && random()<cfg.flake;
      if(layered) n.copy(bias).addScaledVector(randomAxis(),.42).normalize();
      // A hard landing tends to cleave a long slab across its length.
      // Secondary cuts shear corners off rather than repeating that plane.
      if(impact || (!layered && random()<.64)) {
        const box=new THREE.Box3();
        for(const face of largest.faces) for(const v of face.points) box.expandByPoint(v);
        const dims=box.getSize(new V());
        const axis=dims.x>dims.z ? (dims.y>dims.x ? 1 : 0) : (dims.y>dims.z ? 1 : 2);
        n.setComponent(axis,n.getComponent(axis)+(n.getComponent(axis)>0?1:-1)*1.13);
        if(impact) n.y=-Math.abs(n.y)-.075;
        n.normalize();
      }
      let min=Infinity,max=-Infinity;
      for(const f of largest.faces) for(const v of f.points) {
        const d=v.dot(n);min=Math.min(min,d);max=Math.max(max,d);
      }
      let ratio=impact ? (random()<.38 ? .66+random()*.13 : .37+random()*.24) : .235+random()*.53;
      if(layered && random()<.53) ratio=.68+random()*.15;
      const plane=min+(max-min)*ratio;
      const a=trim(largest.faces,n,plane,-1), b=trim(largest.faces,n.negate(),-plane,-1);
      if(a.length<4 || b.length<4) break;
      const av=measure(a),bv=measure(b);
      if(Math.min(av,bv)<.00000026) break;
      largest.faces=a;largest.volume=av;
      parts.push({faces:b,volume:bv});
    }
    return parts;
  }

  // An oblique cut near a corner can produce a needle. Bisect unusually
  // long pieces across their longest span before giving them a rigid pose.
  // Both halves keep the actual cut faces and volume of the original.
  function shorten(parts) {
    for(let i=0;i<parts.length;i++) {
      const {faces,volume}=parts[i];
      // Compare length to volume so broad, heavy wedges stay intact.
      const size=Math.cbrt(volume);
      const limit=Math.max(.033,Math.min(4*size,.064+size*1.04));
      let a=faces[0].points[0], b=a;
      // Two sweeps find opposite tips without testing every vertex pair.
      for(let sweep=0;sweep<2;sweep++) {
        a=b;
        let far=0;
        for(const face of faces) for(const v of face.points) {
          const d=a.distanceToSquared(v);
          if(d>far) {far=d; b=v;}
        }
      }
      if(a.distanceToSquared(b)<=limit*limit) continue;
      const n=delta(b,a).normalize(), middle=(a.dot(n)+b.dot(n))*.5;
      const left=trim(faces,n,middle,-1), right=trim(faces,n.negate(),-middle,-1);
      if(left.length<4 || right.length<4) continue;
      const lv=measure(left), rv=measure(right);
      if(Math.min(lv,rv)<1e-7 || Math.abs(lv+rv-volume)>volume*1e-5) continue;
      parts[i]={faces:left,volume:lv};
      parts.push({faces:right,volume:rv});
      i--; // Also check the first half. The second will be visited in turn.
    }
  }

  // Give sibling chips a shared shear direction, with independent deviations.
  // Sample once per body so a glancing slide won't jitter between time steps.
  const draw=()=> (pathSeed=pathSeed*48271%2147483647)/2147483647;
  function travel(p, shear, carry) {
    const light=clamp((.046-p.size)/.033,0,1);
    const angle=clamp(shear+(draw()-.5)*(.74+.6*light),-1.26,1.26);
    p.cos=Math.cos(angle); p.sin=Math.sin(angle);
    p.pace=(.215+.78*carry+.52*draw()**2)*(.81+.58*light);
    p.grip=(.37+draw()*1.41)*(1.06-.43*light);
  }

  const slide=new V();
  function slideDirection(p) {
    const {x,z}=p.at;
    const dx=plinth.w*.5-Math.abs(x), dz=plinth.d*.5-Math.abs(z);
    const nx=dx<dz ? Math.sign(x)||1 : 0, nz=dx<dz ? 0 : Math.sign(z)||1;
    return slide.set(nx*p.cos-nz*p.sin,0,nz*p.cos+nx*p.sin);
  }

  function outward(at) {
    const dx=plinth.w*.5-Math.abs(at.x),dz=plinth.d*.5-Math.abs(at.z);
    const normal=dx<dz?new V(Math.sign(at.x)||1,0,0):new V(0,0,Math.sign(at.z)||1);
    return normal.addScaledVector(new V(at.x,0,at.z).normalize(),.43).normalize();
  }

  function finish() {
    finishing=true;
  }

  function release(cell,hit) {
    const size=Math.cbrt(cell.volume);
    const broad=random()<.075;
    const sizeScale=Math.exp(jitter()*cfg.scatter*.55)*(broad ? (cfg.wedgeScale ?? 1.28) : 1);
    const count=clamp(Math.round((size/(cfg.size*sizeScale))**2.45),1,cfg.maxParts ?? 9);
    const dir=outward(cell.center);
    const parts=split(cell.faces,cell.volume,count,dir,false);
    const lateral=(cell.center.z-hit.z)*dir.x-(cell.center.x-hit.x)*dir.z;
    if(hit!==lastHit) {
      lastHit=hit;
      drift=(draw()-.5)*2.3;
      shove=draw()**1.5;
    }
    const shear=drift+(draw()-.5)*.75+clamp(lateral*3,-.39,.39);
    const carry=.77*shove+.23*draw();
    // Chips along the cutting edge fill the gap between dust and large
    // fragments. Take them out of the parent rather than adding more mass.
    if(cell.center.distanceToSquared(hit)<.019 || random()<.31) {
      const index=parts.reduce((best,p,i)=>p.volume>parts[best].volume?i:best,0);
      const core=parts[index];
      if(core.volume>.000022) {
        const n=randomAxis();
        let max=-Infinity;
        for(const f of core.faces) for(const v of f.points) max=Math.max(max,n.dot(v));
        const d=max-.007-.012*random();
        const main=trim(core.faces,n,d,-1), flake=trim(core.faces,n.negate(),-d,-1);
        if(main.length>=4 && flake.length>=4) {
          const vol=measure(flake);
          if(vol>.00000018 && vol<core.volume*.28) {
            parts[index]={faces:main,volume:measure(main)};
            parts.push({faces:flake,volume:vol});
          }
        }
      }
    }
    shorten(parts);
    for(const part of parts) {
      const p=body(part.faces,part.volume);
      travel(p,shear,carry);
      // Mass scales cubically. Thin, small chips get more angular velocity for
      // the same edge speed. The heavier core has very little lateral travel.
      const light=clamp(.039/p.size,.5,2);
      const dv=delta(p.at,cell.center);
      const away=delta(p.at,hit);away.y=0;
      p.v.copy(slideDirection(p)).multiplyScalar(cfg.tip*light*(.46+random()*.66)*(.46+1.35*p.pace));
      p.v.addScaledVector(away.normalize(),.046).addScaledVector(dv,1.82);
      p.v.y=-.018-random()*.083;
      const tilt=new V(dir.z,0,-dir.x).addScaledVector(randomAxis(),.78).normalize();
      const spin=cfg.coreSpin && p.size>.038 ? cfg.coreSpin : cfg.spin;
      p.omega.copy(tilt).multiplyScalar((1.4+random()*2.7)*light*spin);
      p.airDrag=clamp(.003/p.size,.035,.68);
      support(p);
      moving.add(p);
      stats.released++;
      if(p.size<.024)stats.fine++;
      if(p.size>.056)stats.coarse++;
    }
  }

  function strikeSurface(p,kind,speed) {
    const ground=kind==='floor'||kind==='rubble';
    const incident=0.5*p.mass*speed*speed;
    // Available energy vs. area of new fracture. Large fast pieces can
    // break repeatedly on their way down, grains settle without a cascade.
    const work=incident/(p.size*p.size*1700*cfg.strength);
    const loss=kind==='rubble'?.84:1;
    const expected=cfg.split*loss*Math.sqrt(work)*(.36+.64*random());
    const extra=ground && p.size>.042 ? 1 : 0;
    const count=1+Math.min(ground?7:4,extra+Math.floor(expected+random()));
    if(count<2 || p.depth>2 || p.size<.019 || work<.025) return false;
    const parts=split(polygonsAt(p),p.volume,count,null,true);
    if(parts.length<2) return false;
    shorten(parts);
    stats.broken[kind]=(stats.broken[kind]||0)+1;
    const dir=outward(p.at);
    for(const part of parts) {
      const chip=body(part.faces,part.volume);
      travel(chip,p.sin*.59,draw());
      const fraction=part.volume/p.volume;
      const side=delta(chip.at,p.at);side.y=0;
      side.normalize();
      const energy=Math.min(1,speed/3.25);
      const scatter=(1-fraction)*energy*(.27+random()*.47)*(.46+2.65*draw()**1.3);
      chip.v.copy(p.v).multiplyScalar(ground ? .42+.44*draw() : .71);
      chip.v.addScaledVector(side,scatter);
      chip.v.addScaledVector(dir,energy*(ground ? .025+.12*draw() : .22));
      chip.v.y=cfg.bounce*speed*(1.3-fraction)*(.32+random()*.65);
      chip.omega.copy(p.omega).multiplyScalar(.34)
        .addScaledVector(randomAxis(),cfg.spin*energy*(1-fraction)*10);
      if(kind==='fragment') {
        // Keep moving down with the parent. Only a solid support can
        // reverse the fall of the newly separated chips.
        chip.v.copy(p.v).addScaledVector(side,scatter*.46);
        chip.lock=.085;
      }
      chip.depth=p.depth+1;
      chip.contact=kind;
      chip.airDrag=clamp(.003/chip.size,.03,.68);
      chip.age=ground?0:p.age;
      support(chip);
      moving.add(chip);
    }
    moving.delete(p);
    return true;
  }

  function contact(p,at,speed,kind) {
    const power=clamp(Math.sqrt(p.mass)*speed/1.32,.035,1.3);
    if(!loudest || power>loudest.power) loudest={at:at.clone(),power,size:p.size,kind};
    if(elapsed-lastDust>.028 && speed>.76) {
      lastDust=elapsed;
      onCrumble(at,speed,p.size);
    }
    return strikeSurface(p,kind,speed);
  }

  function settle(p) {
    moving.delete(p);
    stats.settled++;stats.settledVolume+=p.volume;
    // Save 15% of the floor pieces for fading at full speed, up to 39%
    // below 30 fps. Limit unused credit so a run of wedges can't clear a
    // whole patch later. Only lasting stone supports subsequent impacts.
    const load=clamp((frameTime-1/50)/(1/30-1/50),0,1);
    fadeBudget=Math.min(3,fadeBudget+.15+.24*load);
    if(fadeBudget>=1 && p.size<.017+.011*Math.random()) {
      fadeBudget--;
      fines.append(p);
      stats.temporary++;
    } else {
      bed.append(p);
      supports.deposit(p);
    }
  }

  function advance(p,dt) {
    p.previousAt.copy(p.at);
    p.previousQ.copy(p.q);
    p.age+=dt;
    const before=p.at.y+p.low.y;
    const v=p.v;
    v.y-=gravity*dt;
    v.multiplyScalar(1/(1+dt*p.airDrag));
    p.at.addScaledVector(v,dt);
    const spin=p.omega.length();
    if(spin>.0001) {
      turn.setFromAxisAngle(scratch.copy(p.omega).divideScalar(spin),spin*dt);
      p.q.premultiply(turn).normalize();
    }
    const low=support(p);
    const hit=supports.below(p.at,before+.002);
    if(low>hit.y+.00015) {
      if(low>hit.y+.006) {p.rest=0;p.contact=null;}
      return;
    }
    const speed=Math.max(0,-v.y);
    p.at.y+=hit.y-low+.00004;
    const ground=hit.kind==='floor'||hit.kind==='rubble';
    if(speed>.48 && hit.kind!==p.contact) {
      const at=scratch.copy(p.at).add(p.low);
      if(contact(p,at,speed,hit.kind)) return;
    }
    p.contact=hit.kind;
    const arm=p.low;
    const energy=speed/(p.extent*p.extent+.00001);
    const torque=Math.min(8,energy*p.extent*.26);
    p.omega.x-=arm.z/p.extent*torque;
    p.omega.z+=arm.x/p.extent*torque;
    const loss=hit.kind==='rubble'?.32:1;
    v.y=speed>.48 ? speed*cfg.bounce*loss : 0;
    if(ground) {
      // Dry friction takes the horizontal energy out quickly. A falling
      // stone tips onto a face before it becomes part of the rubble bed.
      // Larger wedges skid a short distance, chips scatter between them.
      const friction=Math.exp(-dt*cfg.brake*p.grip*(hit.kind==='rubble'?8.6:5.2));
      v.x*=friction;v.z*=friction;
      p.omega.multiplyScalar(Math.exp(-dt*cfg.brake*14));
      p.rest+=dt;
      if((p.rest>.10 && v.lengthSq()<.004 && p.omega.lengthSq()<.48) || p.rest>.5 || p.age>3.6) {
        settle(p);
      }
    } else {
      // Only the floor and its rubble can put a fragment to sleep. Carry
      // loose pieces over the lip even if the player pauses between strikes.
      const dir=slideDirection(p);
      p.rest=0;
      const slope=(finishing?3.9:2.65)*(.64+p.pace*.87);
      v.x+=dir.x*slope*dt;v.z+=dir.z*slope*dt;
      const pace=Math.hypot(v.x,v.z), max=finishing ? Math.max(.61,p.pace) : p.pace;
      if(pace>max) {v.x*=max/pace;v.z*=max/pace;}
      const roll=Math.min(11,pace/p.extent*.70);
      p.omega.lerp(scratch.set(dir.z*roll,0,-dir.x*roll),.18);
    }
  }

  // Catch a wedge overtaking another moving piece. The small collision
  // cores avoid impulses between interlocked siblings on the release frame.
  // The speed threshold excludes neighbouring pieces in common free fall.
  const buckets=new Map(), axis=new V(), relative=new V();
  function collide(dt) {
    buckets.clear();
    const unit=.075;
    for(const p of moving) {
      p.lock=Math.max(0,(p.lock||0)-dt);
      if(p.size<.015 || p.lock || p.v.y<-.96) continue;
      const i=Math.floor(p.at.x/unit),j=Math.floor(p.at.y/unit),k=Math.floor(p.at.z/unit);
      const key=i+64*j+4096*k;
      p.next=buckets.get(key);
      buckets.set(key,p);
    }
    if(!buckets.size) return;
    for(const a of moving) {
      if(a.size<.019 || a.lock || a.v.y>-1.18) continue;
      const x=a.at.x/unit,y=a.at.y/unit,z=a.at.z/unit;
      const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
      const reach=.39*a.size+.037;
      const left=x-i<reach/unit?-1:0, right=i+1-x<reach/unit?1:0;
      const front=z-k<reach/unit?-1:0, back=k+1-z<reach/unit?1:0;
      cells:for(let iz=front;iz<=back;iz++) for(let iy=-1;iy<=0;iy++) for(let ix=left;ix<=right;ix++) {
        let b=buckets.get(i+ix+64*(j+iy)+4096*(k+iz));
        for(;b;b=b.next) {
          if(b.lock || b.at.y>=a.at.y) continue;
          const dist=axis.subVectors(a.at,b.at).length();
          if(dist<.0001 || dist>.39*(a.size+b.size)) continue;
          axis.divideScalar(dist);
          const approach=relative.subVectors(b.v,a.v).dot(axis);
          if(approach<1.02) continue;
          const sum=a.mass+b.mass;
          const jolt=(1+cfg.bounce)*approach;
          a.v.addScaledVector(axis, jolt*b.mass/sum);
          b.v.addScaledVector(axis,-jolt*a.mass/sum);
          // Bleed excess shear into spin and heat at the contact.
          for(const p of [a,b]) {
            p.lock=.075;
            const lateral=Math.hypot(p.v.x,p.v.z);
            if(lateral>.62){p.v.x*=.62/lateral;p.v.z*=.62/lateral;}
            p.v.y=Math.min(p.v.y,.18);
            p.omega.addScaledVector(randomAxis(),Math.min(4,approach));
          }
          stats.collisions++;
          // Use the relative energy in the frame of the two centres of mass.
          contact(a,a.at,approach*Math.sqrt(b.mass/sum),'fragment');
          break cells;
        }
      }
    }
    for(const p of moving) p.next=null;
  }

  const stepBodies=[];
  function update(dt) {
    clock.value+=dt;
    if(!moving.size) {fines.flush();return;}
    // Average actual frame times during carving, ignoring isolated hitches.
    frameTime+=(Math.min(dt,.05)-frameTime)*(1-Math.exp(-dt/.8));
    stats.peak=Math.max(stats.peak,moving.size);
    residual+=dt;
    // Very rapid taps can leave over a thousand bodies airborne. The swept
    // height test still catches ledges when using one 60 Hz step per frame.
    const interval=moving.size>800 ? step*2 : step;
    while(residual>=interval) {
      residual-=interval;elapsed+=interval;
      // Advance each parent or its children once per substep, never both.
      if(moving.size>1) collide(interval);
      let count=0;
      for(const part of moving) stepBodies[count++]=part;
      for(let i=0;i<count;i++) advance(stepBodies[i],interval);
    }
    if(loudest && elapsed-lastLand>(cfg.landInterval ?? .079)) {
      onLand(loudest.at,loudest.power,loudest.size,loudest.kind);
      lastLand=elapsed;loudest=null;
    }
    if(!moving.size) {loudest=null;stepBodies.length=0;}
    live.clear();
    const alpha=residual/interval;
    for(const p of moving) live.append(p,alpha);
    live.flush();bed.flush();fines.flush();
  }
  function dropFrustum(camera) {
    camera.updateMatrixWorld();
    const projection=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    const frustum=new THREE.Frustum().setFromProjectionMatrix(projection);
    for(const plane of frustum.planes) plane.constant+=.15;
    return frustum;
  }
  function prepareBed(camera,slabAt) {
    const apply=bed.prepareCollapse(slabAt,dropFrustum(camera));
    if(!apply) return;
    // The frustum margin covers normal camera motion. Recheck after a resize.
    const projection=camera.projectionMatrix.clone();
    return frustum => apply(projection.equals(camera.projectionMatrix) ? null : frustum);
  }
  function collapse(camera,slabAt,applyBed) {
    for(const p of moving) bed.append(p);
    moving.clear();
    live.clear();
    const frustum=dropFrustum(camera);
    if(applyBed) applyBed(frustum);
    else bed.prepareCollapse(slabAt,frustum)?.();
    // Fines continue fading until the last frame.
    fines.prepareCollapse(slabAt,frustum)?.();
  }
  return {reset,release,finish,update,prepareBed,collapse,get moving(){return moving.size>0;},stats:()=>({...stats,moving:moving.size})};
}
