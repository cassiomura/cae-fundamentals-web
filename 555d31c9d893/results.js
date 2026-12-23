// The Post-processing: what is on show, its legend, the largest and the smallest values, the theory beside it.
import { button, choices, toggle } from "./controls.js";
import { el, icon } from "./dom.js";
import { facts } from "./solver.js";
import { maybe, t } from "./texts.js";

export function fieldPanel(field, app) {
  const ask = (fields) => app.ask("field", fields);
  const name = field.quantities.find((one) => one.value === field.quantity)?.label ?? field.title;
  const quantities = field.quantities.map((one) => ({ ...one, symbol: maybe(`symbol_${String(one.value).replace(/\W/g, "_").toLowerCase()}`),
                                                      note: one.value === field.quantity ? field.unit : null }));
  const list = [
    el("section", { class: "option" }, el("h2", { class: "caption", text: t("results") }),
      choices({ kind: "options results", name: "quantity", label: t("results"), items: quantities, value: field.quantity, onChoose: (quantity) => ask({ quantity }) })),
    field.components.length > 1 ? el("section", { class: "option" }, el("h2", { class: "caption", text: t("component_of", { quantity: name }) }),
      choices({ kind: "chips", name: "component", label: t("component"), items: field.components, value: field.component, onChoose: (component) => ask({ component }) })) : null,
  ];
  // A shell's stress: the layer it is read at (the whole thickness while it is drawn) and how its values are made
  if (field.layers.length) {
    const through = { value: "through", label: t("whole_thickness") };
    list.push(el("section", { class: "option" }, el("h2", { class: "caption", text: t("layer") }),
      choices({ kind: "chips", name: "layer", label: t("layer"), items: field.through ? [through] : field.layers, value: field.through ? "through" : field.layer,
                disabled: field.through || field.compared, onChoose: (layer) => ask({ layer }) })));
  }
  if (field.averagings.length) {
    list.push(el("section", { class: "option" }, el("h2", { class: "caption", text: t("values") }),
      choices({ kind: "chips", name: "averaging", label: t("values"), items: field.averagings, value: field.averaging, disabled: field.compared,
                onChoose: (averaging) => ask({ averaging }) })));
  }
  const display = el("section", { class: "option display" }, el("h2", { class: "caption", text: t("display") }),
    app.family === "solid" ? null : toggle({ name: "thick", label: t(app.family === "shell" ? "thick_shell" : "thick"), on: field.thick,
                                             onChange: (thick) => ask({ thick }) }),
    toggle({ name: "outline", label: t("outline"), on: field.outline, onChange: (outline) => ask({ outline }) }),
    el("h3", { class: "caption soft", text: t("scale") }),
    choices({ kind: "chips", name: "scale", label: t("scale"), items: field.scales, value: field.scale, onChoose: (scale) => ask({ scale }) }),
    button({ name: "animate", label: app.animating ? t("stop_animation") : t("animate"), look: "plain wide", picture: app.animating ? "stop" : "play",
             pressed: app.animating, disabled: !field.factor, onPress: app.animate }));
  if (app.mode !== "phone") return [...list, display];
  return [
    el("button", { type: "button", class: "field-button", "aria-expanded": String(app.fieldOpen), data: { key: "field-button" }, on: { click: app.toggleField } },
      el("span", {}, el("strong", { text: field.title }), " ", el("small", { text: field.unit })), icon("down")),
    app.fieldOpen ? el("div", { class: "field-list" }, ...list) : null, bar(field), display,
  ];
}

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
  const { legend, title, unit } = field;
  const edges = [...legend.labels].reverse();
  return el("figure", { role: "img", "aria-label": spoken(legend, title, unit) },
    el("figcaption", {}, el("strong", { text: title }), el("span", { text: t("unit", { unit }) })),
    el("div", { class: "legend-column" },
      el("div", { class: "legend-colours" }, ...[...legend.colours].reverse().map((colour) => el("i", { vars: { background: colour } }))),
      el("div", { class: "legend-edges" }, ...edges.map((text) => el("span", { text })))));
}

export function resultPanel(bench) {
  const { field, validation } = bench;
  const shown = [];
  if (validation?.on) shown.push(...validationBlocks(validation));
  shown.push(el("section", { class: "block extremes" }, el("h2", { text: field.title }),
    el("ul", { class: "extreme-list" }, ...field.extremes.map((one) => el("li", {},
      el("i", { class: "swatch", "aria-hidden": "true", vars: { background: one.colour } }), el("span", { text: one.label }), el("strong", { text: one.text })))),
    field.note ? el("p", { class: "aside", text: field.note }) : null, field.deformation ? el("p", { class: "aside", text: field.deformation }) : null));
  if (field.energy) {
    shown.push(el("section", { class: "block" }, el("h2", { text: t("energy") }), facts([
      { label: t("energy_strain"), value: field.energy.strain }, { label: t("energy_work"), value: field.energy.work },
      { label: t("energy_difference"), value: field.energy.difference }])));
  }
  return shown;
}

let detailed = false;                                    // "Details" stays open while the result on show changes

function validationBlocks(validation) {
  const rows = validation.quantities;
  return [
    el("section", { class: "block verdict", data: { agrees: String(validation.agrees) } },
      el("h2", { class: validation.agrees ? "good-title" : "known-title" }, icon(validation.agrees ? "check" : "info"), el("span", { text: validation.verdict })),
      ...rows.map((row) => el("dl", { class: "facts compared" }, el("div", { class: "compared-name" }, el("dt", { text: row.label }), el("dd", {})),
        el("div", { class: "cae" }, el("dt", { text: t("cae") }), el("dd", { text: `${row.cae} ${row.unit}` })),
        el("div", { class: "analytical" }, el("dt", { text: t("analytical") }), el("dd", { text: `${row.theory} ${row.unit}` })))),
      el("details", { open: detailed, on: { toggle: (event) => { if (event.target.isConnected) detailed = event.target.open; } } }, el("summary", { data: { key: "validation-details" }, text: t("details") }),
        ...validation.details.flatMap((one) => [el("h3", { text: one.title }), el("p", { text: one.text })]),
        ...validation.facts.flatMap((one) => [el("h3", { text: one.title }), el("ul", { class: "lines" }, ...one.lines.map((text) => el("li", { text })))]))),
  ];
}
