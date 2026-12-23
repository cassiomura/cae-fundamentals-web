// The elements of the page. Every text goes in as text, never as HTML.
const SVG = "http://www.w3.org/2000/svg";

// el("button", {class: "x", text: "y", on: {click}, data: {key: "z"}, "aria-label": "w"}, ...children)
// An attribute that is null, undefined or false is left out; true is an attribute with no value.
export function el(tag, options = {}, ...children) {
  return fill(document.createElement(tag), options, children);
}

export function svg(tag, options = {}, ...children) {
  return fill(document.createElementNS(SVG, tag), options, children);
}

function fill(node, options, children) {
  for (const [name, value] of Object.entries(options)) {
    if (value === null || value === undefined || value === false) continue;
    if (name === "text") node.textContent = value;
    else if (name === "class") node.setAttribute("class", value);
    else if (name === "on") for (const [event, act] of Object.entries(value)) node.addEventListener(event, act);
    else if (name === "data") Object.assign(node.dataset, value);
    else if (name === "vars") for (const [key, text] of Object.entries(value)) node.style.setProperty(key, text);
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

// An icon of icons/icons.svg, in the colour of the text around it.
export function icon(name, extra = "") {
  return svg("svg", { class: `icon ${extra}`, "aria-hidden": "true", viewBox: "0 0 24 24" },
    svg("use", { href: `icons/icons.svg#${name}` }));
}

const shown = new WeakMap();
let building = false;
export const isBuilding = () => building;

// Fills a slot of the page, only when what it shows (`key`, any plain value) changed. The keyboard stays where it was
// (by data-key), with what was being typed.
export function show(slot, key, build) {
  const text = JSON.stringify(key);
  if (shown.get(slot) === text) return;
  shown.set(slot, text);
  const active = slot.contains(document.activeElement) ? document.activeElement : null;
  const typed = active?.matches("input") && active.dataset.dirty === "true"
    ? { value: active.value, start: active.selectionStart, end: active.selectionEnd, wrong: active.getAttribute("aria-invalid") === "true" } : null;
  const place = active?.dataset.key;
  building = true;                                       // an element that goes away with the focus is not an edit
  try {
    slot.replaceChildren(...[build()].flat().filter(Boolean));
  } finally {
    building = false;
  }
  if (!place) return;
  const again = slot.querySelector(`[data-key="${CSS.escape(place)}"]`);
  if (!again) return;
  again.focus({ preventScroll: true });
  if (typed) {
    again.value = typed.value;
    again.dataset.dirty = "true";
    again.setSelectionRange(typed.start, typed.end);
    if (typed.wrong) again.dispatchEvent(new Event("change"));     // the new field says again that it is not a number
  }
}
