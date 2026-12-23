/*
 * CAE Fundamentals, the web version: the marks over the mesh, on a 2D canvas above the WebGL one, as the window's painter
 * draws them (cae_lab/gui/scene_view.py): nodes, supports, forces and moments, the theory's shape, the lines of the
 * labels, the axes and the ruler. Sizes are in CSS pixels; `at` says where a position is on the screen.
 */
import { across } from "./scene_geometry.js";

export const TRIAD_AXES = [["X", "--axis-x", "Right"], ["Y", "--axis-y", "Back"], ["Z", "--axis-z", "Top"]];
const MOMENT_RADIUS = 0.3;                        // of a moment's arc, in reference lengths of the bench

function stroke(ctx, points, colour, width, { dash = [], close = false } = {}) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function disc(ctx, [x, y], radius, fill, edge, width) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = width; ctx.stroke(); }
}

/** An arrow's head with its tip at `tip`, coming from `from`. */
function head(ctx, from, tip, colour, length = 11, half = 4) {
  const dx = tip[0] - from[0], dy = tip[1] - from[1], size = Math.hypot(dx, dy) || 1, u = dx / size, v = dy / size;
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(tip[0] - u * length - v * half, tip[1] - v * length + u * half);
  ctx.lineTo(tip[0] - u * length + v * half, tip[1] - v * length - u * half);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
}

/** A nodal force: from its node to `tip`; seen from its end, a disc. */
export function drawForce(ctx, from, tip, colour) {
  const size = Math.hypot(tip[0] - from[0], tip[1] - from[1]);
  if (size < 12) { disc(ctx, from, 5, null, colour, 2.4); disc(ctx, from, 1.8, colour); return; }
  const back = (size - 9) / size;
  stroke(ctx, [from, from.map((v, i) => v + (tip[i] - v) * back)], colour, 2.8);
  head(ctx, from, tip, colour);
}

/** The arc of a moment about its vector, the way the right hand turns: positions from its start to its tip. */
export function momentArc(position, vector, length) {
  const [u, v] = across(vector), radius = MOMENT_RADIUS * length, points = [];
  for (let i = 0; i <= 40; i++) {
    const angle = ((300 * i) / 40) * (Math.PI / 180);
    points.push(position.map((x, k) => x + radius * (Math.cos(angle) * u[k] + Math.sin(angle) * v[k])));
  }
  return points;
}

export function drawMoment(ctx, points, colour) {
  stroke(ctx, points.slice(0, -1), colour, 2.2);
  head(ctx, points[points.length - 4], points[points.length - 1], colour, 10, 4.5);
}

/** A support: the ground under its node and its tube (which movements it stops, its badge and the list say). */
export function drawSupport(ctx, [x, y], colour, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(x - 7, y, 14, 8);
  stroke(ctx, [[x - 7, y], [x + 7, y], [x + 7, y + 8], [x - 7, y + 8]], colour, 1.5, { close: true });
  for (const offset of [-6, 0, 6]) stroke(ctx, [[x + offset, y + 8], [x + offset - 4, y + 13]], colour, 1.5);
}

/** A node: a disc, or a square when it is an intermediate one, in the `colour` a result gives it; the chosen in the accent,
 *  ringed. */
export function drawNode(ctx, point, { intermediate, chosen, hovered, small, colour }, colours) {
  const fill = chosen || hovered ? colours["--accent"] : colour ?? colours["--scene-node"];
  if (intermediate) {
    const half = chosen || hovered ? 4 : small ? 2 : 3;
    ctx.fillStyle = fill;
    ctx.fillRect(point[0] - half, point[1] - half, 2 * half, 2 * half);
    ctx.strokeStyle = colours["--surface"];
    ctx.lineWidth = small ? 1 : 2;
    ctx.strokeRect(point[0] - half, point[1] - half, 2 * half, 2 * half);
  } else {
    disc(ctx, point, chosen || hovered ? 5 : small ? 3 : 3.4, fill, colours["--surface"], small ? 1.5 : 2);
  }
  if (chosen) disc(ctx, point, 10, null, colours["--accent"], 2);
}

/** The theory's deformed shape, dashed in its own ink; `ends`: a ring at both ends of every line, where a beam is compared
 *  (the lines of a shell or a solid are the edges of its faces). */
export function drawTheory(ctx, lines, colour, ends) {
  for (const line of lines) stroke(ctx, line, colour, 1.8, { dash: [7, 6] });
  if (ends) for (const line of lines) for (const end of [line[0], line[line.length - 1]]) disc(ctx, end, 5.5, null, colour, 1.5);
}

/** A coordinate of the theory, on the bench: a dot at its origin, an arrow to its tip, its symbol past it, on a halo of the
 *  scene's deep colour that keeps it in sight over a result (cae_lab/gui/scene_view.py draw_reference_axis). */
export function drawTheoryAxis(ctx, start, end, symbol, colour, halo) {
  const size = Math.hypot(end[0] - start[0], end[1] - start[1]), [u, v] = size < 1 ? [0, -1] : [(end[0] - start[0]) / size, (end[1] - start[1]) / size];
  const along = (by, aside = 0) => [end[0] + u * by - v * aside, end[1] + v * by + u * aside];
  ctx.lineCap = ctx.lineJoin = "round";
  for (const [ink, width] of [[halo, 5], [colour, 2]]) {
    disc(ctx, start, 3.2, ink, ink, width);
    if (size < 1) continue;                       // seen end on: the dot and the symbol only
    stroke(ctx, [start, along(-6)], ink, width);
    stroke(ctx, [along(2), along(-10, 4.5), along(-10, -4.5)], ink, width, { close: true });
    ctx.fillStyle = ink;
    ctx.fill();
  }
  ctx.font = "italic 17px 'STIX Two Math', Cambria, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const [aside, up] = u > 0 ? [v, -u] : [-v, u];      // off the line, to the top of the screen
  const beyond = 8 + 0.6 * Math.max(ctx.measureText(symbol).width, 12), x = end[0] + u * beyond + aside * 9, y = end[1] + v * beyond + up * 9;
  ctx.strokeStyle = halo;
  ctx.lineWidth = 3.5;
  ctx.strokeText(symbol, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(symbol, x, y);
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
}

export function drawLeader(ctx, from, to, colour, dot) {
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) > 1) stroke(ctx, [from, to], colour, 1.2);
  if (dot) disc(ctx, from, 3, colour);
}

/** The global axes at the scene's lower right: {origin, length}. Returns the head of each, for a click. */
export function drawTriad(ctx, axes, { origin, length }, colours, font) {
  const [a, b, depth] = axes, heads = [];
  const order = [0, 1, 2].filter((i) => Math.hypot(a[i], b[i]) > 0.35).sort((i, j) => depth[i] - depth[j]);
  for (const i of order) {
    const [name, token, view] = TRIAD_AXES[i], colour = colours[token];
    const tip = [origin[0] + a[i] * length, origin[1] + b[i] * length], size = Math.hypot(a[i], b[i]);
    const back = [origin[0] - a[i] * length * 0.4, origin[1] - b[i] * length * 0.4];
    stroke(ctx, [origin, back], colour, 1, { dash: [3, 3] });
    disc(ctx, back, 3, colours["--surface"], colour, 1.2);
    stroke(ctx, [origin, [tip[0] - (a[i] / size) * 9, tip[1] - (b[i] / size) * 9]], colour, 2);
    head(ctx, origin, tip, colour, 10, 4.5);
    ctx.font = `600 12px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name, tip[0] + (a[i] / size) * 11, tip[1] + (b[i] / size) * 11);
    heads.push({ view, point: tip });
  }
  disc(ctx, origin, 5, colours["--raised"], colours["--scene-edge"], 1.4);
  return heads;
}

/** The pixels of the ruler: the largest 1, 2 or 5 x 10^k of the bench's unit that fits `most`. */
export function rulerWidth(scale, most) {
  const fits = most / scale, power = 10 ** Math.floor(Math.log10(fits));
  return Math.max(...[1, 2, 5].map((m) => m * power).filter((v) => v <= fits * (1 + 1e-9))) * scale;
}

/** The ruler: the largest 1, 2 or 5 x 10^k millimetres that fits `most` pixels; its box, for the labels. */
export function drawRuler(ctx, scale, { left, bottom, most }, colours, font, language) {
  const width = rulerWidth(scale, most), length = width / scale;
  const colour = colours["--secondary"], write = new Intl.NumberFormat(language, { maximumSignificantDigits: 3, useGrouping: false });
  ctx.fillStyle = colour;
  ctx.fillRect(left, bottom - 5, width / 2, 5);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, bottom - 4.5, width, 4);
  ctx.font = `12px ${font}`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  const texts = [0, length / 2, length].map((value) => write.format(value));
  const room = (ctx.measureText(texts[1]).width + ctx.measureText(texts[2]).width) / 2 + 6;     // the half only where it fits
  texts.forEach((text, i) => { if (i !== 1 || width / 2 > room) ctx.fillText(text, left + (i * width) / 2, bottom - 10); });
  ctx.textAlign = "left";
  ctx.fillText("mm", left + width + 9, bottom);
  return [left - 6, bottom - 24, width + 42, 28];
}
