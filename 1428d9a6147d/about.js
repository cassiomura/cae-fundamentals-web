// "About": what the program is, its version and its references, in the words of the window.
import { button } from "./controls.js";
import { el } from "./dom.js";
import { t } from "./texts.js";

export function openAbout(about) {
  const paragraphs = [[]];                               // an empty line parts two of them
  for (const line of about.lines) if (line.length) paragraphs.at(-1).push(line); else paragraphs.push([]);
  const words = (line) => line.map(({ look, text }) => (look ? el(look, { text }) : text));
  const box = el("dialog", { class: "about", "aria-labelledby": "about-title", on: { close: () => box.remove(), keydown: (event) => event.stopPropagation(),
                                                                                     click: (event) => { if (event.target === box) box.close(); } } },
    el("div", {}, el("h2", { id: "about-title", text: about.title }),
      ...paragraphs.map((lines) => el("p", {}, ...lines.flatMap((line, i) => (i ? [el("br"), ...words(line)] : words(line))))),
      button({ name: "about-close", label: t("close"), look: "main", onPress: () => box.close() })));
  document.body.append(box);
  box.showModal();
}
