/*
 * CAE Fundamentals, the web version: the labels over the scene, in HTML: the badges of the supports and loads, MIN and
 * MAX, the ID of what is under the pointer. None covers another, a node, the tip of an arrow or a widget over the scene:
 * one that would takes the nearest free place (cae_lab/gui/label_layout.py), and its line still ends at what it names.
 *
 * A label: {key, kind, text, letter, colour, anchor: [x, y], prefer(width, height, disc): [left, top]}. One without a letter
 * always keeps its text.
 */

const GAP = 4;                                    // pixels kept free between two labels
const RINGS = 8;                                  // how far the search goes, in steps of the label's size
export const COMPACT_TEXTS = 3;                   // on a phone, the labels that keep their text
export const DISC = 24;                           // pixels: a letter alone

export const overlaps = (a, b, gap = 0) => a[0] < b[0] + b[2] + gap && b[0] < a[0] + a[2] + gap
  && a[1] < b[1] + b[3] + gap && b[1] < a[1] + a[3] + gap;       // boxes are [left, top, width, height]

function clamped([left, top, width, height], bounds) {
  return [Math.max(bounds[0], Math.min(bounds[0] + bounds[2] - width, left)),
          Math.max(bounds[1], Math.min(bounds[1] + bounds[3] - height, top)), width, height];
}

/** A segment [x0, y0, x1, y1] enters a box (Liang-Barsky). */
export function crosses([x0, y0, x1, y1], [left, top, width, height]) {
  let enter = 0, leave = 1;
  for (const [step, room] of [[x0 - x1, x0 - left], [x1 - x0, left + width - x0], [y0 - y1, y0 - top], [y1 - y0, top + height - y0]]) {
    if (step === 0) { if (room < 0) return false; continue; }
    const t = room / step;
    if (step < 0) enter = Math.max(enter, t); else leave = Math.min(leave, t);
  }
  return enter <= leave;
}

/** Where a box goes: its place, else the nearest free one; the first that is also `clear` (it leaves the mesh and the
 *  other labels' lines in sight) wins over a nearer one. With `most`, only a clear place within that many
 *  pixels will do. null: none. */
export function freePlace(preferred, bounds, taken, clear = () => true, most = Infinity) {
  const home = clamped(preferred, bounds), [, , width, height] = home, offsets = [];
  for (let i = -RINGS; i <= RINGS; i++) {
    for (let j = -RINGS; j <= RINGS; j++) offsets.push([i * (width / 2 + GAP), j * (height + GAP)]);
  }
  offsets.sort((a, b) => Math.hypot(a[0], 1.6 * a[1]) - Math.hypot(b[0], 1.6 * b[1]) || a[1] - b[1] || a[0] - b[0]);
  let first = null;
  for (const [dx, dy] of offsets) {
    if (Math.hypot(dx, dy) > most) continue;
    const box = clamped([home[0] + dx, home[1] + dy, width, height], bounds);
    if (taken.some((other) => overlaps(box, other, GAP))) continue;
    if (clear(box)) return box;
    first ??= box;
  }
  return most === Infinity ? first : null;
}

/** Where the line from what a label names meets the label: the nearest point of its edge. */
export const leaderEnd = ([x, y], [left, top, width, height]) =>
  [Math.max(left, Math.min(left + width, x)), Math.max(top, Math.min(top + height, y))];

export class LabelLayer {
  constructor(container) {
    this.root = document.createElement("div");
    this.root.className = "scene-labels";
    this.root.setAttribute("aria-hidden", "true");       // the lists of the page say the same, in order
    container.append(this.root);
    this.shown = new Map();                              // key -> {node, sizes, offset}
  }

  /** The element of a label, made or filled again only when what it says changed. */
  element(label) {
    let own = this.shown.get(label.key);
    if (!own) {
      own = { node: document.createElement("div"), sizes: {}, said: "", offset: null };
      this.root.append(own.node);
      this.shown.set(label.key, own);
    }
    const said = JSON.stringify([label.kind, label.text, label.letter, label.colour, label.ink, label.faded]);
    if (said !== own.said) {
      own.said = said;
      own.sizes = {};
      own.offset = null;
      own.node.className = `scene-label scene-label-${label.kind}${label.faded ? " faded" : ""}`;
      own.node.style.setProperty("--label", label.colour ?? "");
      own.node.style.setProperty("--label-ink", label.ink ?? "");
      const parts = [];
      for (const [name, text] of [["letter", label.letter], ["text", label.text]]) {
        if (!text) continue;
        const part = document.createElement("span");
        part.className = `scene-label-${name}`;
        part.textContent = text;
        parts.push(part);
      }
      own.node.replaceChildren(...parts);
    }
    return own;
  }

  size(own, disc) {
    if (disc) return [DISC, DISC];
    if (!own.sizes.whole) {
      own.node.classList.remove("disc");
      own.node.hidden = false;
      const box = own.node.getBoundingClientRect();
      own.sizes.whole = [Math.ceil(box.width), Math.ceil(box.height)];
    }
    return own.sizes.whole;
  }

  /** The faces of the text arrived: measure again. */
  measureAgain() { this.shown.forEach((own) => { own.sizes = {}; }); }

  /** Puts the labels, the first ones first; returns what was placed: [{label, box, disc}]. `texts`: how many may have
   *  their text; the others are their letter on a disc, and so is one whose text would go further than `most` pixels. */
  place(labels, { bounds, taken, lines, texts, most = Infinity }) {
    const occupied = [...taken], drawn = [...lines], placed = [], keys = new Set(labels.map((label) => label.key));
    for (const [key, own] of this.shown) {
      if (!keys.has(key)) { own.node.remove(); this.shown.delete(key); }
    }
    let written = 0;
    for (const label of labels) {
      const own = this.element(label);
      let result = null;
      for (const disc of label.letter ? [false, true] : [false]) {
        if (!disc && label.letter && written >= texts) continue;
        const [width, height] = this.size(own, disc), [left, top] = label.prefer(width, height, disc);
        const clear = (box) => !drawn.some((line) => crosses(line, box))
          && !placed.some((other) => crosses([...label.anchor, ...leaderEnd(label.anchor, box)], other.box));
        const free = (box) => !occupied.some((other) => overlaps(box, other, GAP)) && clear(box);
        const before = own.offset && own.offset.disc === disc
          ? clamped([label.anchor[0] + own.offset.x, label.anchor[1] + own.offset.y, width, height], bounds) : null;
        const home = clamped([left, top, width, height], bounds);
        // Its own place, else where it was in the last picture (a turning scene does not make it jump), else a search
        const box = free(home) ? home : before && free(before) ? before : freePlace(home, bounds, occupied, clear, disc || label.kind === "extreme" ? Infinity : most);
        if (!box) continue;
        own.offset = { disc, x: box[0] - label.anchor[0], y: box[1] - label.anchor[1] };
        if (!disc) written++;
        result = { label, box, disc };
        break;
      }
      own.node.hidden = !result;                         // no room even for its letter: the page's list still says it
      if (!result) continue;
      own.node.classList.toggle("disc", result.disc);
      own.node.style.transform = `translate(${result.box[0]}px, ${result.box[1]}px)`;
      occupied.push(result.box);
      drawn.push([...label.anchor, ...leaderEnd(label.anchor, result.box)]);
      placed.push(result);
    }
    return placed;
  }
}

/** The reading beside the pointer or the touched point: {title, caption, rows: [{name, value, colour}], place}. */
export class Balloon {
  constructor(container) {
    this.node = document.createElement("div");
    this.node.className = "scene-reading";
    this.node.setAttribute("role", "status");
    this.node.hidden = true;
    container.append(this.node);
  }

  /** `aloud`: a reader of the screen says it (the keyboard's readings; the pointer's would never stop). */
  fill(reading, aloud) {
    this.node.setAttribute("aria-live", aloud ? "polite" : "off");
    this.node.hidden = !reading;
    this.size = null;
    if (!reading) { this.node.replaceChildren(); return; }
    const line = (name, text, colour) => {
      const part = document.createElement("span");
      part.className = `scene-reading-${name}`;
      part.textContent = text;
      if (colour) part.style.color = colour;
      return part;
    };
    const parts = [line("title", reading.title)];
    if (reading.caption) parts.push(line("caption", reading.caption));
    if (reading.place) parts.push(line("place", reading.place));
    for (const row of reading.rows) {
      if (row.name) parts.push(line("name", row.name, row.colour));
      parts.push(line(row.name ? "value" : "value alone", row.value));
    }
    this.node.replaceChildren(...parts);
  }

  /** Beside the point (over it for a finger), always inside the scene; of the places it has, the one that covers the
   *  fewest of the boxes `kept` (the labels, the nodes, the arrows' tips). */
  place([x, y], [width, height], finger, kept) {
    if (this.node.hidden) return;
    this.size ??= [this.node.offsetWidth, this.node.offsetHeight];
    const [w, h] = this.size, beside = finger ? 26 : 16, up = y - h - (finger ? 28 : 12), down = y + (finger ? 28 : 14);
    const places = [[x + beside, down], [x + beside, up], [x - w - beside, down], [x - w - beside, up], [x - w / 2, up], [x - w / 2, down]];
    if (finger) places.unshift(places.splice(4, 1)[0]);
    let best = null;
    for (const [left, top] of places) {
      const box = clamped([left, top, w, h], [4, 4, width - 8, height - 8]);
      const under = overlaps(box, [x - 6, y - 6, 12, 12]) ? 100 : 0, covered = under + kept.filter((other) => overlaps(box, other)).length;
      if (!best || covered < best.covered) best = { box, covered };
    }
    this.node.style.transform = `translate(${best.box[0]}px, ${best.box[1]}px)`;
  }
}
