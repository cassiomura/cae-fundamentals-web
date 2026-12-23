// The mesh quality of the Pre-processing: the box at the scene's lower right, a row a metric, and the panel of a (?), how a
// metric is computed. Every number, sentence and figure comes from web/bridge_quality.py; the scene wears the colours.
import { el, svg } from "./dom.js";

const TALL = 54;                                         // px: the bars of the distribution

// quality: the view's `quality.shown`; app: {help, live, choose(metric), toggleHelp(metric), select(element), inside}
export function qualityBox(quality, app) {
  const rows = quality.rows.map((row) => {
    const on = row.metric === quality.metric;
    return el("li", { class: "quality-row", data: { on: String(on), applies: String(row.applies) } },
      el("button", { type: "button", class: "quality-choice", role: "radio", "aria-checked": String(on), "aria-label": row.said, disabled: !row.applies, tabindex: on ? "0" : "-1",
                     data: { key: `metric:${row.metric}` }, on: { click: () => { if (!on) app.choose(row.metric); } } }),
      el("span", { "aria-hidden": "true", text: row.name }),
      el("button", { type: "button", class: "help-mark", "aria-label": row.help, title: row.help, "aria-expanded": String(app.help === row.metric), data: { key: `quality-help:${row.metric}` },
                     on: { click: () => app.toggleHelp(row.metric) } }, el("span", { "aria-hidden": "true", text: "?" })),
      ...row.values.map((text, index) => el("output", { "aria-hidden": "true", data: { worst: String(index === row.worst) }, text })));
  });
  const step = (event) => {                              // the arrows go to the next metric that applies
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key], usable = quality.rows.filter((row) => row.applies);
    if (!by || !event.target.matches(".quality-choice")) return;
    event.preventDefault();
    const at = usable.findIndex((row) => row.metric === quality.metric), next = usable[(at + by + usable.length) % usable.length].metric;
    event.currentTarget.querySelector(`[data-key="metric:${next}"]`).focus();
    if (next !== quality.metric) app.choose(next);
  };
  return [el("h2", { text: quality.title }),
    el("div", { class: "quality-table" }, el("div", { class: "quality-heads", "aria-hidden": "true" }, ...quality.headers.map((text) => el("span", { text }))),
      el("ul", { role: "radiogroup", "aria-label": quality.title, on: { keydown: step } }, ...rows)),
    app.inside && app.help ? el("div", { class: "quality-inside" }, ...qualityHelp(quality.helps[app.help])) : null,
    el("p", { class: "quality-tip", text: quality.tip }),
    ...(quality.uniform ? [el("p", { class: "quality-uniform", text: quality.uniform })]
      : [histogram(quality), el("button", { type: "button", class: "link", "aria-label": quality.worst.said, text: quality.worst.text, data: { key: "worst" }, on: { click: () => app.select(quality.worst.element) } })])];
}

// How many elements fall in each band of the scale, in the colours of the legend.
function histogram({ counts, counted, legend }) {
  const most = Math.max(...counts, 1);
  return el("div", { class: "histogram", role: "img", "aria-label": `${counted}: ${counts.join(", ")}` },
    el("div", { class: "histogram-bars" }, ...counts.map((count, band) => el("span", {}, count ? el("small", { text: String(count) }) : null,
      count ? el("i", { vars: { background: legend.colours[band], height: `${Math.max(3, (count / most) * (TALL - 14))}px` } }) : null))),
    el("div", { class: "histogram-scale" }, el("span", { text: legend.labels[0] }), el("span", { text: counted }), el("span", { text: legend.labels.at(-1) })));
}

// What a (?) says; on a beam only what the metric measures and why it applies or not.
export function qualityHelp(help) {
  return [el("h3", { text: help.title }), el("p", { class: "quality-lead", text: help.lead }), help.reason ? el("p", { text: help.reason }) : null,
    help.figure ? figure(help.figure) : null, help.formula ? el("pre", { text: help.formula }) : null, help.symbols ? el("p", { text: help.symbols }) : null,
    help.scale ? el("div", { class: "quality-scale" }, el("div", { "aria-hidden": "true" }, ...help.scale.colours.map((colour) => el("i", { vars: { background: colour } }))),
      el("span", { text: help.scale.ideal }), el("span", { text: help.scale.worst })) : null].filter(Boolean);
}

// The figure of a metric (cae_lab/mesh_quality_reading.py FIGURES), on its grid of 230 x 96.
function figure(shapes) {
  const path = (points, closed) => `M${points.map((point) => point.join(" ")).join("L")}${closed ? "Z" : ""}`;
  const turn = (x, y, r, angle) => [x + r * Math.cos((angle * Math.PI) / 180), y - r * Math.sin((angle * Math.PI) / 180)];
  return svg("svg", { class: "quality-figure", viewBox: "0 0 230 96", "aria-hidden": "true" }, ...shapes.map(({ kind, at, colour, width, look, text }) => {
    const solid = look.includes("solid"), line = { stroke: width ? colour : "none", "stroke-width": width, fill: solid ? colour : "none",
      "stroke-dasharray": look.includes("dashed") ? `${4 * width} ${2 * width}` : look.includes("dotted") ? `${width} ${2 * width}` : null };
    if (kind === "text") return svg("text", { x: at[0], y: at[1] + 4, fill: colour, text });
    if (kind === "circle") return svg("circle", { cx: at[0], cy: at[1], r: at[2], ...line });
    if (kind === "arc") {
      const [x, y, r, from, to] = at;
      return svg("path", { d: `M${turn(x, y, r, from).join(" ")}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 0 ${turn(x, y, r, to).join(" ")}`, ...line });
    }
    if (kind === "element") return svg("path", { class: "quality-element", d: path(at, true), stroke: colour, "stroke-width": width });
    return svg("path", { d: path(at, solid || look.includes("closed")), ...line, "fill-opacity": solid ? 0.55 : null });
  }));
}

// The panel of a (?) beside its row, 8 px left of the box; above the box where the scene is too narrow for it.
export function placeHelp(panel, box, metric, lane = 180) {
  if (panel.hidden || !panel.firstChild) return;
  const area = panel.parentElement.getBoundingClientRect(), place = box.getBoundingClientRect(), width = panel.offsetWidth, height = panel.offsetHeight;
  const mark = box.querySelector(`[data-key="quality-help:${metric}"]`).getBoundingClientRect(), left = place.left - area.left - 8 - width, clear = left >= lane;
  const top = clear ? mark.top + mark.height / 2 - area.top - height / 2 : place.top - area.top - 8 - height;
  panel.style.left = `${clear ? left : Math.max(8, place.right - area.left - width)}px`;
  panel.style.top = `${Math.max(16, Math.min(top, area.height - height - 16))}px`;
}
