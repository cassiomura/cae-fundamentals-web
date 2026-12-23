// The Python behind a formula, as it is in the repository (sources.json), in a sheet over the scene: the two guides'
// code and the Solver's. `area()` is what it covers; it closes with Esc, Close or a click outside.
import { el } from "./dom.js";

let sources = null;
const read = () => (sources ??= fetch("sources.json").then((answer) => { if (!answer.ok) throw new Error(String(answer.status)); return answer.json(); }));

// words(): {lines, close, escape, no_code}; enter(box): how it comes in; gone(): true when what it covers is leaving;
// rest(): where the keyboard goes when the button that opened it is no longer there.
export function createCodeSheet({ area, words, enter = () => {}, gone = () => false, rest = () => null }) {
  let open = null;

  async function show(method, from) {
    shut();
    const mine = open = { from };
    const found = await read().then((all) => all[method.source], () => { sources = null; return null; });
    if (open !== mine || gone()) return;
    const [file] = method.source.split(":"), said = words(), lines = found ? found.lines : [];
    open.box = el("section", { class: "guide-code", role: "region", "aria-label": method.name, data: { overScene: "" } },
      el("header", {}, el("div", {}, el("code", { text: method.name }), el("small", { text: found ? `${file} · ${said.lines.replace("{first}", found.first).replace("{last}", found.first + lines.length - 1)}` : said.no_code })),
        el("button", { type: "button", class: "plain", data: { key: "guide-code-close" }, on: { click: () => shut(true) } }, el("span", { text: said.close }), el("kbd", { text: said.escape }))),
      el("div", { class: "guide-code-lines", tabindex: "0", data: { sideways: "" } }, el("pre", { class: "guide-code-numbers", "aria-hidden": "true", text: lines.map((_, i) => found.first + i).join("\n") }),
        el("pre", {}, ...lines.flatMap((pieces) => [...pieces.map((piece) => (typeof piece === "string" ? piece : el("span", { class: `code-${piece[0]}`, text: piece[1] }))), "\n"]))));
    open.back = el("div", { class: "guide-code-back", on: { click: () => shut(true) } });
    area().append(open.back, open.box);
    open.box.querySelector(".guide-code-lines").focus({ preventScroll: true });
    enter(open.box);
  }

  // back: the keyboard returns to what opened it.
  function shut(back = false) {
    const was = open;
    open = null;
    was?.box?.remove();
    was?.back?.remove();
    if (was && back) (was.from?.isConnected ? was.from : rest())?.focus({ preventScroll: true });
  }

  return { show, shut, isOpen: () => Boolean(open?.box) };
}
