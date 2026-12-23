/*
 * CAE Fundamentals, the web version: a node or an element in the hand. The arrows X, Y, Z of what is chosen, what a drop
 * would join in yellow, the dashed ghost of a piece that an entity caught, the chip of the quarter turns beside the pointer,
 * and the gesture itself: scene.js says what is under the pointer, the page asks Python where the piece goes, and this file
 * draws what it answers (web/README.md, "Dragging"). The arrows are those of cae_lab/scene/dragging.py.
 */
import { project } from "./camera.js";

export const HANDLE = 58;                         // pixels: the length of an arrow
const NEAR = 9, FROM = 0.3, TO = 1.2;             // an arrow is taken within NEAR pixels, along this part of it
const COLOURS = { X: "--axis-x", Y: "--axis-y", Z: "--axis-z" };

/** The arrows of a piece whose nodes are at these points: {anchor, origin, tips: [[axis, [x, y]]]}. */
export function handles(points, [a, b], width, height, locked) {
  const xs = points.map((point) => point[0]), ys = points.map((point) => point[1]), mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const origin = [Math.min(width - 86, Math.max(70, Math.max(...xs) + 34)), Math.min(height - 105, Math.max(90, Math.min(...ys) - 25))], tips = [];
  ["X", "Y", "Z"].forEach((axis, i) => {
    const length = Math.hypot(a[i], b[i]);
    if (length >= 0.08 && !(locked && !locked.includes(axis))) tips.push([axis, [origin[0] + (a[i] / length) * HANDLE, origin[1] + (b[i] / length) * HANDLE]]);
  });
  return { anchor: [mean(xs), mean(ys)], origin, tips };
}

/** The axis whose arrow is under a point, or null. */
export function axisUnder([x, y], { origin, tips }) {
  let best = null;
  for (const [axis, tip] of tips) {
    const u = tip[0] - origin[0], v = tip[1] - origin[1], t = ((x - origin[0]) * u + (y - origin[1]) * v) / HANDLE ** 2, s = Math.min(1, t);
    const distance = Math.hypot(x - origin[0] - s * u, y - origin[1] - s * v);
    if (t >= FROM && t <= TO && distance <= NEAR && (!best || distance < best.distance)) best = { axis, distance };
  }
  return best?.axis ?? null;
}

// ---------------------------------------------------------------- what is drawn
function path(ctx, points, colour, width, dash = [], fill = null) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function ring(ctx, [x, y], radius, colour, width, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

const faint = (colour, share) => `color-mix(in srgb, ${colour} ${100 * share}%, transparent)`;

export function drawHandles(ctx, { anchor, origin, tips }, active, colours, font) {
  path(ctx, [anchor, origin], faint(colours["--secondary"], 0.4), 1, [1, 3]);
  ctx.font = `13px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [axis, tip] of tips) {
    const colour = colours[COLOURS[axis]], u = (tip[0] - origin[0]) / HANDLE, v = (tip[1] - origin[1]) / HANDLE;
    path(ctx, [origin, tip], colour, active === axis ? 4 : 2.6);
    path(ctx, [tip, [tip[0] - 10 * u - 4 * v, tip[1] - 10 * v + 4 * u], [tip[0] - 10 * u + 4 * v, tip[1] - 10 * v - 4 * u]], colour, 1, [], colour);
    ctx.fillStyle = colour;
    ctx.fillText(axis, tip[0] + 12 * u, tip[1] + 12 * v);
  }
  ring(ctx, origin, 4, colours["--accent"], 1.5, colours["--surface"]);
}

/** What a drop joins, and where the hand holds a piece that was caught. `place(positions)`: their points on the screen. */
export function drawJoins(ctx, { joins, pairs, ghost }, place, colours) {
  const yellow = colours["--amber"];
  for (const edge of ghost) path(ctx, place(edge), faint(colours["--secondary"], 0.4), 1, [5, 4]);
  for (const face of joins) {
    const points = place(face);
    if (points.length === 1) ring(ctx, points[0], 12, faint(yellow, 0.75), 2, faint(yellow, 0.15));
    else path(ctx, points, faint(yellow, 0.75), 2, [], points.length > 2 ? faint(yellow, 0.15) : null);
  }
  for (const pair of pairs) {
    const points = place(pair);
    path(ctx, points, faint(yellow, 0.5), 1, [1, 3]);
    for (const point of points) ring(ctx, point, 15, faint(yellow, 0.67), 1.3, faint(yellow, 0.18));
  }
}

/** The keys X, Y, Z beside the pointer, "turn 90°" and the turns so far; an axis the phase locks is greyed, never hidden. */
class TurnChip {
  constructor(container) {
    this.node = document.createElement("div");
    this.node.className = "turn-chip";
    this.node.hidden = true;
    container.append(this.node);
  }

  fill({ axes, turn }, { turned, turns }) {
    const part = (tag, text, fields = {}) => Object.assign(document.createElement(tag), { textContent: text, ...fields });
    this.node.replaceChildren(...["X", "Y", "Z"].map((axis) => part("kbd", axis, { className: `turn-${axes.includes(axis) ? axis.toLowerCase() : "locked"}${turned.includes(axis) ? " turned" : ""}` })),
                              part("span", turn), ...(turns ? [part("strong", turns)] : []));
    this.node.hidden = false;
  }

  place([x, y], width, height) {
    if (this.node.hidden) return;
    const left = Math.max(8, Math.min(x + 18, width - this.node.offsetWidth - 8)), top = Math.max(8, Math.min(y + 26, height - this.node.offsetHeight - 8));
    this.node.style.transform = `translate(${left}px, ${top}px)`;
  }
}

/**
 * The gesture. `frame()`: the camera as camera.js projects with; `size()`: [width, height] of the scene; `words()`: the
 * view's block "hand"; `send(fields)`: the request "drag", false when Python cannot take it; `changed()`: draw again.
 */
export function createHand(stage, { signal, frame, size, words, send, changed }) {
  const chip = new TurnChip(stage);
  let held = null;                                // {node} or {element}, axis, start, last, free, reading, dropped

  const camera = () => { const { axes, center, scale, x0, y0 } = frame(); return { axes, center, scale, origin: [x0, y0] }; };
  function end() {
    if (!held) return;
    held = null;
    chip.node.hidden = true;
    delete stage.dataset.hand;
    changed();
  }
  function cancel() {
    if (!held || held.dropped) return;
    held.dropped = true;                          // the view that puts everything back is on its way
    chip.node.hidden = true;
    if (!send({ act: "cancel" })) end();
  }
  // While something is held the keys are its own, wherever the focus is; a window left in the middle lets it go
  addEventListener("keydown", (event) => {
    if (!held || held.dropped) return;
    const axis = event.key.toUpperCase();
    if (event.key === "Escape") cancel();
    else if (["X", "Y", "Z"].includes(axis) && !event.ctrlKey && !event.metaKey) { if (held.element !== undefined && words().axes.includes(axis)) send({ act: "turn", axis, back: event.shiftKey }); }
    else if (event.key !== "Alt" && event.key !== "Shift") return;       // Alt alone would open the browser's menu
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true, signal });
  addEventListener("blur", cancel, { signal });

  return {
    held: () => held,
    /** Takes {node} or {element}; false: Python cannot answer now. */
    take(what, axis, start) {
      if (held || !send({ act: "begin", ...what, axis, camera: camera() })) return false;
      held = { ...what, axis, start, last: start, free: false, reading: null, dropped: false };
      stage.dataset.hand = "holds";
      return true;
    },
    drag(point, free) {
      if (!held || held.dropped) return;
      Object.assign(held, { last: point, free });
      send({ act: "move", travel: [point[0] - held.start[0], point[1] - held.start[1]], free, camera: camera() });
      changed();
    },
    drop() {
      if (!held || held.dropped) return;
      held.dropped = true;
      chip.node.hidden = true;
      if (!send({ act: "drop" })) end();
    },
    cancel,
    end,
    /** What Python answered of it. */
    hold(reading) {
      held.reading = reading;
      if (held.element !== undefined && !held.dropped) chip.fill(words(), reading);
    },
    draw(ctx, colours) {
      if (!held?.reading) return;
      drawJoins(ctx, held.reading, (positions) => project(positions, frame()), colours);
      chip.place(held.last, ...size());
    },
  };
}
