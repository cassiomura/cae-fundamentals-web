// The energy of Chapter 0: the parabola of one spring, or the bowl of two as a surface the hand turns. The curves, the
// surface with its colours, the contours and the ball come from Python (web/bridge_chapter.py); here they are only
// projected, in parallel, as the window does (cae_lab/gui/chapter_zero_pictures.py, EnergyPlot).
import { arrow, box, disc, faded, ink, LABEL, line, MATH, widthOf, write } from "./chapter_paint.js";

export const VIEWS = { parabola: [290, 212], bowl: [290, 260] };
const LEFT = 58, RIGHT = 278, TOP = 26, BOTTOM = 168, math = { family: MATH };

export function drawPlot(ctx, energy, ball, turn, width, height) {
  const view = VIEWS[energy.kind], scale = Math.min(width / view[0], height / view[1]);
  box(ctx, 0.5, 0.5, width - 1, height - 1, 10, "block", "border");
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(1, 1, width - 2, height - 2, 10);
  ctx.clip();
  ctx.scale(scale, scale);
  (energy.kind === "bowl" ? drawBowl : drawParabola)(ctx, energy, ball, turn);
  ctx.restore();
}

// A name on its own ground, so that no line runs through it
function note(ctx, x, y, text, colour, anchor = "middle") {
  const width = widthOf(ctx, text, LABEL, math), left = x - { start: 0, middle: width / 2, end: width }[anchor];
  ctx.fillStyle = ink("block");
  ctx.fillRect(left - 3, y - 12, width + 6, 16);
  write(ctx, left, y, text, colour, LABEL, math);
}

function drawParabola(ctx, energy, ball) {
  const { range, end, noted, bottom } = energy;
  const x = (u) => LEFT + (u / end) * (RIGHT - LEFT), y = (joules) => BOTTOM - ((joules + range) / (2 * range)) * (BOTTOM - TOP);
  for (const [value, text] of energy.levels) {
    line(ctx, [[LEFT, y(value)], [RIGHT, y(value)]], value === 0 ? "field-border" : "scene-grid");
    if (text) write(ctx, LEFT - 6, y(value) + 4, text, "secondary", LABEL, { anchor: "end" });
  }
  for (const [value, text] of energy.marks) write(ctx, x(value), BOTTOM + 17, text, "secondary", LABEL, { anchor: "middle" });
  write(ctx, RIGHT, BOTTOM + 34, energy.axis, "secondary", LABEL, { family: MATH, anchor: "end" });
  const curve = (one, colour, thick, dash = []) => line(ctx, energy.curves.map((row) => [x(row[0]), y(row[one])]), colour, thick, { dash });
  curve(1, "ready", 1.5, [5, 4]);
  curve(2, "amber", 1.5, [5, 4]);
  curve(3, "accent", 2.5);
  note(ctx, x(noted[0]), y(noted[1]) - 9, "U", "ready", "end");
  note(ctx, x(noted[0]), y(noted[2]) + 17, "\u2212W", "amber", "start");
  line(ctx, [[x(bottom[0]) - 26, y(bottom[1])], [x(bottom[0]) + 26, y(bottom[1])]], "ready", 1.5);
  note(ctx, x(bottom[0]), y(bottom[1]) + 18, "\u2202\u03a0/\u2202u = 0", "ready");
  disc(ctx, [x(ball.at[0]), Math.max(TOP + 2, Math.min(BOTTOM - 2, y(ball.at[1]) - 7))], 7, "text", "deep", 2);
}

function projection(azimuth, elevation, [size, cx, cy] = [1, 0, 0]) {
  const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180, [ca, sa, ce, se] = [Math.cos(a), Math.sin(a), Math.cos(e), Math.sin(e)];
  return (x, y, z) => { const rx = x * ca - y * sa, ry = x * sa + y * ca; return [cx + rx * size, cy - (z * ce + ry * se) * size, ry * ce - z * se]; };
}

// The scale and the centre that hold the surface and its floor in the first view; kept while the hand turns it.
function fitOf(energy) {
  const see = projection(energy.azimuth, energy.elevation), points = [], n = energy.heights.length - 1;
  energy.heights.forEach((row, i) => row.forEach((z, j) => points.push(see(i / n - 0.5, j / n - 0.5, z))));
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) points.push(see(x, y, energy.floor));
  const xs = points.map((one) => one[0]), ys = points.map((one) => one[1]), [width, height] = VIEWS.bowl;
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], size = Math.min((width - 16) / (x1 - x0), (height - 54) / (y1 - y0));
  return [size, width / 2 - (size * (x0 + x1)) / 2, 32 + (height - 50) / 2 - (size * (y0 + y1)) / 2];
}

function drawBowl(ctx, energy, ball, turn) {
  energy.fit ??= fitOf(energy);
  const see = projection(turn.azimuth, turn.elevation, energy.fit), { floor, heights, bottom } = energy, n = heights.length - 1;
  const under = (x, y) => see(x, y, floor), flat = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  line(ctx, flat.map(([x, y]) => under(x, y)), "border", 1, { closed: true, fill: "surface" });
  energy.contours.forEach((points, i) => line(ctx, points.map(([x, y]) => under(x, y)), faded("accent", 0.25 + 0.06 * i)));
  const base = under(bottom[0], bottom[1]), lowest = see(...bottom);
  line(ctx, [base, lowest], "ready", 1.2, { dash: [3, 3] });
  disc(ctx, base, 3, "ready");
  const seen = heights.map((row, i) => row.map((z, j) => see(i / n - 0.5, j / n - 0.5, z))), facets = [];
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const corners = [seen[i][j], seen[i + 1][j], seen[i + 1][j + 1], seen[i][j + 1]];
      facets.push([corners.reduce((sum, one) => sum + one[2], 0), corners, energy.colours[i * n + j]]);
    }
  }
  for (const [, corners, colour] of facets.sort((a, b) => b[0] - a[0])) line(ctx, corners, colour, 0.8, { closed: true, fill: colour });      // back to front
  disc(ctx, lowest, 4, "ready", "deep", 1.5);
  axisNames(ctx, energy, under);
  const raised = ([x, y]) => [x, y - 6], at = raised(see(...ball.at));
  if (ball.down) { const end = raised(see(...ball.down)); arrow(ctx, at, end, "deep", 4.4, 11); arrow(ctx, at, end, "text", 2.2, 9); }
  disc(ctx, at, 7, "text", "deep", 2);
  write(ctx, 12, 22, ball.text, "text", LABEL + 1, math);
}

// u_B and u_C on the floor's front edges, pushed out of the floor, with their ends in mm
function axisNames(ctx, energy, under) {
  const centre = under(0, 0);
  const out = ([x, y], reach) => { const length = Math.hypot(x - centre[0], y - centre[1]) || 1; return [x + ((x - centre[0]) * reach) / length, y + ((y - centre[1]) * reach) / length]; };
  energy.axes.forEach(([name, end], axis) => {
    const point = (along, other) => (axis === 0 ? under(along, other) : under(other, along));
    const other = point(0, -0.5)[1] > point(0, 0.5)[1] ? -0.5 : 0.5, label = out(point(0, other), 16), tip = out(point(0.5, other), 14);
    note(ctx, label[0], label[1] + 5, name, "secondary");
    note(ctx, tip[0], tip[1] + 5, end, "secondary");
  });
}
