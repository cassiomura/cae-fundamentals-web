// What the tab remembers while it is open: sessionStorage where the browser allows it, else this page's own memory.
const PREFIX = "cae-fundamentals.";
const kept = new Map();

export function remember(name, value) {
  const text = JSON.stringify(value);
  kept.set(name, text);
  try {
    sessionStorage.setItem(PREFIX + name, text);
  } catch {
    // Blocked or full: the page's own memory still has it.
  }
}

export function recall(name) {
  let text = kept.get(name) ?? null;
  try {
    text = sessionStorage.getItem(PREFIX + name) ?? text;
  } catch {
    // Blocked: what this page kept.
  }
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}
