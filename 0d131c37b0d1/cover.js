// The cover: the beam's card, with its order and its phases, and what comes later.
import { button, choices } from "./controls.js";
import { el, icon, svg } from "./dom.js";
import { t } from "./texts.js";

// The element of a bench: a line, its nodes (the intermediate one in amber) and the axis of its first node.
function elementPicture(bench) {
  const node = (x, y, colour) => svg("circle", { cx: x, cy: y, r: 5, fill: colour, stroke: "var(--card)", "stroke-width": 1.5 });
  return svg("svg", { class: "element-picture", viewBox: "0 0 210 110", "aria-hidden": "true" },
    svg("path", { d: "M16 88 194 30", stroke: "var(--steel-line)", "stroke-width": 9, "stroke-linecap": "round" }),
    svg("path", { d: "M16 88 54 75.6M46 72.5 55 75.3 48.6 82", stroke: "var(--axis-x)", "stroke-width": 2.6, fill: "none", "stroke-linecap": "round" }),
    node(16, 88, "var(--scene-node)"), bench === "Beam3" ? node(105, 59, "var(--amber)") : null, node(194, 30, "var(--scene-node)"));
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

function later(name, dimension, role) {
  return el("li", { class: "later" }, el("h3", {}, el("span", { text: name }), dimension ? el("small", { text: dimension }) : null),
    el("p", { text: role }), el("span", { class: "soon", text: t("soon") }));
}

// cover: the view's; chosen: {bench, phase}; app: {choose(chosen), open(), status}
export function coverPage(cover, chosen, app) {
  const benches = cover.benches;
  const bench = benches.find((one) => one.bench === chosen.bench) ?? benches[0];
  const phase = bench.phases.find((one) => one.phase === chosen.phase) ?? bench.phases[0];
  const done = bench.phases.filter((one) => one.done).length;
  return [
    el("div", { class: "cover-words" },
      el("p", { class: "cover-kicker", text: t("kicker") }), el("h1", { text: t("name") }), el("p", { class: "cover-lead", text: t("lead") }),
      app.status),
    el("div", { class: "cover-list" },
      el("section", { class: "beam-card", "aria-labelledby": "beam-title" },
        el("figure", {}, elementPicture(bench.bench), el("figcaption", { text: bench.bench })),
        el("div", { class: "beam-words" },
          el("h2", { id: "beam-title" }, el("span", { text: t("beam") }), el("small", { text: t("beam_dimension") })),
          el("p", { text: t("beam_role") }),
          el("p", { class: "caption", text: t("order") }),
          choices({ kind: "segments", name: "order", label: t("order"), value: bench.bench,
                    items: benches.map((one) => ({ value: one.bench, label: one.title, note: one.nodes_label })),
                    onChoose: (value) => app.choose({ bench: value, phase: phase.phase }) }),
          el("p", { class: "caption", text: t("phases_done", { done, total: bench.phases.length }) }),
          track(bench.phases, phase.phase, (value) => app.choose({ bench: bench.bench, phase: value }))),
        button({ name: "open-bench", label: t("open_phase", { phase: phase.title }), look: "main open-bench", picture: "go",
                 onPress: () => app.open({ bench: bench.bench, phase: phase.phase }) })),
      el("ul", { class: "laters" }, later(t("shell"), t("shell_dimension"), t("shell_role")), later(t("solid"), t("solid_dimension"), t("solid_role")),
        later(t("theory"), null, t("theory_role")))),
  ];
}
