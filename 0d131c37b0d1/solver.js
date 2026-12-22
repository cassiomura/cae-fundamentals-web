// The Solver: the choices on the left; the system received, the steps as they ran and the residual on the right.
import { choices, stepper } from "./controls.js";
import { el, icon } from "./dom.js";
import { shortNumber } from "./numbers.js";
import { t } from "./texts.js";

const ORDER = ["method", "linear_solver", "tolerance_exponent", "penalty_exponent", "storage"];
const STEPPED = new Set(["penalty_exponent", "tolerance_exponent"]);

export const duration = (seconds) => (seconds < 1 ? t("milliseconds", { value: shortNumber(1000 * seconds) }) : t("seconds", { value: shortNumber(seconds) }));

export function optionsPanel(solver, app) {
  // An option with nothing to choose now (the penalty of another method) is not shown
  const names = Object.keys(solver.options).filter((name) => solver.options[name]?.choices?.some((one) => one.enabled))
    .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return names.map((name) => {
    const option = solver.options[name];
    const shared = { name, label: option.label, items: option.choices, value: option.value, onChoose: (value) => app.ask("options", { [name]: value }) };
    return el("section", { class: "option" }, el("h2", { class: STEPPED.has(name) ? "caption soft" : "caption", text: option.label }),
      STEPPED.has(name) ? stepper(shared) : choices({ ...shared, kind: name === "storage" ? "segments" : "options", disabled: app.busy }));
  });
}

export function stepsList(steps) {
  return el("ol", { class: "steps" }, ...steps.map((step) => el("li", { data: { done: String(step.seconds !== null) } },
    step.seconds === null ? el("span", { class: "spinner", "aria-hidden": "true" }) : icon("check", "good"),
    el("span", { text: step.text }), el("span", { class: "time", text: step.seconds === null ? "" : duration(step.seconds) }))));
}

export function facts(rows) {
  return el("dl", { class: "facts" }, ...rows.map((row) => el("div", {}, el("dt", { text: row.label }), el("dd", { text: row.value }))));
}

export function solverPanel(bench) {
  const { solver, prepare } = bench;
  const solved = solver.solved;
  return [
    solved ? el("section", { class: "block solution" },
      el("h2", { class: "good-title" }, icon("check"), el("span", { text: t("solved") })), stepsList(solver.steps),
      solver.residual ? el("p", { class: "residual" }, el("strong", { text: t("residual") }), el("span", { text: solver.residual })) : null) : null,
    el("section", { class: "block received" }, el("h2", { text: t("system") }), facts(solver.facts),
      prepare.steps.length ? el("details", {}, el("summary", { data: { key: "prepare-steps" }, text: t("how_it_was_made") }), stepsList(prepare.steps)) : null),
  ];
}
