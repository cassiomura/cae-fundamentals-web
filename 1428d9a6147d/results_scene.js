// The element of the Result guide, alone: its axis or its faces in the bands of the field, its nodes and Gauss points, the forces of its
// nodes, the legend of the whole model, the stress cube and, in the thick view, the tube of its section or its thickness. Drawn as the window
// draws it (cae_lab/gui/result_guide_scene.py); every number, colour and position comes from Python.
import { el, icon, svg } from "./dom.js";
import { shadedFaces, turnedFaces } from "./guide_faces.js";
import { createGuideView, diamond, nearestPoint, pill } from "./guide_view.js";
import { CUBE, cubePicture } from "./results_cube.js";
import { sweep, trianglesByElement } from "./scene_geometry.js";
import { legendArrays, Renderer } from "./scene_gl.js";
import { frameOf } from "./camera.js";
import { facetAt } from "./scene_pick.js";

const REACH = 20;                                        // pixels around a point that choose it
const RESERVE = 260;                                     // the stress cube at the left, the legend at the right
const AXIS = 6, THIN_AXIS = 2.6;                         // pixels: the axis alone, and inside its tube
const WORN = 0.82, GLASS = { opacity: 0.45, pale: 0.38 };          // a tube that wears a field, and one that does not
const DRAWN = ["surface", "envelope"];                   // of a shell or a solid: the bands on its faces, its thickness around them
const ARROW_SHARE = 0.35, LEAST_SIZE = 40;               // the longest force, of the element's size on the screen
const LEGEND = 190;                                      // pixels it takes at the right
const NARROW = 880;                                      // a scene narrower than this opens with the cube folded
const rgb = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255);
const at = (x, y, text, look, anchor = null) => svg("text", { x, y, class: look, "text-anchor": anchor, text });

let folded = null;                                       // the reader's choice for the cube, while the page is open

// words: {scene, isometric, fit, axes, fold}; onPoint(name); onProbe(value or null): the value of the tube under the pointer
export function createResultsScene({ words, camera, onPoint, onProbe, reducedMotion }) {
  const canvas = el("canvas", { class: "guide-drawing", "aria-hidden": "true" }), front = svg("svg", { class: "guide-drawing", "aria-hidden": "true" });
  const cubeBox = el("div", { class: "results-cube", data: { overScene: "" }, hidden: true }), probe = el("div", { class: "results-probe", hidden: true });
  let page = null, brought = {}, lost = false, tube = null, runs = null, body = {}, renderer = null, legend = null, pointer = null;

  const points = () => page.scene.points;
  const view = createGuideView({
    words, label: words.scene, camera, reducedMotion, draw, reserve: RESERVE,
    places: () => page?.scene.points.filter((one) => one.kind === "node").map((one) => one.position), length: () => page.length,
    tap(place) { const found = nearest(place); if (found !== null) onPoint(points()[found].name); },
    hover(place) { view.box.classList.toggle("over", nearest(place) !== null); ask(place); },
    step(by) { if (page) onPoint(points()[(points().findIndex((one) => one.name === page.point) + by + points().length) % points().length].name); },
    leave() { view.box.classList.remove("over"); ask(null); },
  });
  view.box.insertBefore(canvas, view.drawing.nextSibling);
  canvas.after(front, cubeBox, probe);
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });       // else it never comes back
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    renderer.start();
    keep();
    view.paint();
  });

  const nearest = (place) => (page && view.view ? nearestPoint(view.onScreen(points().map((one) => one.position)), place, REACH) : null);
  const path = (from, to) => `M${from[0]} ${from[1]}L${to[0]} ${to[1]}`;

  // ---------------------------------------------------------------- a picture
  function draw({ width, height, axes }) {
    const { scene } = page, thick = Boolean(scene.tube) && !view.opening();
    front.setAttribute("viewBox", `0 0 ${width} ${height}`);
    view.drawing.replaceChildren(...(scene.axis ? axis(scene.axis, thick ? THIN_AXIS : AXIS) : []), ...(scene.axis ? forces() : []));
    if (scene.axis) drawTube(thick); else drawBody(!view.opening());
    const seen = view.onScreen(points().map((one) => one.position), points().map((one) => one.bench)), nodes = seen.filter((_, i) => points()[i].kind === "node");
    const middle = [0, 1].map((k) => nodes.reduce((sum, node) => sum + node[k], 0) / nodes.length), here = points().findIndex((one) => one.name === page.point);
    const marks = seen.map((place, i) => ({ place, one: points()[i], chosen: i === here })).sort((a, b) => (a.one.kind === "node") - (b.one.kind === "node"));
    const still = !view.opening();
    front.replaceChildren(...(scene.body ? [...skeleton(), ...forces()] : []), ...marks.map(mark),
      ...marks.filter(({ one, chosen }) => chosen || one.kind === "node").map(({ one, place }) => pill(one.name, place, middle, one.kind === "node" ? 28 : 36, one.kind)),
      ...(still ? [...legendPicture(width, height), ...(thick ? flags(width) : [])] : []));
    if (still && !cubeBox.hidden) {
      const box = [16 + CUBE.width / 2, height - cubeBox.offsetHeight - 16];
      front.append(svg("path", { class: "results-link", d: path(seen[here], box) }));
      drawCube(axes);
    }
    cubeBox.style.visibility = still ? "" : "hidden";
  }

  function axis({ positions, bench, colours }, size) {
    const line = view.onScreen(positions, bench);
    if (!colours) return [svg("path", { class: "results-axis", d: `M${line.map((p) => p.slice(0, 2)).join("L")}`, "stroke-width": size })];
    return colours.map((colour, i) => svg("path", { d: path(line[i], line[i + 1]), stroke: colour, "stroke-width": size, "stroke-linecap": "round" }));
  }

  const mark = ({ one, place: [x, y], chosen }) => (one.kind === "node"
    ? svg("g", {}, chosen ? svg("circle", { class: "results-halo", cx: x, cy: y, r: 11 }) : null, svg("circle", { class: chosen ? "results-node" : "guide-node", cx: x, cy: y, r: chosen ? 5 : 4 }))
    : svg("g", {}, chosen ? svg("circle", { class: "guide-halo", cx: x, cy: y, r: 12 }) : null, svg("path", { class: chosen ? "guide-gauss chosen" : "guide-gauss", d: diamond([x, y], chosen ? 8 : 6) })));

  // The force of each node as an arrow, the longest a share of the element on the screen.
  function forces() {
    const { arrows } = page.scene, sizes = arrows.map((one) => Math.hypot(...one.force)), largest = Math.max(0, ...sizes);
    if (!(largest > 0) || view.opening()) return [];
    const nodes = view.onScreen(points().filter((one) => one.kind === "node").map((one) => one.position));
    const size = Math.max(LEAST_SIZE, ...[0, 1].map((k) => Math.max(...nodes.map((p) => p[k])) - Math.min(...nodes.map((p) => p[k]))));
    return arrows.flatMap(({ from, force }, i) => {
      const [start, ahead] = view.onScreen([from, from.map((v, k) => v + force[k] / largest * page.length)]), dx = ahead[0] - start[0], dy = ahead[1] - start[1], long = Math.hypot(dx, dy);
      if (long < 1e-6) return [];
      const u = dx / long, v = dy / long, reach = ARROW_SHARE * size * sizes[i] / largest, end = [start[0] + u * reach, start[1] + v * reach];
      return [svg("path", { class: "results-force", d: path(start, end) }),
              svg("path", { class: "results-force-head", d: `M${end[0] + 12 * u} ${end[1] + 12 * v}L${end[0] - 6 * v} ${end[1] + 6 * u}L${end[0] + 6 * v} ${end[1] - 6 * u}Z` })];
    });
  }

  // ---------------------------------------------------------------- the faces of a shell or a solid
  function keepBody(arrays) {
    for (const name of Object.keys(body)) renderer.drop(name);
    body = {};
    legend = null;
    if (page.scene.body.legend) legend = legendArrays(page.scene.body.legend, rgb);
    for (const name of DRAWN) {
      if (!arrays[`${name}.position`]) continue;
      const read = (part) => arrays[`${name}.${part}`], position = read("position");
      body[name] = { position, bench: read("bench"), translation: new Float32Array(position.length), normal: read("normal"), value: read("value"), index: read("index") };
      const colours = new Float32Array(position.length);
      if (name === "envelope") for (let i = 0; i < colours.length; i += 3) colours.set(rgb(page.scene.body.envelope.colour), i);
      renderer ??= new Renderer(canvas, { clear: true });
      renderer.keepSurface(name, body[name], colours);
    }
  }

  function drawBody(on) {
    const made = page.scene.body, any = on && Object.keys(body).length > 0;
    canvas.hidden = !any;
    if (!any) return;
    const { width, height } = view.view, ratio = Math.min(3, Math.max(1, devicePixelRatio));
    renderer.resize(Math.round(width * ratio), Math.round(height * ratio));
    renderer.begin(frameOf(view.view), [width, height], 40 * page.length, null);
    if (body.surface) renderer.drawSurface("surface", { factor: 0, legend, flat: true, through: true, opacity: made.opacity });
    if (body.envelope) renderer.drawSurface("envelope", { factor: 0, flat: true, opacity: made.envelope.opacity, ...(made.envelope.worn ? { legend } : { pale: GLASS.pale }) });
  }

  // What is drawn over the bands: the edges, the far ones dashed; a plain element whole; and on the way in and out, where
  // the bands are not drawn yet, the faces in the colour of their middle.
  function skeleton() {
    const { faces, edges, flat, worn, opacity, envelope } = page.scene.body, nodes = points().filter((one) => one.kind === "node"), eye = view.view.axes[2];
    const seen = view.onScreen(nodes.map((one) => one.position), nodes.map((one) => one.bench)), places = nodes.map((one) => one.position);
    const edge = ([a, b], look) => svg("path", { class: look, d: path(seen[a], seen[b]) });
    if (!worn && flat === null) return [...shadedFaces(faces, places, seen, eye), ...edges.map((one) => edge(one, "guide-edge")), ...outlines(envelope)];
    const turned = turnedFaces(faces, places, seen, eye), near = turned.filter((one) => one.near).map((one) => new Set(one.corners));
    const under = flat !== null ? turned.map((one) => svg("path", { d: one.outline, fill: flat, "fill-opacity": opacity })) : view.opening() ? pieces(opacity) : [];
    return [...under, ...outlines(envelope), ...edges.map((one) => edge(one, near.some((face) => one.every((node) => face.has(node))) ? "results-edge" : "results-edge far"))];
  }
  function pieces(opacity) {
    const { position, bench, value, index } = body.surface, { edges, colours } = page.scene.body.legend, at = (array, i) => [...array.subarray(3 * i, 3 * i + 3)];
    const count = value.length, seen = view.onScreen(Array.from({ length: count }, (_, i) => at(position, i)), Array.from({ length: count }, (_, i) => at(bench, i))), found = [];
    for (let i = 0; i < index.length; i += 3) {
      const corners = [...index.subarray(i, i + 3)], mean = corners.reduce((sum, one) => sum + value[one], 0) / 3, low = edges[0], high = edges.at(-1);
      const band = high > low ? Math.min(colours.length - 1, Math.max(0, Math.floor((mean - low) / (high - low) * colours.length))) : 0;
      found.push({ depth: corners.reduce((sum, one) => sum + seen[one][2], 0), piece: svg("path", { d: `M${corners.map((one) => seen[one].slice(0, 2)).join("L")}Z`, fill: colours[band], "fill-opacity": opacity }) });
    }
    return found.sort((a, b) => a.depth - b.depth).map((one) => one.piece);
  }
  const outlines = (envelope) => (!envelope || view.opening() ? [] : envelope.outlines.map((line) => { const [a, b] = view.onScreen(line); return svg("path", { class: "results-outline", d: path(a, b) }); }));

  const keep = () => (page.scene.body ? keepBody(brought) : keepTube(brought));

  // ---------------------------------------------------------------- Thick Beams
  function keepTube(arrays) {
    const made = page.scene.tube;
    tube = runs = legend = null;
    if (!made) return;
    if (made.worn) {
      tube = Object.fromEntries(["position", "translation", "normal", "value", "index", "element"].map((name) => [name, arrays[`tube.${name}`]]));
      runs = trianglesByElement(tube);
    } else {
      const { positions } = page.scene.axis;
      tube = sweep({ position: Float32Array.from(positions.flat()), translation: new Float32Array(3 * positions.length), value: made.values ? Float32Array.from(made.values) : null,
                     start: Int32Array.of(0, positions.length) }, [{ id: page.element, size: made.radius }]);
    }
    if (made.legend) legend = legendArrays(made.legend, rgb);
    renderer ??= new Renderer(canvas, { clear: true });
    const paint = rgb(made.colour), colours = new Float32Array(tube.position.length);
    for (let i = 0; i < colours.length; i += 3) colours.set(paint, i);
    renderer.keepSurface("tube", tube, colours);
  }

  function drawTube(on) {
    canvas.hidden = !on;
    if (!on) return;
    const { width, height } = view.view, ratio = Math.min(3, Math.max(1, devicePixelRatio));
    renderer.resize(Math.round(width * ratio), Math.round(height * ratio));
    renderer.begin(frameOf(view.view), [width, height], 40 * page.length, null);
    renderer.drawSurface("tube", { factor: page.scene.tube.worn && page.scene.tube.moved ? 1 : 0, legend, flat: !legend, ...(legend ? { opacity: WORN } : GLASS) });
  }

  // The largest and the smallest of the element on its tube.
  function flags(width) {
    const seen = view.onScreen(page.scene.flags.map((one) => one.position));
    return page.scene.flags.map(({ text, colour, ink }, i) => {
      const [x, y] = seen[i], long = 14 + 6.7 * text.length, above = y > 90, left = Math.min(Math.max(x, 4), width - long - 4), top = above ? y - 50 : y + 28;
      return svg("g", { class: "results-flag" }, svg("path", { d: path([x, y], [left, above ? top + 22 : top]) }), svg("circle", { cx: x, cy: y, r: 3 }),
        svg("rect", { x: left, y: top, width: long, height: 22, fill: colour }), svg("text", { x: left + long / 2, y: top + 15.5, fill: ink, text }));
    });
  }

  // The value of the tube under the pointer: read here from its triangle, written by Python.
  function ask(place) {
    const hit = place && runs && !canvas.hidden ? facetAt(place, tube, runs, [page.element], (i) => corner(i)) : null;
    pointer = hit ? place : null;
    if (!hit) probe.hidden = true;
    onProbe(hit?.value ?? null);
  }
  function corner(i) {
    const by = page.scene.tube.moved ? 1 : 0;
    return view.onScreen([[0, 1, 2].map((k) => tube.position[3 * i + k] + by * tube.translation[3 * i + k])])[0];
  }

  // ---------------------------------------------------------------- the legend, of the whole model
  function legendPicture(width, height) {
    const { legend: shown, key } = page.scene, left = width - LEGEND + 34, top = 16;
    const lines = (text, long) => {                      // two lines at the most, broken at a space
      if (text.length <= long) return [text];
      const cut = text.lastIndexOf(" ", long);
      return cut < 0 ? [text] : [text.slice(0, cut), text.slice(cut + 1)];
    };
    if (!shown) {
      if (!key) return [];
      const y = top + 66;
      return [at(left - 30, top + 15, key.title, "results-legend-title"), ...lines(key.text, 30).map((text, i) => at(left - 30, top + 34 + 15 * i, text, "results-legend-unit")),
              svg("path", { class: "results-force", d: `M${left - 30} ${y}H${left + 40}` }), svg("path", { class: "results-force-head", d: `M${left + 52} ${y}L${left + 40} ${y - 6}V${y + 6}Z` })];
    }
    const count = shown.colours.length, first = top + 74, high = Math.max(12, Math.min(24, (height - first - 210) / count));
    const level = (share) => first + (1 - share) * count * high, upper = level(shown.high), lower = level(shown.low);
    return [
      ...lines(shown.title, 24).map((text, i) => at(left - 30, top + 13 + 15 * i, text, "results-legend-title")), ...lines(shown.unit, 28).map((text, i) => at(left - 30, top + 48 + 15 * i, text, "results-legend-unit")),
      ...shown.colours.map((colour, i) => svg("rect", { class: "results-band", x: left, y: first + (count - 1 - i) * high, width: 22, height: high, fill: colour })),
      ...shown.labels.map((text, i) => at(left + 30, first + (count - i) * high + 4, text, "results-legend-value")),
      svg("path", { class: "results-range", d: `M${left - 2} ${upper}H${left - 8}V${lower}H${left - 2}` }), at(left - 14, (upper + lower) / 2 + 4, page.tag, "results-range-name", "end"),
      shown.mark === null ? "" : svg("path", { class: "results-tick", d: `M${left - 3} ${level(shown.mark)}h28` }),
    ];
  }

  // ---------------------------------------------------------------- the stress cube
  function keepCube() {
    const { cube } = page.scene;
    cubeBox.hidden = !cube;
    if (!cube) return;
    const shut = folded ?? view.box.clientWidth < NARROW;
    const press = el("button", { type: "button", title: words.fold, "aria-label": words.fold, "aria-expanded": String(!shut), data: { key: "results-cube" },
      on: { click: () => { folded = !shut; keepCube(); view.paint(); press.isConnected || cubeBox.querySelector("button").focus(); } } }, icon("next"));
    cubeBox.replaceChildren(el("header", {}, el("span", { text: cube.title, title: cube.title }), press),
      ...(shut ? [] : [svg("svg", { viewBox: `0 0 ${CUBE.width} ${CUBE.height}`, width: CUBE.width, height: CUBE.height, "aria-hidden": "true" }), cube.note ? el("p", { text: cube.note }) : null].filter(Boolean)));
    cubeBox.classList.toggle("folded", shut);
  }

  function drawCube(axes) {
    const picture = cubeBox.querySelector("header + svg");
    if (!picture) return;
    const { faces, arrows } = cubePicture(page.scene.cube, axes);
    picture.replaceChildren(...faces.map((face) => svg("path", { class: "results-cube-face", d: `M${face.points.join("L")}Z`, "fill-opacity": face.opacity })),
      ...arrows.flatMap(({ from, to, colour, width, lit }) => {
        const dx = to[0] - from[0], dy = to[1] - from[1], long = Math.hypot(dx, dy), stroke = svg("path", { d: path(from, to), stroke: colour, "stroke-width": width, "stroke-linecap": "round" });
        if (long < 1) return [stroke];
        const u = dx / long, v = dy / long, size = lit ? 8 : 6.5, base = [to[0] - u * size, to[1] - v * size], half = 0.45 * size;
        return [stroke, svg("path", { fill: colour, d: `M${to[0]} ${to[1]}L${base[0] - v * half} ${base[1] + u * half}L${base[0] + v * half} ${base[1] - u * half}Z` })];
      }));
    for (const { from, to, colour, label } of arrows.filter((one) => one.label)) {
      const text = svg("text", { fill: colour, text: label });
      picture.append(text);
      const dx = to[0] - from[0], dy = to[1] - from[1], long = Math.max(1e-9, Math.hypot(dx, dy)), wide = text.getComputedTextLength(), x = to[0] + dx / long * 6 - (dx < 0 ? wide : 0);
      text.setAttribute("x", Math.min(Math.max(2, x), CUBE.width - wide - 2));
      text.setAttribute("y", Math.min(Math.max(CUBE.caption + 12, to[1] + dy / long * 6 + (dy > 0 ? 12 : -2)), CUBE.height - 4));
    }
  }

  return {
    box: view.box,
    legendLeft: () => (page?.scene.legend || page?.scene.key ? view.box.clientWidth - LEGEND - 26 : null),
    update(next, arrays) {
      const first = page === null;
      page = next;
      brought = arrays;
      if (!lost) keep();
      keepCube();
      if (first || !view.view) view.fit(); else view.paint();
    },
    say(text) {
      if (!pointer || !text) { probe.hidden = true; return; }
      probe.textContent = text;
      probe.hidden = false;
      const [x, y] = pointer, left = x + 16 + probe.offsetWidth > view.box.clientWidth - 4 ? x - 12 - probe.offsetWidth : x + 16;
      Object.assign(probe.style, { left: `${left}px`, top: `${y + 12 + probe.offsetHeight > view.box.clientHeight - 4 ? y - 8 - probe.offsetHeight : y + 12}px` });
    },
    setOpening: view.setOpening,
    dispose() { view.dispose(); renderer?.dispose(); },
  };
}
