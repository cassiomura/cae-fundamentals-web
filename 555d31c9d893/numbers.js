// The numbers a reader types. "12,5" and "12.5" are the same number; an empty field is zero, as in the window.
const NUMBER = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)(e[+-]?\d+)?$/i;
const MINUS = /[\u2212\u2013]/g;               // the typeset minus and the dash some keyboards write

// The number of a text, or null when the text is not one number ("1.234,5" is ambiguous, so it is refused).
export function parseNumber(text) {
  const typed = String(text).trim().replace(MINUS, "-");
  if (typed === "") return 0;
  if (!NUMBER.test(typed)) return null;
  const value = Number(typed.replace(",", "."));
  return Number.isFinite(value) ? value + 0 : null;
}

// The text with its sign changed; "-" when there is no number yet, for the reader to go on typing.
export function changeSign(text) {
  const typed = String(text).trim().replace(MINUS, "-");
  if (typed.startsWith("-")) return typed.slice(1);
  if (parseNumber(typed) === 0) return "-";
  return "-" + typed.replace(/^\+/, "");
}

// A short decimal: 0.7129 -> "0.713", 1234.5 -> "1230".
export function shortNumber(value) {
  return String(Number(value.toPrecision(3)));
}
