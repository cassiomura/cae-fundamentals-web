// The cover: the three families, the chosen one open with its shape, its order and its phases, and what comes later.
import { button, choices } from "./controls.js";
import { el, icon, svg } from "./dom.js";
import { t } from "./texts.js";

const FAMILIES = ["beam", "shell", "solid"];

// The element of a bench as it is in space: where its corners are in the picture, its edges (the third number: behind),
// its faces from the back to the front. The intermediate nodes of a quadratic one are at the middle of its edges, in amber.
const SHAPES = {
  line: { corners: [[16, 88], [194, 30]], edges: [[0, 1]], faces: [] },
  triangle: { corners: [[28, 92], [188, 76], [92, 16]], edges: [[0, 1], [1, 2], [2, 0]], faces: [[0, 1, 2]] },
  quadrilateral: { corners: [[18, 78], [120, 100], [192, 40], [92, 18]], edges: [[0, 1], [1, 2], [2, 3], [3, 0]], faces: [[0, 1, 2, 3]] },
  tetrahedron: { corners: [[34, 82], [122, 102], [182, 60], [104, 10]], edges: [[0, 1], [1, 2], [2, 0, true], [0, 3], [1, 3], [2, 3]], faces: [[1, 2, 3], [0, 1, 3]] },
  hexahedron: { corners: [[46, 76], [118, 100], [172, 80], [100, 58], [46, 32], [118, 54], [172, 32], [100, 10]],
                edges: [[0, 1], [1, 2], [2, 3, true], [3, 0, true], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7, true]],
                faces: [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5]] },
};

function elementPicture(geometry, quadratic) {
  const { corners, edges, faces } = SHAPES[geometry], line = geometry === "line";
  const path = (points, more) => svg("path", { d: `M${points.map((point) => point.join(" ")).join("L")}`, fill: "none", ...more });
  const node = ([x, y], colour) => svg("circle", { cx: x, cy: y, r: 5, fill: colour, stroke: "var(--card)", "stroke-width": 1.5 });
  const half = ([a, b]) => corners[a].map((v, i) => (v + corners[b][i]) / 2);
  return svg("svg", { class: "element-picture", viewBox: "0 0 210 110", "aria-hidden": "true" },
    ...faces.map((face, i) => path([...face, face[0]].map((corner) => corners[corner]), { fill: i % 2 ? "var(--steel)" : "var(--steel-selected)", "fill-opacity": 0.75 })),
    ...edges.map(([a, b, behind]) => path([corners[a], corners[b]], { stroke: line ? "var(--steel-line)" : "var(--scene-edge)", "stroke-linecap": "round",
                                                                    "stroke-width": line ? 9 : 2, "stroke-dasharray": behind ? "4 5" : null })),
    line ? path([[16, 88], [54, 75.6]], { stroke: "var(--axis-x)", "stroke-width": 2.6, "stroke-linecap": "round" }) : null,
    line ? path([[46, 72.5], [55, 75.3], [48.6, 82]], { stroke: "var(--axis-x)", "stroke-width": 2.6, "stroke-linecap": "round" }) : null,
    ...(quadratic ? edges.map((edge) => node(half(edge), "var(--amber)")) : []), ...corners.map((corner) => node(corner, "var(--scene-node)")));
}

function track(phases, chosen, onChoose) {
  return el("div", { class: "track", role: "radiogroup", "aria-label": t("phases"), on: { keydown: (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = phases.findIndex((phase) => phase.phase === chosen);
    onChoose(phases[(at + step + phases.length) % phases.length].phase);
  } } }, ...phases.map((phase) => el("button", {
    type: "button", role: "radio", class: "stop", "aria-checked": String(phase.phase === chosen), tabindex: phase.phase === chosen ? "0" : "-1",
    "aria-label": phase.done ? t("phase_done", { title: phase.title }) : phase.title,
    data: { key: phase.phase === chosen ? "stop:chosen" : `stop:${phase.phase}`, done: String(phase.done) },
    on: { click: () => onChoose(phase.phase) },
  }, el("span", { class: "stop-disc" }, phase.done ? icon("check") : phase.number), el("span", { class: "stop-name", text: phase.title }))));
}

const heading = (level, id, family) => el(level, { id }, el("span", { text: t(family) }), el("small", { text: t(`${family}_dimension`) }));

// A family that is not the chosen one: a line that opens its card.
const closed = (family, choose) => el("button", { type: "button", class: "later family", "aria-label": t("open_family", { family: t(family) }), data: { key: `family:${family}` },
  on: { click: choose } }, el("strong", {}, el("span", { text: t(family) }), el("small", { text: t(`${family}_dimension`) })), el("span", { class: "later-role", text: t(`${family}_role`) }), icon("down"));

// cover: the view's; chosen: {bench, phase}; app: {choose(chosen), open(), status}
export function coverPage(cover, chosen, app) {
  const benches = cover.benches;
  const bench = benches.find((one) => one.bench === chosen.bench) ?? benches[0];
  const phase = bench.phases.find((one) => one.phase === chosen.phase) ?? bench.phases[0];
  const done = bench.phases.filter((one) => one.done).length;
  const family = benches.filter((one) => one.family === bench.family), quadratic = family.filter((one) => one.geometry === bench.geometry)[1] === bench;
  // The bench nearest to a choice: what was not chosen again stays (the phase where the other bench has it)
  const go = (next) => app.choose({ bench: next.bench, phase: (next.phases.find((one) => one.phase === phase.phase) ?? next.phases[0]).phase });
  const shapes = family.filter((one) => one.title === bench.title), orders = family.filter((one) => one.geometry === bench.geometry);
  const card = el("section", { class: "beam-card", "aria-labelledby": "family-title" },
    el("figure", {}, elementPicture(bench.geometry, quadratic), el("figcaption", { text: bench.bench })),
    el("div", { class: "beam-words" }, heading("h2", "family-title", bench.family), el("p", { text: t(`${bench.family}_role`) }),
      shapes.length > 1 ? el("p", { class: "caption", text: t("shape") }) : null,
      shapes.length > 1 ? choices({ kind: "segments", name: "shape", label: t("shape"), value: bench.geometry,
                                    items: shapes.map((one) => ({ value: one.geometry, label: one.geometry_label })),
                                    onChoose: (value) => go(shapes.find((one) => one.geometry === value)) }) : null,
      el("p", { class: "caption", text: t("order") }),
      choices({ kind: "segments", name: "order", label: t("order"), value: bench.bench,
                items: orders.map((one) => ({ value: one.bench, label: one.title, note: one.nodes_label })),
                onChoose: (value) => go(orders.find((one) => one.bench === value)) }),
      el("p", { class: "caption", text: t("phases_done", { done, total: bench.phases.length }) }),
      track(bench.phases, phase.phase, (value) => app.choose({ bench: bench.bench, phase: value }))),
    button({ name: "open-bench", label: t("open_phase", { phase: phase.title }), look: "main open-bench", picture: "go",
             onPress: () => app.open({ bench: bench.bench, phase: phase.phase }) }));
  return [
    el("div", { class: "cover-words" },
      el("p", { class: "cover-kicker", text: t("kicker") }), el("h1", { text: t("name") }), el("p", { class: "cover-lead", text: t("lead") }),
      app.status),
    el("div", { class: "cover-list" },
      ...FAMILIES.map((name) => (name === bench.family ? card : closed(name, () => go(benches.find((one) => one.family === name))))),
      el("div", { class: "later" }, el("h3", {}, el("span", { text: t("theory") })), el("p", { text: t("theory_role") }), el("span", { class: "soon", text: t("soon") }))),
  ];
}
