// The small drawings of Chapter 0: the six models of its column, and the spring of its head and of a wall.
import { svg } from "./dom.js";

const path = (points, more) => svg("path", { d: `M${points.map((one) => one.join(" ")).join("L")}${more.fill && more.fill !== "none" ? "Z" : ""}`, fill: "none", ...more });

// The model as the scene draws it, small: the wall, the bars or the pieces, their nodes.
export function modelTile(count, dimension) {
  const y = 31 + (dimension === 3 ? 3 : 0), x0 = 14, length = 50 / count, wall = { stroke: "var(--disabled)", "stroke-width": 1.2 }, parts = [path([[x0 - 3, y - 12], [x0 - 3, y + 12]], wall)];
  for (let i = 0; i < 3; i += 1) parts.push(path([[x0 - 3, y - 8 + i * 8], [x0 - 7, y - 4 + i * 8]], wall));
  for (let i = 0; i < count; i += 1) {
    const a = x0 + i * length, b = a + length, edge = { class: "tile-edge", "stroke-width": 1 }, far = ([x, z]) => [x + 7, z - 5];
    if (dimension === 1) parts.push(path([[a + 2, y], [b - 2, y]], { stroke: "var(--steel-line)", "stroke-width": i === 0 ? 4 : 3, "stroke-linecap": "round" }));
    else {
      const front = [[a, y - 7], [b, y - 7], [b, y + 7], [a, y + 7]];
      if (dimension === 3) {
        parts.push(path([far(front[0]), far(front[1]), front[1], front[0]], { ...edge, fill: "color-mix(in srgb, var(--steel), var(--text) 10%)" }));
        if (i === count - 1) parts.push(path([front[1], far(front[1]), far(front[2]), front[2]], { ...edge, fill: "color-mix(in srgb, var(--steel), var(--deep) 30%)" }));
      }
      parts.push(path(front, { ...edge, fill: i === 0 ? "var(--steel)" : "color-mix(in srgb, var(--steel), var(--deep) 15%)" }));
    }
    for (const x of [a, b]) parts.push(svg("circle", { cx: x, cy: dimension === 1 ? y : y + 7, r: 2, fill: "var(--scene-node)" }));
  }
  return svg("svg", { viewBox: "0 0 78 62", width: 78, height: 62, "aria-hidden": "true" }, ...parts);
}

export function springPicture() {
  const points = [[7, 20], [11, 20]];
  for (let x = 11; x < 35 - 6 + 1; x += 6) points.push([x + 1.5, 15], [x + 4.5, 25], [x + 6, 20]);
  return svg("svg", { viewBox: "0 0 40 40", width: 40, height: 40, "aria-hidden": "true" }, path([[7, 11], [7, 29]], { stroke: "var(--disabled)", "stroke-width": 2 }),
    path(points.slice(0, 14), { stroke: "var(--steel-line)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }), svg("circle", { cx: 33, cy: 20, r: 3, fill: "var(--scene-node)" }));
}
