/*
 * CAE Fundamentals, the web version: the scene of the bench. createScene(container, options) draws the view of
 * web/README.md in WebGL2 (the mesh and its field: scene_gl.js), on a 2D canvas over it (the marks: scene_marks.js) and
 * in HTML (the labels: scene_labels.js), and says what the reader points at. It decides no value and no colour band.
 *
 * A picture is drawn only when something changed: invalidate() asks for one at the next frame. Only a camera's flight
 * and the animation of the deformed shape ask for the next one themselves.
 */
import { VIEWS, axesBetween, fit, forceTip, frameOf, orbit, project, unproject, viewAxes, zoomAbout } from "./camera.js";
import { elementEdges, faceEdges, faceUnder, facesOnScreen, flatFaces, hiddenNodes, middleOf, polylines, spacing } from "./scene_faces.js";
import { meshLines, sweep, trianglesByElement } from "./scene_geometry.js";
import { NoWebGL2, Renderer, legendArrays } from "./scene_gl.js";
import { listen } from "./scene_input.js";
import { Balloon, COMPACT_TEXTS, LabelLayer, leaderEnd } from "./scene_labels.js";
import { drawForce, drawLeader, drawMoment, drawNode, drawRuler, drawSupport, drawTheory, drawTriad, momentArc } from "./scene_marks.js";
import { facetAt, nearestAxis, nearestNode } from "./scene_pick.js";

export { NoWebGL2 };

const FLIGHT = 380;                               // ms: the camera's way to a standard view
const PERIOD = 2600;                              // ms: the deformed shape, from 0 to its factor and back
const REACH = { mouse: { node: 14, element: 5 }, pen: { node: 16, element: 10 }, touch: { node: 22, element: 22 } };
const RATIO = [1, 3];                             // device pixels a CSS pixel, at least and at most
const AXIS = 6, THIN_AXIS = 2.6;                  // pixels: an element's axis alone, and inside its tube
const GLASS = 0.62;                               // the opacity of the tube before a result
const SHELL_GLASS = { opacity: 0.45, pale: 0.38 };       // a shell's thickness around its result, as in the window
const NEAR = { mouse: 14, pen: 16, touch: 22 };   // pixels: the farthest a node of a surface is picked from; less in a fine mesh
const FADED = 0.35;                               // supports and loads while the theory is on show
const TOKENS = ["surface", "raised", "deep", "text", "secondary", "accent", "amber", "moment", "on-accent", "scene-grid", "scene-edge",
                "scene-node", "steel", "steel-selected", "aluminum-selected", "axis-x", "axis-y", "axis-z", "view-undeformed", "theory-ink"].map((name) => `--${name}`);

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const triple = (array, i) => [array[3 * i], array[3 * i + 1], array[3 * i + 2]];
const label2 = (letter, id) => letter + String(id).padStart(2, "0");      // N04, E12: as the window and the bridge name them

/** "#RRGGBB" as three numbers from 0 to 1. */
function rgb(colour) {
  const match = /^#([0-9a-f]{6})$/i.exec(colour);
  if (!match) throw new Error(`The scene needs a colour #RRGGBB, not "${colour}"`);
  return [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16) / 255);
}

/** The one of two inks that reads better on a colour (WCAG's contrast). */
function inkOn(colour, inks) {
  const light = (c) => rgb(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return inks.reduce((best, ink) => (contrast(light(ink), light(colour)) > contrast(light(best), light(colour)) ? ink : best));
}

/**
 * options: onPick, onRead, reducedMotion (as in the brief of the page), and `texts`: {scene, scene_help} or a function
 * that returns them, read again at each update(): the accessible name of the scene and how the keyboard moves it.
 */
export function createScene(container, { onPick = () => {}, onRead = () => {}, reducedMotion = false, texts = {} } = {}) {
  // ---------------------------------------------------------------- the page's part
  const stage = document.createElement("div");
  stage.className = "scene-stage";
  stage.tabIndex = 0;
  stage.setAttribute("role", "application");
  const canvas = document.createElement("canvas"), marks = document.createElement("canvas");
  for (const layer of [canvas, marks]) { layer.setAttribute("aria-hidden", "true"); stage.append(layer); }
  const renderer = new Renderer(canvas);          // throws NoWebGL2: nothing is on the page yet
  const pen = marks.getContext("2d");
  const help = document.createElement("p");
  help.className = "scene-help";
  help.id = `scene-help-${Math.random().toString(36).slice(2, 9)}`;
  stage.setAttribute("aria-describedby", help.id);
  stage.append(help);
  const labels = new LabelLayer(stage), balloon = new Balloon(stage);
  container.append(stage);

  const style = getComputedStyle(stage), colours = {};
  for (const token of TOKENS) {
    colours[token] = style.getPropertyValue(token).trim();
    if (!colours[token]) { stage.remove(); renderer.dispose(); throw new Error(`theme.css has no ${token}`); }
  }
  const face = style.fontFamily;

  // ---------------------------------------------------------------- what is on show
  let view = null, bench = null, field = null;    // the view of the bridge, its bench and its field
  let arrays = {};                                // the last ones that came
  let lines = null, tube = null, runs = null;     // the axes, the tube around them, its triangles by element
  let legend = null, moves = new Map();           // the legend for the shaders; node -> its translation
  let inTube = false;                             // the axes are drawn thin, inside tubes wide enough to be seen
  let theory = [];                                // the theory's lines, as positions
  let surface = null, glass = null, apart = 0;    // the field on the faces, a shell's thickness around them; between two nodes
  let reading = null, readingAt = null;           // the balloon, and the position it speaks of
  let compact = false, animated = false, animationStart = null, share = 1;     // share: of the deformed shape drawn
  let marked = { nodes: new Set(), elements: new Set() };                      // highlight()
  let hovered = null, stepped = null;             // {node} or {element} under the pointer, or reached by the keyboard
  let finger = false;                             // the last point was a finger's
  let shown = null;                               // what the last picture placed: for picking and for the tests
  let key = "";                                   // the bench and the phase the camera was fitted to
  let camera = { axes: viewAxes(...VIEWS.Isometric), center: [0, 0, 0], zoom: 1, pan: [0, 0], width: 1, height: 1, length: 1 };
  let touched = false;                            // the reader moved the camera: a new size does not fit it again
  let flight = null, pivot = null, frame = 0, disposed = false, lost = false;
  let hover = null, hoverFrame = 0, said = "";    // the pointer's place, read once a frame; the last question of onRead
  let asked = null;                               // what the balloon speaks of, asked again when a shell is turned over

  const visible = () => camera.width > 1 && camera.height > 1 && document.visibilityState !== "hidden";
  const invalidate = () => { if (!frame && !disposed && !lost) frame = requestAnimationFrame(draw); };
  const factor = () => (field ? field.factor * share : 0);
  const moved = (node) => {
    const by = field && moves.get(node.id);
    return by ? node.position.map((v, k) => v + factor() * by[k]) : node.position;
  };
  const hasFaces = () => bench.mesh.faces.length > 0;     // a shell or a solid; a beam has none
  const isChosen = (kind, id) => Boolean(bench?.card?.picks === kind && bench.card.picked.includes(id));
  const isMarked = (kind, id) => marked[kind].has(id) || [hovered, stepped].some((one) => one?.[kind.slice(0, -1)] === id);

  // ---------------------------------------------------------------- the shapes, when the view changes
  function shapes() {
    for (const name of ["reference", "tube", "faces", "glass", "axes", "edges", "picked"]) renderer.drop(name);
    if (!bench) return;
    const { mesh } = bench, L = mesh.length, grid = [];
    for (let i = -3; i <= 7; i++) {
      for (const [from, to] of [[[i, -3, -0.08], [i, 7, -0.08]], [[-3, i, -0.08], [7, i, -0.08]]]) {
        grid.push({ from: from.map((v) => v * L), to: to.map((v) => v * L), colour: rgb(colours["--scene-grid"]) });
      }
    }
    renderer.keepStrokes("grid", grid);
    if (field?.outline && field.factor > 0) {
      const at = new Map(mesh.nodes.map((node) => [node.id, node.position]));
      renderer.keepStrokes("reference", elementEdges(mesh).map(([a, b]) => ({ from: at.get(a), to: at.get(b), colour: rgb(colours["--view-undeformed"]) })));
    }
    if (surface) {
      renderer.keepSurface("faces", surface);
      const start = arrays["edge.start"], edges = { position: arrays["edge.position"], translation: arrays["edge.translation"], start };
      renderer.keepStrokes("edges", polylines(edges, rgb(colours["--surface"])));
    }
    if (glass) {
      const own = new Map(mesh.elements.map((element) => [element.id, rgb(element.colour)])), data = new Float32Array(glass.position.length);
      glass.element.forEach((id, i) => data.set(own.get(id), 3 * i));
      renderer.keepSurface("glass", glass, data);
    }
    if (tube) {
      const own = new Map(mesh.elements.map((element) => [element.id, rgb(element.colour)])), data = new Float32Array(tube.position.length);
      if (!tube.value) tube.element.forEach((id, i) => data.set(own.get(id), 3 * i));
      renderer.keepSurface("tube", tube, data);
    }
    strokes();
  }

  /** The axes: in the bands of the field, or in the colour of each element (the accent when it is chosen). */
  function strokes() {
    if (hasFaces()) { if (!field) faces(); return; }
    const segments = [], accent = rgb(colours["--accent"]);
    bench.mesh.elements.forEach((element, i) => {
      const own = rgb(element.colour);
      const colour = !field && (isChosen("elements", element.id) || isMarked("elements", element.id)) ? accent
        : inTube ? own.map((v) => v + 0.45 * (1 - v)) : own;      // lighter than the tube around it
      for (let s = lines.start[i]; s < lines.start[i + 1] - 1; s++) {
        segments.push({ from: triple(lines.position, s), to: triple(lines.position, s + 1), fromMove: triple(lines.translation, s),
                        toMove: triple(lines.translation, s + 1), values: lines.value ? [lines.value[s], lines.value[s + 1]] : null, colour });
      }
    });
    renderer.keepStrokes("axes", segments);
  }

  /** The faces before a result, lit as in the window, and their edges; what is chosen in its selected colour, its edges in
   *  the accent over everything. */
  function faces() {
    const { mesh } = bench, at = new Map(mesh.nodes.map((node) => [node.id, node.position]));
    const picked = mesh.elements.filter((element) => isChosen("elements", element.id) || isMarked("elements", element.id)), inside = new Set(picked);
    const selected = (colour) => (colour === colours["--steel"] ? colours["--steel-selected"] : colours["--aluminum-selected"]);
    const shape = flatFaces(mesh, (element) => rgb(inside.has(element) ? selected(element.colour) : element.colour));
    const drawn = (pairs, token) => pairs.map(([a, b]) => ({ from: at.get(a), to: at.get(b), colour: rgb(colours[token]) }));
    renderer.keepSurface("faces", shape, shape.colour);
    renderer.keepStrokes("edges", drawn(faceEdges(mesh), "--scene-edge"));
    renderer.keepStrokes("picked", drawn(elementEdges(mesh, picked), "--accent"));
  }

  function readArrays() {
    lines = tube = runs = legend = surface = glass = null;
    moves = new Map();
    theory = [];
    if (!bench) return;
    const { mesh } = bench, got = (name) => arrays[name];
    if (field && got("node.translation")) {
      moves = new Map(mesh.nodes.map((node, i) => [node.id, triple(got("node.translation"), i)]));
      legend = legendArrays(field.legend, rgb);
    }
    if (hasFaces()) {
      apart = spacing(mesh);
      const read = (name) => ({ position: got(`${name}.position`), translation: got(`${name}.translation`), normal: got(`${name}.normal`),
                                value: got(`${name}.value`), index: got(`${name}.index`), element: got(`${name}.element`) });
      if (field && got("surface.position")) surface = read("surface");
      if (field && got("glass.position")) glass = read("glass");
    } else if (field && got("line.position")) {
      lines = { position: got("line.position"), translation: got("line.translation"), value: got("line.value"), start: got("line.start") };
    } else lines = meshLines(mesh);
    if (hasFaces()) { /* no axis and no tube */ } else if (field && got("tube.position")) {
      tube = { position: got("tube.position"), translation: got("tube.translation"), normal: got("tube.normal"), value: got("tube.value"),
               index: got("tube.index"), element: got("tube.element") };
      runs = trianglesByElement(tube);
    } else if (!field || field.thick) tube = sweep(lines, mesh.elements);
    const points = field && bench.validation?.on ? got("theory.position") : null, starts = got("theory.start");
    for (let i = 0; points && i < starts.length - 1; i++) {
      theory.push(Array.from({ length: starts[i + 1] - starts[i] }, (_, k) => triple(points, starts[i] + k)));
    }
  }

  // ---------------------------------------------------------------- the camera
  function framed() {
    const at = new Map(bench.mesh.nodes.map((node) => [node.id, node.position])), points = [...at.values()];
    for (const load of bench.marks.loads) {
      if (load.kind === "force" && Math.hypot(...load.vector)) points.push(forceTip(at.get(load.node), load.vector, bench.mesh.length));
    }
    return points;
  }

  /** The camera that shows the whole bench from these axes. */
  function fitted(axes) {
    const { width, height } = camera, length = bench.mesh.length;
    const margins = compact ? [Math.min(96, 0.3 * width), Math.min(140, 0.45 * height)]
      : [clamp(0.34 * width, 60, 380), clamp(0.3 * height, 60, 240)];
    const [center, zoom] = fit(framed(), axes, width, height, length, margins);
    return { ...camera, axes, center, zoom, pan: [0, 0], length };
  }

  function fly(to) {
    pivot = null;
    const from = camera;
    flight = null;
    if (reducedMotion || !visible() || !key) camera = to;
    else flight = { from, to, start: null };
    invalidate();
  }

  function advance(now) {
    if (flight) {
      flight.start ??= now;
      const { from, to, start } = flight, t = clamp((now - start) / FLIGHT, 0, 1), s = 1 - (1 - t) ** 3;
      const mix = (a, b) => a + s * (b - a);
      camera = t >= 1 ? { ...to, width: camera.width, height: camera.height } : {
        ...camera, axes: axesBetween(from.axes, to.axes, s), center: from.center.map((v, i) => mix(v, to.center[i])),
        pan: from.pan.map((v, i) => mix(v, to.pan[i])), zoom: from.zoom * (to.zoom / from.zoom) ** s };
      if (t >= 1) flight = null;
    }
    if (animated) {
      animationStart ??= now;
      share = (1 - Math.cos((2 * Math.PI * (now - animationStart)) / PERIOD)) / 2;
    }
  }

  function setCamera(name) {
    if (!bench) return;
    if (name !== "Fit" && !VIEWS[name]) throw new Error(`No such view: ${name}`);
    touched = false;
    fly(fitted(name === "Fit" ? camera.axes : viewAxes(...VIEWS[name])));
  }

  // ---------------------------------------------------------------- a picture
  function draw(now) {
    frame = 0;
    if (disposed || lost || !visible()) return;
    advance(now);
    const { width, height } = camera, at = frameOf(camera), ratio = marks.width / width;
    const place = (points) => project(points, at);
    // The depth of WebGL is from -1 to 1: far enough for the grid and for a shape magnified past the bench
    const reach = 14 * camera.length + 2 * Math.hypot(...camera.center) + (bench ? Math.min(bench.mesh.nodes.length, 60) * camera.length : 0);
    renderer.begin(at, [width, height], reach, rgb(colours["--surface"]));
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    shown = { nodes: [], axes: [], labels: [], heads: [] };
    if (!bench) { labels.place([], { bounds: [0, 0, 0, 0], taken: [], lines: [], texts: 0 }); return; }

    const worn = Boolean(field && tube), options = { factor: factor(), legend: field ? legend : null };
    renderer.drawStrokes("grid", { width: 1 });
    renderer.drawStrokes("reference", { width: 1.2, dash: [5, 4] });
    if (hasFaces()) {
      renderer.drawSurface("faces", { ...options, flat: true, behind: true });
      renderer.drawStrokes("edges", { factor: factor(), width: 1, depth: true, lift: 2 });
      renderer.drawSurface("glass", { factor: factor(), flat: true, ...SHELL_GLASS });
      if (!field) renderer.drawStrokes("picked", { width: 2 });
    } else if (worn) renderer.drawSurface("tube", options);
    else {
      const wide = Boolean(tube) && Math.max(...bench.mesh.elements.map((element) => element.size)) * at.scale > AXIS;
      if (wide !== inTube) { inTube = wide; strokes(); }
      renderer.drawSurface("tube", { ...options, opacity: GLASS });
      renderer.drawStrokes("axes", { ...options, width: inTube ? THIN_AXIS : AXIS - 1.5 * Boolean(tube), depth: Boolean(field) });
    }
    drawMarks(place, at);
    if (reading && readingAt) {
      balloon.place(place([readingAt])[0], [width, height], finger, [...shown.labels.map((one) => one.box), ...shown.taken]);
    }
    if (reading && asked && field?.through && !flight) askAgain();
    if (flight || animated) invalidate();
  }

  /** The axes of the elements on the screen, with half the width of what is drawn around them. */
  function axesOnScreen(place, scale) {
    if (hasFaces()) return [];
    return bench.mesh.elements.map((element, i) => {
      const points = [];
      for (let s = lines.start[i]; s < lines.start[i + 1]; s++) {
        const by = triple(lines.translation, s);
        points.push(triple(lines.position, s).map((v, k) => v + factor() * by[k]));
      }
      return { id: element.id, points: place(points), half: Math.max(AXIS / 2, tube ? element.size * scale : 0) };
    });
  }

  function drawMarks(place, at) {
    const { width, height } = camera, { mesh, marks: what } = bench, still = !animated;
    const screen = new Map(place(mesh.nodes.map(moved)).map((point, i) => [mesh.nodes[i].id, point]));
    const positions = new Map(mesh.nodes.map((node) => [node.id, moved(node)]));
    shown.faces = hasFaces() ? facesOnScreen(mesh, screen) : [];
    const hidden = hasFaces() ? hiddenNodes(mesh.nodes, screen, shown.faces, 1e-4 * mesh.length) : new Set();
    const inSight = mesh.nodes.filter((node) => !hidden.has(node.id) || isMarked("nodes", node.id));
    shown.nodes = inSight.map((node) => { const [x, y, depth] = screen.get(node.id); return { id: node.id, x, y, depth }; });
    shown.axes = axesOnScreen(place, at.scale);
    const taken = [], shafts = [], box = ([x, y], half) => taken.push([x - half, y - half, 2 * half, 2 * half]);
    const faded = field && bench.validation?.on;

    pen.globalAlpha = faded ? FADED : 1;
    for (const support of what.supports) {
      const [x, y] = screen.get(support.node), around = shown.axes.map((axis, i) => (
        mesh.elements[i].nodes.includes(support.node) ? axis.half : 0)), foot = y + Math.max(10, Math.max(0, ...around) + 3);
      drawSupport(pen, [x, foot], colours["--secondary"], colours["--raised"]);
      taken.push([x - 11, foot - 1, 20, 16]);
    }
    for (const { node, kind, vector } of what.loads) {
      if (!Math.hypot(...vector)) continue;
      const point = screen.get(node);
      if (kind === "force") {
        const [tip] = place([forceTip(positions.get(node), vector, mesh.length)]);
        drawForce(pen, point, tip, colours["--amber"]);
        shafts.push([point[0], point[1], tip[0], tip[1]]);
        box(tip, 9);
      } else {
        const arc = place(momentArc(positions.get(node), vector, mesh.length));
        drawMoment(pen, arc, colours["--moment"]);
        for (let i = 4; i < arc.length; i += 4) shafts.push([...arc[i - 4].slice(0, 2), ...arc[i].slice(0, 2)]);
        box(arc[arc.length - 1], 8);
      }
    }
    pen.globalAlpha = 1;
    inSight.sort((a, b) => screen.get(a.id)[2] - screen.get(b.id)[2]).forEach((node) => {
      drawNode(pen, screen.get(node.id), { intermediate: node.intermediate, chosen: isChosen("nodes", node.id),
                                           hovered: isMarked("nodes", node.id), small: compact }, colours);
      box(screen.get(node.id), 7);
    });
    if (theory.length) drawTheory(pen, theory.map(place), colours["--theory-ink"], !hasFaces());

    const small = compact || width < 480, length = small ? 30 : 44, corner = length + 20;
    taken.push([width - 2 * corner, height - 2 * corner, 2 * corner, 2 * corner]);
    shown.heads = drawTriad(pen, at.axes, { origin: [width - corner, height - corner], length }, colours, face);
    taken.push(drawRuler(pen, at.scale, { left: small ? 14 : 20, bottom: height - (small ? 12 : 20), most: small ? 84 : 150 },
                         colours, face, view.language.replace("_", "-")));
    const own = stage.getBoundingClientRect();
    for (const widget of (container.parentElement ?? container).querySelectorAll("[data-over-scene]")) {     // the page's, over the scene
      const over = widget.getBoundingClientRect();
      if (over.width) taken.push([over.left - own.left, over.top - own.top, over.width, over.height]);
    }

    const wanted = wantedLabels(place, screen, still);
    for (const label of wanted) if (label.kind === "extreme") box(label.anchor, 5);
    const segments = shown.axes.flatMap(({ points }) => points.slice(1).map((point, i) => [points[i][0], points[i][1], point[0], point[1]]));
    shown.labels = labels.place(wanted, { bounds: [4, 4, width - 8, height - 8], taken, lines: [...segments, ...shafts],
                                          texts: compact ? COMPACT_TEXTS : Infinity, most: compact ? 90 : Infinity });
    for (const { label, box: at2 } of shown.labels) {
      if (label.kind === "tag") continue;
      const light = label.kind === "extreme" ? colours["--text"] : label.colour;
      drawLeader(pen, label.anchor, leaderEnd(label.anchor, at2), light, label.kind === "extreme");
    }
    shown.taken = taken;
  }

  /** The labels this picture asks for, the ones that matter most first. */
  function wantedLabels(place, screen, still) {
    const wanted = [], one = stepped ?? hovered ?? singleMark();
    if (one && still && !reading) {                // the reading says the name itself
      const isNode = one.node !== undefined, id = one.node ?? one.element;
      const axis = !isNode && shown.axes.find((other) => other.id === id), element = !isNode && hasFaces() && elementOf(id);
      const anchor = isNode ? screen.get(id) : element ? middleOf(element, (node) => screen.get(node)) : axis && middle(axis.points);
      if (anchor) {
        wanted.push({ key: "tag", kind: "tag", text: label2(isNode ? "N" : "E", id), anchor: anchor.slice(0, 2), colour: colours["--accent"],
                      prefer: (_w, h) => [anchor[0] + 12, anchor[1] - h - 10] });
      }
    }
    if (field && still) {
      field.extremes.forEach((extreme, i) => {
        const anchor = place([extreme.position])[0].slice(0, 2);
        wanted.push({ key: `extreme ${i}`, kind: "extreme", text: `${extreme.label} ${extreme.text}`, anchor, colour: extreme.colour,
                      ink: inkOn(extreme.colour, [colours["--on-accent"], colours["--text"]]),
                      prefer: (_w, h) => [anchor[0], anchor[1] > 90 ? anchor[1] - h - 28 : anchor[1] + 28] });
      });
    }
    const loads = new Set(bench.lists.find((list) => list.card === "loads").rows.map((row) => row.object));
    const badges = bench.marks.badges.map((badge) => ({ badge, load: loads.has(badge.object) }));
    for (const { badge, load } of badges.sort((a, b) => b.load - a.load)) {
      const points = badge.nodes.map((node) => screen.get(node)).filter(Boolean);
      if (!points.length) continue;
      const anchor = [points.reduce((sum, p) => sum + p[0], 0) / points.length, Math.min(...points.map((p) => p[1]))];
      wanted.push({ key: `badge ${badge.object}`, kind: "badge", letter: badge.letter, text: badge.text, colour: badge.colour, anchor,
                    prefer: (w, h, disc) => (disc ? [anchor[0] - w / 2 - (load ? 0 : 22), anchor[1] - h - 18]
                      : load ? [anchor[0] - w / 2, anchor[1] - 78] : [anchor[0] - w - 34, anchor[1] - 54]) });
    }
    return wanted;
  }

  const singleMark = () => (marked.current?.id !== undefined ? { [marked.current.kind.slice(0, -1)]: marked.current.id }
    : marked.nodes.size === 1 && !marked.elements.size ? { node: [...marked.nodes][0] }
      : marked.elements.size === 1 && !marked.nodes.size ? { element: [...marked.elements][0] } : null);
  const elementOf = (id) => bench.mesh.elements.find((element) => element.id === id);
  const middle = (points) => {
    const half = (points.length - 1) / 2, a = points[Math.floor(half)], b = points[Math.ceil(half)];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };

  // ---------------------------------------------------------------- what is under a point
  /** {node} | {element}, and the position there. In a card, only what it picks. */
  function under(point, pointer) {
    if (!shown || !bench) return null;
    const reach = REACH[pointer], only = bench.card?.picks ?? null;
    if (hasFaces()) {                             // the node, near enough for a mesh this fine, else the face in front
      const wide = clamp(0.28 * apart * frameOf(camera).scale, 5, NEAR[pointer]);
      const node = only === "elements" ? null : nearestNode(point, shown.nodes, only === "nodes" ? Math.max(wide, NEAR[pointer]) : wide);
      if (node) return { node: node.id };
      const front = only === "nodes" ? null : faceUnder(point, shown.faces);
      return front && { element: front.element, at: unproject(point, front.depth, frameOf(camera)) };
    }
    const node = only === "elements" ? null : nearestNode(point, shown.nodes, reach.node);
    const axis = only === "nodes" ? null : nearestAxis(point, shown.axes, reach.element);
    // The middle of a short element is its own, even with a node within a finger's reach
    if (node && !(axis && axis.distance < 4 && axis.share > 0.3 && axis.share < 0.7 && node.distance > 8)) return { node: node.id };
    return axis ? { element: axis.id } : null;
  }

  /** The point of a tube that wears a field: {element, value, at}; a finger's is the nearest within its reach. */
  function facet(point, pointer) {
    if (!runs || !shown || animated) return null;
    const at = frameOf(camera), reach = REACH[pointer].element, near = shown.axes
      .filter((axis) => nearestAxis(point, [axis], reach)).map((axis) => axis.id);
    if (!near.length) return null;
    const place = (i) => {
      const by = triple(tube.translation, i);
      return project([triple(tube.position, i).map((v, k) => v + factor() * by[k])], at)[0];
    };
    for (let ring = 0; ring <= (pointer === "touch" ? reach : 0); ring += 5) {
      for (let k = 0; k < (ring ? 8 : 1); k++) {
        const angle = (k * Math.PI) / 4, tried = [point[0] + ring * Math.cos(angle), point[1] + ring * Math.sin(angle)];
        const hit = facetAt(tried, tube, runs, near, place);
        if (hit) return { element: hit.element, value: hit.value, at: unproject(tried, hit.depth, at) };
      }
    }
    return null;
  }

  function positionOf(what) {
    if (what.node !== undefined) return moved(bench.mesh.nodes.find((node) => node.id === what.node));
    if (what.at) return what.at;
    if (hasFaces()) {
      const at = new Map(bench.mesh.nodes.map((node) => [node.id, node]));
      return middleOf(elementOf(what.element), (id) => moved(at.get(id)));
    }
    const i = bench.mesh.elements.findIndex((element) => element.id === what.element);
    const s = Math.floor((lines.start[i] + lines.start[i + 1] - 1) / 2), t = Math.ceil((lines.start[i] + lines.start[i + 1] - 1) / 2);
    const by = [s, t].map((k) => triple(lines.position, k).map((v, a) => v + factor() * lines.translation[3 * k + a]));
    return by[0].map((v, a) => (v + by[1][a]) / 2);
  }

  /** Says what is read at a point, once for each thing: {node} | {element, value} | null. */
  // What a value read belongs to: the result on show, with or without the theory, in its language.
  function shownResult() {
    return field && JSON.stringify([view.language, field.quantity, field.component, field.scale, field.layer, field.through, field.averaging, bench.validation?.on]);
  }

  function read(what, at) {
    const answer = what && (what.node !== undefined ? { node: what.node } : { element: what.element, value: what.value ?? null });
    if (what) readingAt = at ?? positionOf(what);
    asked = answer;
    askAgain();
  }

  /** Asks for the value, when the question is another: through a shell's thickness, the face the camera sees is part of it. */
  function askAgain() {
    const seen = asked && field?.through ? camera.axes[2].map((v) => Math.round(100 * v)) : null;
    const now = JSON.stringify(asked && [asked, seen]);
    if (now === said) return;
    said = now;
    onRead(asked);
  }

  function readPointer(point, pointer) {
    if (animated) return null;
    const hit = field && facet(point, pointer), what = hit ?? under(point, pointer);
    read(what, what?.at);
    return what && (what.node !== undefined ? { node: what.node } : { element: what.element });
  }

  function mark(what) {                           // the thing under the pointer, in the accent
    if (JSON.stringify(what) === JSON.stringify(hovered)) return;
    hovered = what;
    if (bench && !field) strokes();
    invalidate();
  }

  // ---------------------------------------------------------------- the hand
  const touch = () => { flight = null; touched = true; invalidate(); };
  const listening = new AbortController(), { signal } = listening;
  listen(stage, signal, {
    turnFrom(point) {
      if (!bench) return;
      touch();
      const what = point && under(point, "mouse");
      const ends = [0, 1, 2].map((i) => bench.mesh.nodes.map((node) => node.position[i]));
      const middle3 = ends.map((values) => (Math.min(...values) + Math.max(...values)) / 2);
      pivot = what ? positionOf(what) : middle3;  // it turns about what is under the pointer, else about the bench's middle
      const [[x, y]] = project([pivot], camera);
      camera = { ...camera, center: pivot, pan: [x - camera.width / 2, y - camera.height / 2] };
    },
    turn(from, to) {
      if (!bench) return;
      touch();
      const axes = orbit(camera.axes, from, to, camera.width, camera.height);
      if (axes) camera = { ...camera, axes };
      mark(null);
    },
    move([dx, dy]) {
      if (!bench) return;
      touch();
      camera = { ...camera, pan: [camera.pan[0] + dx, camera.pan[1] + dy] };
    },
    zoom(by, anchor) {
      if (!bench) return;
      touch();
      const { width, height } = camera, [zoom, pan] = zoomAbout(camera.zoom, camera.pan, by, anchor ?? [width / 2, height / 2], width, height);
      camera = { ...camera, zoom, pan };
    },
    fit() { setCamera("Fit"); },
    tap(point, pointer) {
      if (!bench || !shown) return;
      const head = shown.heads.find((one) => Math.hypot(one.point[0] - point[0], one.point[1] - point[1]) < (pointer === "touch" ? 20 : 13));
      if (head) { setCamera(head.view); return; }
      finger = pointer === "touch";
      stepped = null;
      balloonAloud = false;
      const what = under(point, pointer);
      onPick(what && (what.node !== undefined ? { node: what.node } : { element: what.element }));
      said = "";
      const now = readPointer(point, pointer);
      mark(finger ? null : now);
      if (finger) stepped = now;                  // a finger has no hover: what it touched keeps its name
      invalidate();
    },
    hover(point) {
      finger = false;
      hover = point;
      hoverFrame ||= requestAnimationFrame(() => {
        hoverFrame = 0;
        if (disposed || !bench || !hover || !shown) return;
        const what = readPointer(hover, "mouse");
        stage.classList.toggle("over", Boolean(what));
        if (what) { stepped = null; balloonAloud = false; }
        mark(what);
      });
    },
    leave() { hover = null; mark(null); if (!stepped) read(null); },
    step(by) {                                    // the next node or element, by its number
      if (!bench) return;
      const only = bench.card?.picks, all = [
        ...(only === "elements" ? [] : bench.mesh.nodes.map((node) => ({ node: node.id }))),
        ...(only === "nodes" ? [] : bench.mesh.elements.map((element) => ({ element: element.id })))];
      const now = all.findIndex((one) => JSON.stringify(one) === JSON.stringify(stepped));
      stepped = all[now < 0 ? (by > 0 ? 0 : all.length - 1) : (now + by + all.length) % all.length];
      hovered = null;
      finger = false;
      balloonAloud = true;
      if (!field) strokes();
      const id = stepped.node ?? stepped.element;
      spoken.textContent = label2(stepped.node !== undefined ? "N" : "E", id);
      read(stepped);
      invalidate();
    },
    pick(clear = false) {
      if (clear) { stepped = null; if (bench && !field) strokes(); read(null); onPick(null); invalidate(); return; }
      if (stepped) onPick(stepped);
    },
  });
  let balloonAloud = false;                       // the reading was asked with the keyboard: a reader of the screen says it
  const spoken = document.createElement("p");     // the name of what the keyboard reached
  spoken.className = "scene-help";
  spoken.setAttribute("aria-live", "polite");
  stage.append(spoken);

  // ---------------------------------------------------------------- the size, the tab, the context
  function measure() {
    const width = stage.clientWidth, height = stage.clientHeight, ratio = clamp(window.devicePixelRatio || 1, ...RATIO);
    if (!width || !height) return;
    const size = [Math.round(width * ratio), Math.round(height * ratio)];
    const other = width !== camera.width || height !== camera.height;
    if (!other && canvas.width === size[0] && canvas.height === size[1]) return;
    renderer.resize(...size);
    [marks.width, marks.height] = size;
    camera = { ...camera, width, height };
    if (other && bench && !touched) {
      const axes = flight ? flight.to.axes : camera.axes;
      flight = null;
      camera = fitted(axes);
    }
    if (!disposed && !lost) { cancelAnimationFrame(frame); frame = 0; draw(performance.now()); }     // now: a canvas of a new size is empty
  }
  const sizes = new ResizeObserver(measure);
  sizes.observe(stage);
  let ratioQuery = null;
  const watchRatio = () => {                      // another screen, or the page's zoom
    ratioQuery?.removeEventListener("change", watchRatio);
    ratioQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    ratioQuery.addEventListener("change", watchRatio);
    measure();
  };
  document.addEventListener("visibilitychange", () => { animationStart = null; if (flight) flight.start = null; invalidate(); }, { signal });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();                       // else it never comes back
    lost = true;
    cancelAnimationFrame(frame);
    frame = 0;
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    renderer.start();
    shapes();
    invalidate();
  }, { signal });
  document.fonts?.ready.then(() => { if (!disposed) { labels.measureAgain(); invalidate(); } });
  watchRatio();

  // ---------------------------------------------------------------- what the page calls
  return {
    update(next, brought = null) {
      const wasShown = shownResult();
      view = next;
      const words = typeof texts === "function" ? texts() : texts;
      stage.setAttribute("aria-label", words.scene ?? "");
      help.textContent = words.scene_help ?? "";
      const before = bench;
      bench = next?.bench ?? null;
      field = bench?.field ?? null;
      if (brought) arrays = brought;
      if (!field) arrays = {};                    // the arrays of a field go with it
      const now = bench ? `${bench.bench} ${bench.phase}` : "";
      if (now !== key) { hovered = stepped = shown = null; marked = { nodes: new Set(), elements: new Set() }; }
      if (!field) { animated = false; share = 1; }
      if (!before || !bench || before.stage !== bench.stage) this.setReading(null);
      else if (shownResult() !== wasShown) {      // another result: the value read was of the one before
        this.setReading(null);
        if (stepped) read(stepped);
      }
      readArrays();
      shapes();
      if (bench && now !== key) {
        key = "";
        touched = false;
        fly(fitted(viewAxes(...VIEWS.Isometric)));
      }
      key = now;
      if (bench) camera = { ...camera, length: bench.mesh.length };
      invalidate();
    },
    setReading(next) {
      reading = next;
      balloon.fill(next, balloonAloud);
      if (!next) { said = "null"; asked = null; }
      invalidate();
    },
    setCamera,
    setAnimation(on) {
      const next = Boolean(on && field && field.factor > 0);
      if (next === animated) return;
      animated = next;
      animationStart = null;
      share = 1;
      if (animated) this.setReading(null);
      invalidate();
    },
    setCompact(on) {
      if (compact === Boolean(on)) return;
      compact = Boolean(on);
      stage.classList.toggle("compact", compact);
      if (bench && !touched) { flight = null; camera = fitted(camera.axes); }
      invalidate();
    },
    /** `current`: {kind: "nodes" | "elements", id}, the one that shows its name. */
    highlight({ nodes = [], elements = [], current = null } = {}) {
      marked = { nodes: new Set(nodes), elements: new Set(elements), current };
      if (bench && !field) strokes();
      invalidate();
    },
    camera: () => ({ ...camera, axes: camera.axes.map((axis) => [...axis]), center: [...camera.center], pan: [...camera.pan] }),
    /** For the tests and the page's own placing: what the last picture put on the screen, in CSS pixels. */
    placed: () => ({ nodes: shown?.nodes ?? [], taken: shown?.taken ?? [],
                     labels: (shown?.labels ?? []).map(({ label, box, disc }) => ({ kind: label.kind, text: label.text, box, disc })) }),
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(hoverFrame);
      listening.abort();
      sizes.disconnect();
      ratioQuery?.removeEventListener("change", watchRatio);
      renderer.dispose();
      stage.remove();
    },
  };
}
