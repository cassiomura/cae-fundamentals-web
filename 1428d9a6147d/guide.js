// The Element guide: one element over the dimmed bench, and in the column the four pages of its formulation, [J], [B], [D]
// and [K]. A click on a formula shows the values of what it names. Python writes every page whole (web/README.md, "The
// guide"); here they are drawn, as the window draws them (cae_lab/gui/element_guide.py), for any family of elements.
//
//   const guide = mountGuide(slot, {camera, flightOf, ask, onClose, reducedMotion, words});
//   guide.show(page)    a page that Python sent
//   guide.settled(moved)   the bench has the node that was in the hand, or an undo: the page is asked again
//   guide.leave()       the way back to the bench, then onClose()
import { choices, iconButton } from "./controls.js";
import { createCodeSheet } from "./code_sheet.js";
import { el, icon, svg } from "./dom.js";
import { createGuideFrame, fitHeroes, signOf } from "./guide_frame.js";
import { createGuideScene } from "./guide_scene.js";
import { line, written } from "./math.js";

const PARTS = {                                          // the pictures of the parts, on a grid of 24
  axial: "M9.5 9h5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 13.500v-3A1.500 1.500 0 0 1 9.500 9ZM8 12H1.500M4.900 9.280 1.500 12l3.400 2.720M16 12h6.500M19.100 9.280 22.500 12l-3.400 2.720",
  torsional: "M3 9.500h18a1.500 1.500 0 0 1 1.500 1.500v2a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 13v-2A1.500 1.500 0 0 1 3 9.500ZM9 4.500C17 4.500 17 19.500 9 19.500M12.200 16.940 9 19.500l3.200 2.560",
  flexural_y: "M2.500 5v16M2.500 15Q13 15 21 7M21 13.500V8.600M18.760 11 21 8.200 23.240 11",
  flexural_z: "M2.500 3v16M2.500 11Q13 11 20 18M15.500 21.500 19.800 18.600M19.074 21.704 20.200 18.300 16.631 17.947",
  membrane: "M4.500 18.500 8.500 5.500h11L15.500 18.500ZM6.500 12H0.800M3.800 9.600 0.800 12l3 2.400M17.500 12h5.700M20.200 9.600 23.200 12l-3 2.400",
  plate: "M2 14 7 8.500h15L17 14M2 14Q9.500 21.500 17 14M22 8.500Q18.500 13 17 14M12 0.800V11.200M9.600 8.600 12 11.600 14.400 8.600",
};

// Where the reader left it: the page, the part and the point of each page. Kept while the page of the site is open.
const left = { type: null, page: 0, part: "", points: {}, open: {}, choice: { cell_row: 0, cell_column: 0, shape: 0, stress: 0 } };
const pointKey = (page, part) => (page === 1 ? part : "geometry");

export function mountGuide(slot, { element, camera, flightOf, ask, onDrag, onHistory, onClose, reducedMotion, sound, soundButton, words }) {
  let page = null, python = false, natural = false, card = null;
  let way = null, steps = 0, undone = 0;                 // how a node moves; the steps made here, the only ones undone from here

  const wish = (changes = {}) => {
    Object.assign(left, changes);
    ask(asked());
  };
  const asked = () => ({ element, page: left.page, part: left.part, point: left.points[pointKey(left.page, left.part)] ?? 0 });
  const goTo = (index) => { if (index !== left.page) { sound("page-turn"); shut(); wish({ page: index }); body.scrollTop = 0; } };

  // ---------------------------------------------------------------- the frame
  const scene = createGuideScene({ words, camera, reducedMotion, onDrag: (fields) => onDrag(fields.act === "begin" ? { ...fields, guide: asked() } : fields), onPoint: (index) => {
    left.points[pointKey(left.page, left.part)] = index;
    wish();
  } });
  const rail = el("nav", { class: "guide-rail" }), title = el("div", { class: "guide-title" });
  const body = el("div", { class: "guide-body" }), foot = el("footer", { class: "guide-foot" }), corner = el("div", { class: "guide-corner" }), ways = el("div", { class: "guide-drag" });
  const place = () => { if (card) frame.placeCard(card.box, card.formula); };
  const frame = createGuideFrame(slot, { scene, over: [corner, ways], column: [rail, title, body, foot], flightOf, reducedMotion, soundButton, onPlace: place,
    onEscape() { if (code.isOpen()) code.shut(true); else if (card) shutCard(true); else return false; return true; },
    onKey(event) {                                       // only what was moved here is undone here, as in the window
      const key = event.key.toLowerCase(), again = key === "y" || (key === "z" && event.shiftKey);
      if (!(event.ctrlKey || event.metaKey) || event.altKey || !["z", "y"].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (scene.held()) { if (!again) scene.letGo(); return; }
      if (again && undone && onHistory("redo")) { undone -= 1; steps += 1; }
      if (!again && steps && onHistory("undo")) { steps -= 1; undone += 1; }
    },
    onLeave() { shut(); if (natural) { natural = false; scene.setNatural(false); } },
    onClose() { document.fonts.removeEventListener("loadingdone", fit); onClose(); } });
  const { area, leave } = frame;
  const code = createCodeSheet({ area: () => area, enter: (box) => frame.enter(box, 24), gone: frame.leaving, rest: () => body,
    words: () => ({ lines: page.words.lines, close: page.words.close_code, escape: page.words.escape, no_code: words.no_code }) });

  function drawFrame() {
    frame.drawHead(page);
    corner.replaceChildren(choices({ kind: "segments guide-segments", name: "guide-space", label: page.words.shown, value: natural ? "natural" : "global",
      items: [{ value: "global", label: page.words.global }, { value: "natural", label: page.words.natural }],
      onChoose: (value) => { natural = value === "natural"; scene.setNatural(natural); drawFrame(); corner.querySelector('[aria-checked="true"]').focus(); } }));
    rail.replaceChildren(...page.rail.map((one, index) => el("button", { type: "button", data: { state: index === page.page ? "current" : index < page.page ? "done" : "later", key: `guide-page:${index}` },
      "aria-current": index === page.page ? "page" : null, on: { click: () => goTo(index) } }, line(one.symbol, { class: "guide-symbol" }), el("span", { text: one.title }))));
    title.replaceChildren(el("h2", { text: page.title }), choices({ kind: "segments guide-segments small", name: "guide-content", label: page.title, value: python ? "python" : "formulas",
      items: [{ value: "formulas", label: page.words.formulation }, { value: "python", label: page.words.python }],
      onChoose: (value) => { python = value === "python"; shut(); drawFrame(); drawBody(); title.querySelector('[aria-checked="true"]').focus(); } }));
    drawWays();
    const last = page.page === page.rail.length - 1;
    foot.replaceChildren(page.page === 0 ? el("span") : el("button", { type: "button", class: "guide-previous", "aria-label": page.words.previous.replaceAll("$", ""), data: { key: "guide-previous" },
        on: { click: () => goTo(page.page - 1) } }, icon("previous"), line(page.rail[page.page - 1].symbol)),
      el("button", { type: "button", class: "guide-next", data: { key: "guide-next" }, on: { click: () => (last ? leave() : goTo(page.page + 1)) } }, line(page.words.next), last ? null : icon("next")));
  }

  // How a corner node moves, and the keys of it
  function drawWays() {
    const { drag } = page, now = way ?? drag.start, key = (text) => el("kbd", { text }), said = natural ? [] : [el("p", {}, drag.label, " · ", key("Esc"), ` ${drag.cancels} · `, key("Ctrl Z"), ` ${drag.undoes}`)];
    ways.replaceChildren(el("div", { class: "guide-ways", role: "radiogroup", "aria-label": drag.label }, ...drag.ways.map((one) => el("button", {
      type: "button", role: "radio", "aria-checked": String(one.way === now), "aria-label": one.tip, title: one.tip, disabled: natural || !one.enabled, data: { way: one.way, key: `guide-way:${one.way}` }, text: one.text,
      on: { click: () => { way = one.way; scene.setWay(way); drawWays(); ways.querySelector('[aria-checked="true"]').focus(); } } }))), ...said);
  }

  function drawBody() {
    if (python) {
      body.replaceChildren(el("p", { class: "guide-note", data: { tone: "quiet" }, text: page.words.live_code }), el("div", { class: "guide-methods" }, ...page.methods.map((method) => codeButton(method, method.summary))));
      return;
    }
    body.replaceChildren(...(page.wrong ? [el("p", { class: "guide-wrong", role: "alert", text: page.wrong })] : []), ...page.blocks.map(drawBlock));
    fit();
  }

  // ---------------------------------------------------------------- the blocks of a page
  const opens = (block, content, look) => {
    if (!block.opens?.length) return el("div", { class: look }, ...content);
    return el("button", { type: "button", class: `${look} opens`, title: page.words.open_values, "aria-expanded": "false", data: { opens: block.opens.join(" "), key: `guide-open:${block.opens[0]}` },
      on: { click: (event) => (card?.group === block.opens.join(" ") ? shutCard() : openCard(block.opens[0], block.opens.join(" "), event.currentTarget)) } }, ...content);
  };
  const natives = (values) => values.flatMap((value, i) => [i ? ", " : "", el("span", { class: `natural-${i}`, text: value })]);

  const fit = () => fitHeroes(body);
  document.fonts.addEventListener("loadingdone", fit);

  const BLOCKS = {
    parts: (block) => el("div", { class: "guide-parts", role: "radiogroup", "aria-label": block.label, on: { keydown: partKeys } }, ...block.parts.map((one) => el("button", {
      type: "button", role: "radio", "aria-checked": String(one.chosen), tabindex: one.chosen ? "0" : "-1", disabled: !one.enabled, title: one.enabled ? null : page.words.locked_part, data: { key: `guide-part:${one.part}` },
      on: { click: () => { if (!one.chosen) { shut(); wish({ part: one.part }); } } } }, svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("path", { d: PARTS[one.part] })), el("span", { text: one.label })))),
    point: (block) => el("div", { class: "guide-point" }, el("i", { class: "guide-diamond", "aria-hidden": "true" }), el("strong", { text: block.title }),
      block.hint ? el("small", { text: block.hint }) : el("code", {}, "(", ...natives(block.natural), ")")),
    coordinates: (block) => el("table", { class: "guide-coordinates" }, el("thead", {}, el("tr", {}, el("td"), ...block.axes.map((name) => el("th", { scope: "col", text: name })), el("td"))),
      el("tbody", {}, ...block.rows.map((row, r) => el("tr", {}, el("th", { scope: "row", text: row.name }),
        ...row.values.map((value, i) => el("td", { class: r === block.rows.length - 1 ? `natural-${i}` : null, text: value })), el("td", { class: "guide-unit", text: row.unit }))))),
    vector: (block) => opens(block, [column(block.left), ...block.middle.map(term), column(block.right)], block.main ? "guide-hero guide-vector" : "guide-vector"),
    hero: (block) => opens(block, written(block.formula), "guide-hero"),
    line: (block) => opens(block, [...block.formulas.map((one) => line(one, { class: "guide-formula" })), ...(block.closed ? [closedForm(block.closed)] : [])], `guide-line${block.centred ? " centred" : ""}`),
    formulas: (block) => el("div", { class: "guide-formulas" }, ...block.formulas.map((one) => line(one, { class: "guide-formula" }))),
    values: (block) => el("p", { class: "guide-values" }, ...block.parts.flatMap((part, i) => [i ? " · " : "", el("span", { text: part })]),
      block.check === null ? null : el("b", { data: { check: String(block.check) }, text: block.check ? " ✓" : " ⚠" })),
    note: (block) => el("p", { class: "guide-note", data: { tone: block.tone } }, ...written(block.text), block.unit ? el("code", { text: block.unit }) : null),
    material: (block) => el("div", { class: "guide-material" }, el("i", { class: block.metal, "aria-hidden": "true" }), el("div", {}, el("strong", { text: block.name }), el("small", { text: block.caption })),
      el("code", {}, ...block.constants.map((one) => el("span", { text: one })))),
    matrix: (block) => el("div", { class: "guide-matrix-room", data: { sideways: "" } }, matrixOf(block)),
    chosen: (block) => el("p", { class: "guide-chosen", "aria-live": "polite" }, ...written(block.by.reduce((texts, name) => texts[chosenOf(name, texts.length)], block.texts))),
    chips: (block) => el("div", {}, el("p", { class: "guide-note", data: { tone: "quiet" }, text: block.caption }), el("div", { class: "guide-chips", data: { many: String(block.chips.length > 9) } }, ...block.chips.map((chip, i) => el("button", {
      type: "button", "aria-pressed": String(i === chosenOf(block.by, block.chips.length)), data: { key: `guide-chip:${i}` }, on: { click: () => choose({ [block.by]: i }) } }, el("span", { text: chip.name }), " ", el("span", { data: { sign: signOf(chip.value) }, text: chip.value }))))),
    code: (block) => codeButton(block, ""),
    topic: (block) => {
      const inside = el("div", { class: "guide-topic-body", hidden: !left.open[block.name] }, ...block.blocks.map(drawBlock));
      const press = el("button", { type: "button", "aria-expanded": String(Boolean(left.open[block.name])), data: { key: `guide-topic:${block.name}` }, on: { click: () => {
        const on = left.open[block.name] = !left.open[block.name];
        if (!on && card && inside.contains(card.formula)) shutCard();
        inside.hidden = !on;
        press.setAttribute("aria-expanded", String(on));
      } } }, icon("next"), line(block.title, { class: "guide-topic-name", title: block.title.replaceAll("$", "") }), block.size ? el("span", { class: "guide-chip", text: block.size }) : null);
      return el("section", { class: "guide-topic" }, press, inside);
    },
  };
  // Column vectors: {left} = middle {right}, their braces as tall as they are
  const inside = (term) => term.formula.slice(1, -1), term = (one) => line(one.formula, { class: one.tone || null });
  const brace = (side) => svg("svg", { class: "guide-brace", viewBox: "0 0 10 100", preserveAspectRatio: "none", "aria-hidden": "true" },
    svg("path", { d: "M9 1C4.500 1 5.500 8 5.500 20V38C5.500 46 5 49 1 50C5 51 5.500 54 5.500 62V80C5.500 92 4.500 99 9 99", transform: side === "right" ? "translate(10 0) scale(-1 1)" : null }));
  const column = (terms) => (terms.length === 1 ? line(`$\\left\\{${inside(terms[0])}\\right\\}$`, { class: terms[0].tone || null })
    : el("span", { class: "guide-terms" }, brace("left"), el("span", {}, ...terms.map(term)), brace("right")));

  // What the reader chose inside the page: it only marks what is already there, on the page and in the scene
  const chosenOf = (name, count) => Math.min(left.choice[name], count - 1);
  function choose(changes) {
    Object.assign(left.choice, changes);
    redraw();
    scene.setChoice(left.choice);
  }
  function matrixOf(block) {
    const { rows, columns, values, tones, row, column: across, picks } = block, symbols = rows.length === 0;
    const r0 = row === null ? null : chosenOf(row, values.length), c0 = across === null ? null : chosenOf(across, values[0].length);
    const pick = (r, c) => choose({ ...(row === null ? {} : { [row]: r }), ...(across === null ? {} : { [across]: c }) });
    const step = (event) => {
      const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
      if (!by) return;
      event.preventDefault();
      const turn = (at, move, count) => (at === null ? 0 : (at + move + count) % count);
      pick(turn(r0, by[0], values.length), turn(c0, by[1], values[0].length));
    };
    return el("table", { class: "guide-matrix", data: { picks: String(picks), symbols: String(symbols), ...(picks ? { key: `guide-matrix:${row}` } : {}) }, tabindex: picks ? "0" : null, on: picks ? { keydown: step } : {} },
      symbols ? null : el("thead", {}, el("tr", {}, el("td"), ...columns.map((name, c) => el("th", { scope: "col", data: { marked: String(c === c0) } }, ...written(name))))),
      el("tbody", {}, ...values.map((line_, r) => el("tr", {}, symbols ? null : el("th", { scope: "row", class: tones[r] || null, data: { marked: String(r === r0) }, text: rows[r] }), ...line_.map((value, c) => el("td", {
        data: { sign: signOf(value), marked: String(r === r0 || c === c0), chosen: String(picks && r === r0 && c === c0) }, on: picks ? { click: () => pick(r, c) } : {}, text: value }))))));
  }
  const drawBlock = (block) => BLOCKS[block.kind](block);
  const closedForm = ({ factor, rows }) => el("span", { class: "guide-closed" }, line(factor), el("span", { class: "guide-brackets" }, el("span", { class: "guide-grid", vars: { "--columns": String(rows[0].length) } },
    ...rows.flat().map((one) => line(one)))));

  function partKeys(event) {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const usable = [...event.currentTarget.querySelectorAll("button:enabled")];
    const next = usable[(usable.indexOf(document.activeElement) + by + usable.length) % usable.length];
    next?.focus();
    next?.click();
  }

  // ---------------------------------------------------------------- the values of a formula
  function openCard(name, group, formula) {
    code.shut();
    const again = card !== null;
    if (card) card.formula.setAttribute("aria-expanded", "false");
    card?.box.remove();
    const found = page.cards.find((one) => one.name === name);
    if (!found) { card = null; return; }
    const box = el("section", { class: "guide-card", role: "region", "aria-label": found.title.replaceAll("$", "") },
      el("header", {}, line(found.title, { class: "guide-card-title" }), el("span", { class: "guide-size", text: found.size }), found.unit ? el("span", { class: "guide-chip", text: found.unit }) : null,
        found.choices.length ? choices({ kind: "segments guide-segments small", name: "guide-card", label: found.title.replaceAll("$", ""), value: name, items: found.choices.map((one) => ({ value: one.name, label: "" })),
          onChoose: (other) => { openCard(other, group, formula); card.box.querySelector('[aria-checked="true"]')?.focus(); } }) : null,
        iconButton({ name: "guide-card-close", label: page.words.close_card, picture: "close", look: "guide-close", onPress: () => shutCard(true) })),
      found.note ? el("p", { class: "guide-card-note" }, ...written(found.note)) : null,
      el("div", { class: "guide-card-table", tabindex: "0", data: { sideways: "" } }, el("table", {}, el("thead", {},
        found.groups.length ? el("tr", { class: "guide-groups" }, el("td"), ...found.groups.map((one) => el("th", { scope: "colgroup", colspan: one.columns, class: one.tone, text: one.name }))) : null,
        el("tr", {}, el("td"), ...found.columns.map((one) => el("th", { scope: "col" }, ...written(found.groups.length ? one.slice(1) : one))))),
        el("tbody", {}, ...found.rows.map((one, r) => el("tr", {}, el("th", { scope: "row" }, ...rowName(one)),
          ...found.values[r].map((value, c) => el("td", { data: { sign: signOf(value) }, title: found.units[r]?.[c] ?? null, text: value }))))))));
    found.choices.forEach((one, i) => box.querySelectorAll(".choice")[i].replaceChildren(line(one.title)));
    area.append(box);
    card = { name, group, box, formula };
    formula.setAttribute("aria-expanded", "true");
    place();
    if (!again) { sound("reveal"); frame.enter(box); }
  }
  const rowName = (text) => (text.includes("$") ? written(text) : text.split(/(\d+)/).filter(Boolean).map((piece) => (/\d/.test(piece) ? el("span", { text: piece }) : el("i", { text: piece }))));

  function shutCard(back = false) {
    if (!card) return;
    const { box, formula } = card;
    card = null;
    formula.setAttribute("aria-expanded", "false");
    if (back) formula.focus({ preventScroll: true });
    frame.exit(box);
  }

  // ---------------------------------------------------------------- the real Python source
  const codeButton = (method, summary) => el("button", { type: "button", class: "guide-method", title: method.name, data: { key: `guide-code:${method.source}` }, on: { click: (event) => { shutCard(); code.show(method, event.currentTarget); } } },
    el("span", {}, el("code", { text: method.name }), summary ? el("small", { text: summary }) : null), el("i", { "aria-hidden": "true", text: "↗" }));

  const shut = () => { shutCard(); code.shut(); };

  body.addEventListener("scroll", place);

  // The page again, where it was: the same place, the same card with its new numbers, the keyboard where it stood
  function redraw() {
    const active = frame.focused(), opened = card && { name: card.name, group: card.group }, at = body.scrollTop;
    drawBody();
    body.scrollTop = at;
    if (opened) {
      const formula = [...body.querySelectorAll("[data-opens]")].find((one) => one.dataset.opens === opened.group);
      if (formula) openCard(opened.name, opened.group, formula); else shutCard();
    }
    frame.focus(active);
  }

  return {
    show(next) {
      if (frame.leaving()) return;
      const active = frame.focused();
      page = next;
      if (left.type !== null && left.type !== page.type) left.open = {};
      left.type = page.type;
      left.part = page.part;
      if (page.point !== null) left.points[pointKey(page.page, page.part)] = page.point;
      drawFrame();
      redraw();
      scene.update(page, left.choice);
      frame.focus(active);
      frame.arrive();
    },
    settled(moved) {
      scene.settle();
      if (moved) { steps += 1; undone = 0; }
      wish();
    },
    start: () => wish(),
    leave,
    close: frame.close,
  };
}
