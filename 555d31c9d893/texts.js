// The page's own words (texts.json), in the language the reader chose.
let table = {};
let language = "en";
export const LANGUAGES = ["pt_BR", "en"];

export const loadTexts = (texts) => { table = texts; };
export const currentLanguage = () => language;

export function setLanguage(code) {
  language = LANGUAGES.includes(code) ? code : "en";
  document.documentElement.lang = language === "pt_BR" ? "pt-BR" : "en";
}

export const browserLanguage = () => ((navigator.language || "").toLowerCase().startsWith("pt") ? "pt_BR" : "en");

// The text of a key, its {gaps} filled.
export function t(key, values = {}) {
  const text = table[language]?.[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (gap, name) => values[name] ?? gap);
}

// The text of a key that may not exist (a symbol of a quantity), or null.
export const maybe = (key) => table[language]?.[key] ?? null;
