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

// One draw call for the cut block and the wedges still in flight.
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

// The floor and the ledge are different contacts. A loose wedge may pause
// on the ledge. Only a direct impact with the floor splits the wedge.
function makeWorld(plinth, floor, bottom) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0), allowSleep: true });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.solver.iterations = 5;
  world.defaultContactMaterial.friction = .37;
  world.defaultContactMaterial.restitution = .035;
  const plane = new CANNON.Body({ shape: new CANNON.Plane() });
  plane.quaternion.setFromEuler(-Math.PI/2, 0, 0);
  plane.position.y = floor;
  world.addBody(plane);
  const base = new CANNON.Body({ shape: new CANNON.Box(new CANNON.Vec3(plinth.w*.49, (bottom-floor)*.5, plinth.d*.49)) });
  base.position.y = (floor + bottom) / 2;
  world.addBody(base);
  return { world, plane };
}

function detach(p, plinth) {
  let volume = 0;
  for (const { points } of p.faces) {
    const a = diff(points[0],p.center);
    for (let i=2; i<points.length; i++) {
      volume += a.dot(diff(points[i-1],p.center).cross(diff(points[i],p.center)))/6;
    }
  }
  const mass = Math.max(.06, Math.abs(volume)*2700);
  const radius = Math.cbrt(mass/2700)*.46;
  // Neighbouring cells start interlocked. Resolve against the static stone
  // and floor only, so the solver can't fire adjacent shards out of the block.
  const body = new CANNON.Body({
    mass, shape: new CANNON.Sphere(radius), collisionFilterGroup: 2, collisionFilterMask: 1,
    linearDamping: .04, angularDamping: .42, sleepSpeedLimit: .1, sleepTimeLimit: .26,
  });
  body.position.copy(p.center);
  const dx = plinth.w*.49 - Math.abs(p.center.x);
  const dz = plinth.d*.49 - Math.abs(p.center.z);
  p.downhill = dx < dz ? new V(Math.sign(p.center.x),0,0) : new V(0,0,Math.sign(p.center.z));
  p.tilt = new V(p.downhill.z,0,-p.downhill.x);
  p.clearance = Math.min(dx,dz);
  return body;
}

// The last carving blow frees any jammed pieces. Never disturb rubble that
// has settled on the floor, and never trigger this from the later head tap.
function freeWedge(p, random) {
  const body = p.body;
  body.wakeUp();
  p.free = true;
  const speed = .89 + random()*.42;
  const side = p.downhill.clone().addScaledVector(p.out,.45).normalize();
  body.velocity.set(side.x*speed, .34+random()*.49, side.z*speed);
  body.angularVelocity.set((random()-.5)*9,(random()-.5)*6,(random()-.5)*9);
}

// Keep the same falloff on both sides of the instant of impact. A wedge
// passes out of the spotlight as it falls below the pedestal's top lip.
function pedestalShadow(material, floor) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = shader => {
    compile(shader);
    shader.uniforms.groundY = { value:floor };
    shader.vertexShader = 'varying float altitude; uniform float groundY;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n altitude = position.y - groundY;');
    shader.fragmentShader = 'varying float altitude;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        outgoingLight *= .055 + .25*smoothstep(0.,.115,altitude) + .695*smoothstep(.11,.30,altitude);
        #include <opaque_fragment>`);
  };
  return material;
}

// Cut a real flake off the corner that hit the ground. Hold each paired
// fragment in one shared buffer. Once a piece settles it costs no more steps.
function floorFragments(mesh, pieces, floor, random) {
  const capacity = pieces.reduce((n,p) => n + 12*p.faces.length +
    6*p.faces.reduce((sum,f) => sum+f.points.length,0),0);
  const geo = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position',position);
  geo.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(capacity*3),3));
  geo.setDrawRange(0,0);
  const mat = new THREE.MeshStandardMaterial({ color:0xeeeae4, roughness:.9, flatShading:true, envMapIntensity:.65 });
  const rubble = new THREE.Mesh(geo,pedestalShadow(mat,floor));
  rubble.frustumCulled=false;
  rubble.receiveShadow = rubble.castShadow = true;
  mesh.add(rubble);
  const moving = new Set();
  let used = 0;

  function add(faces, p, light, speed) {
    const vertices = [], origin = p.body.position;
    for (const f of faces) {
      const pts = f.points;
      for (let i=2;i<pts.length;i++) vertices.push(pts[0],pts[i-1],pts[i]);
    }
    if (!vertices.length) return;
    const center = mean(vertices);
    const offsets = vertices.map(v => diff(v,center).multiplyScalar(.91).applyQuaternion(p.body.quaternion));
    const at = diff(center,p.center).applyQuaternion(p.body.quaternion).add(origin);
    const side = new V(at.x-origin.x,0,at.z-origin.z).normalize();
    const momentum = Math.min(1,speed/3);
    const velocity = side.multiplyScalar((light ? .42 : .085)*momentum);
    velocity.addScaledVector(p.downhill,.12+random()*.22);
    velocity.y = (light ? .58 : .18)*momentum;
    const axis = new V(random()-.5,random()-.5,random()-.5).normalize();
    const spin = (light ? 8 : 2.9)*momentum;
    moving.add({ offsets, at, velocity, axis, spin, angle:0, start:used, age:0 });
    used += offsets.length;
    geo.setDrawRange(0,used);
  }

  function split(p, speed) {
    const q = new THREE.Quaternion().copy(p.body.quaternion).invert();
    const normal = new V(random()-.5,-1,random()-.5).normalize().applyQuaternion(q);
    const dots = p.vertices.map(v=>v.dot(normal));
    const cut = p.center.dot(normal) + (Math.max(...dots)-p.center.dot(normal))*(.42+random()*.21);
    add(trim(p.faces,normal,cut,-1),p,false,speed);
    add(trim(p.faces,normal.negate(),-cut,-1),p,true,speed);
  }

  const vertex = new V(), q = new THREE.Quaternion();
  function update(dt) {
    if (!moving.size) return;
    for (const part of moving) {
      const { offsets,at,velocity,start } = part;
      part.age += dt;
      part.angle += part.spin*dt;
      velocity.y -= 9.81*dt;
      at.addScaledVector(velocity,dt);
      q.setFromAxisAngle(part.axis,part.angle);
      let low = Infinity;
      for (const offset of offsets) low = Math.min(low,vertex.copy(offset).applyQuaternion(q).y);
      if (at.y + low <= floor) {
        at.y = floor-low+.0005;
        velocity.y = Math.max(0,-velocity.y*.09);
        const brake = Math.exp(-dt*12);
        velocity.x *= brake; velocity.z *= brake;
        part.spin *= brake;
        if (part.age > .48) moving.delete(part);
      }
      for (let i=0; i<offsets.length; i++) {
        vertex.copy(offsets[i]).applyQuaternion(q).add(at);
        position.setXYZ(start+i,vertex.x,vertex.y,vertex.z);
      }
    }
    position.needsUpdate = true;
  }
  return { split,update };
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
  const mesh = new THREE.Mesh(geo, pedestalShadow(prepareMaterial(material, impact),floor));
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const { world,plane } = makeWorld(plinth, floor, bottom);
  const rubble = floorFragments(mesh,pieces,floor,random);
  const lodged = new Set();
  let finishing = false;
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
    finishing = !pieces.some(p => !p.loose);
    if (finishing) {
      for (const p of lodged) {
        freeWedge(p,random);
        active.add(p);
      }
      lodged.clear();
      for (const p of active) {
        if (!p.body) p.final = true;
        else if (p.ledge && !p.free && p.body.position.y > bottom) freeWedge(p,random);
      }
    }
    for (const p of chosen) {
      p.final = finishing;
      const travel = p === piece ? 0 : Math.min(.29, p.center.distanceTo(hit)) * .53;
      p.startTime = elapsed + travel;
      p.release = p.startTime + .124 + random()*.097;
      active.add(p);
    }
    return !finishing;
  }

  function update(dt) {
    elapsed += dt;
    impact.value.w += dt;
    rubble.update(dt);
    if (!active.size) return;
    let move = false, split = false, changed = false;
    for (const p of active) {
      if (elapsed < p.startTime || p.body) continue;
      const t = (elapsed-p.startTime) / (p.release-p.startTime);
      opening.array.fill(t < 1 ? Math.min(1,t*1.32) : .045, p.start, p.end);
      split = true;
      if (t < 1) continue;
      changed = true;
      p.body = detach(p,plinth);
      p.body.addEventListener('collide', ({ body, contact }) => {
        const speed = Math.abs(contact.getImpactVelocityAlongNormal());
        if (body === plane) {
          p.broken = true;
          p.speed = speed;
        } else if (!p.free) {
          p.ledge = true;
        }
        if (speed > 1.15 && elapsed-lastLand > .065) {
          lastLand = elapsed;
          onLand(p.body.position, Math.min(speed * Math.sqrt(p.body.mass)/3.6,1.15));
        }
      });
      world.addBody(p.body);
      if (p.final) freeWedge(p,random);
      if (elapsed-lastBreak > .05) {
        lastBreak = elapsed;
        onBreak(p.center);
      }
    }
    if (split) opening.needsUpdate = true;
    world.step(1/100,dt,6);
    for (const p of active) {
      const body = p.body;
      if (!body) continue;
      // The contact event for a particular pair can be skipped when several
      // bodies leave the broadphase in one step. Test the two support heights
      // as well, so a missed event never leaves a stone sliding indefinitely.
      const baseY = body.position.y - body.boundingRadius;
      if (baseY <= floor+.0015 && !p.broken) {
        p.broken = true;
        p.speed = Math.max(1.5,-body.velocity.y);
      }
      if (baseY <= bottom+.0015 && !p.free) p.ledge = true;
      if (p.broken) {
        active.delete(p);
        world.removeBody(body);
        rubble.split(p,p.speed);
        onCrumble(new V(body.position.x,floor+.004,body.position.z),p.speed);
        changed = true;
        continue;
      }
      // A stone released by the final tap may graze the far side of the
      // ledge. Let it roll over that edge instead of settling there again.
      if (p.free && baseY >= bottom-.004 && baseY <= bottom+.002 && body.velocity.y <= .05) {
        body.wakeUp();
        body.velocity.x = p.downhill.x*.64;
        body.velocity.z = p.downhill.z*.64;
      }
      if (!p.free) {
        // Release from rest. As the underside loses support the wedge tips
        // over its lower edge. Travel is driven by vertical drop, not a kick.
        const drop = Math.max(0,p.center.y-body.position.y);
        const roll = Math.min(1,drop/.105);
        const angle = roll*.72;
        const slip = Math.min(.046, Math.max(0,p.clearance)) * Math.sin(angle) / Math.sin(.72);
        if (!p.ledge && drop < .105) {
          body.position.x = p.center.x + p.downhill.x*slip;
          body.position.z = p.center.z + p.downhill.z*slip;
          body.quaternion.setFromAxisAngle(p.tilt,angle);
        }
        if (!p.ledge && drop >= .105 && !p.rolling) {
          body.angularVelocity.copy(p.tilt.clone().multiplyScalar(2.2));
          p.rolling = true;
        }
        if (p.ledge && !p.resting) {
          // An overhanging stone rolls over the lip. Deeper ones can stay
          // wedged until the last cut dislodges them.
          const margin = Math.min(plinth.w*.49-Math.abs(body.position.x), plinth.d*.49-Math.abs(body.position.z));
          if (margin > .068 && lodged.size < 6 && !finishing) {
            body.sleep();
            p.resting = true;
            lodged.add(p);
            active.delete(p);
          } else if (body.position.y >= bottom-.002) {
            if (body.sleepState === CANNON.Body.SLEEPING) body.wakeUp();
            const rate = Math.min(.40,Math.hypot(body.velocity.x,body.velocity.z)+dt*3.1);
            body.velocity.x = p.downhill.x*rate;
            body.velocity.z = p.downhill.z*rate;
            body.angularVelocity.copy(p.tilt.clone().multiplyScalar(rate*12));
          }
        }
      }
      for (let i = p.start; i < p.end; i++) {
        vector.fromBufferAttribute(rest,i).sub(p.center).applyQuaternion(body.quaternion).add(body.position);
        position.setXYZ(i,vector.x,vector.y,vector.z);
      }
      move = true;
    }
    if (changed) showCuts();
    if (move) {
      position.needsUpdate = true;
      geo.boundingSphere = null;
    }
  }
  return { mesh, pick, strike, update };
}
