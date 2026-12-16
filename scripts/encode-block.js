// See bust/block-data.js for the matching reader. Keep collision vertices at
// double precision since the clipping tolerances are smaller than float32.
export function encode(box, bottom, caps, { pieces, points, seams }) {
  const positions = caps.attributes.position.array;
  const header = [1, box.cx, box.cz, box.hx, box.hz, box.y1, bottom, pieces.length, points.length, positions.length];
  const data = [];
  for (const p of pieces) {
    data.push(...p.center.toArray(), p.volume, p.depth, +p.anchor, ...p.out.toArray(), p.faces.length);
    for (const f of p.faces) {
      data.push(f.neighbor, f.end, f.points.length);
      for (const v of f.points) data.push(v.x, v.y, v.z);
    }
  }
  return new Blob([new Float64Array([...header, data.length]), new Float64Array(data),
    points, seams, positions, caps.attributes.normal.array]);
}
