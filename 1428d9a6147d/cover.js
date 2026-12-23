// The cover: the product and the way into the theory at the left, the three benches on one thread at the right, each with its
// element drawn, its shape, its order and its phases. Every word and drawing comes from web/bridge_cover.py.
import { choices, iconButton } from "./controls.js";
import { el, icon, svg } from "./dom.js";
import { elementPicture } from "./element.js";
import { t } from "./texts.js";

// The phases of a bench as a progression: a choice never opens the bench.
function track(name, label, phases, chosen, onChoose) {
  const stops = phases.map((phase) => el("button", {
    type: "button", role: "radio", class: "stop", "aria-checked": String(phase.phase === chosen), tabindex: phase.phase === chosen ? "0" : "-1",
    "aria-label": phase.done ? t("phase_done", { title: phase.title }) : phase.title, title: phase.tip,
    data: { key: `stop:${name}:${phase.phase}`, done: String(phase.done) }, on: { click: () => { if (phase.phase !== chosen) onChoose(phase.phase); } },
  }, el("span", { class: "stop-disc" }, phase.done ? icon("check") : phase.number), el("span", { class: "stop-name", text: phase.title })));
  return el("div", { class: "track", role: "radiogroup", "aria-label": label, on: { keydown: (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const next = stops[stops.indexOf(document.activeElement) + step];
    next?.focus();
    next?.click();
  } } }, ...stops);
}

// The bench and the phase a card shows: what the reader chose on it, else what Python says it opens on.
export function placeOnCard(cover, family, cards) {
  const chosen = cards[family.family] ?? {};
  const bench = cover.benches.find((one) => one.bench === (chosen.bench ?? family.bench));
  return { bench, phase: bench.phases.find((one) => one.phase === (chosen.phase ?? bench.phase)) ?? bench.phases[0] };
}

function benchCard(cover, family, index, cards, app) {
  const { bench, phase } = placeOnCard(cover, family, cards), name = family.family, current = cover.open && cover.benches.find((one) => one.bench === cover.open.bench).family === name;
  const benches = cover.benches.filter((one) => one.family === name);
  const choose = (next) => app.choose(name, { bench: next.bench, phase: phase.phase });
  const open = () => app.open({ bench: bench.bench, phase: phase.phase });
  const control = (caption, group) => el("div", { class: "card-choice" }, el("p", { class: "caption", text: caption }), group);
  return el("section", { class: "bench-card", "aria-labelledby": `family-${name}`, data: { current: String(Boolean(current)), family: name },
                         on: { click: (event) => { if (!event.target.closest("button, .track, .segments")) open(); } } },
    el("span", { class: "card-node", "aria-hidden": "true", text: String(index + 1).padStart(2, "0") }),
    current ? el("span", { class: "card-badge", text: cover.open_text }) : null,
    el("figure", {}, elementPicture(phase.drawing, 190, 140), el("figcaption", { text: bench.bench })),
    el("div", { class: "card-words" },
      el("h2", { id: `family-${name}` }, el("span", { text: family.title }), el("small", { text: family.dimension })), el("p", { class: "card-role", text: family.role }),
      el("div", { class: "card-choices" },
        family.shapes.length ? control(cover.shape_label, choices({ kind: "segments", name: `shape:${name}`, label: cover.shape_label, value: bench.shape, items: family.shapes,
          onChoose: (shape) => choose(benches.filter((one) => one.shape === shape)[benches.filter((one) => one.shape === bench.shape).indexOf(bench)]) })) : null,
        control(cover.order_label, choices({ kind: "segments", name: `order:${name}`, label: cover.order_label, value: bench.bench,
          items: benches.filter((one) => one.shape === bench.shape).map((one) => ({ value: one.bench, label: one.order })), onChoose: (key) => choose(benches.find((one) => one.bench === key)) }))),
      control(bench.phases_text, track(name, cover.phases_label, bench.phases, phase.phase, (value) => app.choose(name, { bench: bench.bench, phase: value })))),
    iconButton({ name: `open:${name}`, label: `${family.name}, ${phase.title}`, picture: "go", look: "way", onPress: open }));
}

// The energy of a spring under a force, Pi(u) = k u^2 / 2 - F u with k = F = 2: its minimum, in the accent, is where k u = F.
function energyPicture() {
  const width = 116, height = 80, at = (u, energy) => [6 + ((u + 0.18) / 2.36) * (width - 12), 4 + ((0.5 - energy) / 1.7) * (height - 8)];
  const path = (points, more) => svg("path", { d: `M${points.map((point) => at(...point).map((v) => v.toFixed(2)).join(" ")).join("L")}`, fill: "none", ...more });
  const word = (text, [x, y], more) => svg("text", { x, y, "font-size": 10, ...more }, text);
  const low = at(1, -1), axis = at(1, 0);
  return svg("svg", { class: "energy-picture", viewBox: `0 0 ${width} ${height}`, width, height, "aria-hidden": "true" },
    path([[-0.18, 0], [2.18, 0]], { stroke: "var(--pill)", "stroke-width": 1.2 }), path([[0, -1.2], [0, 0.5]], { stroke: "var(--pill)", "stroke-width": 1.2 }),
    path(Array.from({ length: 49 }, (_, i) => -0.18 + (2.36 * i) / 48).map((u) => [u, u * u - 2 * u]), { stroke: "var(--text)", "stroke-width": 1.6 }),
    path([[1, 0], [1, -1]], { stroke: "var(--accent)", "stroke-width": 1.2, "stroke-dasharray": "4 3" }), svg("circle", { cx: low[0], cy: low[1], r: 3.5, fill: "var(--accent)" }),
    word("\u03a0", [at(0.06, 0)[0], 12], { fill: "var(--secondary)" }), word("u", [width - 7, axis[1] + 11], { fill: "var(--secondary)" }),
    word("ku = F", [axis[0], axis[1] - 5], { fill: "var(--accent)", "text-anchor": "middle" }));
}

// cover: the view's; cards: {family: {bench, phase}} of what was chosen here; app: {choose(family, place), open(place), openTheory(), awaited, status}
export function coverPage(cover, cards, app) {
  const { theory } = cover;
  return [
    el("div", { class: "cover-words" },
      cover.open ? el("button", { type: "button", class: "quiet cover-back", data: { key: "back-to-bench" }, text: cover.back, on: { click: () => app.open(cover.open) } }) : null,
      el("p", { class: "cover-kicker", text: cover.kicker }), el("h1", { text: cover.title }), el("p", { class: "cover-lead", text: cover.lead }),
      el("button", { type: "button", class: "theory-card", "aria-label": theory.name, "aria-busy": String(app.awaited), data: { key: "theory" }, on: { click: app.openTheory } }, energyPicture(),
        el("span", { class: "theory-words" }, el("strong", { text: theory.title }), el("span", { text: theory.role })), app.awaited ? el("i", { class: "spinner" }) : icon("next")),
      app.status),
    el("div", { class: "cover-list" }, ...cover.families.map((family, index) => benchCard(cover, family, index, cards, app))),
  ];
}
