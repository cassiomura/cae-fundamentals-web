// The card of the open object: where it acts (tap in the scene, or step through the nodes) and what it is worth.
import { button, iconButton, numberField } from "./controls.js";
import { el } from "./dom.js";
import { t } from "./texts.js";

const AXIS = { x: "var(--axis-x)", y: "var(--axis-y)", z: "var(--axis-z)" };
const axisColour = (key) => AXIS[String(key).slice(-1).toLowerCase()] ?? "var(--scene-edge)";
export const nodeName = (kind, id) => (kind === "nodes" ? "N" : "E") + String(id).padStart(2, "0");

// The value of a field with one of its entries changed, as object.change takes it.
export function changedField(field, key, value) {
  if (field.field === "section") return { section: { [key]: value } };
  return { [field.field]: field.entries.map((entry) => (entry.key === key ? value : entry.value)) };
}

// card: the view's, with what was just picked; at: the piece the arrows are on;
// app: {mode, live, change(fields), pick(id), step(by), close(), remove()}
export function cardPanel(card, row, mesh, at, app) {
  if (app.mode === "desktop") return deskCard(card, row, app);
  const beside = app.mode === "phone" && !card.rest && card.picked.length > 0 && card.picked.length <= 3;     // a line less on a phone
  return el("div", { class: "object-card" },
    el("div", { class: "card-head" },
      el("span", { class: "badge", "aria-hidden": "true", vars: { "--mark": row?.colour ?? "var(--steel-selected)" }, text: row?.badge ?? "" }),
      el("h2", { text: card.title }), beside ? chips(card) : null, iconButton({ name: "card-close", label: t("close"), picture: "close", look: "square bare", onPress: app.close })),
    card.rest ? el("p", { class: "aside", text: row?.subtitle ?? "" }) : picks(card, mesh, at, app, beside),
    ...card.fields.map((field) => fieldGroup(field, app)),
    row?.deletable ? button({ name: "card-delete", label: t("delete", { name: row.name }), look: "quiet danger", picture: "close", disabled: !app.live, onPress: app.remove }) : null);
}

// A mouse picks in the scene and has the ✕ of the row: only where the object acts and what it is worth. The window's.
function deskCard(card, row, app) {
  const { where, pending, lines, after } = card.texts;
  return el("div", { class: "object-card" },
    el("div", { class: "card-head" }, el("span", { class: "badge", "aria-hidden": "true", vars: { "--mark": row?.colour ?? "var(--steel-selected)" }, text: row?.badge ?? "" }),
      el("h2", { text: card.title }), iconButton({ name: "card-close", label: t("close"), picture: "close", look: "square bare", onPress: app.close }),
      el("p", { class: "card-where", data: { missing: String(pending) }, text: where })),
    lines.length ? el("div", { class: card.kind === "fixed" ? "card-lines fixed" : "card-lines" }, ...lines.map((text) => el("p", { text }))) : null,
    ...card.fields.map((field) => fieldGroup(field, app)),
    after.length ? el("div", { class: "card-after" }, ...after.map((text) => el("p", { text }))) : null,
    button({ name: "card-done", label: t("finish"), look: "main card-done", disabled: !app.live || !card.complete, onPress: app.close }));
}

const CHIPS = 12;                                        // names written; of a clamped edge of a shell, the first ones and how many more
function chips(card) {
  const names = [...card.picked].sort((a, b) => a - b).map((id) => nodeName(card.picks, id)), more = names.length - CHIPS;
  const shown = more > 1 ? [...names.slice(0, CHIPS), `+${more}`] : names;
  return shown.map((text) => el("span", { class: "chip", text }));
}

function picks(card, mesh, at, app, beside) {
  const nodes = card.picks === "nodes";
  const all = nodes ? mesh.nodes : mesh.elements;
  const current = all[at] ?? all[0];
  const name = nodeName(card.picks, current.id);
  const inside = card.picked.includes(current.id);
  return el("div", { class: "picks" },
    beside ? null : el("p", { class: "picked", data: { missing: String(card.picked.length === 0) } },
      card.picked.length === 0 ? t(nodes ? "pick_nodes" : "pick_elements") : chips(card)),
    el("div", { class: "pick-row", role: "group", "aria-label": t(nodes ? "nodes" : "elements") },
      iconButton({ name: "pick-previous", label: t("previous"), picture: "previous", disabled: !app.live, onPress: () => app.step(-1) }),
      el("output", { text: name }),
      iconButton({ name: "pick-next", label: t("next"), picture: "next", disabled: !app.live, onPress: () => app.step(1) }),
      button({ name: "pick-toggle", label: inside ? t("take_out") : t("put_in"), look: inside ? "accent" : "plain", disabled: !app.live, onPress: () => app.pick(current.id) })));
}

function fieldGroup(field, app) {
  const numbers = field.field === "total" || field.field === "section";
  return el("div", { class: "field", role: "group", "aria-label": field.label || field.entries.map((entry) => entry.label).join(", ") }, field.label ? el("h3", { text: field.label }) : null,
    numbers ? field.entries.map((entry) => numberField({
      name: `${field.field}:${entry.key}`, label: entry.label, colour: field.field === "total" ? axisColour(entry.key) : "var(--scene-edge)", unit: field.unit,
      value: entry.value, disabled: !app.live || !entry.enabled, signed: app.mode !== "desktop", tip: entry.enabled ? null : t("not_in_phase"), onCommit: (value) => app.change(changedField(field, entry.key, value)),
    })) : el("div", { class: "dofs" }, ...field.entries.map((entry) => el("button", {
      type: "button", class: "dof", role: "switch", "aria-checked": String(entry.value), disabled: !app.live || !entry.enabled,
      vars: { "--mark": axisColour(entry.key) }, data: { key: `${field.field}:${entry.key}` },
      on: { click: () => app.change(changedField(field, entry.key, !entry.value)) },
    }, el("span", { text: entry.label })))));
}
