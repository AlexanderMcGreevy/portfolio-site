// A solid block split into matching irregular cells. The outside stays continuous
// until a strike opens the joints. Every piece keeps its own original marble grain.
import * as THREE from 'three';
import { createFragments, measure } from './fragments.js';
import { blend as profile } from './blend.js';

const V = THREE.Vector3;
const mean = points => points.reduce((p, v) => p.add(v), new V()).divideScalar(points.length);
const diff = (a, b) => new V().subVectors(a, b);
const clipEps = 1e-8;

function orderFace(points, normal) {
  const middle = mean(points);
  const x = diff(points[0], middle).normalize();
  const y = new V().crossVectors(normal, x);
  const angle = p => Math.atan2(diff(p, middle).dot(y), diff(p, middle).dot(x));
  return points.sort((a, b) => angle(a) - angle(b));
}

function boxFaces(lo, hi) {
  const corners = Array.from({ length: 8 }, (_, k) =>
    new V(k & 1 ? hi.x : lo.x, k & 2 ? hi.y : lo.y, k & 4 ? hi.z : lo.z));
  const faces = [];
  for (let i = 0; i < 3; i++) for (const side of [-1, 1]) {
    const normal = new V().setComponent(i, side);
    const points = corners.filter(p => p.getComponent(i) === (side > 0 ? hi : lo).getComponent(i));
    faces.push({ points: orderFace(points, normal), neighbor: -1 });
  }
  return faces;
}

// Keep the half of the polyhedron nearer to this seed than the next seed.
function trim(faces, normal, limit, neighbor) {
  const cut = [], result = [];
  for (const face of faces) {
    const points = [];
    let a = face.points.at(-1), da = a.dot(normal) - limit;
    for (const b of face.points) {
      const db = b.dot(normal) - limit;
      if ((da > 0) !== (db > 0)) {
        const p = a.clone().lerp(b, da / (da - db));
        if (!cut.some(v => v.distanceToSquared(p) < 1e-16)) cut.push(p);
        points.push(p);
      }
      if (db <= 0) points.push(b);
      a = b; da = db;
    }
    if (points.length >= 3) result.push({ points, neighbor: face.neighbor });
  }
  if (cut.length >= 3) result.push({ points: orderFace(cut, normal), neighbor });
  return result;
}

function partition(lo, hi, random) {
  const seeds = [], box = boxFaces(lo, hi);
  const size = diff(hi, lo);
  // Small clusters at the skin of the block and a coarser interior. Avoid
  // regular rows and generate a few veins of much smaller, adjacent cells.
  function site() {
    return new V(random(),random(),random()).multiply(size).add(lo);
  }
  const count = Math.round(size.x*size.y*size.z / .066**3);
  for (let j=0;j<count;j++) seeds.push(site());
  for (let j=0;j<68;j++) {
    const axis = Math.floor(random()*3), start = site(), end = site();
    const side = random()<.5 ? lo : hi;
    const inset = (side===lo ? 1 : -1) * (.003+.032*random());
    start.setComponent(axis,side.getComponent(axis)+inset);
    end.setComponent(axis,side.getComponent(axis)+inset);
    const n = 1 + Math.floor(5*random()**1.7);
    for (let k=0;k<n;k++) seeds.push(start.clone().lerp(end,k*.06));
  }
  return seeds.map((seed, index) => {
    let faces = box;
    const near = seeds.map((p, i) => ({ i, d: p.distanceToSquared(seed) })).sort((a, b) => a.d - b.d);
    for (const { i, d } of near) {
      if (i === index) continue;
      const n = diff(seeds[i], seed).normalize();
      const limit = seed.dot(n) + .5 * Math.sqrt(d);
      let intersects = false, radius2 = 0;
      for (const face of faces) for (const p of face.points) {
        radius2 = Math.max(radius2, p.distanceToSquared(seed));
        if (p.dot(n) > limit + clipEps) intersects = true;
      }
      if (4 * radius2 < d) break;
      if (intersects) faces = trim(faces, n, limit, i);
    }
    const vertices = [];
    for (const f of faces) for (const p of f.points) {
      if (!vertices.some(v => v.distanceToSquared(p) < 1e-16)) vertices.push(p);
    }
    const volume = measure(faces);
    return { index, faces, center: mean(vertices), vertices, volume,
      outer: faces.some(f=>f.neighbor<0) };
  });
}

// Both sides of an edge sample the same displacement, even when traversed in
// opposite directions. Keep the sawn outside faces flat. Only the cuts splinter.
function chipped(p, lo, hi) {
  const { x, y, z } = p, out = p.clone();
  const wave = (a, b, c) => Math.sin(84*a + 48*b - 37*c) * .0018 +
    Math.sin(190*b - 141*a + 83*c) * .00095 + Math.sin(354*c + 325*b) * .0005;
  const fade = (v, a, b) => Math.min(1, Math.min(v - a, b - v) * 105);
  out.x += wave(x,y,z) * fade(x,lo.x,hi.x);
  out.y += wave(z,x,y) * fade(y,lo.y,hi.y);
  out.z += wave(y,z,x) * fade(z,lo.z,hi.z);
  return out;
}

function cutFaces(pieces, lo, hi) {
  const points = [], seams = [];
  for (const p of pieces) {
    p.start = points.length / 3;
    for (const face of p.faces) {
      face.start = points.length / 3;
      const center = mean(face.points), top = chipped(center, lo, hi);
      const inner = face.neighbor < 0 ? 0 : 1;
      let a = face.points.at(-1);
      for (const b of face.points) {
        const length = a.distanceTo(b);
        if (length < 1e-7) { a = b; continue; }
        const height = diff(b, a).cross(diff(center, a)).length() / length;
        const steps = Math.max(1, Math.ceil(length / .024));
        let prev = chipped(a, lo, hi);
        for (let i = 1; i <= steps; i++) {
          const next = chipped(a.clone().lerp(b, i / steps), lo, hi);
          points.push(top.x, top.y, top.z, prev.x, prev.y, prev.z, next.x, next.y, next.z);
          seams.push(height, inner, 0, inner, 0, inner);
          prev = next;
        }
        a = b;
      }
      face.end = points.length / 3;
    }
    p.end = points.length / 3;
  }
  return { points: new Float32Array(points), seams: new Float32Array(seams) };
}

function buildGeometry(pieces, {points, seams}) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('rest', new THREE.BufferAttribute(points, 3));
  geo.setAttribute('seam', new THREE.BufferAttribute(seams, 2));
  geo.setAttribute('opening', new THREE.BufferAttribute(new Float32Array(points.length / 3), 1));
  geo.computeVertexNormals();
  const positions=geo.attributes.position;
  for(const p of pieces) {
    p.box=new THREE.Box3();
    const v=new V();
    for(let i=p.start;i<p.end;i++) p.box.expandByPoint(v.fromBufferAttribute(positions,i));
  }
  // Keep internal faces out of both the color and shadow passes. Until the
  // crack opens, adjacent wedges share a single uninterrupted outer surface.
  const index = new THREE.BufferAttribute(new Uint32Array(points.length / 3), 1);
  geo.setIndex(index);
  function showCuts() {
    let length = 0;
    for (const p of pieces) {
      if (p.broken) continue;
      for (const face of p.faces) {
        if (face.neighbor >= 0 && !pieces[face.neighbor].broken) continue;
        for (let i = face.start; i < face.end; i++) index.array[length++] = i;
      }
    }
    geo.setDrawRange(0, length);
    index.clearUpdateRanges();
    if(length) {
      index.addUpdateRange(0,length);
      index.needsUpdate = true;
    }
  }
  showCuts();
  return { geo, showCuts };
}

// One draw call for the intact part of the block.
function prepareMaterial(material, impact) {
  material.flatShading = true;
  material.side = THREE.FrontSide;
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = sh => {
    compile(sh);
    sh.uniforms.impact = impact;
    sh.vertexShader = 'attribute vec3 rest; attribute vec2 seam; attribute float opening; varying vec3 vSplit;\n' +
      sh.vertexShader.replace('#include <project_vertex>', `
        vO = rest;
        vSplit = vec3(seam,opening);
        #include <project_vertex>`);
    sh.fragmentShader = 'uniform vec4 impact; varying vec3 vSplit;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `
      float grit = vnoise(vO*560.);
      float mottling = vnoise(vO*114.);
      float raw = vSplit.y;
      float separation = vSplit.z;
      float width = (.0003 + .0018*separation) * (.6 + grit + .32*mottling);
      float fissure = (1.-smoothstep(.1*width, width+.00048, vSplit.x)) * min(1.,separation*3.);
      // A few fine cracks run from the contact into the larger joints.
      if (impact.w < .25) {
        vec3 d = vO-impact.xyz;
        float r = length(d);
        float front = 1.-smoothstep(-.015,.012,r-impact.w*1.28);
        float tail = 1.-smoothstep(.08,.24,impact.w);
        vec3 line = d + .007 * vec3(mottling-.5, vnoise(vO*85.+15.)-.5, grit-.5);
        float a = atan(line.y+.39*line.z, line.x-.54*line.z);
        float l = abs(sin(a*3.5+vnoise(vO*44.)*2.))*(.006+r);
        float hairline = (1.-smoothstep(.0005,.004,l))*(1.-smoothstep(.035,.135,r));
        fissure = max(fissure, hairline*front*tail);
      }
      float rim = 1.-smoothstep(0.,.005,vSplit.x);
      diffuseColor.rgb *= mix(1.,.65 + .24*mottling + .16*grit,raw);
      diffuseColor.rgb *= 1. - (.13*raw + .19*separation)*rim;
      diffuseColor.rgb *= 1. - .9*fissure;
      gRough = mix(.49,.9,raw);
      #include <roughnessmap_fragment>`);
  };
  return material;
}

// Use the real scan as a support for nearby stone. Estimate the depth of
// each cell relative to the nearest point on the portrait, in metres.
function supports(pieces, surface, low) {
  for (const p of pieces) {
    let best = Infinity, closest = null;
    for (const v of surface) {
      const d = p.center.distanceToSquared(v);
      if (d < best) { closest = v; best = d; }
    }
    const direction = diff(p.center, closest);
    const radial = new V(p.center.x, Math.max(0,p.center.y-1.72), p.center.z);
    p.depth = Math.sqrt(best) * Math.sign(direction.dot(radial));
    p.anchor = p.depth < .046 || p.vertices.some(v => v.y < low + .0001);
    p.out = radial.normalize();
    p.neighbors = p.faces.filter(f => f.neighbor >= 0).map(f => pieces[f.neighbor]);
  }
}

// The block is divided once at setup. Strike budgets are
// measured in volume, so clipping a thin edge won't cost a whole large chunk.
export function cutBlock(bounds, bottom, surface) {
  let seed = 1703;
  const random = () => (seed = seed*16807 % 2147483647) / 2147483647;
  const {cx,cz,hx,hz,y1} = bounds;
  const lo = new V(cx-hx,bottom,cz-hz), hi = new V(cx+hx,y1,cz+hz);
  const pieces = partition(lo,hi,random);
  supports(pieces,surface,bottom);
  return { pieces, ...cutFaces(pieces,lo,hi) };
}

export function fractureBlock({ bounds, bottom, plinth, floor, surface, material, onBreak, onLand, onCrumble, baked }) {
  const cutsData = baked ?? cutBlock(bounds, bottom, surface);
  const { pieces } = cutsData;
  const { geo, showCuts } = buildGeometry(pieces, cutsData);
  let seed = 50539;
  const random = () => (seed = seed*16807 % 2147483647) / 2147483647;
  const impact = { value:new THREE.Vector4(0,0,0,1) };
  const mesh = new THREE.Mesh(geo,prepareMaterial(material,impact));
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const opening = geo.attributes.opening;
  const pending = new Set();
  const debris = createFragments({ mesh, pieces, bounds, surface, bottom, floor, plinth,
    trim, onLand, onCrumble });
  const total = pieces.reduce((s,p)=>s+p.volume,0);
  let remaining=total, elapsed=0, lastBreak=-1, cuts=0;
  let nextSlip=profile.slip.first, slips=0, largestSlip=0;

  debris.reset(profile);

  // At rest the block is in world space. Test only exposed triangles in
  // intersected cells, with the same winding and displaced edges we draw.
  const a=new V(), b=new V(), c=new V(), point=new V();
  function pick({ray}) {
    let hit=null, best=Infinity;
    const pos=geo.attributes.position;
    for(const piece of pieces) {
      if(piece.loose || !ray.intersectsBox(piece.box)) continue;
      for(const face of piece.faces) {
        if(face.neighbor>=0 && !pieces[face.neighbor].broken) continue;
        for(let i=face.start;i<face.end;i+=3) {
          a.fromBufferAttribute(pos,i);
          b.fromBufferAttribute(pos,i+1);
          c.fromBufferAttribute(pos,i+2);
          if(!ray.intersectTriangle(a,b,c,true,point)) continue;
          const d=ray.origin.distanceToSquared(point);
          if(d<best) {best=d;hit={point:point.clone(),distance:Math.sqrt(d),piece};}
        }
      }
    }
    return hit;
  }

  function strike(hit, piece, blowsLeft) {
    impact.value.set(hit.x,hit.y,hit.z,0);
    const candidates=pieces.filter(p=>!p.loose);
    const first = [.29,.48,.62,.73,.82,.91][cuts] ?? 1;
    const variation = .89+.22*random();
    const allowance=remaining/Math.max(1,blowsLeft)*first*variation;
    const chosen=[];
    let taken=0;
    // Advance inwards from a real free face. The depth penalty keeps the
    // first cuts shallow even on repeated taps at the centre of the scan.
    for (const p of candidates) {
      const d=diff(p.center,hit);
      p.rank = p===piece ? -1 : Math.hypot(d.x,d.y,d.z*.86) -
        Math.min(.15,p.depth)*.52 + random()*.016;
      p.exposed = p.neighbors.filter(n=>n.loose).length;
    }
    while(candidates.length && (blowsLeft===1 || taken<allowance)) {
      let best=Infinity, index=0;
      if(blowsLeft>1) {
        for(let j=0;j<candidates.length;j++) {
          const p=candidates[j];
          const cost=p.rank-Math.min(5,p.exposed)*.008+
            (!p.outer && !p.exposed ? .50 : 0);
          if(cost<best) { index=j; best=cost; }
        }
      }
      const p=candidates[index];
      if(chosen.length && blowsLeft>1 && taken+.45*p.volume>allowance) break;
      candidates[index]=candidates[candidates.length-1]; candidates.pop();
      p.loose=true; chosen.push(p); taken+=p.volume;
      for(const n of p.neighbors) n.exposed++;
    }
    const attached = new Set(candidates.filter(p=>p.anchor));
    for(const p of attached) for(const n of p.neighbors) if(!n.loose) attached.add(n);
    for(const p of candidates) if(!attached.has(p)) {
      p.loose=true; chosen.push(p); taken+=p.volume;
    }
    remaining=Math.max(0,remaining-taken);
    const final=attached.size===0;
    if(final) debris.finish();
    let lastRelease=elapsed;
    for(let i=0;i<chosen.length;i++) {
      const p=chosen[i];
      const d=Math.min(1,p.center.distanceTo(hit)/.19);
      p.startTime=elapsed+(i===0 ? 0 : d*.049);
      p.release=p.startTime+profile.hold+profile.spread*(.6*d+.4*random());
      p.source=hit;
      p.slip=false;
      lastRelease=Math.max(lastRelease,p.release);
      pending.add(p);
    }
    cuts++;
    // Occasionally leave one attached edge behind for a fraction of a
    // second. It comes from this cut's allowance. Never loosen extra stone.
    if(!final && cuts>=nextSlip) {
      const s=profile.slip;
      const limit=Math.min(taken*s.share,.00021);
      const edge=chosen.slice(1).filter(p=>p.volume<=limit &&
        p.neighbors.some(n=>!n.loose) && p.center.distanceToSquared(hit)<.18**2)
        .sort((a,b)=>b.volume-a.volume)[0];
      if(edge) {
        edge.slip=true;
        edge.release=lastRelease+s.delay;
        edge.startTime=lastRelease;
        slips++;
        largestSlip=Math.max(largestSlip,edge.volume/taken);
        nextSlip=cuts+s.minGap+Math.floor(random()*(s.maxGap-s.minGap+1));
      }
    }
    return !final;
  }

  function update(dt) {
    elapsed+=dt;
    impact.value.w+=dt;
    let open=false, changed=false;
    if(pending.size) opening.clearUpdateRanges();
    for(const p of pending) {
      if(elapsed<p.startTime) continue;
      const phase=(elapsed-p.startTime)/(p.release-p.startTime);
      const amount=Math.min(1,phase*2);
      if(opening.array[p.start]!==amount) {
        opening.array.fill(amount,p.start,p.end);
        opening.addUpdateRange(p.start,p.end-p.start);
        open=true;
      }
      if(phase<1) continue;
      p.broken=true; changed=true; pending.delete(p);
      debris.release(p,p.source);
      if(elapsed-lastBreak>.069) {
        onBreak(p.center,p.slip);
        lastBreak=elapsed;
      }
    }
    if(open) opening.needsUpdate=true;
    if(changed) showCuts();
    debris.update(dt);
    return pending.size>0 || debris.moving;
  }
  function stats() {
    return { cells:pieces.length, fraction:1-remaining/total, cuts, slips, largestSlip, pending:pending.size, ...debris.stats() };
  }
  function prepareBed(camera, slabAt) {
    if (!pending.size && !debris.moving) return debris.prepareBed(camera, slabAt);
  }
  return { mesh, pick, strike, update, stats, prepareBed, collapse: debris.collapse };
}
