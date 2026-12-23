// The element of a bench drawn on its own: large in a card of the cover, small in the head of a bench. The drawing comes
// from Python (cae_lab/scene/element_drawing.py, the window's); here it only becomes lines.
import { svg } from "./dom.js";

const line = (points, more) => svg("path", { d: `M${points.map((point) => point.map((v) => v.toFixed(2)).join(" ")).join("L")}`, fill: "none",
                                             "stroke-linecap": "round", "stroke-linejoin": "round", ...more });

// The head of an arrow, two for a rotation: back from its tip along the arrow.
function heads(from, to, double, colour) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, u = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const at = (back, side) => [to[0] - u[0] * back - u[1] * side, to[1] - u[1] * back + u[0] * side];
  return (double ? [0, 7] : [0]).map((back) => line([at(back + 6, 3.6), at(back, 0), at(back + 6, -3.6)], { stroke: colour, "stroke-width": 1.8 }));
}

// small: no arrows and no corner nodes, the intermediate nodes as amber dots.
export function elementPicture(drawing, width, height, small = false) {
  const size = Math.min(width / Math.max(drawing.width, 1e-9), height / Math.max(drawing.height, 1e-9)) * 0.92;
  const at = ([x, y]) => [width / 2 + x * size, height / 2 + y * size];
  const dot = (point, r, more) => { const [cx, cy] = at(point); return svg("circle", { cx: cx.toFixed(2), cy: cy.toFixed(2), r, ...more }); };
  const edge = small ? 0.9 : 1.4;
  const faces = drawing.faces.map((face) => line([...face.points, face.points[0]].map(at), { fill: face.colour, stroke: "var(--scene-edge)", "stroke-width": edge }));
  const axis = drawing.line ? drawing.edges.map((ends) => line(ends.map(at), { stroke: "var(--steel-line)", "stroke-width": small ? 3 : 7 })) : [];
  const nodes = drawing.nodes.map((node) => {
    if (small) return node.intermediate && node.visible ? dot(node.at, Math.max(1.1, 0.055 * size), { fill: "var(--amber)" }) : null;
    return node.intermediate ? dot(node.at, 3.6, { fill: "var(--card)", stroke: node.visible ? "var(--amber)" : "var(--secondary)", "stroke-width": node.visible ? 1.8 : 1 })
      : dot(node.at, node.visible ? 3.8 : 2.6, { fill: node.visible ? "var(--scene-node)" : "var(--secondary)" });
  });
  return svg("svg", { class: "element-picture", viewBox: `0 0 ${width} ${height}`, width, height, "aria-hidden": "true" }, ...axis, ...faces,
    ...(small ? [] : drawing.hidden_edges.map((ends) => line(ends.map(at), { stroke: "var(--scene-edge)", "stroke-width": 1, "stroke-dasharray": "4 3" }))), ...nodes,
    ...(small ? [] : drawing.arrows.flatMap((arrow) => [line([at(arrow.from), at(arrow.to)], { stroke: arrow.colour, "stroke-width": 1.8 }), ...heads(at(arrow.from), at(arrow.to), arrow.double, arrow.colour)])));
}
