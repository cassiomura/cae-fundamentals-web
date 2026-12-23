// The bench as a still drawing (SVG), for a browser that cannot open the scene: the elements or
// their faces, the nodes, the supports and the loads of the view, seen by the scene's own first camera.
import { fit, forceTip, project, VIEWS, viewAxes } from "./camera.js";
import { svg } from "./dom.js";

const WIDE = 640, HIGH = 420;
const colourOf = { force: "var(--amber)", moment: "var(--moment)" };

export function benchPicture(bench, label) {
  const { nodes, elements, faces, length } = bench.mesh;
  const at = new Map(nodes.map((node) => [node.id, node.position]));
  const axes = viewAxes(...VIEWS.Isometric);
  const loads = bench.marks.loads.map((load) => ({ ...load, from: at.get(load.node), to: forceTip(at.get(load.node), load.vector, length) }));
  const seen = nodes.map((node) => node.position).concat(loads.map((load) => load.to));
  const [center, zoom] = fit(seen, axes, WIDE, HIGH, length, [120, 90]);
  const camera = { axes, center, zoom, pan: [0, 0], width: WIDE, height: HIGH, length };
  const flat = (position) => project([position], camera)[0];
  const line = (from, to, colour, width) => {
    const [a, b] = [flat(from), flat(to)];
    return svg("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: colour, "stroke-width": width, "stroke-linecap": "round" });
  };
  const arrow = ({ kind, from, to }) => {
    const [a, b] = [flat(from), flat(to)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [x, y] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    const tip = [[b[0], b[1]], [b[0] - 12 * x - 5 * y, b[1] - 12 * y + 5 * x], [b[0] - 12 * x + 5 * y, b[1] - 12 * y - 5 * x]];
    return svg("g", {}, line(from, to, colourOf[kind], 3), svg("path", { d: `M${tip.map((p) => p.join(" ")).join("L")}Z`, fill: colourOf[kind] }));
  };
  const support = ({ node }) => {
    const [x, y] = flat(at.get(node));
    return svg("path", { d: `M${x - 9} ${y + 7}h18v9h-18ZM${x - 9} ${y + 16}l-5 7M${x} ${y + 16}l-5 7M${x + 9} ${y + 16}l-5 7`,
                         fill: "none", stroke: "var(--secondary)", "stroke-width": 1.8 });
  };
  const colour = new Map(elements.map((element) => [element.id, element.colour]));
  const drawn = faces.map((face) => ({ face, points: face.nodes.map((id) => flat(at.get(id))) }))      // the farthest first
    .map((one) => ({ ...one, depth: one.points.reduce((sum, point) => sum + point[2], 0) / one.points.length })).sort((a, b) => a.depth - b.depth)
    .map(({ face, points }) => svg("path", { d: `M${points.map((point) => `${point[0]} ${point[1]}`).join("L")}Z`, fill: colour.get(face.element),
                                             stroke: "var(--scene-edge)", "stroke-width": 0.8, "stroke-linejoin": "round" }));
  const surface = faces.length > 0;
  return svg("svg", { class: "bench-picture", viewBox: `0 0 ${WIDE} ${HIGH}`, role: "img", "aria-label": label },
    ...drawn, ...(surface ? [] : elements).map((element) => {
      const ends = [element.nodes[0], element.nodes[1]];
      return line(at.get(ends[0]), at.get(ends[1]), element.colour, 6);
    }),
    ...bench.marks.supports.map(support), ...loads.map(arrow),
    ...(surface ? [] : nodes).map((node) => {
      const [x, y] = flat(node.position);
      return svg("circle", { cx: x, cy: y, r: node.intermediate ? 3 : 4.5, fill: "var(--scene-node)", stroke: "var(--surface)", "stroke-width": 1.5 });
    }));
}
