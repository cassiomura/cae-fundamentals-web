// The faces of the one element of a guide, on the screen: which are turned to the reader, and their shade in its light.
import { cross, dot } from "./camera.js";
import { svg } from "./dom.js";

const LIGHT = [0.3, -0.4, 0.85];                         // where the light of the faces comes from

// A face lit by how it is turned: 0.5 to 0.86 of its colour
function shade(colour, light) {
  return `rgb(${[1, 3, 5].map((at) => Math.min(255, Math.floor(parseInt(colour.slice(at, at + 2), 16) * light + 20))).join(" ")})`;
}

// Every face with its outline and how far it is, the farthest first; `normal` faces the reader where `near` is true.
// faces: {nodes, both_sides}; places: the nodes in space; seen: the same on the screen; eye: towards the reader
export function turnedFaces(faces, places, seen, eye) {
  const found = [];
  for (const corners of faces.nodes) {
    const at = corners.map((i) => places[i]), middle = [0, 1, 2].map((k) => at.reduce((sum, p) => sum + p[k], 0) / at.length);
    const from = at.map((p) => p.map((v, k) => v - middle[k]));
    let normal = [0, 0, 0];
    from.forEach((p, i) => { normal = cross(p, from[(i + 1) % from.length]).map((v, k) => v + normal[k]); });
    const long = Math.hypot(...normal);
    if (long === 0) continue;
    normal = normal.map((v) => v / long);
    if (faces.both_sides && dot(normal, eye) < 0) normal = normal.map((v) => -v);
    found.push({ corners, normal, near: dot(normal, eye) > 0, depth: corners.reduce((sum, i) => sum + seen[i][2], 0) / corners.length,
                 outline: `M${corners.map((i) => seen[i].slice(0, 2)).join("L")}Z` });
  }
  return found.sort((a, b) => a.depth - b.depth);
}

// The faces turned to the reader, in the colour of the material
export const shadedFaces = (faces, places, seen, eye) => turnedFaces(faces, places, seen, eye).filter((one) => one.near)
  .map(({ normal, outline }) => svg("path", { class: "guide-face", d: outline, fill: shade(faces.colour, 0.5 + 0.36 * Math.max(0, dot(normal, LIGHT))) }));
