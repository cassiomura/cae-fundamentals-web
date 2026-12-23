// The pencils of Chapter 0's pictures, on a canvas: text with subscripts, arrows, small captions. A text may carry
// <sub>...</sub>, as Python writes it (cae_lab/chapter_zero_plan.py).
export const UI = '"Segoe UI", Selawik, system-ui, sans-serif', MATH = '"STIX Two Math", Cambria, serif', MONO = 'Consolas, "Cascadia Mono", "DejaVu Sans Mono", monospace';
export const KICKER = 12, LABEL = 12, VALUE = 13, TAG = 14, FORMULA = 15;

const known = {};
// A colour of theme.css by its name; anything else is a colour already.
export function ink(name) {
  if (!/^[a-z]/.test(name) || name.startsWith("rgb")) return name;
  return (known[name] ??= getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim());
}
const parts = (colour) => { const hex = ink(colour); return hex.startsWith("rgb") ? hex.match(/[\d.]+/g).slice(0, 3).map(Number) : [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)); };
export const faded = (colour, alpha) => `rgba(${parts(colour).join(",")},${alpha})`;
export function mix(first, second, share) {
  const a = parts(first), b = parts(second);
  return `rgb(${a.map((one, i) => Math.round(one + (b[i] - one) * share)).join(",")})`;
}

// A canvas of its box's size in the pixels of the screen, cleared: its context draws in CSS pixels.
export function sheet(canvas, width, height) {
  const ratio = window.devicePixelRatio || 1, [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

// "F<sub>B</sub> = 1" -> [["F", 0], ["B", -1], [" = 1", 0]]; the T of a transpose is raised: the font has no small one
function segments(marked) {
  return marked.split(/(<sub>.*?<\/sub>|\u1d40)/).filter(Boolean).map((one) => (one === "\u1d40" ? ["T", 1] : one.startsWith("<sub>") ? [one.slice(5, -6), -1] : [one, 0]));
}
const face = (size, bold, family) => `${bold ? 600 : 400} ${size}px ${family}`;

export function widthOf(ctx, marked, size, { bold = false, family = UI } = {}) {
  return segments(marked).reduce((sum, [text, level]) => {
    ctx.font = face(level ? size * 0.72 : size, bold, family);
    return sum + ctx.measureText(text).width;
  }, 0);
}

// Writes on the baseline y; returns where it ends.
export function write(ctx, x, y, marked, colour, size = LABEL, { bold = false, family = UI, anchor = "start" } = {}) {
  if (anchor !== "start") x -= widthOf(ctx, marked, size, { bold, family }) / (anchor === "middle" ? 2 : 1);
  ctx.fillStyle = ink(colour);
  for (const [text, level] of segments(marked)) {
    ctx.font = face(level ? size * 0.72 : size, bold, family);
    ctx.fillText(text, x, y - level * (level > 0 ? 0.38 : 0.28) * size);
    x += ctx.measureText(text).width;
  }
  return x;
}

export function kicker(ctx, x, y, text, colour = "secondary") {
  ctx.save();
  ctx.font = face(KICKER, true, UI);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "1px";
  ctx.fillStyle = ink(colour);
  ctx.fillText(text, x, y);
  const { width } = ctx.measureText(text);
  ctx.restore();
  return x + width;
}

export function line(ctx, points, colour, width = 1, { dash = [], round = false, closed = false, fill = null } = {}) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (closed) ctx.closePath();
  if (fill) { ctx.fillStyle = ink(fill); ctx.fill(); }
  if (!colour) return;
  Object.assign(ctx, { strokeStyle: ink(colour), lineWidth: width, lineCap: round ? "round" : "butt", lineJoin: "round" });
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function disc(ctx, [x, y], radius, fill, colour = null, width = 1) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  if (fill) { ctx.fillStyle = ink(fill); ctx.fill(); }
  if (colour) { Object.assign(ctx, { strokeStyle: ink(colour), lineWidth: width }); ctx.stroke(); }
}

export function box(ctx, x, y, width, height, radius, fill, colour = null, thick = 1) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  if (fill) { ctx.fillStyle = ink(fill); ctx.fill(); }
  if (colour) { Object.assign(ctx, { strokeStyle: ink(colour), lineWidth: thick }); ctx.stroke(); }
}

export function arrow(ctx, [x0, y0], [x1, y1], colour, width = 3, head = 12) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length < 1) return;
  const ux = (x1 - x0) / length, uy = (y1 - y0) / length, size = Math.min(head, length), base = [x1 - ux * size, y1 - uy * size];
  line(ctx, [[x0, y0], base], colour, width);
  line(ctx, [[x1, y1], [base[0] - uy * size / 2, base[1] + ux * size / 2], [base[0] + uy * size / 2, base[1] - ux * size / 2]], null, 0, { fill: colour });
}
