// A small list that opens under a button: the phases, what can be added, the views of the camera.
import { el, icon } from "./dom.js";

let open = null;                                         // {box, owner}

export function closeMenu(refocus = false) {
  if (!open) return;
  const { box, owner } = open;
  open = null;
  box.remove();
  owner.setAttribute("aria-expanded", "false");
  if (refocus) owner.focus();
}

// items: [{label, note, picture, current, disabled, act}]; `extra`: an element under the list.
export function openMenu(owner, label, items, extra = null) {
  const again = open?.owner === owner;
  closeMenu();
  if (again) return;
  const list = el("div", { role: "menu", "aria-label": label }, ...items.map((item) => el("button", {
    type: "button", role: item.current === undefined ? "menuitem" : "menuitemradio", class: "menu-item", disabled: item.disabled,
    "aria-checked": item.current === undefined ? null : String(item.current),
    on: { click: () => { closeMenu(true); item.act(); } },
  }, item.picture ? icon(item.picture) : null, el("span", { text: item.label }),
     item.note ? el("small", { text: item.note }) : null)));
  const box = el("div", { class: "menu" }, list, extra);
  document.body.append(box);
  const place = owner.getBoundingClientRect();
  const size = box.getBoundingClientRect();
  const wide = document.documentElement.clientWidth;
  const left = Math.max(8, Math.min(place.left, wide - size.width - 8));
  const under = place.bottom + 6 + size.height <= innerHeight - 8;
  box.style.left = `${left}px`;
  box.style.top = `${under ? place.bottom + 6 : Math.max(8, place.top - size.height - 6)}px`;
  owner.setAttribute("aria-expanded", "true");
  open = { box, owner };
  (list.querySelector('[aria-checked="true"]') ?? list.querySelector("button:not(:disabled)"))?.focus();
}

document.addEventListener("pointerdown", (event) => {
  if (open && !open.box.contains(event.target) && !open.owner.contains(event.target)) closeMenu();
});
document.addEventListener("keydown", (event) => {
  if (!open) return;
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeMenu(true); return; }
  if (event.key === "Tab") { closeMenu(true); return; }
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const buttons = [...open.box.querySelectorAll("[role^=menuitem]:not(:disabled)")];
  const at = buttons.indexOf(document.activeElement);
  if (at < 0) return;
  event.preventDefault();
  buttons[(at + step + buttons.length) % buttons.length].focus();
}, true);
addEventListener("resize", () => closeMenu());
addEventListener("wheel", (event) => { if (open && !open.box.contains(event.target)) closeMenu(); }, { passive: true });
