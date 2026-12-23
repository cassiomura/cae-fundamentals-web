// The validation's column: the solution of the bench beside the analytical one, in one page. The verdict, a row for each
// quantity with its largest relative error, the two values where the chosen one differs most, the hypotheses of the
// theory. A (?) opens one panel: the note of the case, or the formulas of a quantity. Every text comes from
// web/bridge_validation.py.
import { el, icon } from "./dom.js";
import { line, written } from "./math.js";

export const NOTE = "note";                              // the (?) of the verdict; that of a row is its quantity

export function validationPanel(column, app) {
  const { heads, theory, largest } = column;
  const inside = app.mode !== "desktop";                 // with no room beside the column, a panel opens under its (?)
  const help = (key, label) => el("button", { type: "button", class: "help-mark", "aria-label": label, title: label, "aria-expanded": String(app.help === key), data: { key: `help:${key}` },
    on: { click: () => app.toggleHelp(key) } }, el("span", { "aria-hidden": "true", text: "?" }));
  const panel = (key) => (inside && app.help === key ? el("div", { class: "note-inside" }, ...notePanel(column, key)) : null);
  return [el("section", { class: "validation verdict", data: { agrees: String(column.agrees) } },
    el("div", { class: "verdict-line" }, el("h2", {}, column.agrees ? icon("check") : null, el("span", { text: column.verdict })), help(NOTE, heads.note)),
    panel(NOTE),
    column.stiffness ? el("p", { class: "stiffness", text: column.stiffness }) : null,
    el("hr"),
    el("div", { class: "error-head caption" }, ...heads.errors.map((text) => el("span", { text }))),
    el("ul", { class: "errors" }, ...column.rows.map((row) => el("li", {},
      el("div", { class: "error-row", data: { on: String(row.on) } },
        el("button", { type: "button", class: "error-choice", "aria-pressed": String(row.on), "aria-label": `${row.label} · ${row.error} %`, data: { key: `compared:${row.quantity}` }, on: { click: () => app.ask("field", row.shows) } }),
        el("i", { class: "symbol", "aria-hidden": "true", text: row.symbol }), el("span", { "aria-hidden": "true", text: row.label }), row.help ? help(row.quantity, row.help) : null,
        el("output", { "aria-hidden": "true", class: row.agrees ? "good" : "missing", text: row.error })),
      panel(row.quantity)))),
    column.zeros ? el("p", { class: "aside", text: column.zeros }) : null,
    el("hr"),
    ...(largest ? [el("h3", { class: "caption", text: heads.largest }), pair(largest),
      el("button", { type: "button", class: "link", text: largest.link, data: { key: "largest" }, on: { click: () => app.visit(largest) } }), el("hr")] : []),
    el("h3", { class: "caption", text: heads.theory }), el("strong", { text: theory.name }),
    el("ul", { class: "lines" }, ...theory.hypotheses.map((text) => el("li", { text }))))];
}

// The two values as bars on one scale: the difference between them is that of their lengths.
function pair({ bars, zero }) {
  return el("dl", { class: "pair-bars" }, ...bars.map(({ name, text, span: [from, to] }, index) => el("div", { class: index ? "analytical" : "cae" },
    el("dt", { text: name }),
    el("i", { class: "pair-track", "aria-hidden": "true" }, el("i", { vars: { left: `${100 * from}%`, width: `${100 * (to - from)}%` } }), zero === null ? null : el("b", { vars: { left: `${100 * zero}%` } })),
    el("dd", { text }))));
}

// What a (?) opens.
export function notePanel(column, key) {
  if (key === NOTE) return column.note.map((text, index) => (index ? el("p", { class: index === 1 ? "note-lead" : null, text }) : el("h3", { text })));
  const topic = column.topics[key];
  if (!topic) return [];
  return [el("h3", { text: topic.title }),
    ...topic.formulas.map((source) => el("p", { class: "note-formula", data: { sideways: "" } }, ...written(source))),
    topic.symbols.length ? el("hr") : null,
    el("dl", { class: "note-symbols" }, ...topic.symbols.map((one) => el("div", { data: { coordinate: String(one.coordinate) } }, el("dt", {}, line(`$${one.symbol}$`)), el("dd", { text: one.text }), el("dd", { text: one.value })))),
    topic.note ? el("p", { class: "aside", text: topic.note }) : null].filter(Boolean);
}

// The panel beside the column, level with its (?), inside the scene; a formula wider than it is written smaller.
export function placeNote(slot, column, key) {
  if (!slot.firstChild || slot.hidden) return;
  for (const formula of slot.querySelectorAll(".note-formula")) {
    formula.style.fontSize = "";
    const wide = formula.scrollWidth, room = formula.clientWidth;
    if (wide > room) formula.style.fontSize = `${Math.floor(0.97 * 10 * parseFloat(getComputedStyle(formula).fontSize) * room / wide) / 10}px`;
  }
  const area = slot.parentElement.getBoundingClientRect(), mark = column.querySelector(`[data-key="${CSS.escape(`help:${key}`)}"]`)?.getBoundingClientRect();
  const centre = mark ? mark.top + mark.height / 2 - area.top : area.height / 2, room = area.height - 32;
  slot.style.maxHeight = `${room}px`;
  slot.style.top = `${Math.max(16, Math.min(Math.max(16, centre - 20), area.height - slot.offsetHeight - 16))}px`;
}
