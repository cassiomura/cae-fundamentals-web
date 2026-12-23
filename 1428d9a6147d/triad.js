// The global axes seen by the camera of a scene, at its corner: a head or a negative end looks along its axis, the ball
// brings the isometric view back; above it, the fit and the isometric view. The one of the window: cae_lab/gui/navigation.py.
import { el, icon, svg } from "./dom.js";

const LENGTH = 40, NEGATIVE = 0.45, ORIGIN = [78, 88], HIDDEN = 22;
const AXES = [["X", "Right", "Left"], ["Y", "Back", "Front"], ["Z", "Top", "Bottom"]];

// words: {isometric, fit, axes: {Right: "...", ...}}; onView(name): a view of camera.js, or "Fit"
export function createTriad({ words, onView }) {
  const picture = svg("svg", { viewBox: "0 0 158 160", width: 158, height: 160, "aria-hidden": "true" });
  const tool = (name, label, picture) => el("button", { type: "button", class: "triad-tool", title: label, "aria-label": label, on: { click: () => onView(name) } }, icon(picture));
  const box = el("div", { class: "triad", data: { overScene: "" }, on: { pointerdown: (event) => event.stopPropagation(), pointermove: (event) => event.stopPropagation() } }, picture, tool("Fit", words.fit, "fit"), tool("Isometric", words.isometric, "home"));
  const handle = (at, view, ...shapes) => svg("g", { class: "triad-handle", on: { click: () => onView(view) } }, svg("title", { text: words.axes?.[view] ?? view }),
    svg("circle", { class: "triad-reach", cx: at[0], cy: at[1], r: 13 }), ...shapes);

  function draw(axes) {
    const seen = AXES.map(([name, positive, negative], i) => ({ name, positive, negative, x: axes[0][i] * LENGTH, y: axes[1][i] * LENGTH, depth: axes[2][i] }))
      .filter((axis) => Math.hypot(axis.x, axis.y) >= HIDDEN * LENGTH / 46).sort((a, b) => a.depth - b.depth);
    picture.replaceChildren(...seen.map(({ name, positive, negative, x, y }) => {
      const [ox, oy] = ORIGIN, long = Math.hypot(x, y), u = x / long, v = y / long, head = [ox + x, oy + y], base = [head[0] - 11 * u, head[1] - 11 * v];
      const tail = [ox - x * NEGATIVE, oy - y * NEGATIVE];
      return svg("g", { class: `triad-${name.toLowerCase()}` },
        svg("path", { class: "triad-back", d: `M${ox} ${oy}L${tail}` }),
        handle(tail, negative, svg("circle", { class: "triad-tail", cx: tail[0], cy: tail[1], r: 3.5 })),
        svg("path", { class: "triad-line", d: `M${ox} ${oy}L${base}` }),
        handle(head, positive, svg("path", { class: "triad-head", d: `M${head}L${base[0] - 5 * v} ${base[1] + 5 * u}L${base[0] + 5 * v} ${base[1] - 5 * u}Z` }),
          svg("text", { x: head[0] + 11 * u, y: head[1] + 11 * v + 4.5, text: name })));
    }), handle(ORIGIN, "Isometric", svg("circle", { class: "triad-ball", cx: ORIGIN[0], cy: ORIGIN[1], r: 6 })));
  }
  return { box, draw };
}
