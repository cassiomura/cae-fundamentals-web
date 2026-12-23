// The palette over the scene, at its upper left: what a click picks (Element or Node, while the bench is built) and the thick
// view of a beam or a shell, in every stage. Each tool has its key: 1, 2 and T. The window's: cae_lab/gui/lab_layout.py.
import { el, icon } from "./dom.js";
import { t } from "./texts.js";

// app: {target, picks (of an open card, which decides the target; else null), ready, setTarget(name), setThick(on)}
export function palettePanel(bench, app) {
  const selecting = bench.stage === 0, thick = bench.family !== "solid", target = app.picks ?? app.target;
  const tool = (name, key, label, tip, state, press, disabled) => el("button", { type: "button", class: "tool", title: tip, "aria-label": label, disabled, data: { key: name }, ...state, on: { click: press } },
    icon(name.split(":").at(-1)), el("span", { text: label }), el("kbd", { "aria-hidden": "true", text: key }));
  const choice = (name, key) => tool(`target:${name}`, key, t(`select_${name}`), t(`select_${name}_tip`), { role: "radio", "aria-checked": String(target === name) }, () => app.setTarget(name), Boolean(app.picks));
  if (!selecting && !thick) return [];
  return [el("div", { class: "palette" },
    selecting ? el("div", { class: "palette-choice", role: "radiogroup", "aria-label": t("select") }, el("span", { class: "palette-caption", "aria-hidden": "true", text: t("select") }), choice("element", "1"), choice("node", "2")) : null,
    selecting && thick ? el("i", { class: "palette-rule", "aria-hidden": "true" }) : null,
    thick ? tool("thick", "T", t(bench.family === "shell" ? "thick_shell" : "thick"), t("thick_tip"), { "aria-pressed": String(isThick(bench)), class: "tool thick-tool" }, () => app.setThick(!isThick(bench)), !app.ready) : null)];
}

export const isThick = (bench) => (bench.field ? bench.field.thick : bench.thick);
