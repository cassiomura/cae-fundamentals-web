// The "How it works" card: four steps, each a formula, a picture and one sentence. The scene (scenes/<phase>.json) is
// written by web/scenes/scenes.py, which computes every number and holds every word; here they are only drawn.
//
//   mountHowTo(container, {scene, language, reducedMotion, onClose}) -> {dispose()}
//
// The card is a modal dialog: Escape closes it (onClose), the arrow keys change the step, Tab stays inside, and the
// focus goes back to where it was when it is disposed of.

const SVG = "http://www.w3.org/2000/svg";
const APPEAR = 0.35;                                     // s a part takes to appear
const MOVE = 0.9, MOVING = 1.1;                          // s: when a moving part starts, and how long it moves
const ICONS = {
  close: "M3 3 L15 15 M15 3 L3 15",
  back: "M11 3 L5 9 L11 15",
  next: "M7 3 L13 9 L7 15",
  replay: "M14.5 9 A5.5 5.5 0 1 1 12.6 4.8 M12.8 1.6 L12.9 5.1 L9.4 5.3",
};
let cards = 0;

export function mountHowTo(container, { scene, language, reducedMotion = false, onClose = () => {} }) {
  const words = scene[language];
  const opener = document.activeElement;
  const id = `howto-${++cards}`;
  let step = 0;
  let frame = 0;
  let parts = [];                                        // what plays: functions of the time in the step
  let shownWidth = 0, shownHeight = 0;
  const DRAWN = {
    matrix, then: arrowOn, sign: (item) => rich(element("span", "howto-sign"), item.text),
    term: (item) => { const made = cellOf(item); made.classList.add("howto-term"); return made; } };

  const title = element("h2", "howto-title", { id: `${id}-title` });
  const formula = element("div", "howto-formula");
  const stage = element("div", "howto-stage", { role: "img", tabindex: "-1" });
  const note = element("p", "howto-note");
  const sentence = element("p", "howto-sentence");
  const spoken = element("div", "howto-words", { "aria-live": "polite" });
  spoken.append(note, sentence);
  const back = button("back", () => go(step - 1));
  const next = button("next", () => go(step + 1));
  const replay = button("replay", play);
  const close = button("close", () => onClose());
  const segments = words.steps.map((each, i) => {
    const segment = element("button", "howto-segment", {
      type: "button", "aria-label": words.controls.step.replace("{number}", i + 1).replace("{title}", each.title) });
    segment.append(element("span"));
    segment.addEventListener("click", () => go(i));
    return segment;
  });

  const heading = element("div");
  const subtitle = element("p", "howto-subtitle");
  subtitle.textContent = words.title;
  heading.append(title, subtitle);
  const head = element("header", "howto-head");
  head.append(heading, close);
  const track = element("div", "howto-track", { role: "group", "aria-label": words.controls.steps });
  track.append(...segments);
  const foot = element("footer", "howto-foot");
  foot.append(back, track, replay, next);
  const card = element("section", "howto-card", { role: "dialog", "aria-modal": "true", "aria-labelledby": title.id, tabindex: "-1" });
  card.append(head, formula, stage, spoken, foot);
  const veil = element("div", "howto-veil");
  veil.append(card);
  veil.addEventListener("pointerdown", (event) => { if (event.target === veil) onClose(); });
  veil.addEventListener("keydown", keys);
  container.append(veil);

  const watcher = new ResizeObserver(() => {
    if (stage.clientWidth !== shownWidth || stage.clientHeight !== shownHeight) { show(); settle(); }
  });
  go(0);
  watcher.observe(stage);
  card.focus({ preventScroll: true });

  function button(name, action) {
    const made = element("button", `howto-button howto-${name}`, { type: "button", "aria-label": words.controls[name] });
    const icon = shape("svg", { viewBox: "0 0 18 18", width: 18, height: 18, "aria-hidden": "true" });
    icon.append(shape("path", { d: ICONS[name] }));
    made.append(icon);
    made.addEventListener("click", () => { if (made.getAttribute("aria-disabled") !== "true") action(); });
    return made;
  }

  function keys(event) {
    if (event.key === "Escape") onClose();
    else if (event.key === "ArrowRight") go(step + 1);
    else if (event.key === "ArrowLeft") go(step - 1);
    else if (event.key === "Tab") {
      const stops = [...card.querySelectorAll("button")];
      const at = stops.indexOf(document.activeElement);
      if (event.shiftKey ? at > 0 : at >= 0 && at < stops.length - 1) { event.stopPropagation(); return; }
      stops[event.shiftKey ? stops.length - 1 : 0].focus();
    } else { event.stopPropagation(); return; }          // the page behind hears no key while the card is open
    event.preventDefault();
    event.stopPropagation();
  }

  function go(to) {
    if (to < 0 || to >= words.steps.length) return;
    step = to;
    const now = words.steps[step];
    title.textContent = `${step + 1} · ${now.title}`;
    formula.replaceChildren(...now.formula.map((line) => {
      const made = element("div");
      made.append(...line.split(/\s{2,}/).map((piece) => rich(element("span"), piece)));
      return made;
    }));
    note.replaceChildren();
    rich(note, now.note);
    note.className = `howto-note ${now.note_ink ? `howto-ink-${now.note_ink}` : ""}`;
    note.hidden = !now.note;
    sentence.replaceChildren();
    rich(sentence, now.sentence);
    stage.setAttribute("aria-label", now.picture);
    segments.forEach((segment, i) => {
      segment.classList.toggle("howto-reached", i <= step);
      if (i === step) segment.setAttribute("aria-current", "step");
      else segment.removeAttribute("aria-current");
    });
    back.setAttribute("aria-disabled", String(step === 0));
    next.setAttribute("aria-disabled", String(step === words.steps.length - 1));
    show();
    stage.scrollTop = 0;
    play();
  }

  /** The stage of the step, laid out for its size; `parts` says how it plays. */
  function show() {
    parts = [];
    shownWidth = stage.clientWidth;
    shownHeight = stage.clientHeight;
    const inside = element("div", "howto-blocks");
    stage.replaceChildren(inside);
    const blocks = words.steps[step].stage;
    const beside = [];
    for (const block of blocks.filter((each) => each.block === "algebra")) {
      const made = algebra(block);
      beside.push(made);
      inside.append(made);
    }
    const taken = beside.reduce((sum, made) => sum + made.offsetHeight, 0);
    for (const block of blocks.filter((each) => each.block === "drawing"))
      inside.prepend(drawing(block, inside.clientWidth, Math.max(150, shownHeight - taken - 24)));
  }

  function play() {
    cancelAnimationFrame(frame);
    if (reducedMotion) { settle(); return; }
    let start = null;
    const last = Math.max(MOVE + MOVING, ...parts.map((part) => part.end));
    const tick = (now) => {
      start ??= now;
      const time = (now - start) / 1000;
      for (const part of parts) part.at(time);
      if (time < last) frame = requestAnimationFrame(tick);
    };
    for (const part of parts) part.at(0);
    frame = requestAnimationFrame(tick);
  }

  /** The end of the step at once: reduced motion, and a card that changed its size. */
  function settle() {
    cancelAnimationFrame(frame);
    for (const part of parts) part.at(Infinity);
  }

  function appears(node, after = 0) {
    parts.push({ end: after + APPEAR, at: (time) => { node.style.opacity = between((time - after) / APPEAR); } });
  }

  // ------------------------------------------------------------------------------ matrices
  function algebra(block) {
    const made = element("div", "howto-algebra");
    if (block.caption) {
      const caption = element("p", "howto-caption");
      made.append(rich(caption, block.caption));
    }
    const line = element("div", "howto-line");
    for (const group of block.groups) {
      const held = element("div", `howto-group ${group[0].item === "then" ? "howto-turning" : ""}`);
      for (const item of group) {
        const drawn = DRAWN[item.item](item);
        if (item.after) appears(drawn, item.after);
        held.append(drawn);
      }
      line.append(held);
    }
    made.append(line);
    if (block.after) appears(made, block.after);
    return made;
  }

  function cellOf(item) {
    const made = element("span", `howto-cell howto-look-${item.look} ${item.ink ? `howto-ink-${item.ink}` : ""}`);
    made.append(rich(element("span"), item.text));
    return made;
  }

  function arrowOn() {
    const icon = shape("svg", { viewBox: "0 0 44 18", width: 44, height: 18, class: "howto-then" });
    icon.append(shape("path", { d: "M2 9 H30", class: "howto-then-line" }), shape("path", { d: "M28 1 L42 9 L28 17 Z" }));
    return icon;
  }

  function matrix(item) {
    const made = element("div", `howto-matrix ${item.small ? "howto-small" : ""}`);
    if (item.caption) {
      const caption = element("div", `howto-caption howto-ink-${item.caption_ink || "quiet"}`);
      made.append(rich(caption, item.caption));
    }
    const grid = element("div", "howto-grid");
    const columns = item.cells[0].length + (item.rows ? 1 : 0);
    grid.style.gridTemplateColumns = `repeat(${columns}, auto)`;
    grid.dataset.columns = item.cells[0].length;
    if (item.columns) {
      if (item.rows) grid.append(element("span"));
      for (const name of item.columns) grid.append(rich(element("span", "howto-name"), name));
    }
    const first = 1 + (item.columns ? 1 : 0), left = item.rows ? 2 : 1;
    const bracket = element("span", "howto-brackets");
    bracket.style.gridArea = `${first} / ${left} / span ${item.cells.length} / span ${item.cells[0].length}`;
    item.cells.forEach((row, i) => {
      if (item.rows) grid.append(placed(rich(element("span", "howto-name howto-row"), item.rows[i]), first + i, 1));
      row.forEach((cell, j) => {
        const drawn = cellOf(cell);
        if (cell.after) appears(drawn, cell.after);
        grid.append(placed(drawn, first + i, left + j));
      });
    });
    grid.append(bracket);
    made.append(grid);
    return made;
  }

  function placed(node, row, column) {
    node.style.gridArea = `${row} / ${column}`;
    return node;
  }

  // ------------------------------------------------------------------------------ drawings
  /** A drawing in its own lengths, scaled to the room there is; letters and strokes keep their size in pixels. */
  function drawing(block, width, height) {
    const [x0, y0, x1, y1] = block.box;
    const [left, top, right, bottom] = block.pad;
    const scale = Math.min((width - left - right) / (x1 - x0), y1 > y0 ? (height - top - bottom) / (y1 - y0) : Infinity, 58);
    const wide = left + right + scale * (x1 - x0), high = top + bottom + scale * (y1 - y0);
    const place = ([x, y]) => [left + scale * (x - x0), top + scale * (y1 - y)];
    const sheet = shape("svg", { viewBox: `0 0 ${wide} ${high}`, width: wide, height: high, class: "howto-drawing" });
    for (const mark of block.marks) {
      const drawn = shape("g", { class: `howto-draw-${mark.draw} howto-ink-${mark.ink || "plain"}` });
      const paint = MARKS[mark.draw](mark, drawn, place, scale);
      sheet.append(drawn);
      if (mark.after) appears(drawn, mark.after);
      if (mark.to || mark.turn || mark.angle)
        parts.push({ end: MOVE + MOVING, at: (time) => paint(smooth((time - MOVE) / MOVING)) });
      paint(mark.to || mark.turn || mark.angle ? 0 : 1);
    }
    return sheet;
  }

  return {
    dispose() {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      veil.remove();
      opener?.focus?.({ preventScroll: true });
    },
  };
}

// Each mark puts its shapes in `group` and returns paint(share): where it stands, 0 before moving, 1 once arrived
const MARKS = {
  line(mark, group, place) {
    const path = shape("path", { "stroke-width": mark.width, "stroke-dasharray": mark.dash ? "4 5" : "none" });
    group.append(path);
    return (share) => path.setAttribute("d", polyline(mark.points.map((point, i) => {
      const [x, y] = place(moved(point, mark.to?.[i], share));
      const [dx, dy] = mark.shifts?.[i] ?? [0, 0];
      return [x + dx, y + dy];
    })));
  },
  /** A surface, or a face of a solid: a filled polygon. */
  area(mark, group, place) {
    const path = shape("path", { "stroke-width": 2 });
    group.append(path);
    return (share) => path.setAttribute("d", `${polyline(mark.points.map((point, i) => place(moved(point, mark.to?.[i], share))))} Z`);
  },
  node(mark, group, place) {
    const circle = shape("circle", { r: 6.5 });
    group.append(circle);
    return (share) => {
      const [x, y] = place(moved(mark.at, mark.to, share));
      circle.setAttribute("cx", x);
      circle.setAttribute("cy", y);
    };
  },
  wall(mark, group, place) {
    const [x, y] = place(mark.at), half = mark.half ?? 28;
    group.append(shape("path", { d: `M${x} ${y - half} V${y + half}`, "stroke-width": 3 }));
    for (let at = -half + 12; at <= half; at += 14)
      group.append(shape("path", { d: `M${x - 11} ${y + at} L${x} ${y + at - 11}`, "stroke-width": 2 }));
    return () => {};
  },
  arrow(mark, group, place) {
    const line = shape("path", { "stroke-width": 4 }), head = shape("path", { class: "howto-head-of-arrow" });
    group.append(line, head);
    const [dx, dy] = mark.by, length = Math.hypot(dx, dy), gap = mark.gap ?? 0;
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    line.setAttribute("d", `M${gap} 0 H${length - 10}`);
    head.setAttribute("d", `M${length - 13} -8 L${length} 0 L${length - 13} 8 Z`);
    return (share) => {
      const [x, y] = place(moved(mark.at, mark.to, share));
      group.setAttribute("transform", `translate(${x} ${y}) rotate(${angle})`);
    };
  },
  /** A moment: an arc about a point, counter-clockwise from `start`, `sweep` degrees long, its head at the end. */
  turn(mark, group, place) {
    const [x, y] = place(mark.at), [dx, dy] = mark.shift ?? [0, 0], [rx, ry] = mark.radius;
    const on = (degrees) => [x + dx + rx * Math.cos(degrees * Math.PI / 180), y + dy - ry * Math.sin(degrees * Math.PI / 180)];
    const end = mark.start + mark.sweep, tip = on(end), before = on(end - 14 * 32 / Math.max(rx, ry));
    const points = Array.from({ length: 33 }, (_, i) => on(mark.start + (mark.sweep - 10) * i / 32));
    const length = Math.hypot(tip[0] - before[0], tip[1] - before[1]) || 1;
    const along = [(tip[0] - before[0]) / length, (tip[1] - before[1]) / length];
    const base = [tip[0] - 11 * along[0], tip[1] - 11 * along[1]];
    group.append(shape("path", { d: polyline(points), "stroke-width": 3 }),
      shape("path", { class: "howto-head-of-arrow", d: `${polyline([[base[0] - 7 * along[1], base[1] + 7 * along[0]], tip,
        [base[0] + 7 * along[1], base[1] - 7 * along[0]]])} Z` }));
    return () => {};
  },
  /** A shaft seen from the side: the line painted along it winds as the ends turn, `turn` = [left, right] in degrees. */
  shaft(mark, group, place, scale) {
    const [x, y] = place(mark.at), length = mark.length * scale, r = mark.radius;
    const line = shape("path", { class: "howto-painted", "stroke-width": 2.5 });
    group.append(shape("rect", { x, y: y - r, width: length, height: 2 * r }),
      shape("rect", { class: "howto-shine", x, y: y - r + 5, width: length, height: 7 }), line);
    return (share) => line.setAttribute("d", polyline(Array.from({ length: 25 }, (_, i) => {
      const angle = (mark.turn[0] + (mark.turn[1] - mark.turn[0]) * i / 24) * share * Math.PI / 180;
      return [x + length * i / 24, y - r * Math.sin(angle)];
    })));
  },
  /** The section seen from its end, with a pointer that turns by `angle` degrees from the horizontal. */
  dial(mark, group, place) {
    const [x, y] = place(mark.at), cx = x + mark.shift[0], cy = y + mark.shift[1], r = mark.radius;
    const sector = shape("path", { class: "howto-sector" }), pointer = shape("path", { "stroke-width": 3 });
    group.append(shape("circle", { cx, cy, r }), sector,
      shape("path", { class: "howto-zero", d: `M${cx} ${cy} H${cx + r}`, "stroke-width": 1.5, "stroke-dasharray": "3 4" }), pointer);
    return (share) => {
      const angle = mark.angle * share * Math.PI / 180;
      const end = `${cx + r * Math.cos(angle)} ${cy - r * Math.sin(angle)}`;
      pointer.setAttribute("d", `M${cx} ${cy} L${end}`);
      sector.setAttribute("d", `M${cx} ${cy} L${cx + r} ${cy} A${r} ${r} 0 0 0 ${end} Z`);
    };
  },
  text(mark, group, place) {
    const [x, y] = place(mark.at), [dx, dy] = mark.shift;
    const text = shape("text", { x: x + dx, y: y + dy, "font-size": mark.size ?? 16, "text-anchor": mark.anchor ?? "middle" });
    let lowered = 0;
    for (const [piece, kind] of pieces(mark.text)) {
      const span = shape("tspan", kind ? { "font-size": "72%" } : {});
      const drop = kind === "sub" ? 5 : kind === "sup" ? -7 : 0;
      if (drop !== lowered) span.setAttribute("dy", drop - lowered);
      lowered = drop;
      span.textContent = piece;
      text.append(span);
    }
    group.append(text);
    return () => {};
  },
};

// ------------------------------------------------------------------------------ small tools
function element(name, className = "", attributes = {}) {
  const made = document.createElement(name);
  if (className) made.className = className.trim();
  for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
  return made;
}

function shape(name, attributes = {}) {
  const made = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
  return made;
}

/** "u_{2} = 1" as [["u", ""], ["2", "sub"], [" = 1", ""]]. */
function pieces(text) {
  return text.split(/([_^]\{[^}]*\})/).filter(Boolean).map((piece) =>
    /^[_^]\{/.test(piece) ? [piece.slice(2, -1), piece[0] === "_" ? "sub" : "sup"] : [piece, ""]);
}

/** A text of the scene inside `node`: its subscripts, its exponents and its coloured parts, <ink|text>. */
function rich(node, text) {
  for (const part of text.split(/(<\w+\|[^>]*>)/).filter(Boolean)) {
    const coloured = part.match(/^<(\w+)\|([^>]*)>$/);
    const into = coloured ? element("span", `howto-ink-${coloured[1]}`) : node;
    for (const [piece, kind] of pieces(coloured ? coloured[2] : part)) {
      const held = kind ? element(kind) : null;
      if (held) held.textContent = piece;
      into.append(held ?? piece);
    }
    if (coloured) node.append(into);
  }
  return node;
}

const between = (value) => Math.min(Math.max(value, 0), 1);
const smooth = (value) => { const t = between(value); return t * t * (3 - 2 * t); };
const moved = (from, to, share) => to ? [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share] : from;
const polyline = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
