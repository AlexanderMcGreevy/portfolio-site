// A solid block split into matching irregular cells. The outside stays continuous
// until a strike opens the joints. Every piece keeps its own original marble grain.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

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
  const counts = size.clone().divideScalar(.075).round().max(new V(2, 2, 2));
  const jitter = i => i + .06 + random() * .88;
  for (let z = 0; z < counts.z; z++) for (let y = 0; y < counts.y; y++) for (let x = 0; x < counts.x; x++) {
    const seed = new V(jitter(x), jitter(y), jitter(z)).divide(counts).multiply(size).add(lo);
    seeds.push(seed);
    // A few closely spaced pairs produce thin flakes among the larger wedges.
    if (random() < .18) seeds.push(seed.clone().lerp(new V(random(), random(), random()).multiply(size).add(lo), .09));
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
    return { index, faces, center: mean(vertices), vertices };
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

function buildGeometry(pieces, lo, hi) {
  const points = [], seams = [], owners = [];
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
          owners.push(p);
          prev = next;
        }
        a = b;
      }
      face.end = points.length / 3;
    }
    p.end = points.length / 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('rest', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('seam', new THREE.Float32BufferAttribute(seams, 2));
  geo.setAttribute('opening', new THREE.BufferAttribute(new Float32Array(points.length / 3), 1));
  geo.computeVertexNormals();
  // Keep internal faces out of both the color and shadow passes. Until the
  // crack opens, adjacent wedges share a single uninterrupted outer surface.
  const index = new THREE.BufferAttribute(new Uint32Array(points.length / 3), 1);
  geo.setIndex(index);
  function showCuts() {
    let length = 0;
    for (const p of pieces) {
      if (p.broken) continue;
      for (const face of p.faces) {
        if (!p.body && face.neighbor >= 0 && !pieces[face.neighbor].body) continue;
        for (let i = face.start; i < face.end; i++) index.array[length++] = i;
      }
    }
    geo.setDrawRange(0, length);
    index.needsUpdate = true;
  }
  showCuts();
  return { geo, owners, showCuts };
}

// One draw call for the whole block, including stones that have already fallen.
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

function makeWorld(plinth, floor, bottom) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0), allowSleep: true });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.solver.iterations = 7;
  world.defaultContactMaterial.friction = .73;
  world.defaultContactMaterial.restitution = .055;
  const plane = new CANNON.Body({ shape: new CANNON.Plane() });
  plane.quaternion.setFromEuler(-Math.PI/2, 0, 0);
  plane.position.y = floor;
  world.addBody(plane);
  const base = new CANNON.Body({ shape: new CANNON.Box(new CANNON.Vec3(plinth.w*.49, (bottom-floor)*.5, plinth.d*.49)) });
  base.position.y = (floor + bottom) / 2;
  world.addBody(base);
  return world;
}

function hull(p) {
  // Slightly inset convex colliders keep neighboring pieces from exploding
  // on contact while their chipped edges are still interlocked.
  const points = p.vertices.map(v => diff(v,p.center).multiplyScalar(.925));
  const faces = p.faces.map(f => f.points.map(v => p.vertices.findIndex(q => q.distanceToSquared(v)<1e-16)));
  return new CANNON.ConvexPolyhedron({
    vertices: points.map(v => new CANNON.Vec3(v.x,v.y,v.z)), faces,
  });
}

function kick(p, origin, random) {
  // Use a simple contact sphere for friable stone. Only lasting wedges
  // need full convex hulls to come to rest on one of their actual faces.
  p.fragile = random() < .951;
  const extent = Math.max(...p.vertices.map(v => v.distanceTo(p.center)));
  const shape = p.fragile ? new CANNON.Sphere(extent*.49) : hull(p);
  // Density of marble is roughly 2700 kg/m³. Sum the signed tetrahedra of
  // this particular cell, so broad wedges resist a blow more than thin flakes.
  let volume = 0;
  for (const { points } of p.faces) {
    const a = diff(points[0],p.center);
    for (let i=2; i<points.length; i++) {
      volume += a.dot(diff(points[i-1],p.center).cross(diff(points[i],p.center)))/6;
    }
  }
  const mass = Math.max(.06, Math.abs(volume)*2700);
  const body = new CANNON.Body({
    mass, shape, linearDamping: .1, angularDamping: .42,
    sleepSpeedLimit: .14, sleepTimeLimit: .26,
  });
  body.position.copy(p.center);
  const side = diff(p.center, origin).normalize();
  const out = p.out.clone().multiplyScalar(1.4).addScaledVector(side,.33);
  out.y = 0;
  const speed = Math.min(1.22, (.58 + random()*.2)/Math.sqrt(mass));
  out.normalize().multiplyScalar(speed);
  body.velocity.set(out.x, -.10 + random()*.11, out.z);
  const spin = 6.8 * speed;
  body.angularVelocity.set((random()-.5)*spin, (random()-.5)*spin, (random()-.5)*spin);
  return body;
}

export function fractureBlock({ bounds, bottom, plinth, floor, surface, material, onBreak, onLand, onCrumble }) {
  let seed = 1703;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const { cx, cz, hx, hz, y1 } = bounds;
  const lo = new V(cx-hx,bottom,cz-hz), hi = new V(cx+hx,y1,cz+hz);
  const pieces = partition(lo,hi,random);
  supports(pieces, surface, bottom);
  const { geo, owners, showCuts } = buildGeometry(pieces,lo,hi);
  const impact = { value: new THREE.Vector4(0,0,0,1) };
  const mesh = new THREE.Mesh(geo, prepareMaterial(material, impact));
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const world = makeWorld(plinth, floor, bottom);
  const { position, rest, opening } = geo.attributes;
  const active = new Set(), vector = new V();
  let elapsed = 0, lastLand = -1, lastBreak = -1;

  function pick(ray) {
    const owner = h => owners[h.face.a / 3];
    const h = ray.intersectObject(mesh, false).find(h => !owner(h).loose);
    return h && { point: h.point, distance: h.distance, piece: owner(h) };
  }

  function strike(hit, piece, blowsLeft) {
    impact.value.set(hit.x, hit.y, hit.z, 0);
    const candidates = pieces.filter(p => !p.loose);
    // Small bites at first. As more edges become exposed a little more can
    // fall with each hit. Reserve some material for the last few cuts.
    const fraction = candidates.length / pieces.length;
    const bite = fraction > .97 ? .32 : fraction > .88 ? .59 : fraction > .68 ? .84 : 1;
    const count = blowsLeft === 1 ? candidates.length :
      Math.max(1, Math.round(candidates.length / blowsLeft * bite));
    // Prefer neighboring exposed edges. The inside layer stays with the
    // portrait until the last few taps, even if the same spot is hit again.
    for (const p of candidates) {
      const exposed = p.neighbors.filter(n => n.loose).length;
      p.rank = p === piece ? -1 : Math.hypot(p.center.x-hit.x, p.center.y-hit.y, (p.center.z-hit.z)*.64) -
        Math.min(4,exposed)*.009 - Math.min(.16,p.depth)*.64 + random()*.024;
    }
    const chosen = candidates.sort((a,b) => a.rank-b.rank).slice(0,count);
    for (const p of chosen) p.loose = true;
    // Free any overhang that has lost its connection to both pedestal and scan.
    const attached = new Set(candidates.filter(p => p.anchor && !p.loose));
    for (const p of attached) for (const n of p.neighbors) if (!n.loose) attached.add(n);
    for (const p of candidates) if (!p.loose && !attached.has(p)) {
      p.loose = true;
      chosen.push(p);
    }
    for (const p of chosen) {
      const travel = p === piece ? 0 : Math.min(.29, p.center.distanceTo(hit)) * .53;
      p.startTime = elapsed + travel;
      p.release = p.startTime + .124 + random()*.097;
      p.hit = hit;
      active.add(p);
    }
    return pieces.some(p => !p.loose);
  }

  function update(dt) {
    elapsed += dt;
    impact.value.w += dt;
    if (!active.size) return;
    let move = false, split = false, changed = false;
    for (const p of active) {
      if (elapsed < p.startTime || p.body) continue;
      const t = (elapsed-p.startTime) / (p.release-p.startTime);
      opening.array.fill(t < 1 ? Math.min(1,t*1.32) : .045, p.start, p.end);
      split = true;
      if (t < 1) continue;
      changed = true;
      p.body = kick(p,p.hit,random);
      p.body.addEventListener('collide', ({ body, contact }) => {
        if (body.mass !== 0) return;
        p.broken = p.fragile || p.body.position.y > floor+.18;
        const speed = Math.abs(contact.getImpactVelocityAlongNormal());
        if (speed > 1.35 && elapsed-lastLand > .065 && p.body.position.y < bottom+.08) {
          lastLand = elapsed;
          onLand(p.body.position, Math.min(speed * Math.sqrt(p.body.mass)/3.6,1.15));
        }
      });
      world.addBody(p.body);
      if (elapsed-lastBreak > .044) {
        lastBreak = elapsed;
        onBreak(p.center);
      }
    }
    if (split) opening.needsUpdate = true;
    world.step(1/90, dt, 6);
    for (const p of active) {
      const body = p.body;
      if (!body) continue;
      if (p.broken) {
        active.delete(p);
        world.removeBody(body);
        onCrumble(body.position);
        changed = true;
        continue;
      }
      const q = body.quaternion;
      for (let i = p.start; i < p.end; i++) {
        vector.fromBufferAttribute(rest,i).sub(p.center).applyQuaternion(q).add(body.position);
        position.setXYZ(i,vector.x,vector.y,vector.z);
      }
      move = true;
      if (body.sleepState === CANNON.Body.SLEEPING || elapsed-p.release > 2.5) {
        // Keep the rubble visible but stop spending CPU time on settled stones.
        active.delete(p);
        world.removeBody(body);
      }
    }
    if (changed) showCuts();
    if (move) {
      position.needsUpdate = true;
      geo.boundingSphere = null;
    }
  }
  return { mesh, pick, strike, update };
}
