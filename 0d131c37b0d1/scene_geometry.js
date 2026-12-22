/*
 * CAE Fundamentals, the web version: the shapes the scene draws, as plain arrays. No WebGL and no page here.
 *
 * Lines: the axis of every element, sampled: {position, translation (n x 3), value (n) or null, start (elements + 1)}.
 * Tube:  a surface around them: {position, translation, normal (n x 3), value (n) or null, index (t x 3), element (n)}.
 * They are the arrays of web/README.md; where the view brings none, they are made here from the mesh.
 */
import { cross, dot } from "./camera.js";

const SIDES = 24;                                 // the corners of a section drawn without a field over its edge

/** The straight axes of the elements, from one end node to the other: before a result there are no samples. */
export function meshLines(mesh) {
  const at = new Map(mesh.nodes.map((node) => [node.id, node.position]));
  const position = new Float32Array(mesh.elements.length * 6);
  mesh.elements.forEach((element, i) => {
    position.set(at.get(element.nodes[0]), i * 6);
    position.set(at.get(element.nodes[1]), i * 6 + 3);
  });
  return { position, translation: new Float32Array(position.length), value: null,
           start: Int32Array.from({ length: mesh.elements.length + 1 }, (_, i) => 2 * i) };
}

/** Two unit vectors across a direction. */
export function across(direction) {
  const norm = Math.hypot(...direction) || 1, unit = direction.map((v) => v / norm);
  const side = cross(unit, Math.abs(unit[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]), length = Math.hypot(...side);
  const first = side.map((v) => v / length);
  return [first, cross(unit, first), unit];
}

/** The circular section of each element carried along its axis, closed at both ends; each point has its axis's value. */
export function sweep(lines, elements) {
  const position = [], translation = [], normal = [], value = [], element = [], index = [];
  const point = (sample, offset, outward, id) => {
    for (let k = 0; k < 3; k++) {
      position.push(lines.position[3 * sample + k] + offset[k]);
      translation.push(lines.translation[3 * sample + k]);
      normal.push(outward[k]);
    }
    if (lines.value) value.push(lines.value[sample]);
    element.push(id);
    return element.length - 1;
  };
  elements.forEach(({ id, radius }, i) => {
    const first = lines.start[i], last = lines.start[i + 1] - 1;
    if (!(radius > 0) || last <= first) return;
    const [u, v, axis] = across([0, 1, 2].map((k) => lines.position[3 * last + k] - lines.position[3 * first + k]));
    const ring = Array.from({ length: SIDES }, (_, j) => {
      const angle = (2 * Math.PI * j) / SIDES;
      return u.map((x, k) => Math.cos(angle) * x + Math.sin(angle) * v[k]);
    });
    const edge = ring.map((outward) => outward.map((x) => radius * x));
    let before = null;
    for (let sample = first; sample <= last; sample++) {
      const now = ring.map((outward, j) => point(sample, edge[j], outward, id));
      if (before) {
        now.forEach((corner, j) => {
          const next = (j + 1) % SIDES;
          index.push(before[j], corner, now[next], before[j], now[next], before[next]);
        });
      }
      before = now;
    }
    for (const [sample, sign] of [[first, -1], [last, 1]]) {      // the two ends
      const outward = axis.map((x) => sign * x), centre = point(sample, [0, 0, 0], outward, id);
      const rim = edge.map((offset) => point(sample, offset, outward, id));
      rim.forEach((corner, j) => index.push(centre, corner, rim[(j + 1) % SIDES]));
    }
  });
  return { position: new Float32Array(position), translation: new Float32Array(translation), normal: new Float32Array(normal),
           value: lines.value ? new Float32Array(value) : null, index: new Uint32Array(index), element: new Int32Array(element) };
}

/** node -> its translation, read on the axis of an element that has it (between two samples: in proportion). */
export function nodeTranslations(mesh, lines) {
  const at = new Map(mesh.nodes.map((node) => [node.id, node.position])), found = new Map();
  const sample = (array, i) => [array[3 * i], array[3 * i + 1], array[3 * i + 2]];
  mesh.elements.forEach((element, i) => {
    const first = lines.start[i], last = lines.start[i + 1] - 1;
    if (last <= first) return;
    const origin = sample(lines.position, first), axis = sample(lines.position, last).map((v, k) => v - origin[k]);
    const along = (position) => dot(position.map((v, k) => v - origin[k]), axis) / dot(axis, axis);
    for (const id of element.nodes) {
      if (found.has(id)) continue;
      const share = along(at.get(id));
      let next = first + 1;
      while (next < last && along(sample(lines.position, next)) < share) next++;
      const low = along(sample(lines.position, next - 1)), high = along(sample(lines.position, next));
      const part = Math.max(0, Math.min(1, (share - low) / (high - low || 1)));
      const a = sample(lines.translation, next - 1), b = sample(lines.translation, next);
      found.set(id, a.map((v, k) => v + part * (b[k] - v)));
    }
  });
  return found;
}

/** The first and the last triangle of each element of a tube (its vertices are kept together): element -> [[from, to]]. */
export function trianglesByElement(tube) {
  const runs = new Map();
  for (let t = 0; t < tube.index.length; t += 3) {
    const id = tube.element[tube.index[t]], own = runs.get(id), last = own && own[own.length - 1];
    if (last && last[1] === t) last[1] = t + 3;
    else if (own) own.push([t, t + 3]);
    else runs.set(id, [[t, t + 3]]);
  }
  return runs;
}
