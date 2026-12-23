// The controls of the page: drawn here, used by every panel. Each one says its role and its state.
import { el, icon, isBuilding } from "./dom.js";
import { changeSign, parseNumber } from "./numbers.js";
import { t } from "./texts.js";

// One choice among a few: the arrow keys move and choose, as in any group of radio buttons.
// kind: "segments" (side by side on a track), "chips" (they wrap) or "options" (one a line).
export function choices({ kind, name, label, items, value, onChoose, disabled = false }) {
  const enabled = (item) => !disabled && item.enabled !== false;
  const inTab = items.find((item) => item.value === value && enabled(item)) ?? items.find(enabled);
  const buttons = items.map((item) => el("button", {
    type: "button", role: "radio", class: "choice", "aria-checked": String(item.value === value),
    disabled: !enabled(item), tabindex: item === inTab ? "0" : "-1", data: { key: `${name}:${item.value}` },
    on: { click: () => { if (item.value !== value) onChoose(item.value); } },
  }, item.symbol ? el("i", { class: "symbol", "aria-hidden": "true", text: item.symbol }) : null,
     el("span", { text: item.label }), item.note ? el("small", { text: item.note }) : null));
  return el("div", { class: kind, role: "radiogroup", "aria-label": label, on: { keydown: (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const usable = buttons.filter((button) => !button.disabled);
    const at = usable.indexOf(document.activeElement);
    const next = usable[(at + step + usable.length) % usable.length];
    next?.focus();
    next?.click();
  } } }, ...buttons);
}

export function toggle({ name, label, on, onChange, disabled = false }) {
  return el("button", {
    type: "button", role: "switch", class: "switch", "aria-checked": String(on), disabled, data: { key: name },
    on: { click: () => onChange(!on) },
  }, el("span", { text: label }), el("span", { class: "switch-track", "aria-hidden": "true" }));
}

// A value of an ordered list, one step at a time.
export function stepper({ name, label, items, value, onChoose }) {
  const at = items.findIndex((item) => item.value === value);
  const move = (step, sign, words) => {
    const target = items[at + step];
    return el("button", {
      type: "button", class: "square", "aria-label": `${label}: ${words}`, disabled: !target || target.enabled === false,
      data: { key: `${name}:${sign}` }, on: { click: () => onChoose(target.value) },
    }, icon(sign));
  };
  return el("div", { class: "stepper", role: "group", "aria-label": label },
    move(-1, "minus", t("lower")), el("output", { text: items[at]?.label ?? "" }), move(1, "plus", t("higher")));
}

// A number: comma or point, a button for the sign (a phone's decimal keyboard has none), its unit beside it.
export function numberField({ name, label, colour, unit, value, disabled, onCommit }) {
  const warning = el("span", { class: "field-warning", id: `warning-${name}`, hidden: true });
  const input = el("input", {
    type: "text", inputmode: "decimal", autocomplete: "off", spellcheck: "false", class: "number", id: `field-${name}`,
    value: String(value), disabled, "aria-describedby": warning.id, data: { key: name },
  });
  const say = (wrong) => {
    input.setAttribute("aria-invalid", String(wrong));
    warning.hidden = !wrong;
    warning.textContent = wrong ? t("not_a_number") : "";
  };
  const commit = () => {
    if (isBuilding() || !input.isConnected) return;
    if (input.value.trim() === "-") input.value = String(value);
    const number = parseNumber(input.value);
    say(number === null);
    if (number === null) return;
    delete input.dataset.dirty;
    if (number !== value) onCommit(number);
  };
  input.addEventListener("input", () => { input.dataset.dirty = "true"; if (parseNumber(input.value) !== null) say(false); });
  // The browser says no "change" of a text put back by a redraw (dom.js): Enter and leaving the field ask for it too.
  const finish = () => { if (input.dataset.dirty === "true") commit(); };
  input.addEventListener("change", finish);
  input.addEventListener("blur", finish);
  input.addEventListener("keydown", (event) => { if (event.key === "Enter") finish(); });
  input.addEventListener("focus", () => { if (input.dataset.dirty !== "true") input.select(); });
  const sign = el("button", {
    type: "button", class: "square sign", disabled, "aria-label": t("change_sign", { field: label }), data: { key: `${name}:sign` },
    on: { click: () => {
      input.value = changeSign(input.value);
      if (input.value === "-") { input.dataset.dirty = "true"; input.focus(); input.setSelectionRange(1, 1); } else commit();
    } },
  }, icon("sign"));
  return el("div", { class: "number-row", vars: colour ? { "--mark": colour } : {} },
    el("label", { for: input.id, text: label }), sign, input, el("span", { class: "unit", text: unit }), warning);
}

export function button({ name, label, look = "quiet", picture = null, disabled = false, onPress, pressed, description }) {
  return el("button", {
    type: "button", class: look, disabled, data: { key: name }, on: { click: onPress },
    "aria-pressed": pressed === undefined ? null : String(pressed), "aria-describedby": description,
  }, picture ? icon(picture) : null, el("span", { text: label }));
}

export function iconButton({ name, label, picture, disabled = false, onPress, look = "square", ...rest }) {
  return el("button", {
    type: "button", class: look, "aria-label": label, title: label, disabled, data: { key: name }, on: { click: onPress }, ...rest,
  }, icon(picture));
}
