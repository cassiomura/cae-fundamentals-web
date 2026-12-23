// The laboratory of Chapter 0 as the window draws it (cae_lab/gui/chapter_zero_pictures.py): the step's formula, the spring
// over the element on one x axis, and at the right the step's panel. Every text and number is Python's (`lab`, what
// `chapter` answers); here are only the places. drawScene returns where the hand can pull and where the panel's parts are.
import { arrow, box, disc, faded, FORMULA, ink, KICKER, kicker, LABEL, line, MATH, mix, MONO, TAG, VALUE, widthOf, write } from "./chapter_paint.js";

const MARGIN = 24, GAP = 36, WALL = 46, LOAD_ROOM = 130, DEPTH = [40, -26], DIM = 0.45, FORCE_SCALE = 0.0085, CHIPS = 84, STIFFNESS = 15, ASSEMBLY_GAP = 26;
const REACH = { 1: 625, 2: 895 }, PULLED = { 1: 0.28, 2: 1 }, FACE = { 1: 0, 2: 74, 3: 64 };
const math = { family: MATH }, centred = { family: MATH, anchor: "middle" };
const spring = { A: () => mix("moment", "axis-z", 0.45), B: () => mix("moment", "axis-x", 0.55) };       // each spring's own ink, from step 2 on

// The ink of a part of an equation: "A" or "B" a spring's, "S" quiet, "" the text's.
const inkOf = (key, step) => (key in spring ? (step >= 2 ? spring[key]() : ink("secondary")) : ink(key ? "secondary" : "text"));

export function layoutOf(lab, width, height, withPanel) {
  const { count, dimension } = lab.model, hero = height >= 600 ? 28 : 22, top = 12 + (hero > 22 ? 80 : 66);
  const cardWidth = width >= 1100 ? 392 : 280, cardLeft = withPanel ? width - MARGIN - cardWidth : width;
  const first = top + 128, lowest = height - 154;
  const second = lowest < first + 252 ? Math.max(first + 210, lowest) : first + 252 + (lowest - first - 252) / 2;
  const room = LOAD_ROOM + (dimension === 3 ? DEPTH[0] : 0), area = cardLeft - GAP - MARGIN;
  const scale = Math.max(0.2, Math.min(0.95, (area - WALL - room) / REACH[count]));
  const start = MARGIN + Math.max(0, (area - WALL - REACH[count] * scale - room) / 2), left = start + WALL, [ub, uc] = lab.u;
  const xs = count === 1 ? [left, left + scale * (380 + 160 * ub)] : [left, left + scale * (230 + 60 * ub), left + scale * (630 + 60 * uc)];
  return { width, height, hero, start, scale, xs, cardLeft, first: Math.round(first), second: Math.round(second), middle: Math.round((first + 6 + second) / 2),
           panel: withPanel ? { x: cardLeft, y: 16, width: cardWidth, height: height - 32 } : null };
}

// What the hand can pull: a node or a face, the displacement it moves and the pixels of a millimetre.
export function handlesOf(lab, at) {
  if (!lab.displacements.enabled) return [];
  const { count, dimension } = lab.model, perMm = at.scale * (count === 1 ? 160 : 60), lift = dimension === 3 ? -DEPTH[1] : 0, height = FACE[dimension] || 28;
  return at.xs.slice(1).flatMap((x, index) => [
    { index, perMm, round: true, x: x - 15, y: at.first - 15, width: 30, height: 30 },
    { index, perMm, round: false, x: x - 12, y: at.second - height / 2 - lift - 10, width: 24 + (lift ? DEPTH[0] : 0), height: height + lift + 20 }]);
}

export function drawScene(ctx, lab, at, { tick = 1, handle = null } = {}) {
  const { plan } = lab, { step } = plan, { start, xs, first, second, middle } = at;
  const ground = ctx.createLinearGradient(0, 0, 0, at.height);
  ground.addColorStop(0, ink("view-top"));
  ground.addColorStop(1, ink("view-bottom"));
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, at.width, at.height);
  drawHero(ctx, plan, at, tick);
  line(ctx, [[start, middle], [at.cardLeft - GAP / 2, middle]], "border");
  drawLegend(ctx, plan, kicker(ctx, start, first - 104, plan.spring_caption) + 28, first - 104);
  kicker(ctx, start, middle + 36, plan.element_caption);
  xs.forEach((x, index) => {                             // the same vertical is the same thing: A, B, C across both lanes
    line(ctx, [[x, first - 84], [x, second + 84]], faded("scene-edge", 0.4), 1, { dash: [4, 5] });
    const name = lab.names[index], width = widthOf(ctx, name, LABEL, { bold: true });
    ctx.fillStyle = mix("view-top", "view-bottom", middle / at.height);
    ctx.fillRect(x - width / 2 - 4, middle - 9, width + 8, 16);
    write(ctx, x, middle + 4.5, name, "secondary", LABEL, { bold: true, anchor: "middle" });
  });
  drawSpring(ctx, lab, at);
  drawElement(ctx, lab, at);
  if (handle) {
    const now = handlesOf(lab, at).find((one) => one.index === handle.index && one.round === handle.round);
    if (now?.round) disc(ctx, [now.x + 15, now.y + 15], 11, null, "accent", 2);
    else if (now) box(ctx, now.x + 2, now.y + 2, now.width - 4, now.height - 4, 6, null, "accent", 2);
  }
  return step;
}

function drawHero(ctx, plan, at, tick) {
  const [caption, formula] = plan.hero, room = at.cardLeft - GAP - at.start;
  kicker(ctx, at.start, 34, caption, "accent");
  let size = at.hero;
  while (size > 16 && widthOf(ctx, `${formula} \u2713`, size, math) > room) size -= 1;
  const right = write(ctx, at.start, 46 + size, formula, "text", size, math);
  if (plan.step >= 2 && plan.settled) write(ctx, right + 10, 46 + size, "\u2713", faded("ready", tick), size, math);
}

function drawLegend(ctx, plan, x, y) {
  arrow(ctx, [x, y - 4], [x + 24, y - 4], "amber", 3, 9);
  const next = write(ctx, x + 30, y + 1, plan.applied, "amber", FORMULA, math) + 20, green = faded("ready", PULLED[plan.step]);
  arrow(ctx, [next + 24, y - 4], [next, y - 4], green, 3, 9);
  write(ctx, next + 30, y + 1, plan.internal, green, FORMULA, math);
}

function wall(ctx, x, y, height) {
  ctx.fillStyle = ink("pill");
  ctx.fillRect(x - 18, y - height / 2, 12, height);
  for (let i = 0; i < 4; i += 1) { const top = y - height / 2 + 6 + (i * height) / 4; line(ctx, [[x - 18, top], [x - 30, top + 10]], "disabled", 1.5); }
}

function coil(ctx, x0, x1, y, colour) {
  const length = x1 - x0, lead = Math.min(12, length / 6), width = (length - 2 * lead) / 8, points = [[x0, y], [x0 + lead, y]];
  for (let i = 0; i < 8; i += 1) { const from = x0 + lead + i * width; points.push([from + width / 4, y - 13], [from + (3 * width) / 4, y + 13], [from + width, y]); }
  line(ctx, [...points, [x1, y]], colour, 3, { round: true });
}

function drawSpring(ctx, lab, at) {
  const { plan, forces, pulled } = lab, { xs, scale, first: y } = at, { count } = lab.model, green = faded("ready", PULLED[plan.step]);
  wall(ctx, xs[0], y, 70);
  for (let i = 0; i < count; i += 1) {
    const a = xs[i] + 7, b = xs[i + 1] - 7, key = "AB"[i];
    coil(ctx, a, b, y, plan.step >= 2 ? inkOf(key, 2) : "steel-line");
    let name = (a + b) / 2;
    if (i > 0) {                                         // clear of the load of the node before, which rides over this coil
      const taken = xs[i] + forces[i - 1] * FORCE_SCALE * scale + 8 + widthOf(ctx, plan.forces_spring[i - 1], TAG, math), half = widthOf(ctx, plan.spring_names[i], FORMULA, math) / 2;
      name = Math.min(Math.max(name, taken + 8 + half), b - half - 2);
    }
    write(ctx, name, y - 24, plan.spring_names[i], inkOf(key, plan.step), FORMULA, centred);
  }
  for (const x of xs) disc(ctx, [x, y], 6, "scene-node");
  for (let i = 0; i < count; i += 1) {
    const x = xs[i + 1], length = forces[i] * FORCE_SCALE * scale;
    if (i < count - 1) {
      line(ctx, [[x, y - 7], [x, y - 24]], "amber");
      arrow(ctx, [x, y - 24], [x + length, y - 24], "amber");
      write(ctx, x + length + 8, y - 19, plan.forces_spring[i], "amber", TAG, math);
    } else {
      arrow(ctx, [x + 9, y], [x + 9 + length, y], "amber", 3.5, 13);
      write(ctx, x + 17 + length, y + 5, plan.forces_spring[i], "amber", TAG, math);
    }
    const reach = pulled[i] * FORCE_SCALE * scale;
    if (Math.abs(reach) > 14) arrow(ctx, [x, y + 30], [x - reach, y + 30], green);
    write(ctx, x, y - 52, plan.u_spring[i], "accent", TAG, centred);
  }
  drawBalance(ctx, lab, at, y + 62, plan.balance_spring, plan.equations_spring);
  write(ctx, xs[0] - 22, y + 62 + (plan.step >= 2 ? 48 : 0), plan.support_spring, "secondary", TAG, math);
}

// Under each loaded node: its slope of the energy, quiet, in step 1; its equation, boxed, in step 2. Neighbours never overlap.
function drawBalance(ctx, lab, at, y, readings, equations) {
  const xs = at.xs.slice(1), { step } = lab.plan;
  if (step === 1) { xs.forEach((x, i) => write(ctx, x, y, readings[i][0], faded(readings[i][1] ? "ready" : "secondary", DIM), TAG, centred)); return; }
  const limit = at.cardLeft - 8;
  let size = VALUE;
  const measure = () => equations.map((one) => Math.max(one.parts.reduce((sum, [text]) => sum + widthOf(ctx, text, size, math), 0), widthOf(ctx, one.numbers, size - 0.5, math)) + 20);
  let widths = measure();
  while (size > 9 && widths.reduce((a, b) => a + b + 8, -8) > limit - MARGIN) { size -= 0.5; widths = measure(); }
  let centres = [...xs];
  for (let i = 1; i < centres.length; i += 1) {
    const overlap = centres[i - 1] + widths[i - 1] / 2 + 8 - (centres[i] - widths[i] / 2);
    if (overlap > 0) { centres[i - 1] -= overlap / 2; centres[i] += overlap / 2; }
  }
  const over = centres.at(-1) + widths.at(-1) / 2 - limit;
  if (over > 0) centres = centres.map((centre) => centre - over);
  const under = MARGIN - (centres[0] - widths[0] / 2);
  if (under > 0) centres = centres.map((centre) => centre + under);
  equations.forEach((equation, i) => {
    const left = centres[i] - widths[i] / 2, wide = equation.parts.reduce((sum, [text]) => sum + widthOf(ctx, text, size, math), 0);
    box(ctx, left, y - 17, widths[i], 44, 6, "surface", faded(equation.balanced ? "ready" : "field-border", 0.85));
    equation.parts.reduce((x, [text, key]) => write(ctx, x, y, text, inkOf(key, step), size, math), centres[i] - wide / 2);
    write(ctx, centres[i], y + 19, equation.numbers, equation.balanced ? "ready" : "text", size - 0.5, centred);
  });
}

function drawElement(ctx, lab, at) {
  const { plan, forces, pulled } = lab, { count, dimension } = lab.model, { xs, scale, second: y } = at, height = FACE[dimension], bar = dimension === 1;
  const share = lab.face_nodes, green = faded("ready", PULLED[plan.step]), back = ([px, py]) => [px + DEPTH[0], py + DEPTH[1]];
  const face = (points, fill, width) => line(ctx, points, "scene-edge", width, { closed: true, fill });
  if (bar) wall(ctx, xs[0], y, 70);
  for (let i = 0; i < count; i += 1) {
    const x0 = xs[i], x1 = xs[i + 1];
    if (bar) {
      line(ctx, [[x0 + 5, y], [x1 - 5, y]], "steel-line", i === 0 ? 12 : 8, { round: true });
      write(ctx, (x0 + x1) / 2, y + 30, plan.piece_names[i], "secondary", LABEL, { anchor: "middle" });
      continue;
    }
    const front = [[x0, y - height / 2], [x1, y - height / 2], [x1, y + height / 2], [x0, y + height / 2]];
    if (dimension === 3) {
      face([back(front[0]), back(front[1]), front[1], front[0]], mix("steel", "text", 0.08), 1.2);
      if (i === count - 1) face([front[1], back(front[1]), back(front[2]), front[2]], mix("steel", "deep", 0.3), 1.2);
    }
    face(front, i === 0 ? "steel" : mix("steel", "deep", 0.12), 1.6);
    let name = plan.piece_names[i];
    if (widthOf(ctx, name, LABEL) > x1 - x0 - 20) name = name.split(" ").at(-1);
    write(ctx, x0 + 10, y - height / 2 + 22, name, "prose", LABEL);
  }
  // A face's nodes, back to front, and whether each is seen
  const nodesOf = (x) => {
    if (bar) return [[[x, y], true]];
    const top = [x, y - height / 2], bottom = [x, y + height / 2], near = [[top, true], [bottom, true]];
    return dimension === 2 ? near : [[back(top), true], [back(bottom), x === xs.at(-1)], ...near];
  };
  for (const x of xs) for (const [point, seen] of nodesOf(x)) if (seen) disc(ctx, point, 4.5, "scene-node");
  if (!bar) {
    for (const [[x, py]] of nodesOf(xs[0]).slice(-2)) {  // rollers: ux = 0 on face A
      disc(ctx, [x - 10, py], 4, null, "disabled", 1.5);
      line(ctx, [[x - 16, py - 9], [x - 16, py + 9]], "disabled", 2);
    }
  }
  const lift = dimension === 3 ? -DEPTH[1] : 0, below = y + Math.max(height / 2, 22) + 40, larger = bar ? 1 : 1.6;
  for (let i = 0; i < count; i += 1) {
    const x = xs[i + 1];
    for (const [[px, py], seen] of nodesOf(x)) {
      const inside = bar && i < count - 1, from = inside ? [px, py - 24] : [px + 8, py], colour = seen ? "amber" : faded("amber", 0.45);
      if (inside) line(ctx, [[px, py - 7], from], "amber");
      const end = [from[0] + Math.max(26, (forces[i] / share) * FORCE_SCALE * scale * larger), from[1]];
      arrow(ctx, from, end, colour);
      const text = plan.forces_element[i], width = widthOf(ctx, text, VALUE, math);
      box(ctx, end[0] + 3, end[1] - 7, width + 6, VALUE + 5, 3, faded("surface", 0.82));
      write(ctx, end[0] + 6, end[1] + 5, text, colour, VALUE, math);
      const back2 = (pulled[i] / share) * FORCE_SCALE * scale * larger;
      if (seen && Math.abs(back2) > 13 && (bar || px === x)) arrow(ctx, [px - 3, py + 13], [px - 3 - back2, py + 13], green, 2.5, 11);
    }
    write(ctx, x, y - height / 2 - lift - (bar ? 24 : 0) - 36, plan.u_element[i], "accent", TAG, centred);
  }
  drawBalance(ctx, lab, at, below, plan.balance_element, plan.equations_element);
  write(ctx, xs[0] - 22, below + (plan.step >= 2 ? 48 : 0), plan.support_element, "secondary", TAG, math);
}

// ---------------------------------------------------------------- the step's panel
const inlineRows = (ctx, plan, width) => plan.stiffness.every((row) => row.parts.reduce((sum, [text]) => sum + widthOf(ctx, text, STIFFNESS, math), 0) + 30
  + widthOf(ctx, row.note, LABEL) + widthOf(ctx, row.value, STIFFNESS, { family: MONO }) <= width - 40);
const stiffnessHeight = (plan, inline) => 34 + (Math.max(1, plan.stiffness.length) - 1) * (inline ? 28 : 44) + (inline ? 10 : 24);
const assemblyHeight = ({ labels, lines }) => 34 + 96 + 48 * labels.length + 78 + 20 * Math.max(0, lines.length - 1) + 8;

// How tall the reckoning is, and the plot over it: as tall as the step leaves room for (0: too little).
export function panelLayout(ctx, plan, panel) {
  const inline = inlineRows(ctx, plan, panel.width), content = plan.step === 1 ? 226 : stiffnessHeight(plan, inline) + ASSEMBLY_GAP + assemblyHeight(plan.assembly);
  const room = Math.min(plan.step === 1 ? 330 : 160, panel.height - 66 - content - CHIPS), plot = room >= 100 ? room : 0;
  const top = panel.y + 44 + (plot ? plot + 22 : 16);
  return { inline, content, plot, top, scale: Math.max(0.4, Math.min(1, (panel.y + panel.height - CHIPS - 4 - top) / content)), chips: panel.y + panel.height - CHIPS + 40 };
}
export const naturalPanel = (ctx, plan, width) => 66 + (plan.step === 1 ? 250 : 160) + (plan.step === 1 ? 226 : stiffnessHeight(plan, inlineRows(ctx, plan, width)) + ASSEMBLY_GAP + assemblyHeight(plan.assembly)) + CHIPS + 6;

export function drawPanel(ctx, lab, panel) {
  const { plan } = lab, { x, y, width, height } = panel, at = panelLayout(ctx, plan, panel), foot = y + height - CHIPS + 8;
  box(ctx, x, y, width, height, 12, "card", "border");
  kicker(ctx, x + 20, y + 30, plan.panel_title);
  if (plan.step === 1) drawEnergy(ctx, plan, panel, at.top);
  else {
    ctx.save();
    ctx.translate(x, at.top);
    ctx.scale(at.scale, at.scale);
    const wide = width / at.scale, next = stiffnessHeight(plan, at.inline) + ASSEMBLY_GAP;
    drawStiffness(ctx, plan, wide, at.inline);
    kicker(ctx, 20, next, plan.assembly_title);
    line(ctx, [[20, next + 10], [wide - 20, next + 10]], "border");
    drawAssembly(ctx, plan.assembly, wide, next + 34);
    ctx.restore();
  }
  line(ctx, [[x + 20, foot], [x + width - 20, foot]], "border");
  kicker(ctx, x + 20, foot + 22, plan.element_title);
}

function drawEnergy(ctx, plan, { x, width }, y) {
  const columns = [x + 20, x + 60, x + 60 + (width - 80) / 2];
  kicker(ctx, columns[1], y, plan.spring_caption);
  kicker(ctx, columns[2], y, plan.element_caption);
  line(ctx, [[x + 20, y + 10], [x + width - 20, y + 10]], "border");
  plan.energy_spring.forEach((one, i) => {
    const at = y + 42 + i * 54;
    write(ctx, columns[0], at, one[0], "secondary", 17, math);
    for (const [column, [, formula, value, colour]] of [[columns[1], one], [columns[2], plan.energy_element[i]]]) {
      write(ctx, column, at, value.replace(/ J$/, ""), colour || "text", colour ? 17 : 16, { bold: Boolean(colour), family: MONO });
      write(ctx, column, at + 19, formula, "secondary", LABEL, math);
    }
    if (i === 1) line(ctx, [[x + 20, at + 30], [x + width - 20, at + 30]], "border");
  });
}

function drawStiffness(ctx, plan, width, inline) {
  kicker(ctx, 20, 0, plan.stiffness_title);
  write(ctx, width - 20, 0, "N/mm", "secondary", LABEL, { anchor: "end" });
  line(ctx, [[20, 10], [width - 20, 10]], "border");
  plan.stiffness.forEach((row, i) => {
    const y = 34 + i * (inline ? 28 : 44), right = row.parts.reduce((x, [text, key]) => write(ctx, x, y, text, inkOf(key, 2), STIFFNESS, math), 20);
    write(ctx, width - 20, y, row.value, "text", STIFFNESS, { family: MONO, anchor: "end" });
    if (inline) write(ctx, right + 14, y, row.note, "secondary", LABEL);
    else write(ctx, 20, y + 18, row.note, "secondary", LABEL);
  });
}

// A small matrix in brackets, each entry a list of [text, colour]; returns its width.
function matrix(ctx, x, y, rows, cell, size, { labels = [], dim = false, lit = [] } = {}) {
  const height = 24 * rows.length, left = x + (labels.length ? 16 : 0), width = cell * rows[0].length;
  for (const row of lit) { ctx.fillStyle = ink("selected"); ctx.fillRect(left + 2, y + 3 + 24 * row, width + 4, 22); }
  labels.forEach((name, i) => write(ctx, x, y + 17 + 24 * i, name, "secondary", KICKER, { bold: true }));
  for (const [side, tip] of [[left, 4], [left + width + 8, -4]]) line(ctx, [[side + tip, y + 2], [side, y + 2], [side, y + height + 2], [side + tip, y + height + 2]], "secondary", 1.2);
  rows.forEach((row, i) => row.forEach((entry, j) => {
    const total = entry.reduce((sum, [text]) => sum + widthOf(ctx, text, size, math), 0);
    entry.reduce((at, [text, colour]) => write(ctx, at, y + 17 + 24 * i, text, dim && i === 0 ? faded(colour, DIM) : colour, size, math), left + 4 + cell * j + cell / 2 - total / 2);
  }));
  return left - x + width + 8;
}

function drawAssembly(ctx, plan, wide, y) {
  const x = 20, narrow = wide < 392, coloured = (entry) => entry.map(([text, key]) => [text, inkOf(key, 2)]), last = plan.labels.length;
  write(ctx, x, y, "[k]<sub>e</sub>", "secondary", LABEL, math);
  let at = x;
  plan.pieces.forEach(([name, nodes, key], i) => {
    const k = `k<sub>${key}</sub>`, colour = inkOf(key, 2), one = [[k, colour]], minus = [[`\u2212${k}`, colour]];
    const width = matrix(ctx, at, y + 10, [[one, minus], [minus, one]], narrow ? 40 : 44, VALUE, { labels: nodes });
    write(ctx, at + 16 + (width - 16) / 2, y + 76, name, colour, VALUE, centred);
    if (i < plan.pieces.length - 1) write(ctx, at + width + 14, y + 40, "+", "text", 18, centred);
    at += width + 28;
  });
  y += 96;
  write(ctx, x, y, "[K] = \u03a3<sub>e</sub> [k]<sub>e</sub>", "secondary", LABEL, math);
  matrix(ctx, x, y + 10, plan.symbols.map((row) => row.map(coloured)), narrow ? 72 : 96, VALUE, { labels: plan.labels });
  y += 24 * last + 44;
  write(ctx, x, y, "[K]{u} = {F}", "secondary", LABEL, math);
  let size = 12.5, cells = [58, 46, 58];
  const needed = 58 + 58 * last + 46 + 58, room = wide - 40;
  if (needed > room) { const share = (room - 58) / (needed - 58); size = Math.max(9.5, 12.5 * share); cells = cells.map((cell) => cell * share); }
  let width = matrix(ctx, x, y + 10, plan.matrix.map((row) => row.map((text) => [[text, ink("text")]])), cells[0], size, { labels: plan.labels, dim: true, lit: plan.lit });
  at = x + width + 8;
  width = matrix(ctx, at, y + 10, plan.u.map((text, i) => [[[text, ink(i ? "accent" : "secondary")]]]), cells[1], size, { dim: true });
  write(ctx, at + width + 8, y + 16 + 12 * last, "=", "text", 15, centred);
  matrix(ctx, at + width + 18, y + 10, plan.result.map(([text, ok]) => [[[text, ink(ok ? "ready" : "text")]]]), cells[2], size, { dim: true });
  y += 24 * last + 34;
  plan.lines.forEach((text, i) => write(ctx, x, y + 20 * i, text, "secondary", VALUE, math));
}
