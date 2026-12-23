/*
 * CAE Fundamentals, the web version: the faces of a shell or a solid (mesh.faces of web/README.md): the shape drawn before
 * a result, their edges, and what the scene asks of them on the screen: which one is under a point, which nodes they hide.
 * Plain arithmetic: no WebGL and no page here.
 */
import { cross } from "./camera.js";

const triple = (array, i) => [array[3 * i], array[3 * i + 1], array[3 * i + 2]];
const pairName = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`);
const minus = (a, b) => a.map((v, i) => v - b[i]);
const mean = (points) => points[0].map((_, i) => points.reduce((sum, point) => sum + point[i], 0) / points.length);

/** Every face before a result: triangles about its centre, one normal a face, the colour of its element. */
export function flatFaces(mesh, colourOf) {
  const at = new Map(mesh.nodes.map((node) => [node.id, node.position])), colour = new Map(mesh.elements.map((one) => [one.id, colourOf(one)]));
  const position = [], normal = [], colours = [], index = [];
  for (const face of mesh.faces) {
    const around = face.nodes.map((id) => at.get(id)), centre = mean(around), first = position.length / 3;
    let across = [0, 0, 0];
    around.forEach((point, i) => {
      const part = cross(minus(point, centre), minus(around[(i + 1) % around.length], centre));
      across = across.map((v, k) => v + part[k]);
      index.push(first, first + 1 + i, first + 1 + ((i + 1) % around.length));
    });
    const size = Math.hypot(...across) || 1, unit = across.map((v) => v / size), own = colour.get(face.element);
    for (const point of [centre, ...around]) { position.push(...point); normal.push(...unit); colours.push(...own); }
  }
  return { position: new Float32Array(position), translation: new Float32Array(position.length), normal: new Float32Array(normal),
           colour: new Float32Array(colours), value: null, index: new Uint32Array(index) };
}

/** The edges of the faces, each one once: [[node, node]]; an intermediate node cuts its edge in two. */
export function faceEdges(mesh) {
  const found = new Map();
  for (const { nodes } of mesh.faces) nodes.forEach((a, i) => { const b = nodes[(i + 1) % nodes.length]; found.set(pairName(a, b), [a, b]); });
  return [...found.values()];
}

/** The edges of some elements between their corners, each one once, the ones inside a solid too: [[node, node]]. */
export function elementEdges(mesh, elements = mesh.elements) {
  const found = new Map();
  for (const { nodes } of elements) for (const [i, j] of mesh.edges) found.set(pairName(nodes[i], nodes[j]), [nodes[i], nodes[j]]);
  return [...found.values()];
}

/** The polylines of an array of points as segments {from, to, fromMove, toMove, colour}. */
export function polylines({ position, translation, start }, colour) {
  const segments = [];
  for (let line = 0; line < start.length - 1; line++) {
    for (let s = start[line]; s < start[line + 1] - 1; s++) {
      segments.push({ from: triple(position, s), to: triple(position, s + 1), fromMove: triple(translation, s), toMove: triple(translation, s + 1), colour });
    }
  }
  return segments;
}

/** The mean distance between the ends of the edges drawn: how close two nodes are. */
export function spacing(mesh) {
  const at = new Map(mesh.nodes.map((node) => [node.id, node.position])), edges = faceEdges(mesh);
  return edges.reduce((sum, [a, b]) => sum + Math.hypot(...minus(at.get(a), at.get(b))), 0) / (edges.length || 1);
}

/** The faces where they are on the screen, `screen`: node -> [x, y, depth]. */
export function facesOnScreen(mesh, screen) {
  return mesh.faces.map(({ element, nodes }) => {
    const points = nodes.map((id) => screen.get(id)), xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    return { element, nodes, points, centre: mean(points), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
             nearest: Math.max(...points.map((p) => p[2])) };
  });
}

/** How near the viewer a face is over a point of the screen, or null: it is not there. */
export function depthOver({ points, centre, box }, [x, y]) {
  if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) return null;
  let best = null;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length], ux = p[0] - centre[0], uy = p[1] - centre[1], vx = q[0] - centre[0], vy = q[1] - centre[1];
    const area = ux * vy - uy * vx, wx = x - centre[0], wy = y - centre[1];
    if (Math.abs(area) < 1e-9) continue;
    const s = (wx * vy - wy * vx) / area, t = (ux * wy - uy * wx) / area;
    if (s < -1e-9 || t < -1e-9 || s + t > 1 + 1e-9) continue;
    const depth = centre[2] + s * (p[2] - centre[2]) + t * (q[2] - centre[2]);
    if (best === null || depth > best) best = depth;
  }
  return best;
}

/** The face in front at a point of the screen: {element, depth}, or null. */
export function faceUnder(point, faces) {
  let best = null;
  for (const face of faces) {
    if (best && face.nearest <= best.depth) continue;
    const depth = depthOver(face, point);
    if (depth !== null && (!best || depth > best.depth)) best = { element: face.element, depth };
  }
  return best;
}

/** The nodes a face not its own hides, and the ones no face has (inside a solid): a set of IDs. `margin`: a depth. */
export function hiddenNodes(nodes, screen, faces, margin) {
  const own = new Map(nodes.map((node) => [node.id, new Set()])), hidden = new Set();
  for (const face of faces) for (const id of face.nodes) own.get(id).add(face);
  for (const { id } of nodes) {
    const point = screen.get(id), mine = own.get(id), limit = point[2] + margin;
    if (!mine.size || faces.some((face) => face.nearest > limit && !mine.has(face) && (depthOver(face, point) ?? -Infinity) > limit)) hidden.add(id);
  }
  return hidden;
}

/** The middle of an element, `place(node)`: where each of its nodes is. */
export const middleOf = (element, place) => mean(element.nodes.map(place));
