// The Result guide: one element of a solved bench over the dimmed bench, and in the column what the solution says at one of
// its points: displacements, nodal forces, strains, stresses, energy. Python writes every page whole (web/README.md, "The
// Result guide"); here they are drawn, as the window draws them (cae_lab/gui/result_guide.py), and every choice is asked.
//
//   const guide = mountResults(slot, {element, node, camera, flightOf, ask, onClose, reducedMotion, words});
//   guide.start(); guide.show(page, arrays); guide.leave(); guide.close()
import { choices, iconButton } from "./controls.js";
import { el, icon, svg } from "./dom.js";
import { createGuideFrame, fitHeroes, signOf } from "./guide_frame.js";
import { line, written } from "./math.js";
import { createResultsScene } from "./results_scene.js";

const SECTION = { side: 132, radius: 48, points: { centre: [0, 0], "+y": [1, 0], "-y": [-1, 0], "+z": [0, 1], "-z": [0, -1] } };
const BY_KEY = { ArrowRight: "+y", ArrowLeft: "-y", ArrowUp: "+z", ArrowDown: "-z", Home: "centre" };
const THICKNESS = { width: 372, height: 196, cut: [44, 104], top: 26, bottom: 166, start: 134, end: 252 };      // px: the window's own
const LETTER = 7.3;                                       // px: a digit of the numbers of a small matrix, in the mono face

export function mountResults(slot, { element, node, camera, flightOf, ask, onClose, reducedMotion, sound, soundButton, words }) {
  let page = null, card = null, wanted = null;
  const unfolded = new Set();                            // the topics and the "?" the reader opened
  const wish = (fields) => ask({ element, ...fields });

  const scene = createResultsScene({ words, camera, reducedMotion, onPoint: (point) => { if (point !== page.point) wish({ point }); },
    onProbe: (value) => { wanted = value; if (value !== null) wish({ value }); } });
  const controls = el("div", { class: "results-controls" }), hint = el("p", { class: "results-hint" });
  const rail = el("div", { class: "results-rail" }), body = el("div", { class: "guide-body results-body" }), foot = el("footer", { class: "results-flow" });
  const place = () => { if (card) placeCard(); };
  const fit = () => fitHeroes(body);
  const frame = createGuideFrame(slot, { scene, over: [controls, hint], column: [rail, body, foot], flightOf, reducedMotion, soundButton, onPlace: place,
    onEscape() { if (!card) return false; shutCard(true); return true; },
    onLeave: () => shutCard(),
    onKey(event) {
      if (event.key.toLowerCase() === "t" && page?.words.thick && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); wish({ thick: !page.thick }); }
    },
    onClose() { document.fonts.removeEventListener("loadingdone", fit); onClose(); } });
  frame.root.classList.add("results");
  document.fonts.addEventListener("loadingdone", fit);
  body.addEventListener("scroll", place);

  // ---------------------------------------------------------------- around the page
  function drawFrame() {
    frame.drawHead(page);
    const named = page.words;
    controls.replaceChildren(choices({ kind: "segments guide-segments", name: "results-geometry", label: named.shown, value: page.geometry,
      items: [{ value: "original", label: named.original }, { value: "deformed", label: named.deformed }], onChoose: (geometry) => wish({ geometry }) }),
      page.geometry === "deformed" ? el("span", { class: "results-quiet", text: named.scale }) : "", page.field ? fieldList(named) : "",
      named.thick === "" ? "" : el("button", { type: "button", class: "results-thick", "aria-label": named.thick, "aria-pressed": String(page.thick), title: named.thick_hint, data: { key: "results-thick" }, on: { click: () => wish({ thick: !page.thick }) } },
        svg("svg", { viewBox: "0 0 20 12", "aria-hidden": "true" }, svg("rect", { x: 1, y: 2, width: 18, height: 8, rx: 4 }), svg("ellipse", { cx: 5, cy: 6, rx: 2, ry: 4 }), svg("path", { d: "M8 6h9" })),
        el("span", { text: named.thick }), el("kbd", { text: "T" })));
    hint.textContent = named.hint;
    let from = 0;
    rail.replaceChildren(...page.groups.map(({ title, pages }) => {
      const own = page.rail.slice(from, from + pages).map((one, i) => ({ ...one, index: from + i }));
      from += pages;
      return el("nav", { "aria-label": title }, el("small", { text: title }), el("div", { class: "guide-rail" }, ...own.map((one) => el("button", {
        type: "button", data: { state: one.index === page.page ? "current" : "later", key: `results-page:${one.page}` }, "aria-current": one.index === page.page ? "page" : null,
        on: { click: () => { if (one.index !== page.page) { shutCard(); body.scrollTop = 0; wish({ page: one.page }); } } } }, line(one.symbol, { class: "guide-symbol" }), el("span", { text: one.title })))));
    }));
    const { stages, arrows, stage } = page.flow;
    foot.replaceChildren(...stages.flatMap((one, i) => [
      el("div", { class: "flow-stage", data: { lit: String(i === stage) } }, line(one.symbol, { class: "flow-symbol" }), el("small", { text: one.caption })),
      arrows[i] ? el("div", { class: "flow-arrow" }, line(arrows[i].operator, { class: "flow-operator" }), el("i", { "aria-hidden": "true" }), line(arrows[i].equation, { class: "flow-equation" })) : ""]));
  }

  const fieldList = (named) => el("label", { class: "results-field" }, el("span", { class: "results-quiet", text: named.field }),
    el("select", { "aria-label": named.field_named, data: { key: "results-field" }, on: { change: (event) => wish({ field: event.target.value }) } },
      ...page.field.items.map((one) => el("option", { value: one.value, selected: one.value === page.field.value, text: one.label }))));

  function drawBody() {
    body.replaceChildren(el("div", { class: "results-heading" }, el("h2", { text: page.title }), el("div", { class: "results-chips" }, ...page.chips.map((one, i) => el("span", { data: { lit: String(i > 0) }, title: one.hint || null },
      el("small", { text: one.caption }), el("strong", { text: one.value }))))), ...page.blocks.map(drawBlock));
    fit();
  }

  // ---------------------------------------------------------------- the blocks of a page
  const help = (key, text) => el("button", { type: "button", class: "results-help", title: text, "aria-label": text, "aria-expanded": String(unfolded.has(key)), data: { key: `results-help:${key}`, help: "" },
    on: { click: () => { if (!unfolded.delete(key)) unfolded.add(key); drawBody(); body.querySelector(`[data-key="${CSS.escape(`results-help:${key}`)}"]`)?.focus({ preventScroll: true }); } } }, "?");

  // A vector or a matrix between its brackets; its numbers can be chosen where the page says of what.
  function book({ rows, columns, values, choice, chosen }, look = "") {
    const titled = columns.some(Boolean), wide = columns.length;
    const picks = (r, c) => (choice === "cell" ? [r, c] : r);
    const number = (text, r, c) => {
      const said = { "data-sign": signOf(text) };
      if (!choice) return el("span", { class: "book-number", ...said, text });
      const on = chosen !== null && chosen[0] === r && chosen[1] === c;
      return el("button", { type: "button", class: "book-number", ...said, "aria-pressed": String(on), "aria-label": `${plain(rows[r])}${titled ? `, ${plain(columns[c])}` : ""}: ${text}`, data: { key: `results-${choice}:${r}:${c}` },
        on: { click: () => wish({ [choice]: picks(r, c) }) }, text });
    };
    return el("div", { class: `book ${wide === 1 ? "vector" : "matrix"} ${look}`, vars: { "--columns": String(wide), "--least": `${12 + LETTER * Math.max(...values.flat().map((text) => text.length))}px` } },
      titled ? el("div", { class: "book-columns" }, ...columns.map((one) => el("span", {}, ...written(one)))) : null,
      el("div", { class: "book-rows" }, ...rows.map((one) => el("span", {}, ...written(one)))),
      el("div", { class: "book-numbers" }, ...values.flatMap((row, r) => row.map((text, c) => number(text, r, c)))));
  }
  const plain = (text) => text.replace(/[$\\{}_]/g, "");

  const BLOCKS = {
    hero: (block) => (block.opens.length === 0 ? el("div", { class: "guide-hero" }, ...written(block.formula))
      : el("button", { type: "button", class: "guide-hero opens", title: page.words.open_values, "aria-expanded": String(card !== null), data: { key: "results-values", opens: "values" },
          on: { click: () => (card ? shutCard() : openCard()) } }, ...written(block.formula))),
    note: (block) => el("p", { class: "guide-note", data: { tone: block.tone } }, ...written(block.text)),
    title: (block) => el("div", { class: "results-title" }, el("h3", { text: block.text }), block.help ? help(block.text, block.help) : null, block.help && unfolded.has(block.text) ? el("p", { text: block.help }) : null),
    book: (block) => book(block),
    pair: (block) => el("dl", { class: "results-pair" }, ...block.rows.flatMap((one) => [el("dt", { text: one.name }), el("dd", { text: one.value })])),
    magnitude: (block) => el("button", { type: "button", class: "results-magnitude", "aria-pressed": String(block.chosen), data: { key: "results-magnitude" }, on: { click: () => wish({ translation: -1 }) }, text: block.text }),
    section: sectionPicker,
    thickness,
    segments: (block) => el("div", { class: "results-views" }, block.title ? el("small", { text: block.title }) : null,
      choices({ kind: "segments guide-segments small", name: `results-${block.choice}`, label: block.title || page.words.averaging, value: block.value, items: block.items, onChoose: (value) => wish({ [block.choice]: value }) })),
    line: (block) => el("div", { class: `guide-line${block.centred ? " centred" : ""}` }, ...block.formulas.map((one) => line(one, { class: "guide-formula" }))),
    table: (block) => el("table", { class: "results-table" }, el("thead", {}, el("tr", {}, el("td"), ...block.columns.map((one) => el("th", { scope: "col", text: one })))),
      el("tbody", {}, ...block.rows.map((one) => el("tr", {}, el("th", { scope: "row", text: one.name }), ...one.values.map((text) => el("td", { data: { sign: text === "0" || text === "—" ? "zero" : "plus", written: text.includes("×") ? "" : "mono" }, text })))))),
    views: (block) => el("div", { class: "results-views" }, choices({ kind: "segments guide-segments small", name: "results-view", label: page.title, value: block.value, items: block.items, onChoose: (view) => wish({ view }) }), el("small", { text: block.signs })),
    centred: (block) => el("p", { class: "results-centred", text: block.text }),
    lead: (block) => el("p", { class: "results-lead", data: { tone: block.tone }, text: block.text }),
    mises: (block) => {
      const opened = unfolded.has("mises");
      return el("div", { class: "results-mises" }, el("div", { class: "results-mises-line", data: { lit: String(block.chosen) } },
        el("button", { type: "button", "aria-pressed": String(block.chosen), data: { key: "results-mises" }, on: { click: () => wish({ field: block.field }) } }, el("span", { text: block.name }), el("code", { text: block.value }), el("small", { text: block.unit })),
        help("mises", page.words.formula_used)),
        opened ? el("div", { class: "results-mises-formula" }, ...block.formulas.flatMap((group, i) => [el("small", { text: block.captions[i] }), ...group.map((one) => line(one))]),
          el("code", { text: block.code[0] }), el("small", { class: "results-file", text: block.code[1] })) : null);
    },
    topic: (block) => {
      const on = unfolded.has(block.name), inside = el("div", { class: "guide-topic-body", hidden: !on }, ...block.blocks.map(drawBlock));
      const press = el("button", { type: "button", "aria-expanded": String(on), data: { key: `results-topic:${block.name}` }, on: { click: () => {
        if (!unfolded.delete(block.name)) unfolded.add(block.name);
        inside.hidden = !unfolded.has(block.name);
        press.setAttribute("aria-expanded", String(!inside.hidden));
      } } }, icon("next"), line(block.title, { class: "guide-topic-name" }));
      return el("section", { class: "guide-topic" }, press, inside);
    },
    mohr,
  };
  const drawBlock = (block) => BLOCKS[block.kind](block);

  // The beam's circular section, seen along +x (y to the right, z up): its centre and four points of its edge.
  function sectionPicker(block) {
    const { side, radius, points } = SECTION, middle = side / 2, at = (name) => [middle + points[name][0] * radius, middle - points[name][1] * radius];
    const picture = svg("svg", { viewBox: `0 0 ${side} ${side}`, width: side, height: side, tabindex: "0", role: "radiogroup", "aria-label": block.label, "data-key": "results-section",
      on: { keydown: (event) => { const name = BY_KEY[event.key]; if (name && block.points.includes(name)) { event.preventDefault(); if (name !== block.chosen) wish({ section: name }); } } } },
      svg("circle", { class: "section-round", cx: middle, cy: middle, r: radius }), svg("path", { class: "section-y", d: `M${middle} ${middle}h${radius + 12}` }), svg("path", { class: "section-z", d: `M${middle} ${middle}v${-radius - 12}` }),
      svg("text", { x: middle + radius + 4, y: middle + 14, text: "y" }), svg("text", { x: middle + 6, y: middle - radius - 4, text: "z" }),
      ...block.points.map((name) => {
        const [x, y] = at(name), chosen = name === block.chosen;
        return svg("g", { class: "section-point", role: "radio", "aria-checked": String(chosen), "aria-label": name, "data-key": `results-section:${name}`, on: { click: () => { if (!chosen) wish({ section: name }); } } },
          svg("circle", { class: "section-reach", cx: x, cy: y, r: 15 }), svg("circle", { class: "section-dot", cx: x, cy: y, r: chosen ? 6 : 4.5 }));
      }));
    return el("div", { class: "results-section" }, picture, el("p", { text: block.note }));
  }

  // The component through a shell's thickness, from the bottom face to the top one; a click on a line reads that plane.
  function thickness(block) {
    const { width, height, cut: [from, to], top, bottom, start, end } = THICKNESS, up = (z) => (top + bottom) / 2 - z * (bottom - top) / 2;
    const low = Math.min(0, ...block.values), high = Math.max(0, ...block.values), long = high > low ? high - low : 1;
    const across = (value) => start + (value - low) / long * (end - start), zero = across(0), line = block.values.map((value, i) => `${across(value)} ${up(block.z[i])}`);
    const text = (x, y, look, words, anchor = "start") => svg("text", { x, y, class: look, "text-anchor": anchor, text: words });
    const pick = (layer) => { if (layer !== block.chosen) wish({ layer }); }, order = block.layers.map((one) => one.layer), here = order.indexOf(block.chosen);
    const picture = svg("svg", { class: "results-thickness", viewBox: `0 0 ${width} ${height}`, tabindex: "0", role: "radiogroup", "aria-label": block.title, "data-key": "results-layer",
      on: { keydown: (event) => { const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]; if (by && order[here + by]) { event.preventDefault(); pick(order[here + by]); } } } },
      svg("path", { class: "thickness-axis", d: `M30 ${bottom + 8}V${top - 14}M26 ${top - 6}L30 ${top - 16}L34 ${top - 6}` }), text(36, top - 8, "thickness-z", "z"), text(27, top + 4, "thickness-end", "t/2", "end"), text(27, bottom + 4, "thickness-end", "−t/2", "end"),
      svg("rect", { class: "thickness-cut", x: from, y: top, width: to - from, height: bottom - top, rx: 3 }), svg("path", { class: "thickness-middle", d: `M${from - 6} ${up(0)}H${to + 6}` }),
      svg("path", { class: "thickness-shade", d: `M${zero} ${up(block.z[0])}L${line.join("L")}L${zero} ${up(block.z.at(-1))}Z` }), svg("path", { class: "thickness-zero", d: `M${zero} ${top - 6}V${bottom + 6}` }), svg("path", { class: "thickness-line", d: `M${line.join("L")}` }),
      ...block.layers.map((one) => {
        const y = up(one.z), chosen = one.layer === block.chosen;
        return svg("g", { class: "thickness-layer", role: "radio", "aria-checked": String(chosen), "aria-label": `${one.name}: ${one.text}`, "data-key": `results-layer:${one.layer}`, on: { click: () => pick(one.layer) } },
          svg("rect", { class: "thickness-reach", x: 0, y: y - 18, width, height: 36 }), svg("path", { class: "thickness-value", d: `M${zero} ${y}H${across(one.value)}` }),
          chosen ? svg("circle", { cx: (from + to) / 2, cy: y, r: 4.5 }) : null, text(end + 10, y - 4, "thickness-name", one.name), text(end + 10, y + 12, "thickness-text", one.text));
      }), text(from - 10, bottom + 21, "thickness-end", block.thickness));
    return el("div", { class: "results-through" }, el("small", { class: "results-kicker", text: block.title }), picture, el("p", { class: "results-centred quiet", text: block.note }));
  }

  // Mohr's circles, laid out by Python in the window's size.
  function mohr(block) {
    const [width, height] = block.size, [left, top, wide, high] = block.area, right = left + wide, bottom = top + high, [zero, axis] = block.origin;
    const text = (x, y, look, words, anchor = "middle") => svg("text", { x, y, class: look, "text-anchor": anchor, text: words });
    return svg("svg", { class: "results-mohr", viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": block.marks.map((one) => one.text).join(", ") },
      ...block.across.flatMap((one) => [svg("path", { class: "mohr-grid", d: `M${one.at} ${top}V${bottom}` }), text(one.at, bottom + 15, "mohr-tick", one.text)]),
      ...block.up.flatMap((one) => [svg("path", { class: "mohr-grid", d: `M${left} ${one.at}H${right}` }), text(left - 4, one.at + 4, "mohr-tick", one.text, "end")]),
      svg("path", { class: "mohr-axis", d: `M${left} ${axis}H${right}${zero >= left && zero <= right ? `M${zero} ${top}V${bottom}` : ""}` }),
      text(left + wide / 2, height - 5, "mohr-title", block.titles[0]), svg("text", { class: "mohr-title", "text-anchor": "middle", transform: `translate(16 ${top + high / 2}) rotate(-90)`, text: block.titles[1] }),
      ...block.circles.filter((one) => one.radius > 0).map((one) => svg("circle", { cx: one.at[0], cy: one.at[1], r: one.radius, fill: "none", stroke: one.colour, "stroke-width": one.width })),
      ...(block.maximum ? [svg("circle", { class: "mohr-maximum", cx: block.maximum.at[0], cy: block.maximum.at[1], r: 3.5 }), text(block.maximum.at[0] + 6, block.maximum.at[1] - 4, "mohr-maximum", block.maximum.text, "start")] : []),
      ...block.marks.flatMap((one) => [svg("circle", { class: "mohr-mark", "data-chosen": String(one.chosen), cx: one.at[0], cy: one.at[1], r: one.chosen ? 5 : 3.5 }), svg("text", { class: "mohr-name", "data-chosen": String(one.chosen), x: one.at[0], y: one.below + 11, "text-anchor": "middle", text: one.text })]));
  }

  // ---------------------------------------------------------------- the numbers behind the page's formula
  const opener = () => body.querySelector('[data-opens="values"]');
  function openCard(again = false) {
    const found = page.card, formula = opener();
    card?.remove();
    card = null;
    if (!found || !formula) return;
    card = el("section", { class: "guide-card results-card", role: "region", "aria-label": found.title },
      el("header", {}, el("strong", { text: found.title }), found.help ? el("button", { type: "button", class: "results-help", title: found.help, "aria-label": found.help, "aria-expanded": String(unfolded.has("card")), data: { key: "results-card-help" },
        on: { click: () => { if (!unfolded.delete("card")) unfolded.add("card"); openCard(true); card?.querySelector('[data-key="results-card-help"]')?.focus({ preventScroll: true }); } } }, "?") : null, el("small", { text: found.context }), iconButton({ name: "results-card-close", label: page.words.close_card, picture: "close", look: "guide-close", onPress: () => shutCard(true) })),
      found.help && unfolded.has("card") ? el("p", { class: "results-card-help", text: found.help }) : null,
      el("div", { class: "results-card-rows", tabindex: "0", data: { sideways: "" } }, ...found.lines.map((one) => el("div", { class: "results-card-row", data: { ends: String(one.ends) } }, ...one.parts.map(cardPart)))));
    frame.area.append(card);
    formula.setAttribute("aria-expanded", "true");
    placeCard();
    if (!again) { sound("reveal"); frame.enter(card, 12); }
  }
  function cardPart(part) {
    if (part.kind === "operand") {
      return el("div", { class: "results-operand", data: { lit: String(part.lit), titled: String(part.symbol !== "") } }, part.symbol ? line(part.symbol) : null,
        el("div", { class: "results-operand-books" }, ...part.books.map((one) => el("div", {}, book(one, part.tight ? "dense" : ""), part.unit ? el("small", { text: part.unit }) : null))));
    }
    if (part.kind === "formula") return line(part.text, { class: `results-card-${part.role}` });
    if (part.kind === "whole") return el("button", { type: "button", class: "results-whole", data: { key: "results-whole" }, on: { click: () => wish({ whole: !page.whole }) } }, `${part.text}  ›`);
    return el(part.kind === "value" ? "code" : "p", { class: `results-card-${part.role}`, text: part.text });
  }
  function placeCard() {
    const legend = frame.area.clientWidth < 720 ? null : scene.legendLeft();     // a narrow scene has no room beside it
    card.style.right = `${Math.max(12, legend === null ? 12 : frame.area.clientWidth - legend + 12)}px`;
    card.style.maxWidth = `${frame.area.clientWidth - parseFloat(card.style.right) - 8}px`;
    if (opener()) frame.placeCard(card, opener());
  }
  function shutCard(back = false) {
    if (!card) return;
    const box = card;
    card = null;
    opener()?.setAttribute("aria-expanded", "false");
    if (back) opener()?.focus({ preventScroll: true });
    frame.exit(box);
  }

  return {
    show(next, arrays) {
      if (frame.leaving()) return;
      if ("probe" in next) { scene.say(wanted === null ? null : next.probe); return; }
      const active = frame.focused(), opened = card !== null;
      page = next;
      drawFrame();
      drawBody();
      scene.update(page, arrays);
      if (opened) { if (page.card && opener()) openCard(true); else shutCard(); }
      frame.focus(active);
      frame.arrive();
    },
    start: () => wish({ open: true, ...(node === null ? {} : { node }) }),
    leave: frame.leave,
    close: frame.close,
  };
}
