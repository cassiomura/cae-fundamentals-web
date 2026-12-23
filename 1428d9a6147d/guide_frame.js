// The frame of a guide, the Element guide and the Result guide: over the dimmed bench a head, the element and a column; the
// flight that brings the element from the bench and takes it back; Escape and the focus that stays inside.
import { el, icon } from "./dom.js";

const COMING = 400, GOING = 320, CARD_IN = 220, CARD_OUT = 140;      // ms
const quick = (x) => 1 - (1 - x) ** 5;

// scene: {box, setOpening, dispose}; over: what lies on the scene; column: the parts of the column; flightOf(): where the
// bench draws a place; onEscape(): true when it closed something of its own; onKey(event): the guide's own keys;
// soundButton(): the page's switch; onLeave(): before the way back; onPlace(): something moved under a card
export function createGuideFrame(slot, { scene, over = [], column, flightOf, reducedMotion, soundButton, onClose, onEscape, onKey, onLeave, onPlace }) {
  let leaving = false, arrived = false;
  const head = el("header", { class: "guide-head" }), area = el("section", { class: "guide-area" }, ...over, scene.box);
  const root = el("div", { class: "guide", role: "dialog", "aria-modal": "true", tabindex: "-1" }, el("div", { class: "guide-shade" }), head, area, el("section", { class: "guide-column" }, ...column));
  slot.replaceChildren(root);
  root.focus({ preventScroll: true });

  function drawHead({ words, tag, type, summary }) {
    root.setAttribute("aria-label", words.guide);
    head.replaceChildren(icon("book", "guide-book"), el("h1", { text: words.guide }), el("i", { class: "guide-divider" }), el("code", { class: "guide-tag", text: tag }),
      el("strong", { text: type }), el("span", { class: "guide-summary", text: summary }), soundButton(),
      el("button", { type: "button", class: "guide-back", data: { key: "guide-back" }, on: { click: leave } }, icon("previous"), el("span", { text: words.back }), el("kbd", { text: words.escape })));
  }

  const still = (node, frames, duration) => (reducedMotion ? null : node.animate(frames, { duration, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }));
  const enter = (box, far = 16) => still(box, [{ opacity: 0, transform: `translateX(${far}px)` }, { opacity: 1, transform: "none" }], CARD_IN);
  function exit(box) {
    const out = still(box, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(12px)" }], CARD_OUT);
    if (out) out.onfinish = () => box.remove(); else box.remove();
  }

  // Beside the formula it opens from, never out of the scene.
  function placeCard(box, formula) {
    const room = area.getBoundingClientRect(), from = formula.getBoundingClientRect(), high = box.offsetHeight;
    box.style.top = `${Math.max(20, Math.min(from.top - room.top, room.height - high - 20))}px`;
  }

  // The element flies between where the bench draws it and its own place, while the bench darkens behind it.
  function fly(duration, coming, done) {
    const flight = flightOf?.() ?? null;
    if (reducedMotion || !flight) { root.style.setProperty("--here", coming ? "1" : "0"); done(); return; }
    const start = performance.now(), origin = scene.box.getBoundingClientRect();
    let over = false;
    const finish = () => { if (over) return; over = true; scene.setOpening(null); root.style.setProperty("--here", coming ? "1" : "0"); done(); };
    const step = (now) => {
      if (over || !root.isConnected) return;
      const time = Math.min(1, (now - start) / duration), share = coming ? quick(time) : 1 - quick(time);
      root.style.setProperty("--here", String(share));
      scene.setOpening((place, [x, y]) => { const [bx, by] = flight(place); return [bx - origin.left + (x - bx + origin.left) * share, by - origin.top + (y - by + origin.top) * share]; });
      if (time < 1) requestAnimationFrame(step); else finish();
    };
    root.style.setProperty("--here", coming ? "0" : "1");
    requestAnimationFrame(step);
  }

  function leave() {
    if (leaving) return;
    leaving = true;
    onLeave();
    if (arrived) fly(GOING, false, close); else close();
  }

  function close() {
    leaving = true;
    document.removeEventListener("keydown", keys, true);
    removeEventListener("resize", onPlace);
    scene.dispose();
    root.remove();
    onClose();
  }

  // Escape closes what is on top, the guide last.
  function keys(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!onEscape()) leave();
    } else if (event.key === "Tab") {
      const inside = [...root.querySelectorAll("button:enabled, select, [tabindex='0']")].filter((one) => one.tabIndex >= 0 && one.offsetParent !== null);
      const edge = event.shiftKey ? inside[0] : inside.at(-1);
      if (document.activeElement === edge || !root.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? inside.at(-1) : inside[0])?.focus(); }
    } else onKey?.(event);
  }
  document.addEventListener("keydown", keys, true);
  addEventListener("resize", onPlace);

  return {
    root, area, drawHead, enter, exit, placeCard, leave, close,
    leaving: () => leaving,
    arrive() { if (!arrived) { arrived = true; fly(COMING, true, () => {}); } },
    // The keyboard stays where it was after the page is drawn again.
    focused: () => (root.contains(document.activeElement) ? document.activeElement.dataset.key : null),
    focus(key) { if (key) root.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); },
  };
}

export const signOf = (value) => (value === "0" ? "zero" : value.startsWith("−") ? "minus" : "plus");

// The page's formula in one line, whole: its letters give way to its width.
export function fitHeroes(body) {
  for (const hero of body.querySelectorAll(".guide-hero")) {
    hero.style.fontSize = "";
    const { clientWidth: room, scrollWidth: wanted } = hero;
    if (wanted > room) hero.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(hero).fontSize) * (room - 24) / (wanted - 24) * 10) / 10 - 0.3}px`;
  }
}
