// The Solver: its numbered options at the left, the three cards of what is solved at the right (the received system, the
// constraints, the solution), the steps as they ran over the scene and the word of a solved bench. Every text and every
// cell of a picture comes from web/bridge_solver.py.
import { button, choices } from "./controls.js";
import { el, icon, svg } from "./dom.js";
import { line } from "./math.js";
import { t } from "./texts.js";

const CARDS = { received: 1, constraints: 2, solution: 3 };       // a card and its group of options: the same step
const STEPS = { storage: 1, method: 2, penalty_exponent: 2, linear_solver: 3, tolerance_exponent: 3 };
const SLIDERS = { method: "penalty_exponent", linear_solver: "tolerance_exponent" };
const FLASH = 700;                                               // ms: the card of an option just changed
let focused = 2, flashing = null, helped = false;

// ---------------------------------------------------------------- the options
export function optionsPanel(solver, app) {
  const { options, types } = solver;
  const change = (fields) => {
    focused = STEPS[Object.keys(fields)[0]];
    flash(focused);
    app.ask("options", fields);
  };
  const kind = types.find((one) => one.on);
  const group = (name, items, beside = null) => {
    const option = options[name], slider = options[SLIDERS[name]], step = STEPS[name];
    return el("section", { class: "solver-group", data: { step }, on: linked(step) },
      el("header", {}, el("i", { class: "solver-number", "aria-hidden": "true", text: String(option.number) }), el("h2", { class: "caption", text: option.label }), beside),
      choices({ kind: "options", name, label: option.label, items, value: option.value, disabled: app.busy, onChoose: (value) => change({ [name]: value }) }),
      slider.choices[0].enabled ? decades(SLIDERS[name], slider, app.busy, (value) => change({ [SLIDERS[name]]: value })) : null,
      option.hint ? el("p", { class: "option-hint", text: option.hint }) : null);
  };
  return [
    el("h2", { class: "caption solver-title", text: solver.title }),
    group("method", options.method.choices),
    group("linear_solver", options.linear_solver.choices.filter((one) => kind.solvers.includes(one.value)),
      choices({ kind: "pair", name: "solver-type", label: options.linear_solver.label, items: types.map((one) => ({ value: one.linear_solver, label: one.label, tip: one.tip })),
                value: kind.linear_solver, disabled: app.busy, onChoose: (linear_solver) => change({ linear_solver }) })),
  ];
}

// A factor 10^n, one decade a step: what it is now on top, what each end trades below.
function decades(name, option, disabled, onChoose) {
  const written = (value) => option.choices.find((one) => one.value === Number(value)).label;
  const now = el("output", { for: `slider-${name}`, text: written(option.value) });
  return el("div", { class: "decades" },
    el("div", {}, el("label", { for: `slider-${name}`, text: option.label }), now),
    el("input", { type: "range", id: `slider-${name}`, min: option.choices[0].value, max: option.choices.at(-1).value, step: 1, value: option.value, disabled, "aria-valuetext": written(option.value), data: { key: name },
      on: { input: (event) => { now.textContent = written(event.target.value); event.target.setAttribute("aria-valuetext", now.textContent); },
            change: (event) => { if (Number(event.target.value) !== option.value) onChoose(Number(event.target.value)); } } }),
    el("div", { class: "decades-ends" }, ...option.ends.map((text) => el("small", { text }))));
}

// ---------------------------------------------------------------- the cards
export function solverPanel(solver, app) {
  const { received, constraints, solution } = solver.cards;
  const words = (text, look = "", tag = "p") => (text ? el(tag, { class: `solver-note ${look}`, text }) : null);
  const math = (text, look = "") => line(text, { class: `solver-math ${look}`, data: { sideways: "" } });
  const code = (one) => el("button", { type: "button", class: "solver-code", data: { key: `solver-code:${one.source}` }, on: { click: (event) => app.showCode(one, event.currentTarget) } },
    el("span", {}, ...one.link.split(/(?<=_)/).flatMap((piece) => [piece, el("wbr")])));                // a long name breaks at its _
  const storage = solver.options.storage;
  return [
    card("received", received, app,
      el("div", { class: "solver-figure" }, picture(received.picture),
        el("div", {}, math(received.equation, "start"), words(received.counts), words(storage.label, "small"),
          choices({ kind: "pair", name: "storage", label: storage.label, items: storage.choices, value: storage.value, disabled: app.busy,
                    onChoose: (value) => { focused = 1; flash(1); app.ask("options", { storage: value }); } }),
          words(received.bands, "bands"))),
      math(received.assembly, "start small")),
    card("constraints", constraints, app,
      math(constraints.operation),
      el("div", { class: "solver-figure" }, picture(constraints.picture),
        el("div", {}, el("h3", { class: "caption", text: constraints.kicker }), words(constraints.size), words(constraints.legend, constraints.mode))),
      math(constraints.system), words(constraints.caption, "when-room"), math(constraints.reactions), words(constraints.unknowns, "when-room"), words(constraints.shell),
      constraints.motion ? el("p", { class: "solver-row" }, el("span", { text: constraints.motion.name }), el("strong", { class: "penalty", text: constraints.motion.value })) : null,
      code(constraints.code)),
    card("solution", solution, app,
      ...solution.formulas.map((text) => math(text, solution.plot || solution.formulas.length > 2 ? "small" : "")), words(solution.note),
      solution.plot ? convergence(solution.plot) : null, code(solution.code), residual(solution.residual, app)),
  ];
}

function card(name, one, app, ...content) {
  const step = CARDS[name];
  return el("section", { class: "block step-card", data: { step, card: name, lit: String(flashing === step) }, on: linked(step) },
    el("h2", {}, el("button", { type: "button", class: "step-head", "aria-expanded": "true", data: { key: `card:${name}` }, on: { click: () => { focused = step; app.arrange(); } } },
      one.number ? el("i", { text: String(one.number) }) : null, el("span", { text: one.title }), el("small", { text: one.time ?? one.state }))),
    el("div", { class: "step-body" }, ...content), el("p", { class: "solver-note step-summary", text: one.summary }));
}

// The non-zeros of a matrix, one colour a cell, and where one displacement component ends and the next begins.
function picture({ side, size, cells, colours, parts }) {
  const canvas = el("canvas", { width: size, height: size }), draw = canvas.getContext("2d");
  colours.forEach((colour, digit) => {
    draw.fillStyle = colour;
    for (let at = cells.indexOf(String(digit)); at >= 0; at = cells.indexOf(String(digit), at + 1)) draw.fillRect(at % size, Math.floor(at / size), 1, 1);
  });
  const lines = parts.flatMap((share) => [`M${share * side} 0V${side}`, `M0 ${share * side}H${side}`]).join("");
  return el("div", { class: "solver-picture", "aria-hidden": "true", vars: { "--side": `${side}px` } }, canvas,
    lines ? svg("svg", { viewBox: `0 0 ${side} ${side}` }, svg("path", { d: lines })) : null);
}

// The residual of each iteration on a logarithmic axis, and the tolerance it stops at.
function convergence(plot) {
  const at = (share) => ({ "--at": String(share) });
  return el("figure", { class: "convergence", role: "img", "aria-label": plot.said },
    svg("svg", { viewBox: "0 0 1 1", preserveAspectRatio: "none", "aria-hidden": "true" },
      svg("path", { class: "tolerance", d: `M0 ${plot.tolerance.at}H1` }), svg("path", { class: "residuals", d: `M${plot.points.map((point) => point.join(" ")).join("L")}` })),
    el("span", { class: "low", vars: at(0), text: plot.top }), el("span", { class: "low tolerance", vars: at(plot.tolerance.at), text: plot.tolerance.text }), el("span", { class: "end", vars: at(plot.end.at), text: plot.end.text }));
}

function residual({ name, value, help }, app) {
  const said = el("p", { class: "solver-note", id: "residual-help", hidden: !helped, text: help });
  const mark = el("button", { type: "button", class: "help-mark", "aria-label": name, title: help, "aria-expanded": String(helped), "aria-controls": said.id, data: { key: "residual-help" },
    on: { click: () => { helped = !helped; said.hidden = !helped; mark.setAttribute("aria-expanded", String(helped)); app.arrange(); } } }, el("span", { "aria-hidden": "true", text: "?" }));
  return el("div", { class: "solver-residual" }, el("p", { class: "solver-row" }, el("span", { text: name }), mark, el("strong", { data: { solved: String(value !== "—") }, text: value })), said);
}

// ---------------------------------------------------------------- a card and its options answer each other
const lit = (step, on) => { for (const one of document.querySelectorAll(`[data-step="${step}"]`)) one.dataset.lit = String(on || flashing === step); };
const linked = (step) => ({ pointerenter: () => lit(step, true), pointerleave: () => lit(step, false) });

function flash(step) {
  flashing = step;
  lit(step, true);
  setTimeout(() => { if (flashing === step) { flashing = null; lit(step, false); } }, FLASH);
}

// All the cards whole when they fit in the column; else the one in use, without its picture when even it does not fit.
export function arrangeSolver(left, right, folds) {
  const cards = [...right.querySelectorAll(".step-card")];
  if (!cards.length) return;
  const show = (compact, tight) => {
    for (const one of cards) {
      const open = !compact || Number(one.dataset.step) === focused;
      Object.assign(one.dataset, { open: String(open), tight: String(open && tight) });
      one.querySelector(".step-head").setAttribute("aria-expanded", String(open));
    }
    left.dataset.compact = String(compact);
  };
  const fits = () => right.scrollHeight <= right.clientHeight;
  show(false, false);
  if (!folds || fits()) return;
  show(true, false);
  if (!fits()) show(true, true);
}

// ---------------------------------------------------------------- over the scene
export function stripPanel(strip, name) {
  if (!strip) return [];
  return el("section", { class: "strip", "aria-label": name },
    el("header", {}, el("h2", { class: "caption", text: strip.heading }), strip.time ? el("strong", { text: strip.time }) : null),
    strip.steps.length ? el("ol", {}, ...strip.steps.map((step) => el("li", { data: { done: String(step.done) } }, el("span", { text: step.text }), el("small", { text: step.time })))) : null,
    ...strip.lines.map((text) => el("p", { data: { warning: String(strip.warning) }, text })));
}

export function toastPanel(toast, app) {
  if (!toast) return [];
  return el("section", { class: "toast" }, icon("check", "good"), el("div", {}, el("strong", { text: toast.title }), el("small", { text: toast.time })),
    button({ name: "toast-results", label: t("see_results"), look: "main", onPress: () => app.ask("stage", { stage: 2 }) }));
}
