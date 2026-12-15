import * as THREE from 'three';

// The scan is a shell. Each angled cut leaves an open contour running from
// the front of the plinth, over one shoulder, and back down to the plinth.
export function shoulderCaps(geometry, planes, bottom) {
  const { index, attributes: { position } } = geometry;
  const count = index ? index.count : position.count;
  const triangle = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const vertices = [], normals = [];
  for (const plane of planes) {
    const nodes = new Map();
    function node(p) {
      // Weld the two copies of an edge across UV seams. On these planes y
      // and z uniquely locate a point, and the model is measured in metres.
      const key = Math.round(p.y * 1e6) + ',' + Math.round(p.z * 1e6);
      if (!nodes.has(key)) nodes.set(key, { p, links: new Set() });
      return nodes.get(key);
    }
    const distances = [0, 0, 0];
    for (let i = 0; i < count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const v = triangle[j].fromBufferAttribute(position, index ? index.getX(i + j) : i + j);
        distances[j] = plane.distanceToPoint(v);
      }
      const [a, b, c] = distances;
      if (Math.min(a, b, c) >= 0 || Math.max(a, b, c) < 0) continue;

      const ends = [];
      for (let j = 0; j < 3; j++) {
        const k = (j + 1) % 3, d = distances[j], e = distances[k];
        if ((d < 0) !== (e < 0)) ends.push(triangle[j].clone().lerp(triangle[k], d / (d - e)));
      }
      const [p, q] = ends;
      if (Math.max(p.y, q.y) < bottom) continue;
      if (p.y < bottom) p.lerp(q, (bottom - p.y) / (q.y - p.y));
      if (q.y < bottom) q.lerp(p, (bottom - q.y) / (p.y - q.y));
      const u = node(p), w = node(q);
      if (u !== w) { u.links.add(w); w.links.add(u); }
    }

    // Close the contour along the bottom and triangulate in the cut plane.
    const contour = [];
    let current = [...nodes.values()].find(n => n.links.size === 1);
    while (current) {
      contour.push(current.p);
      current.visited = true;
      current = [...current.links].find(n => !n.visited);
    }
    if (contour.length < 3) continue;
    const normal = plane.normal.clone().negate();
    const outline = contour.map(p => new THREE.Vector2(-Math.sign(normal.x) * p.z, p.y));
    for (const face of THREE.ShapeUtils.triangulateShape(outline, [])) {
      for (const i of face) {
        vertices.push(...contour[i].toArray());
        normals.push(...normal.toArray());
      }
    }
  }
  const caps = new THREE.BufferGeometry();
  caps.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  caps.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return caps;
}
