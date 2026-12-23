// The Post-processing: the results and how they are drawn at the left; over the scene what is on show, its legend and how to
// read a value. The validation is validation.js. The words come with the field (web/bridge_field.py).
import { button, choices, dropdown, toggle } from "./controls.js";
import { el, icon } from "./dom.js";
import { t } from "./texts.js";
import { validationPanel } from "./validation.js";

export function fieldPanel(field, app) {
  const { words } = field, ask = (fields) => app.ask("field", fields);
  const list = [
    el("section", { class: "option" }, el("h2", { class: "caption", text: words.results }),
      choices({ kind: "options results", name: "quantity", label: words.results, items: field.quantities.map((one) => ({ ...one, note: one.unit })), value: field.quantity, onChoose: (quantity) => ask({ quantity }) })),
  ];
  // The strain energy has one component: nothing to choose
  if (!field.energy) {
    const through = { value: "through", label: words.through };
    list.push(el("section", { class: "option" }, el("h2", { class: "caption", text: words.details }),
      dropdown({ name: "component", label: words.component, items: field.components, value: field.component, tip: words.component_tip, onChoose: (component) => ask({ component }) }),
      // A shell's stress: the layer it is read at (the whole thickness while it is drawn) and how its values are made
      field.layers.length ? dropdown({ name: "layer", label: words.layer, items: field.through ? [through] : field.layers, value: field.through ? "through" : field.layer,
        disabled: field.through || field.compared, onChoose: (layer) => ask({ layer }) }) : null,
      field.averagings.length ? dropdown({ name: "averaging", label: words.values, items: field.averagings, value: field.averaging, disabled: field.compared, tip: words.values_tip,
        onChoose: (averaging) => ask({ averaging }) }) : null));
  }
  const display = [el("section", { class: "option display" }, el("h2", { class: "caption", text: words.display }),
    app.family === "solid" || app.mode !== "phone" ? null : toggle({ name: "thick", label: t(app.family === "shell" ? "thick_shell" : "thick"), on: field.thick,
                                             onChange: app.setThick }),
    toggle({ name: "outline", label: words.outline, on: field.outline_on, disabled: !field.moves || app.validating, onChange: (outline) => ask({ outline }) }),
    dropdown({ name: "scale", label: words.scale, items: field.scales, value: field.scale, disabled: !field.moves, tip: words.scale_tip, onChoose: (scale) => ask({ scale }) }),
    button({ name: "animate", label: app.animating ? words.stop : words.animate, look: "plain wide", picture: app.animating ? "stop" : "play",
             pressed: app.animating, disabled: !field.factor, onPress: app.animate })), field.energy ? energyPanel(field.energy) : null];
  if (app.mode !== "phone") return [...list, ...display];
  return [
    el("button", { type: "button", class: "field-button", "aria-expanded": String(app.fieldOpen), data: { key: "field-button" }, on: { click: app.toggleField } },
      el("span", {}, el("strong", { text: field.title }), " ", el("small", { text: field.unit })), icon("down")),
    app.fieldOpen ? el("div", { class: "field-list" }, ...list) : null, bar(field), ...display,
  ];
}

// The energy balance: each energy with how it is computed.
const energyPanel = ({ title, rows }) => el("section", { class: "option energy" }, el("h2", { class: "caption", text: title }),
  el("dl", { class: "block" }, ...rows.map((row) => el("div", { title: row.tip }, el("dt", { text: row.name }), el("dd", { class: "energy-formula", text: row.formula }), el("dd", { text: row.value })))));

// What is on show, in words, at the scene's upper left.
export const captionPanel = (field) => [el("p", { class: "caption", text: field.words.results }), ...[field.deformation, field.note].filter(Boolean).map((text) => el("p", { text }))];

// The legend of a phone: the bands side by side, every third edge written.
function bar({ legend, title, unit }) {
  const last = legend.labels.length - 1;
  return el("figure", { class: "legend-bar", role: "img", "aria-label": spoken(legend, title, unit) },
    el("div", { class: "legend-colours" }, ...legend.colours.map((colour) => el("i", { vars: { background: colour } }))),
    el("div", { class: "legend-edges" }, ...legend.labels.filter((_text, index) => index % 3 === 0 || index === last).map((text) => el("span", { text }))));
}

const spoken = (legend, title, unit) => t("legend_says", { title, unit, low: legend.labels[0], high: legend.labels.at(-1) });

// The legend of the desktop, over the scene: the largest value on top.
export function legendPanel(field) {
  const { legend, title, unit, unit_line } = field;
  const edges = [...legend.labels].reverse();
  return el("figure", { role: "img", "aria-label": spoken(legend, title, unit) },
    el("figcaption", {}, el("strong", { text: title }), unit_line ? el("span", { text: unit_line }) : null),
    el("div", { class: "legend-column" },
      el("div", { class: "legend-colours" }, ...[...legend.colours].reverse().map((colour) => el("i", { vars: { background: colour } }))),
      el("div", { class: "legend-edges" }, ...edges.map((text) => el("span", { text })))));
}

// The right column: the validation while it is on. A phone has no room for the words over its scene: they are here.
export function resultPanel(bench, app) {
  const { field, validation } = bench, shown = validation?.column ? validationPanel(validation.column, app) : [];
  if (app.mode !== "phone") return shown;
  return [...shown, el("section", { class: "block extremes" }, el("h2", { text: field.title }),
    el("ul", { class: "extreme-list" }, ...field.extremes.map((one) => el("li", {},
      el("i", { class: "swatch", "aria-hidden": "true", vars: { background: one.colour } }), el("span", { text: one.label }), el("strong", { text: one.text })))),
    ...[field.note, field.deformation].filter(Boolean).map((text) => el("p", { class: "aside", text })))];
}
