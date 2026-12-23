/*
 * CAE Fundamentals, the web version: what is under a point of the screen. Plain arithmetic over what is drawn.
 */

/** The nearest of the nodes [{id, x, y, depth}] within `reach` pixels; of two at one place, the one in front. */
export function nearestNode(point, nodes, reach) {
  let best = null;
  for (const node of nodes) {
    const distance = Math.hypot(node.x - point[0], node.y - point[1]);
    if (distance > reach) continue;
    if (!best || distance < best.distance - 0.5 || (distance < best.distance + 0.5 && node.depth > best.depth)) {
      best = { id: node.id, distance, depth: node.depth };
    }
  }
  return best;
}

/** The nearest of the axes [{id, points: [[x, y, depth]], half (pixels)}] within `reach` pixels of its edge, with where
 *  along the axis the point is (0 to 1). */
export function nearestAxis(point, axes, reach) {
  let best = null;
  for (const { id, points, half } of axes) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay, ad] = points[i - 1], [bx, by, bd] = points[i], ux = bx - ax, uy = by - ay;
      const t = Math.max(0, Math.min(1, ((point[0] - ax) * ux + (point[1] - ay) * uy) / (ux * ux + uy * uy || 1)));
      const distance = Math.max(0, Math.hypot(ax + t * ux - point[0], ay + t * uy - point[1]) - half);
      const depth = ad + t * (bd - ad);
      if (distance > reach) continue;
      if (!best || distance < best.distance || (distance === best.distance && depth > best.depth)) {
        best = { id, distance, depth, share: (i - 1 + t) / (points.length - 1) };
      }
    }
  }
  return best;
}

/** The front triangle of a tube over the point: {element, value, depth}. `runs`: trianglesByElement; `elements`: the ones
 *  whose axis is near, so that a picture's thousands of triangles are not all tried; `place(vertex)`: [x, y, depth]. */
export function facetAt(point, tube, runs, elements, place) {
  let best = null;
  for (const element of elements) {
    for (const [from, to] of runs.get(element) ?? []) {
      for (let t = from; t < to; t += 3) {
        const corners = [tube.index[t], tube.index[t + 1], tube.index[t + 2]], [p, q, r] = corners.map(place);
        const ux = q[0] - p[0], uy = q[1] - p[1], vx = r[0] - p[0], vy = r[1] - p[1], area = ux * vy - uy * vx;
        if (Math.abs(area) < 1e-9) continue;
        const wx = point[0] - p[0], wy = point[1] - p[1];
        const s = (wx * vy - wy * vx) / area, w = (ux * wy - uy * wx) / area;
        if (s < 0 || w < 0 || s + w > 1) continue;
        const mix = (a, b, c) => a + s * (b - a) + w * (c - a), depth = mix(p[2], q[2], r[2]);
        if (!best || depth > best.depth) best = { element, depth, value: mix(...corners.map((i) => tube.value[i])) };
      }
    }
  }
  return best;
}
