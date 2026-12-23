// The view of one element alone, of the Element guide and of the Result guide: the camera that turns, moves and zooms, the
// fit, the standard views, the way in and out, and what both draw the same way. What is on it is of the guide that asks.
import { axesBetween, frameOf, orbit, project, screenScale, viewAxes, VIEWS, zoomAbout } from "./camera.js";
import { el, svg } from "./dom.js";
import { listen } from "./scene_input.js";
import { createTriad } from "./triad.js";

const FREE = 110;                                        // pixels left around the element, for the names of its points
const LIMITS = [0.15, 8];
const VIEW_FLIGHT = 380;                                 // ms
const range = (values) => [Math.min(...values), Math.max(...values)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const easeOut = (x) => 1 - (1 - x) ** 3;

// words: {isometric, fit, axes}; label: the scene's name; camera: the bench's axes, the first look; places(): what is
// fitted, length(): its reference length; reserve: pixels kept free on each side, where the scene is wide enough;
// draw(view): a new picture; tap, hover, step, leave, hand {take, drag, drop, cancel}: as scene_input.js says them
export function createGuideView({ words, label, camera, reducedMotion, places, length, reserve = 0, draw, tap, hover, step, leave = () => {}, hand = {} }) {
  const drawing = svg("svg", { class: "guide-drawing", "aria-hidden": "true" });
  const box = el("div", { class: "guide-scene", tabindex: "0", role: "img", "aria-label": label }, drawing);
  const triad = createTriad({ words, onView: look });
  box.append(triad.box);
  const stop = new AbortController();
  let view = null, touched = false, flight = 0, opening = null;

  const paint = () => {
    if (!view || !places()) return;
    drawing.setAttribute("viewBox", `0 0 ${view.width} ${view.height}`);
    draw(view);
    triad.draw(view.axes);
  };

  // The whole element in the middle, whatever is asymmetric in its picture.
  function fitted(from) {
    const width = box.clientWidth, height = box.clientHeight, long = length(), all = places();
    const center = [0, 1, 2].map((i) => { const [low, high] = range(all.map((p) => p[i])); return (low + high) / 2; });
    const seen = [0, 1].map((k) => range(all.map((p) => dot(from[k], p.map((v, i) => v - center[i])))));
    const scale = screenScale(width, height, 1, long), least = 0.1 * long;
    let zoom = Math.max(LIMITS[0], Math.min(LIMITS[1], ...seen.map(([low, high], k) => ([width, height][k] - FREE) / Math.max(least, high - low) / scale)));
    const room = width - FREE - 2 * reserve, drawn = (seen[0][1] - seen[0][0]) * scale * zoom;
    if (reserve && room > 120 && drawn > room) zoom *= room / drawn;
    return { axes: from, center, zoom, pan: seen.map(([low, high]) => -(low + high) * scale * zoom / 2), width, height, length: long };
  }

  function fit(from = view?.axes ?? camera) {
    if (!places() || box.clientWidth < 2) return;
    touched = false;
    view = fitted(from);
    paint();
  }

  function look(name) {
    cancelAnimationFrame(flight);
    const from = view, to = fitted(name === "Fit" ? view.axes : viewAxes(...VIEWS[name]));
    touched = false;
    if (reducedMotion || name === "Fit") { view = to; paint(); return; }
    const start = performance.now();
    const advance = (now) => {
      const share = Math.min(1, (now - start) / VIEW_FLIGHT), s = easeOut(share), mix = (a, b) => a + (b - a) * s;
      view = share >= 1 ? to : { ...to, axes: axesBetween(from.axes, to.axes, s), zoom: mix(from.zoom, to.zoom), pan: from.pan.map((v, i) => mix(v, to.pan[i])),
                                 center: from.center.map((v, i) => mix(v, to.center[i])) };
      paint();
      if (share < 1) flight = requestAnimationFrame(advance);
    };
    flight = requestAnimationFrame(advance);
  }

  const moved = (change) => { if (!view) return; cancelAnimationFrame(flight); touched = true; view = { ...view, ...change }; paint(); };
  listen(box, stop.signal, {
    turnFrom() {},
    turn(from, to) { const next = view && orbit(view.axes, from, to, view.width, view.height); if (next) moved({ axes: next }); },
    move([dx, dy]) { if (view) moved({ pan: [view.pan[0] + dx, view.pan[1] + dy] }); },
    zoom(by, anchor) {
      if (!view) return;
      const [zoom, pan] = zoomAbout(view.zoom, view.pan, by, anchor ?? [view.width / 2, view.height / 2], view.width, view.height);
      moved({ zoom, pan });
    },
    ...hand, tap, hover, step, pick() {}, leave, fit: () => look("Isometric"),
  });

  const watch = new ResizeObserver(() => { if (!view || !touched) fit(); else moved({ width: box.clientWidth, height: box.clientHeight }); });
  watch.observe(box);

  return {
    box, drawing, fit, look, paint,
    get view() { return view; },
    // Positions on the screen; while the way from the bench lasts, `benches` says where the bench draws each of them.
    onScreen(positions, benches = positions) {
      const here = project(positions, frameOf(view));
      return opening ? here.map((point, i) => opening(benches[i], point)) : here;
    },
    opening: () => opening !== null,
    setOpening(from) { opening = from; paint(); },       // from(place, point): where a point is drawn meanwhile (null: it is over)
    dispose() { stop.abort(); watch.disconnect(); cancelAnimationFrame(flight); },
  };
}

export const diamond = ([x, y], r) => `M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`;

// The name of a point, pushed away from the middle of the element so that it never covers it.
export function pill(text, at, middle, far, kind) {
  const dx = at[0] - middle[0], dy = at[1] - middle[1], long = Math.hypot(dx, dy), [u, v] = long > 1 ? [dx / long, dy / long] : [Math.SQRT1_2, -Math.SQRT1_2];
  const width = kind === "node" ? 30 : 34, x = at[0] + u * far, y = at[1] + v * far;
  return svg("g", { class: `guide-name ${kind}` }, svg("rect", { x: x - width / 2, y: y - 10, width, height: 20, rx: 10 }), svg("text", { x, y: y + 4.3, text }));
}

// The nearest of the points to a place of the screen, within `reach` pixels; else null.
export function nearestPoint(points, at, reach) {
  if (points.length === 0) return null;
  const far = points.map(([x, y]) => Math.abs(x - at[0]) + Math.abs(y - at[1])), best = far.indexOf(Math.min(...far));
  return far[best] < reach ? best : null;
}
