// The formulas of the LAB, written there between $ in the small part of LaTeX it uses, as MathML: the browser typesets
// them with the font of fonts/stix-math.woff2. What it does not know stops it, and a test asks it every formula.
import { el } from "./dom.js";

const MATHML = "http://www.w3.org/1998/Math/MathML";
const SYMBOLS = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", varepsilon: "ε", epsilon: "ϵ", zeta: "ζ", eta: "η", theta: "θ", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν",
  xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "ϕ", varphi: "φ", psi: "ψ", omega: "ω", ell: "ℓ",
};
const UPRIGHT = { Gamma: "Γ", Delta: "Δ", Lambda: "Λ", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Pi: "Π", partial: "∂", infty: "∞" };
const OPERATORS = {
  times: "×", cdot: "·", pm: "±", mp: "∓", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", approx: "≈", equiv: "≡", in: "∈", to: "→", rightarrow: "→", leftarrow: "←",
  Rightarrow: "⇒", ldots: "…", dots: "…", cdots: "⋯", mid: "|",
};
const NAMES = new Set(["det", "sin", "cos", "tan", "ln", "log", "exp", "max", "min"]);
const WIDE = { sum: "∑", prod: "∏", int: "∫", iiint: "∫∫∫" };
const SPACES = { qquad: "2em", quad: "1em", ",": "0.167em", ":": "0.222em", ";": "0.278em", " ": "0.25em", "!": "-0.167em" };
const ACCENTS = { bar: "‾", overline: "‾", hat: "^", tilde: "˜", dot: "˙" };
const FENCES = "()[]{}|/‖";

const make = (tag, attributes = {}, ...children) => {
  const node = document.createElementNS(MATHML, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};
const group = (nodes) => (nodes.length === 1 ? nodes[0] : make("mrow", {}, ...nodes));
const fence = (text, stretchy) => make("mo", { stretchy: String(stretchy), fence: "true", lspace: "0", rspace: "0" }, text);

function tokens(source) {
  return source.match(/\\[a-zA-Z]+|\\.|\d+(?:\.\d+)?|\s+|[^]/gu)?.filter((token) => token.trim() !== "" || token === "\\ ") ?? [];
}

class Reader {
  constructor(source) { this.source = source; this.list = tokens(source); this.at = 0; }
  peek() { return this.list[this.at]; }
  next() { return this.list[this.at++]; }
  fail(what) { throw new Error(`formula ${this.source}: ${what}`); }

  sequence(end) {
    const nodes = [];
    while (this.peek() !== end) {
      if (this.peek() === undefined) this.fail(`no ${end}`);
      nodes.push(this.scripted());
    }
    this.next();
    return nodes;
  }

  argument() {
    if (this.peek() === "{") { this.next(); return group(this.sequence("}")); }
    return this.atom().node;
  }

  // An atom with its primes, its subscript and its superscript.
  scripted() {
    const { node, limits } = this.atom();
    let low = null, high = null, primes = "";
    for (;;) {
      if (this.peek() === "'") { this.next(); primes += "′"; }
      else if (this.peek() === "_" && !low) { this.next(); low = this.argument(); }
      else if (this.peek() === "^" && !high) { this.next(); high = this.argument(); }
      else break;
    }
    if (primes) high = high ? make("mrow", {}, make("mo", {}, primes), high) : make("mo", {}, primes);
    if (low && high) return make(limits ? "munderover" : "msubsup", {}, node, low, high);
    if (low) return make(limits ? "munder" : "msub", {}, node, low);
    if (high) return make(limits ? "mover" : "msup", {}, node, high);
    return node;
  }

  atom() {
    const before = this.list[this.at - 1], token = this.next();
    if (token === undefined) this.fail("it ends too soon");
    if (token === "{") return { node: group(this.sequence("}")) };
    if (/^\d/.test(token)) return { node: make("mn", {}, token) };
    if (token.length > 1 && token[0] === "\\") return this.command(token.slice(1));
    if (/^\p{L}$/u.test(token)) return { node: make("mi", {}, token) };
    if (FENCES.includes(token)) return { node: fence(token, false) };
    if ("}_^\\".includes(token)) this.fail(`${token} out of place`);
    // A sign, not a difference: nothing before it, or an operator or an opening bracket
    const sign = (token === "-" || token === "+") && (before === undefined || /^([=(,[{<>]|\\left|\\[lg]eq?|\\approx|\\q?quad)$/.test(before));
    const text = token === "-" ? "−" : token === "*" ? "∗" : token;
    return { node: sign ? make("mo", { form: "prefix", lspace: "0", rspace: "0.05em" }, text) : make("mo", {}, text) };
  }

  command(name) {
    if (name in SPACES) return { node: make("mspace", { width: SPACES[name] }) };
    if (name in SYMBOLS) return { node: make("mi", {}, SYMBOLS[name]) };
    if (name in UPRIGHT) return { node: make("mi", { mathvariant: "normal" }, UPRIGHT[name]) };
    if (name in OPERATORS) return { node: make("mo", {}, OPERATORS[name]) };
    if (NAMES.has(name)) return { node: make("mi", {}, name), limits: name === "max" || name === "min" };
    if (name in WIDE) return { node: make("mo", { largeop: String(!name.endsWith("int")), movablelimits: "false", rspace: "0.1em" }, WIDE[name]), limits: !name.endsWith("int") };
    if (name in ACCENTS) return { node: make("mover", { accent: "true" }, this.argument(), make("mo", { stretchy: String(name === "overline") }, ACCENTS[name])) };
    if (name === "dfrac" || name === "frac") return { node: make("mfrac", { displaystyle: String(name === "dfrac") }, this.argument(), this.argument()) };
    if (name === "genfrac") {                            // a matrix written one entry over the rest: no bar between them
      for (let part = 0; part < 4; part += 1) this.argument();
      return { node: make("mfrac", { displaystyle: "true", linethickness: "0" }, this.argument(), this.argument()) };
    }
    if (name === "sqrt") return { node: make("msqrt", {}, this.argument()) };
    if (name === "mathrm" || name === "text") return { node: make("mi", { mathvariant: "normal" }, this.word()) };
    if (name === "left") {
      const open = this.delimiter(), inside = [];
      while (this.peek() !== "\\right") {
        if (this.peek() === undefined) this.fail("no \\right");
        inside.push(this.scripted());
      }
      this.next();
      return { node: make("mrow", {}, ...open, ...inside, ...this.delimiter()) };
    }
    if (name === "{" || name === "}") return { node: fence(name, false) };
    if (name === "|") return { node: fence("‖", false) };
    return this.fail(`\\${name} is not known`);
  }

  delimiter() {
    const token = this.next();
    return token === "." ? [] : [fence(token.replace("\\", ""), true)];
  }

  word() {
    if (this.next() !== "{") this.fail("a word needs its braces");
    let text = "";
    while (this.peek() !== "}") {
      if (this.peek() === undefined) this.fail("no }");
      text += this.next().replace(/^\\(.)$/, "$1");
    }
    this.next();
    return text;
  }
}

// A formula without its $.
export function formula(latex) {
  const reader = new Reader(latex), nodes = [];
  while (reader.peek() !== undefined) nodes.push(reader.scripted());
  return make("math", { displaystyle: "true" }, ...nodes);
}

// A line of words with formulas between $: what goes in an element.
export function written(source) {
  return source.split("$").map((piece, index) => (index % 2 ? formula(piece) : piece)).filter((piece) => piece !== "");
}

// The same line as an element of its own.
export const line = (source, options = {}) => el("span", options, ...written(source));
