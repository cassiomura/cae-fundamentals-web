// The element of the Element guide, alone: its faces, its nodes, its Gauss points and the arrows of its axes, drawn as the
// window draws them (cae_lab/gui/guide_scene.py). A click on a Gauss point chooses it, a corner node is dragged. No number is computed here:
// positions, natural coordinates and arrows come from Python.
import { svg } from "./dom.js";
import { frameOf } from "./camera.js";
import { shadedFaces } from "./guide_faces.js";
import { createGuideView, diamond, nearestPoint, pill } from "./guide_view.js";
import { createHand } from "./scene_drag.js";

const REACH = 20;                                        // pixels around a point that choose it
const whole = (natural) => [...natural, 0, 0, 0].slice(0, 3);
const MATERIAL = 2;                                      // the page of [D], where the Gauss points stand back

// words: {scene, isometric, fit}; onPoint(index); camera: the bench's axes, the first look; onDrag(fields): the request "drag"
export function createGuideScene({ words, camera, onPoint, onDrag, reducedMotion }) {
  let page = null, natural = false, choice = {}, way = null;     // way: how the mouse moves a node (page.drag.ways)
  const placeOf = (point) => (natural ? whole(point.natural) : point.position);
  const view = createGuideView({
    words, label: words.scene, camera, reducedMotion, draw,
    places: () => page?.nodes.map(placeOf), length: () => (natural ? 1 : page.length),
    tap(at) { const found = nearest(at); if (found !== null) onPoint(found); },
    hover(at) {
      const node = corner(at);
      view.box.classList.toggle("over", nearest(at) !== null);
      if (node) view.box.dataset.hand = "takes"; else delete view.box.dataset.hand;
    },
    step(by) { if (page?.gauss.length && page.point !== null) onPoint((page.point + by + page.gauss.length) % page.gauss.length); },
    leave() { view.box.classList.remove("over"); },
    hand: {
      take(at, pointer) { const node = pointer !== "touch" && corner(at); return Boolean(node) && hand.take({ node: node.id }, way ?? page.drag.start, at); },
      drag: (at, free) => hand.drag(at, free), drop: () => hand.drop(), cancel: () => hand.cancel(),
    },
  });
  const stop = new AbortController();
  const hand = createHand(view.box, { signal: stop.signal, frame: () => frameOf(view.view), size: () => [view.view.width, view.view.height], words: () => ({ axes: "" }), send: onDrag, changed: view.paint });
  // The corner node under a point; none in the natural coordinates, which are the same whatever the element
  function corner(at) {
    if (!page || natural || !view.view) return null;
    const found = nearestPoint(view.onScreen(page.nodes.map(placeOf)), at, REACH);
    return found !== null && page.nodes[found].corner ? page.nodes[found] : null;
  }

  function draw() {
    const nodes = view.onScreen(page.nodes.map(placeOf)), gauss = view.onScreen(page.gauss.map(placeOf));
    const middle = [0, 1].map((i) => nodes.reduce((sum, node) => sum + node[i], 0) / nodes.length);
    const lines = page.edges.map(([a, b]) => svg("path", { class: "guide-edge", d: `M${nodes[a].slice(0, 2)}L${nodes[b].slice(0, 2)}` }));
    const arrows = page.axes.filter((axis) => !natural || axis.natural).map(arrow);
    const chosen = page.point;
    const back = page.page === MATERIAL ? " back" : "";
    const points = gauss.map((at, i) => (i === chosen
      ? svg("g", {}, svg("circle", { class: "guide-halo", cx: at[0], cy: at[1], r: 12 }), svg("path", { class: "guide-gauss chosen", d: diamond(at, 8) }))
      : svg("path", { class: `guide-gauss${back}`, d: diamond(at, 6) })));
    const dots = nodes.map((at) => svg("circle", { class: "guide-node", cx: at[0], cy: at[1], r: 4 }));
    const names = [...page.nodes.map((node, i) => pill(node.name, nodes[i], middle, 28, "node")),
                   ...(gauss[chosen] ? [pill(page.gauss[chosen].name, gauss[chosen], middle, 36, "gauss")] : [])];
    view.drawing.replaceChildren(...shadedFaces(page.faces, page.nodes.map(placeOf), nodes, view.view.axes[2]), ...lines, ...arrows, ...points, ...dots, ...names);
    view.drawing.classList.toggle("wrong", Boolean(page.wrong));
    view.drawing.classList.toggle("solid", page.faces.nodes.length > 0);
  }

  function arrow(axis) {
    const now = axis.by === null ? 0 : choice[axis.by] ?? 0, place = natural ? axis.natural : axis;
    const [from, to] = view.onScreen([place.from, place.to]), long = Math.hypot(to[0] - from[0], to[1] - from[1]), group = svg("g", { class: `guide-arrow tone-${axis.tone}` });
    group.append(svg("path", { d: `M${from[0]} ${from[1]}L${to[0]} ${to[1]}`, "stroke-width": axis.lit[now] ? 4 : 2.5 }));
    if (long > 1) {
      const u = (to[0] - from[0]) / long, v = (to[1] - from[1]) / long, base = [to[0] - 10 * u, to[1] - 10 * v];
      group.append(svg("path", { class: "guide-axis-head", d: `M${to[0]} ${to[1]}L${base[0] - 4 * v} ${base[1] + 4 * u}L${base[0] + 4 * v} ${base[1] - 4 * u}Z` }));
    }
    group.append(svg("text", { x: to[0] + 5, y: to[1] - 5, text: axis.names[now] }));
    return group;
  }

  const nearest = (at) => (page?.gauss.length && page.point !== null && view.view ? nearestPoint(view.onScreen(page.gauss.map(placeOf)), at, REACH) : null);

  return {
    box: view.box,
    update(next, chosen) { const first = page === null; page = next; choice = chosen; if (first || !view.view) view.fit(); else view.paint(); },
    setChoice(chosen) { choice = chosen; view.paint(); },
    setWay(name) { hand.cancel(); way = name; },
    held: () => Boolean(hand.held()),
    letGo: hand.cancel,                                  // the page that puts it back is on its way
    settle: hand.end,                                    // the bench has it
    setNatural(on) { hand.cancel(); natural = on; view.fit(); },
    setOpening: view.setOpening,
    dispose() { hand.cancel(); stop.abort(); view.dispose(); },
  };
}
