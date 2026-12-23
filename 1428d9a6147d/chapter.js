// Chapter 0, "Why [K]{u} = {F}?": the laboratory behind the cover's theory card, laid out as a bench. Python keeps the state
// and writes every number and sentence (web/bridge_chapter.py); the page asks for each change and draws the answer.
import { sheet } from "./chapter_paint.js";
import { drawPlot, VIEWS } from "./chapter_plot.js";
import { drawPanel, drawScene, handlesOf, layoutOf, naturalPanel, panelLayout } from "./chapter_scene.js";
import { modelTile, springPicture } from "./chapter_tiles.js";
import { button, iconButton } from "./controls.js";
import { el, icon } from "./dom.js";

// "u<sub>B</sub> (mm)" as elements
const typeset = (marked) => marked.split(/(<sub>.*?<\/sub>)/).filter(Boolean).map((one) => (one.startsWith("<sub>") ? el("sub", { text: one.slice(5, -6) }) : one));
const inside = (one, x, y) => x >= one.x && x <= one.x + one.width && y >= one.y && y <= one.y + one.height;

// options: {ask(fields), mode(), reducedMotion, words: {locked, close}, onClose}
export function mountChapter(root, options) {
  const { ask, mode, reducedMotion, words, onClose } = options;
  const energies = {}, turn = {};                        // what is sent once for each number of elements; the view of the bowl
  let lab = null, at = null, wasSettled = true, tick = 1, ticking = 0, playing = 0, sliding = null, pulling = null, hovered = null;
  let retold = false;                                    // another language: the energies are asked for again, with its numbers

  const act = (action, fields = {}) => ask({ act: action, ...fields, drawn: energies[lab?.model.count] && !retold ? lab.model.count : null });
  const stop = () => { cancelAnimationFrame(playing); playing = 0; };
  const choose = (action, fields) => { stop(); act(action, fields); };

  // ---------------------------------------------------------------- the page, built once
  const title = el("h1", {}), subtitle = el("p", {}), back = iconButton({ name: "chapter-back", label: "", picture: "back", onPress: close });
  const stages = [1, 2].map((step) => el("button", { type: "button", class: "stage", data: { key: `chapter-step:${step}` }, on: { click: () => choose("step", { step }) } },
    el("span", { class: "stage-disc", "aria-hidden": "true" }), el("span", { class: "stage-name" }), el("span", { class: "only-heard" })));
  const tiles = [1, 2].flatMap((count) => [1, 2, 3].map((dimension) => el("button", {
    type: "button", role: "radio", class: "model-tile", data: { key: `model:${count}:${dimension}` }, on: { click: () => { if (count !== lab.model.count || dimension !== lab.model.dimension) choose("model", { count, dimension }); } } }, modelTile(count, dimension))));
  const heading = () => el("h2", {});
  const modelTitle = heading(), modelName = el("p", { class: "model-name" }), movesTitle = heading(), whyTitle = heading();
  const grid = el("div", { class: "model-grid", role: "radiogroup", on: { keydown: moveTile } }, el("i"), ...["1D", "2D", "3D"].map((text) => el("span", { text })),
    el("span", { text: "1\u00d7" }), ...tiles.slice(0, 3), el("span", { text: "2\u00d7" }), ...tiles.slice(3));
  const sliders = [0, 1].map((index) => {
    const name = el("label", { for: `chapter-u${index}`, class: "slider-name" }), value = el("output", { for: `chapter-u${index}` });
    const input = el("input", { type: "range", id: `chapter-u${index}`, min: "0", data: { key: `slider:${index}` }, on: {
      pointerdown: () => { sliding = index; }, pointerup: () => { sliding = null; }, pointercancel: () => { sliding = null; },
      input: () => { const row = lab.displacements.rows[index]; choose("pull", { index, value: Number(input.value) * row.step }); } } });
    return { name, input, value, row: el("div", { class: "slider-row" }, name, input, value) };
  });
  const why = el("ol", { class: "why" });
  const primary = button({ name: "chapter-main", label: "", look: "main", onPress: () => (lab.steps[1].state === "locked" ? find() : choose("step", { step: 2 })) });
  const again = button({ name: "chapter-again", label: "", picture: "restore", onPress: () => choose("restart") });
  const canvas = el("canvas", { role: "img" }), panelCanvas = el("canvas", { class: "panel-canvas", "aria-hidden": "true" }), plot = el("canvas", { class: "plot-canvas", role: "img" });
  const chips = el("div", { class: "chips-of-element" }), matrix = el("section", { class: "matrix-panel", hidden: true });
  const lanes = el("div", { class: "chapter-lanes", data: { sideways: "" } }, canvas), panel = el("div", { class: "chapter-panel" }, panelCanvas, plot, chips);
  const scene = el("section", { class: "chapter-scene" }, lanes, panel, matrix), status = el("span"), units = el("span");
  root.replaceChildren(
    el("div", { class: "head" }, back, el("div", { class: "bench-name" }, el("span", { class: "bench-icon" }, springPicture()), el("div", {}, title, subtitle)), el("nav", { class: "stages chapter-stages" }, el("ol", {}, ...stages.map((one) => el("li", {}, one))))),
    el("section", { class: "chapter-column" }, el("div", { class: "chapter-controls" }, el("section", {}, modelTitle, grid, modelName), el("section", {}, movesTitle, ...sliders.map((one) => one.row)), el("section", {}, whyTitle, why)),
      el("div", { class: "chapter-foot" }, primary, again)),
    scene, el("footer", { class: "status" }, status, units));

  function moveTile(event) {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (!step) return;
    event.preventDefault();
    const { count, dimension } = lab.model, next = [Math.min(2, Math.max(1, count + step[0])), Math.min(3, Math.max(1, dimension + step[1]))];
    const tile = tiles[(next[0] - 1) * 3 + next[1] - 1];
    tile.focus();
    tile.click();
  }

  // ---------------------------------------------------------------- the ball rolls to the bottom
  function find() {
    stop();
    act("find");
  }
  function roll(duration) {
    const began = performance.now();
    const frame = () => {
      const share = reducedMotion ? 1 : Math.min(1, (performance.now() - began) / duration);
      act("descend", { share });
      playing = share < 1 ? requestAnimationFrame(frame) : 0;
    };
    frame();
  }

  // ---------------------------------------------------------------- what Python answered
  function show(answer) {
    const { count } = answer.model;
    if (answer.energy) {
      if (retold) for (const one of Object.keys(energies)) delete energies[one];
      retold = false;
      energies[count] = answer.energy;
    }
    lab = answer;
    if (energies[count].kind === "bowl") turn.azimuth === undefined && Object.assign(turn, { azimuth: energies[count].azimuth, elevation: energies[count].elevation });
    write();
    settle();
    draw();
    if (answer.descent) roll(answer.descent);
  }

  function write() {
    const { model, displacements, plan } = lab;
    title.textContent = lab.title;
    subtitle.textContent = lab.subtitle;
    for (const name of ["aria-label", "title"]) back.setAttribute(name, lab.back);
    stages.forEach((one, i) => {
      const { label, state } = lab.steps[i], locked = state === "locked";
      one.dataset.state = state;
      one.parentElement.dataset.state = state;
      one.disabled = locked;
      if (state === "current") one.setAttribute("aria-current", "step"); else one.removeAttribute("aria-current");
      one.children[0].replaceChildren(locked ? icon("lock") : String(i + 1));
      one.children[1].textContent = label;
      one.children[2].textContent = locked ? words.locked() : "";
    });
    modelTitle.textContent = model.title;
    modelName.textContent = model.name;
    grid.setAttribute("aria-label", model.title);
    tiles.forEach((tile, i) => {
      const chosen = i === (model.count - 1) * 3 + model.dimension - 1, name = model.names[Math.floor(i / 3)][i % 3];
      tile.setAttribute("aria-checked", String(chosen));
      tile.setAttribute("aria-label", name);
      tile.tabIndex = chosen ? 0 : -1;
    });
    movesTitle.textContent = displacements.title;
    sliders.forEach(({ name, input, value, row }, i) => {
      const one = displacements.rows[i];
      row.hidden = !one;
      if (!one) return;
      name.replaceChildren(...typeset(one.name));
      Object.assign(input, { max: String(Math.round(one.end / one.step)), disabled: !displacements.enabled });
      if (sliding !== i) input.value = String(Math.round(one.value / one.step));
      input.setAttribute("aria-label", one.label);
      input.setAttribute("aria-valuetext", one.text);
      value.textContent = one.text;
    });
    whyTitle.textContent = lab.why.title;
    why.replaceChildren(...lab.why.rows.map((one, i) => el("li", { data: { lit: String(one.lit) } }, el("i", { "aria-hidden": "true", text: String(i + 1) }), el("strong", {}, ...typeset(one.formula)), el("span", {}, ...typeset(one.caption)))));
    primary.querySelector("span").textContent = lab.primary;
    primary.disabled = !displacements.enabled;
    again.querySelector("span").textContent = lab.again;
    status.textContent = lab.status;
    units.textContent = lab.units;
    for (const [picture, { name, said }] of [[canvas, lab.scene], [plot, lab.plot]]) picture.setAttribute("aria-label", `${name}. ${said}`);
    writeChips(plan);
    writeMatrix(plan.matrix);
  }

  function writeChips(plan) {
    const opened = plan.matrix?.key ?? null;
    if (chips.childElementCount === 0) chips.append(...plan.element_matrices.map(([, , key]) => el("button", { type: "button", class: "matrix-chip", data: { key: `matrix:${key}` }, on: { click: () => act("matrix", { key }) } }, el("b"), el("small"))));
    plan.element_matrices.forEach(([name, size], i) => {
      const chip = chips.children[i], [, , key] = plan.element_matrices[i];
      chip.children[0].textContent = name;
      chip.children[1].textContent = size;
      chip.dataset.hot = String(key === opened || plan.step === 2);
      chip.setAttribute("aria-expanded", String(key === opened));
    });
  }

  let written = "";
  function writeMatrix(plan) {
    const text = JSON.stringify(plan), before = matrix.dataset.shown;
    if (text === written) return;
    written = text;
    matrix.hidden = !plan;
    matrix.dataset.shown = plan?.key ?? "";
    if (!plan) return;
    const old = matrix.querySelector(".matrix-numbers"), place = old && before === plan.key ? [old.scrollLeft, old.scrollTop] : [0, 0], focused = matrix.contains(document.activeElement);
    const table = el("table", {}, el("thead", {}, el("tr", {}, el("td"), ...plan.labels.map((name) => el("th", { scope: "col" }, ...typeset(name))))),
      el("tbody", {}, ...plan.rows.map((row, i) => el("tr", { data: { lit: String(plan.lit.includes(i)) } }, el("th", { scope: "row" }, el("i", { text: String(i + 1) }), ...typeset(plan.labels[i])),
        ...row.map(([text2, sign]) => el("td", { data: { sign: String(sign) }, text: text2 }))))));
    const numbers = el("div", { class: "matrix-numbers", tabindex: "0", role: "region", "aria-label": plan.title.replace(/<.*?>/g, ""), data: { sideways: "" } }, table), [footer, ok] = plan.footer;
    matrix.replaceChildren(el("header", {}, el("h2", {}, ...typeset(plan.title)), el("p", { text: plan.heading }), iconButton({ name: "matrix-close", label: words.close(), picture: "close", look: "square bare", onPress: () => act("matrix", { key: null }) })),
      el("p", { class: "matrix-facts", text: plan.facts }), numbers, footer ? el("p", { class: "matrix-row", data: { ok: String(ok) } }, ...typeset(footer)) : "");
    [numbers.scrollLeft, numbers.scrollTop] = place;
    const row = plan.lit.length ? table.tBodies[0].rows[plan.lit[0]] : null;
    if (row && (row.offsetTop < numbers.scrollTop + 22 || row.offsetTop + row.offsetHeight > numbers.scrollTop + numbers.clientHeight)) numbers.scrollTop = row.offsetTop - numbers.clientHeight / 2;
    if (focused) matrix.querySelector("button").focus({ preventScroll: true });
  }

  // The check beside the formula appears as the bottom is reached, and goes at once.
  function settle() {
    const { settled } = lab.plan;
    if (settled && !wasSettled && !reducedMotion) {
      const began = performance.now();
      cancelAnimationFrame(ticking);
      const frame = () => { tick = 1 - (1 - Math.min(1, (performance.now() - began) / 200)) ** 5; draw(); if (tick < 1) ticking = requestAnimationFrame(frame); };
      tick = 0;
      ticking = requestAnimationFrame(frame);
    } else if (!settled) { cancelAnimationFrame(ticking); tick = 1; }
    wasSettled = settled;
  }

  // ---------------------------------------------------------------- the pictures
  function draw() {
    if (!lab || root.hidden) return;
    const phone = mode() === "phone", { width, height } = (phone ? canvas : scene).getBoundingClientRect();
    if (width < 50 || height < 50) return;
    at = layoutOf(lab, width, height, !phone);
    drawScene(sheet(canvas, width, height), lab, at, { tick, handle: pulling?.handle ?? hovered });
    let box = at.panel, ctx = null;
    if (phone) {
      const wide = panel.clientWidth;
      ctx = panelCanvas.getContext("2d");
      box = { x: 0.5, y: 0.5, width: wide - 1, height: Math.round(naturalPanel(ctx, lab.plan, wide - 1)) };
      panelCanvas.style.height = `${box.height + 1}px`;
      ctx = sheet(panelCanvas, wide, box.height + 1);
    } else ctx = canvas.getContext("2d");
    drawPanel(ctx, lab, box);
    placeParts(ctx, box, phone);
  }

  function placeParts(ctx, box, phone) {
    const energy = energies[lab.model.count], view = VIEWS[energy.kind], { plot: room, chips: top } = panelLayout(ctx, lab.plan, box), offset = phone ? 0 : box.x;
    plot.hidden = room === 0;
    if (room) {
      const wide = Math.min(box.width - 32, (room * view[0]) / view[1]);
      Object.assign(plot.style, { left: `${offset + (box.width - wide) / 2}px`, top: `${box.y + 40}px`, width: `${wide}px`, height: `${room}px` });
      plot.dataset.turns = String(energy.kind === "bowl");
      drawPlot(sheet(plot, wide, room), energy, lab.ball, turn, wide, room);
    }
    Object.assign(chips.style, { left: `${offset + 20}px`, top: `${top}px` });
    if (phone) matrix.removeAttribute("style");
    else Object.assign(matrix.style, { right: `${at.width - at.cardLeft + 14}px`, top: `${at.middle + 10}px`, maxWidth: `${at.cardLeft - 14 - Math.max(8, at.start - 20)}px`, maxHeight: `${at.height - at.middle - 22}px` });
  }

  // ---------------------------------------------------------------- the hand
  const placeOf = (event) => { const area = canvas.getBoundingClientRect(); return [event.clientX - area.left, event.clientY - area.top]; };
  const handleAt = (event) => handlesOf(lab, at).find((one) => inside(one, ...placeOf(event))) ?? null;
  const same = (a, b) => a?.index === b?.index && a?.round === b?.round;
  canvas.addEventListener("pointerdown", (event) => {
    const handle = lab && event.button === 0 ? handleAt(event) : null;
    if (!handle) return;
    pulling = { handle, from: event.clientX, value: lab.u[handle.index] };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
    draw();
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!lab || !at) return;
    if (pulling) { choose("pull", { index: pulling.handle.index, value: pulling.value + (event.clientX - pulling.from) / pulling.handle.perMm }); return; }
    const handle = handleAt(event);
    if (same(handle, hovered)) return;
    hovered = handle;
    canvas.style.cursor = handle ? "grab" : "";
    draw();
  });
  const drop = (event) => { if (!pulling) return; pulling = null; hovered = event.type === "pointerup" && event.pointerType === "mouse" ? handleAt(event) : null; canvas.style.cursor = hovered ? "grab" : ""; draw(); };
  for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, drop);
  canvas.addEventListener("pointerleave", () => { if (!pulling && hovered) { hovered = null; draw(); } });
  let orbit = null;
  plot.addEventListener("pointerdown", (event) => { if (plot.dataset.turns !== "true" || event.button !== 0) return; orbit = [event.clientX, event.clientY, turn.azimuth, turn.elevation]; plot.setPointerCapture(event.pointerId); });
  plot.addEventListener("pointermove", (event) => {
    if (!orbit) return;
    turn.azimuth = orbit[2] + (event.clientX - orbit[0]) * 0.6;
    turn.elevation = Math.min(80, Math.max(12, orbit[3] + (event.clientY - orbit[1]) * 0.4));
    draw();
  });
  for (const name of ["pointerup", "pointercancel"]) plot.addEventListener(name, () => { orbit = null; });

  // ---------------------------------------------------------------- the keys, the size, the end
  function keys(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !lab || event.target.matches?.("select") || document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") { if (lab.plan.matrix) act("matrix", { key: null }); else close(); }
    else if (event.key === "1" || event.key === "2") choose("step", { step: Number(event.key) });
    else return;
    event.preventDefault();
  }
  document.addEventListener("keydown", keys);
  const watch = new ResizeObserver(draw);
  watch.observe(scene);
  document.fonts?.ready.then(draw);
  document.fonts?.load('15px "STIX Two Math"').then(draw, () => {});
  act("show");

  function dispose() {
    stop();
    cancelAnimationFrame(ticking);
    watch.disconnect();
    document.removeEventListener("keydown", keys);
    root.replaceChildren();
  }
  function close() { dispose(); onClose(); }
  return { show, dispose, close, again: () => { stop(); retold = true; act("show"); }, focus: () => back.focus({ preventScroll: true }) };
}
