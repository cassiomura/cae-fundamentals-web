// Written by web/build.py from web/shell/: the modules of the page in one file, each a function that runs once, when it is first asked for.
const modulesOfThePage = {}, modulesMade = {};
const moduleOf = (name) => (modulesMade[name] ??= modulesOfThePage[name]());
const importModule = async (address) => moduleOf(address.slice(2));

modulesOfThePage["about.js"] = () => {
// "About": the version and what the program is, who made it, its references and its limits. The version, what it is and the
// references are the window's words, from the bridge; the author and the limits are the page's own (texts.json).
const { button } = moduleOf("controls.js");
const { el } = moduleOf("dom.js");
const { t } = moduleOf("texts.js");

function openAbout(about) {
  const paragraphs = [[]];                               // an empty line parts two of them
  for (const line of about.lines) if (line.length) paragraphs.at(-1).push(line); else paragraphs.push([]);
  paragraphs.splice(-1, 0, [[{ look: "", text: t("about_author") }]]);          // before the references, the last of the bridge's
  paragraphs.push([[{ look: "", text: t("about_limits") }]]);
  const words = (line) => line.map(({ look, text }) => (look ? el(look, { text }) : text));
  const box = el("dialog", { class: "about", "aria-labelledby": "about-title", on: { close: () => box.remove(), keydown: (event) => event.stopPropagation(),
                                                                                     click: (event) => { if (event.target === box) box.close(); } } },
    el("div", {}, el("h2", { id: "about-title", text: about.title }),
      ...paragraphs.map((lines) => el("p", {}, ...lines.flatMap((line, i) => (i ? [el("br"), ...words(line)] : words(line))))),
      button({ name: "about-close", label: t("close"), look: "main", onPress: () => box.close() })));
  document.body.append(box);
  box.showModal();
}
return { openAbout };
};

modulesOfThePage["app.js"] = () => {
// The page: it keeps the last view Python sent, draws it, and sends what the reader does. It computes nothing.
//
// Before Python is ready the views come from start/ (what the bridge answers to a new reader, a file a phase, written with
// the site): the cover, the phases and the scenes work at once, and "Generate system" waits for its turn.
const { openAbout } = moduleOf("about.js");
const { drawerHead, guideButton, headPanel, footPanel, listsPanel, sceneTools, stagesPanel, statusPanel } = moduleOf("bench.js");
const { cardPanel, nodeName } = moduleOf("card.js");
const { createCodeSheet } = moduleOf("code_sheet.js");
const { choices, dropdown, iconButton } = moduleOf("controls.js");
const { coverPage, placeOnCard } = moduleOf("cover.js");
const { el, show } = moduleOf("dom.js");
const { browser, tab } = moduleOf("memory.js");
const { project, viewAxes, VIEWS } = moduleOf("camera.js");
const { closeMenu } = moduleOf("menu.js");
const { LIMITS, meter, noticeOf, noticePanel } = moduleOf("notice.js");
const { isThick, palettePanel } = moduleOf("palette.js");
const { benchPicture } = moduleOf("picture.js");
const { placeHelp, qualityBox, qualityHelp } = moduleOf("quality.js");
const { captionPanel, fieldPanel, legendPanel, resultPanel } = moduleOf("results.js");
const { createSounds } = moduleOf("sound.js");
const { arrangeSolver, optionsPanel, solverPanel, stripPanel, toastPanel } = moduleOf("solver.js");
const { browserLanguage, currentLanguage, LANGUAGES, loadTexts, setLanguage, t } = moduleOf("texts.js");
const { NOTE, notePanel, placeNote } = moduleOf("validation.js");
const { createWire } = moduleOf("wire.js");

const slot = (id) => document.getElementById(id);
const slots = Object.fromEntries(["bar", "cover", "bench", "head", "stages", "scene", "scene-area", "scene-tools", "guide-button", "legend", "caption", "hint", "note", "quality", "quality-help", "strip", "toast", "panels", "card", "left",
                                  "right", "notice", "foot", "status", "how-to", "guide", "chapter", "said", "warned"].map((id) => [id, slot(id)]));
const phoneScreen = matchMedia("(max-width: 719px)");
const drawerScreen = matchMedia("(max-width: 1199px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const page = {
  view: null, arrays: null,
  cards: {},                                             // what each card of the cover shows, once chosen: family -> {bench, phase}
  where: null,                                           // the bench the reader is in: {bench, phase}
  wanted: undefined,                                     // where the reader went before Python was ready; null: the cover
  arriving: false,                                       // the first answers of a new worker: shown together
  theory: false,                                         // Chapter 0 was asked before Python was ready
  waiting: false,                                        // "Generate system" was asked before Python was ready
  error: null, dismissed: null, patient: false, revived: null, deaths: 0,
  draft: null, at: 0,                                    // the open object with what was just picked; the piece the arrows are on
  target: "element", folds: {}, adding: null,            // what a click picks while building; bench/phase -> its folded lists; the "+" that is open
  element: undefined, node: null,                        // what was last clicked; undefined: nothing yet, the fourth element
  measured: null,                                        // the (?) of the mesh quality that is open: a metric
  revision: 0,                                           // of the view on show
  held: null,                                            // where a node or an element in the hand is: Python's last answer
  help: null,                                            // the (?) of the validation that is open: "note" or a quantity
  drawer: false, fieldOpen: false, animating: false, unsupported: false,
};
let scene = null, stage3d = null, timers = [], pressed = false, late = false;

const mode = () => (phoneScreen.matches ? "phone" : drawerScreen.matches ? "drawer" : "desktop");
const bench = () => page.view?.bench ?? null;
const live = () => wire.state.phase === "ready" && !page.arriving;

const sounds = createSounds({ words: () => page.view.bar.sound, remember: (on) => tab.remember("sound", on), started: tab.recall("sound") === true });

// ---------------------------------------------------------------- the wire
const wire = createWire({
  makeWorker: () => {                                    // the one start.js made, already on its way; then a new one
    const first = window.firstWorker;
    window.firstWorker = null;
    return first ?? new Worker("worker.js");
  },
  onState: (state) => {
    if (state.phase === "stopped") { page.held = null; guide?.close(); if (chapter) { leaveTheory(); page.theory = true; } revive(); }
    render();
  },
  onReply: receive,
});

function ask(op, fields = {}) {
  if (!live()) return false;
  page.patient = false;
  return wire.ask(op, op === "read" ? fields : { language: currentLanguage(), ...fields });
}

// A new worker: the last snapshot, the bench the reader was in, and the system that was asked for.
function boot() {
  page.arriving = true;
  wire.start();
  wire.ask("boot", { language: currentLanguage(), snapshot: tab.recall("snapshot"), done: phasesDone() });
}

// The phases done, "Beam2/beam_axial", as the browser keeps them. A list is only added to: another tab may have done others.
function phasesDone() {
  const kept = browser.recall("done");
  return Array.isArray(kept) ? kept.filter((one) => typeof one === "string") : [];
}

function keepDone(names) {
  const kept = phasesDone(), added = names.filter((one) => !kept.includes(one));
  if (added.length) browser.remember("done", [...kept, ...added]);
}

// The cover the site was built with, with the reader's phases on it, until Python says the whole of it.
function withDone(view) {
  if (!view?.cover) return view;
  const done = new Set(phasesDone());
  const benches = view.cover.benches.map((one) => ({ ...one, phases: one.phases.map((phase) => ({ ...phase, done: phase.done || done.has(`${one.bench}/${phase.phase}`) })) }));
  return { ...view, cover: { ...view.cover, benches } };
}

function receive(request, answer, arrays) {
  sounds.play(answer.sound);
  if (request.op === "results") { if (answer.ok) guide?.show(answer.reading, arrays ?? {}); else if (!("value" in request.fields)) guideFailed(answer.error); return; }
  if (request.op === "chapter") { if (answer.ok) showTheory(answer.reading); else theoryFailed(answer.error); return; }
  if (request.op === "guide") { if (answer.ok) guide?.show(answer.reading); else guideFailed(answer.error); return; }
  if (request.op === "drag" && answer.reading?.guide) { guide?.show(answer.reading.guide); return; }
  if (request.op === "drag" && answer.reading) { page.held = answer.reading; scene?.hold(answer.reading, arrays ?? {}); return; }
  if (request.op === "read") {
    if (page.asking && answer.ok && answer.reading) { scene?.setReading(answer.reading); page.reading = answer.reading; }
    return;
  }
  if (answer.snapshot) tab.remember("snapshot", answer.snapshot);
  if (answer.done) keepDone(answer.done);
  if (answer.view) {
    page.view = answer.view;
    page.held = null;
    if (Object.keys(arrays ?? {}).length > 0) page.arrays = arrays;
    else if (!answer.view.bench?.field) page.arrays = null;
  }
  if (request.op === "boot") {
    // A tab that came back: where the browser's history says it was, on the cover or in the bench
    if (answer.view?.surface === "bench" && !page.where && history.state?.bench) page.where = placeOf(answer.view);
    if (answer.view?.surface === "bench" && !page.where) wire.ask("home", { language: currentLanguage() });
    if (page.wanted === undefined && page.where) page.wanted = page.where;
    if (page.wanted) wire.ask("open", { language: currentLanguage(), ...page.wanted });
    if (page.waiting) wire.ask("prepare", { language: currentLanguage() });
  }
  if (page.arriving && wire.pending() === 0 && answer.ok && page.wanted !== undefined && !isThere(answer.view)) {      // the reader went on
    wire.ask(page.wanted ? "open" : "home", { language: currentLanguage(), ...page.wanted });
    return;
  }
  if (page.arriving && wire.pending() === 0 && answer.view && answer.view.language !== currentLanguage()) {     // and in another language
    wire.ask("language", { language: currentLanguage() });
    return;
  }
  if (page.arriving && wire.pending() === 0) {
    Object.assign(page, { arriving: false, wanted: undefined, waiting: false, revived: null });
  }
  if (page.arriving) return;
  if (page.theory) openTheory();
  page.deaths = 0;
  if (answer.view) arrive();
  if (guide?.settled && ["drag", "undo", "redo"].includes(request.op)) guide.settled(request.fields.act === "drop" && answer.ok && answer.revision > page.revision);
  if (answer.view) page.revision = answer.revision;
  if (!answer.ok && answer.error?.code !== "stale") page.error = answer.error;
  else if (page.error?.code !== "scene") page.error = null;            // a scene that did not open is still so
  if (!answer.ok && page.error) say(page.error.text, true);
  const now = bench();
  if (answer.ok && request.op === "solve") say(t("solved"));
  if (request.op === "validate" && answer.ok && now?.validation?.on) { page.drawer = true; say(now.validation.column.verdict); }
}

// What the page keeps beside the view, once a view is shown.
function arrive() {
  const now = bench(), left = JSON.stringify(page.where);
  page.where = page.view.surface === "bench" ? placeOf(page.view) : null;
  if (now) {                                             // each card keeps its bench; the phase is again the one it was left on
    page.cards = Object.fromEntries(Object.entries(page.cards).map(([family, card]) => [family, { bench: card.bench }]));
    page.cards[now.family] = { bench: now.bench };
  }
  if (JSON.stringify(page.where) !== left) Object.assign(page, { element: undefined, node: null, adding: null });
  if (!now?.quality.shown) page.measured = null;
  if (now?.stage !== 0 || now.card) page.adding = null;
  if (wire.pending("object.change") === 0) page.draft = now?.card ?? null;
  if (!now?.field?.factor) page.animating = false;
  if (now?.stage !== 2) page.fieldOpen = false;
  if (page.help && page.help !== NOTE && !now?.validation?.column?.topics[page.help]) page.help = null;
  if (!now?.validation?.on) page.help = null;
  if (now?.stage === 0) page.drawer = false;
  if (now?.message?.text !== page.dismissed) page.dismissed = null;
  if (now?.message && now.message.text !== page.heard) say(now.message.text, now.message.kind === "error");
  page.heard = now?.message?.text ?? null;
  const card = now?.card;
  if (card && card.object !== page.cardShown) {
    const pieces = card.picks === "nodes" ? now.mesh.nodes : now.mesh.elements;
    page.at = Math.max(0, pieces.findIndex((piece) => piece.id === card.picked[0]));
    page.focusCard = true;
  }
  page.cardShown = card?.object ?? null;
  matchHistory();
}

const isThere = (view) => !view || (page.wanted ? view.surface === "bench" && view.bench.bench === page.wanted.bench && view.bench.phase === page.wanted.phase
  : view.surface === "cover");
const placeOf = (view) => ({ bench: view.bench.bench, phase: view.bench.phase });

function say(text, urgent = false) {
  const box = urgent ? slots.warned : slots.said;
  box.textContent = "";
  requestAnimationFrame(() => { box.textContent = text; });
}

// ---------------------------------------------------------------- a worker that died, or was ended
function revive() {
  page.deaths += 1;
  if (page.deaths > 2) return;                           // it dies as soon as it starts: the reader decides
  say(t("stopped"), true);
  page.revived = t("reviving");
  page.waiting = false;
  queueMicrotask(boot);
}

function cancel() {
  page.waiting = false;
  page.error = null;
  page.revived = t("cancelled");
  say(t("cancelled"));
  unsolve();
  boot();
}

// The bench on show without what was lost with the worker, until Python answers: never an old number.
function unsolve() {
  const now = bench();
  if (!now) return;
  page.arrays = null;
  page.view = { ...page.view, bench: { ...now, stage: 0, solver: null, field: null, validation: null, prepare: { ...now.prepare, done: false, strip: null },
    stages: now.stages.map((stage, index) => ({ ...stage, state: index === 0 ? "current" : "locked" })) } };
}

// ---------------------------------------------------------------- what the reader does
const firstViews = new Map();                            // address -> the promise of a view of start/
function firstView(place) {
  const address = `start/${currentLanguage()}/${place ? `${place.bench}-${place.phase}` : "cover"}.json`;
  if (!firstViews.has(address)) {
    firstViews.set(address, readJson(address).catch(() => { firstViews.delete(address); return null; }));    // asked again the next time
  }
  return firstViews.get(address);
}

// The view of a place while Python is not there. When Python comes first it is asked for the same place (receive), and
// nothing is shown of a place the reader left meanwhile.
let going = 0;
async function goBeforePython(place) {
  const mine = ++going;
  page.wanted = place;
  const view = await firstView(place);
  if (mine !== going || live()) return;
  if (!view) { page.error = { code: "page", text: t("offline_more") }; render(); return; }
  page.where = place;
  page.view = withDone(view);
  page.arrays = null;
  arrive();
  render();
}

function open(place) {
  closeMenu();
  page.error = null;
  page.theory = false;                                   // a bench was wanted after it
  if (live()) { ask("open", place); return; }
  page.waiting = false;
  goBeforePython(place);
}

function home() {
  closeMenu();
  if (live()) { ask("home"); return; }
  page.waiting = false;
  goBeforePython(null);
}

function prepare() {
  if (live()) { ask("prepare"); return; }
  if (page.unsupported || wire.state.phase === "failed") return;
  page.waiting = true;
  say(t("loading_waiting"));
  render();
}

function chooseLanguage(code) {
  if (code === currentLanguage()) return;
  setLanguage(code);
  browser.remember("language", code);
  document.title = t("name");
  page.error = null;
  if (page.revived) page.revived = t("reviving");
  if (live()) { ask("language"); chapter?.again(); }
  else goBeforePython(page.wanted === undefined ? page.where : page.wanted);
  closeMenu();
  render();
}

function change(fields) {
  if (!page.draft) return;
  page.draft = merged(page.draft, fields);
  ask("object.change", { object: page.draft.object, ...fields });
  render();
}

// The card with a change already in it, so that a second tap adds to the first one before Python answers.
function merged(card, fields) {
  const picked = fields.nodes ?? fields.elements ?? card.picked;
  return { ...card, picked, fields: card.fields.map((field) => (!(field.field in fields) ? field : { ...field, entries: field.entries.map((entry, index) => ({
    ...entry, value: field.field === "section" ? fields.section[entry.key] ?? entry.value : fields[field.field][index] })) })) };
}

let lastPick = { id: null, at: 0 };
function pick(id) {
  const card = page.draft;
  if (!card || card.rest) return;
  const now = performance.now();
  if (lastPick.id === id && now - lastPick.at < 350) return;       // a double tap is one tap
  lastPick = { id, at: now };
  const inside = card.picked.includes(id);
  const picked = inside ? card.picked.filter((one) => one !== id) : [...card.picked, id].sort((a, b) => a - b);
  const pieces = card.picks === "nodes" ? bench().mesh.nodes : bench().mesh.elements;
  page.at = pieces.findIndex((piece) => piece.id === id);
  say(t(inside ? "taken_out" : "put_in_said", { name: nodeName(card.picks, id) }));
  change({ [card.picks]: picked });
}

function step(by) {
  const pieces = page.draft.picks === "nodes" ? bench().mesh.nodes : bench().mesh.elements;
  page.at = (page.at + by + pieces.length) % pieces.length;
  say(nodeName(page.draft.picks, pieces[page.at].id));
  render();
}

// A tap in the scene: a piece for the open object, the object of a node, or the value there.
function onPick(target) {
  const now = bench();
  if (page.help) toggleHelp(page.help);                 // a click in the scene closes the panel beside the column
  if (page.measured) { page.measured = null; render(); }
  if (now && !target && !page.draft && now.stage !== 1) { page.element = null; page.node = null; render(); }     // nothing there: nothing is chosen
  if (!now || !target || !live()) { if (!target) scene?.setReading(null); return; }
  if (now.stage === 2) { page.element = target.element ?? elementOf(now, target.node); page.node = target.node ?? null; render(); }
  if (now.stage !== 0) return;                           // in the results the scene asks for the value itself (onRead)
  if (!page.draft && target.element !== undefined) { page.element = target.element; page.node = null; render(); return; }
  if (!page.draft && mode() !== "phone") { page.node = target.node; page.element = null; render(); return; }
  if (page.draft) {
    const id = page.draft.picks === "nodes" ? target.node : target.element;
    if (id !== undefined) pick(id);
    return;
  }
  const there = now.marks.badges.filter((badge) => target.node !== undefined && badge.nodes.includes(target.node));
  if (there.length > 0) ask("object.open", { object: there[0].object });
}

function readAt(target) {
  page.asking = Boolean(target);                         // a value that arrives after the pointer left is not shown
  if (!target) { scene?.setReading(null); return; }
  const now = bench();
  if (!live() || now?.stage !== 2 || !now.field) return;
  ask("read", { revision: wire.revision(), value: target.value ?? null, seen_from: scene.camera().axes[2], ...(target.node === undefined ? { element: target.element } : { node: target.node }) });
}

// A node or an element dragged: it begins only when nothing asked before is still to come.
function dragged(fields) {
  if (fields.act === "begin" && wire.pending() > wire.pending("read")) return false;
  if (fields.act === "begin") page.measured = null;
  return ask("drag", fields);
}

// A (?) of the validation: one panel at a time; the formulas of a quantity draw the axes of the theory on the bench.
function toggleHelp(key) {
  const formula = (one) => (one && one !== NOTE ? one : null), before = formula(page.help);
  page.help = key === page.help ? null : key;
  if (formula(page.help) !== before) ask("field", { formula: formula(page.help) });
  render();
}

// The place of the largest difference: marked in the scene, in sight, with what is read there.
function visit({ node, element }) {
  page.node = node ?? null;
  page.element = element ?? elementOf(bench(), node);
  scene?.visit(node === undefined ? { element } : { node });
  render();
}

function seeSupports() {
  const node = page.error?.node ?? null;
  page.error = null;
  page.pointed = node;
  if (bench().stage !== 0) ask("stage", { stage: 0 });
  page.goTo = "supports";
  render();
}

function act(name) {
  if (name === "retry") { page.error = null; page.deaths = 0; page.revived = null; unsolve(); boot(); }
  if (name === "forget") page.waiting = false;
  if (name === "wait") page.patient = true;
  if (name === "cancel") cancel();
  if (name === "supports") seeSupports();
  if (name === "dismiss") { if (page.error) page.error = null; else page.dismissed = bench()?.message?.text ?? null; }
  render();
}

// ---------------------------------------------------------------- the browser's own way back
function matchHistory() {
  if (page.where && !history.state?.bench) history.pushState({ bench: true }, "");
}
addEventListener("popstate", () => {
  if (history.state?.bench) return;
  if (guide || explained) {                              // back from what lies over the bench is to the bench
    history.pushState({ bench: true }, "");
    if (guide) guide.leave(); else closeHowTo();
  } else if (chapter) leaveTheory();
  else if (page.where) home();
});
function goHome() {
  if (history.state?.bench) history.replaceState(null, "");
  home();
}

// The name of the site, on the bar: from a bench or from Chapter 0
function toCover() {
  if (!chapter) { goHome(); return; }
  if (history.state?.bench) history.replaceState(null, "");
  leaveTheory();
}

// ---------------------------------------------------------------- "How it works"
let explained = null;
function closeHowTo() {
  explained?.dispose();
  explained = null;
}
async function howTo() {
  const phase = bench()?.phase;
  if (!phase || explained) return;
  const language = currentLanguage();
  try {
    const [{ mountHowTo }, answer] = await Promise.all([importModule("./howto.js"), fetch(`scenes/${phase}.json`)]);
    if (!answer.ok) throw new Error(String(answer.status));
    const told = await answer.json();
    if (explained || bench()?.phase !== phase) return;       // asked twice, or the reader went elsewhere
    explained = mountHowTo(slots["how-to"], { scene: told, language, reducedMotion: calm.matches, onClose: closeHowTo });
  } catch {
    page.error = { code: "page", text: t("how_to_failed") };
    render();
  }
}

// ---------------------------------------------------------------- the Element guide and, on a solved bench, the Result guide
let guide = null;
// It does not stay open without its page; a late answer to a bench that changed says nothing.
function guideFailed(error) {
  if (!guide) return;
  guide.close();
  if (error?.code !== "stale") page.error = error;
  render();
}
// The element the guide opens on: the one last clicked, else the fourth, as in the window.
const elementShown = (now) => (page.element === null ? null : now.mesh.elements.some((one) => one.id === page.element) ? page.element : now.mesh.elements[Math.min(4, now.mesh.elements.length) - 1].id);

// The element a node is read on: the one chosen when it is of its nodes, else the first that has it.
const elementOf = (now, node) => [...now.mesh.elements].sort((a, b) => (b.id === page.element) - (a.id === page.element)).find((one) => one.nodes.includes(node))?.id ?? page.element;

// The guide opens on an element: not while nodes are what a click picks.
const guided = (now) => elementShown(now) !== null && !(now.stage === 0 && (page.draft || (picksNow(now) === "nodes")));

async function openGuide() {
  const stage = bench()?.stage, ready = () => { const now = bench(); return !guide && now && now.stage === stage && !page.draft && live() && guided(now) ? now : null; };
  if (!ready() || stage === 1) return;
  const op = stage === 0 ? "guide" : "results", named = stage === 0 ? "guide" : "results_guide";
  const mount = await (stage === 0 ? importModule("./guide.js").then((one) => one.mountGuide) : importModule("./results_guide.js").then((one) => one.mountResults)).catch(() => null);
  if (!mount) { page.error = { code: "page", text: t(`${named}_failed`) }; render(); return; }
  const now = ready();
  if (!now) return;
  sounds.play("guide-open");
  readAt(null);
  const from = document.activeElement?.dataset.key, area = slots["scene-area"].getBoundingClientRect(), look = scene?.camera() ?? null, element = elementShown(now);
  guide = mount(slots.guide, {
    element, node: now.mesh.elements.find((one) => one.id === element).nodes.includes(page.node) ? page.node : null,
    camera: look?.axes ?? viewAxes(...VIEWS.Isometric), reducedMotion: calm.matches, ask: (fields) => ask(op, fields), onDrag: dragged, onHistory: ask, sound: sounds.play, soundButton: sounds.button,
    words: { scene: t(`${named}_scene`), fit: t("fit"), isometric: t("view_isometric"), no_code: t("no_code"), fold: t("fold_cube"),
             axes: axisWords() },
    flightOf: () => (look ? (place) => { const [[x, y]] = project([place], look); return [x + area.left, y + area.top]; } : null),
    onClose: () => { guide = null; for (const one of ["bar", "bench"]) slots[one].inert = false; slots.bench.querySelector(`[data-key="${from ?? "guide"}"]`)?.focus({ preventScroll: true }); },
  });
  for (const one of ["bar", "bench"]) slots[one].inert = true;
  guide.start();
}

// ---------------------------------------------------------------- Chapter 0, over the cover: it changes nothing of the benches
let chapter = null, chapterShown = false;
async function openTheory() {
  if (chapter || page.view?.surface !== "cover") return;
  if (!live()) { page.theory = !page.unsupported && wire.state.phase !== "failed"; render(); return; }
  const mount = await importModule("./chapter.js").then((one) => one.mountChapter).catch(() => null);
  page.theory = false;
  if (!mount) { page.error = { code: "page", text: t("theory_failed") }; render(); return; }
  if (chapter || !live() || page.view?.surface !== "cover") return;
  chapterShown = false;
  chapter = mount(slots.chapter, { ask: (fields) => ask("chapter", fields), reducedMotion: calm.matches, words: { locked: () => t("locked"), close: () => t("close") },
    onClose: () => { if (history.state?.bench) history.replaceState(null, ""); leaveTheory(true); } });
}

// The first answer puts it on the screen.
function showTheory(reading) {
  if (!chapter) return;
  if (!chapterShown) {
    chapterShown = true;
    if (!history.state?.bench) history.pushState({ bench: true }, "");
    render();
    chapter.focus();
  }
  chapter.show(reading);
}

// A step it refuses leaves it as it is; a failure, or no first answer, gives the cover back with what happened.
function theoryFailed(error) {
  if (!chapter || (chapterShown && error?.code !== "internal")) return;
  if (chapterShown && history.state?.bench) history.replaceState(null, "");
  page.error = error;
  leaveTheory();
}

function leaveTheory(closed = false) {
  if (!closed) chapter?.dispose();
  chapter = null;
  chapterShown = false;
  render();
  slots.cover.querySelector('[data-key="theory"]')?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- the Python behind a card of the Solver
const code = createCodeSheet({ area: () => (mode() === "desktop" ? slots["scene-area"] : document.body), rest: () => slots.right.querySelector("button"),
  words: () => ({ ...bench().solver.words, no_code: t("no_code") }) });

// ---------------------------------------------------------------- the scene
// The drawer's two buttons are never on the screen together: the focus goes to the one that is.
function toggleDrawer() {
  page.drawer = !page.drawer;
  page.focusDrawer = true;
  render();
}

// The scene did not open, though the browser could: the bench goes on with the still picture, and the fault is said.
function sceneFailed(error) {
  console.error(error);
  page.error = { code: "scene", text: t("scene_failed") };
}

const axisWords = () => Object.fromEntries(["Front", "Back", "Top", "Bottom", "Right", "Left"].map((name) => [name, t(`view_${name.toLowerCase()}`)]));

// What a click picks with no card open: the choice of the palette, while the bench is built; a finger picks what is nearest.
const picksNow = (now) => (now.stage === 0 && mode() !== "phone" ? `${page.target}s` : null);

function drawScene(now) {
  if (page.unsupported || stage3d === null) {
    show(slots.scene, [now.bench, now.phase, now.marks, currentLanguage()], () => benchPicture(now, t("picture_of", { phase: now.phase_title })));
    return;
  }
  if (!scene) {
    try {
      slots.scene.replaceChildren();
      slots.scene.hidden = true;                         // the still picture gives its place
      scene = stage3d(slots["scene-area"], { onPick, onRead: readAt, onDrag: dragged, reducedMotion: calm.matches, texts: () => ({ scene: t("scene"), scene_help: t("scene_help"), triad: { isometric: t("view_isometric"), fit: t("fit"), axes: axisWords() } }) });
    } catch (error) {
      if (error.name === "NoWebGL2") { page.unsupported = true; wire.stop(); } else sceneFailed(error);
      stage3d = null;
      slots.scene.hidden = false;
      queueMicrotask(render);
      return;
    }
  }
  if (page.drawn !== page.view || page.drawnArrays !== page.arrays) {
    scene.update(page.view, page.arrays);
    page.drawn = page.view;
    page.drawnArrays = page.arrays;
  }
  scene.setCompact(mode() === "phone");
  scene.setPicking(picksNow(now), foldedOf(now));
  scene.setHand(now.stage === 0 && !page.draft && live() && mode() !== "phone");
  scene.setAnimation(page.animating);
  const marked = { nodes: [], elements: [] };
  const card = page.draft;
  if (now.stage === 0 && card && !card.rest) {
    marked[card.picks] = [...card.picked];
    const pieces = card.picks === "nodes" ? now.mesh.nodes : now.mesh.elements;
    marked.current = { kind: card.picks, id: pieces[page.at]?.id };
    if (!marked[card.picks].includes(marked.current.id)) marked[card.picks].push(marked.current.id);
  } else if (now.stage !== 1) {
    marked.elements = [elementShown(now)].filter((id) => id !== null);
    if (now.stage === 0 && page.node) marked.nodes = [page.node];
  }
  if (page.pointed && !card) marked.nodes = [page.pointed];
  const text = JSON.stringify([placeName(now), marked]);     // another bench begins with nothing marked
  if (text !== page.marked) { page.marked = text; scene.highlight(marked); }
}

// ---------------------------------------------------------------- the Pre-processing over the scene and in its column
const placeName = (now) => `${now.bench}/${now.phase}`;
const foldedOf = (now) => page.folds[placeName(now)] ?? [];

function fold(card) {
  const now = bench(), lists = foldedOf(now);
  page.folds = { ...page.folds, [placeName(now)]: lists.includes(card) ? lists.filter((one) => one !== card) : [...lists, card] };
  if (page.adding === card) page.adding = null;
  render();
}

function setTarget(name) {
  if (page.draft) return;
  page.target = name;
  if (name === "element") page.node = null;
  render();
}

function setThick(thick) {
  if (bench().field) ask("field", { thick });
  else ask("look", { thick });
}

function toggleMeasured(metric) {
  page.measured = page.measured === metric ? null : metric;
  render();
}

const shortcuts = (now) => (now.stage === 0 && !page.draft ? { 1: () => setTarget("element"), 2: () => setTarget("node") } : {});

// ---------------------------------------------------------------- the picture of the page
// The languages as a list: in the menu of the phases, on a phone.
function languageControl() {
  const { label, names } = page.view.bar.languages;
  return el("div", { class: "language" }, dropdown({ name: "language", label, named: false, items: names, value: currentLanguage(), onChoose: chooseLanguage }));
}

// The last word of the preparation is written under its steps: not said again over them.
const onStrip = (now, wide) => wide !== "phone" && now.stage === 0 && Boolean(now.prepare.strip?.lines.includes(now.message.text));

function render() {
  if (pressed) { late = true; return; }                  // never under a finger: the button it is on must stay
  const now = bench();
  const wide = mode();
  document.body.dataset.mode = wide;
  const state = wire.state;
  const surface = chapter && chapterShown ? "chapter" : page.view?.surface ?? "cover";
  slots.cover.hidden = surface !== "cover" || !page.view;
  slots.bench.hidden = surface !== "bench";
  slots.chapter.hidden = surface !== "chapter";
  document.body.dataset.surface = surface;
  slots.bar.hidden = surface === "cover";                // the cover has its own name and tools
  show(slots.bar, [currentLanguage(), page.view?.bar], barPanel);
  const elapsed = state.current ? performance.now() - state.current.since : 0;
  plan(state.current, elapsed);
  const notice = page.held ? null : noticeOf({ unsupported: page.unsupported, wire: state, arriving: page.arriving, waiting: page.waiting, revived: page.revived, error: page.error, elapsed,
                            patient: page.patient, mode: wide, message: now?.message?.kind === "info" && (page.draft || onStrip(now, wide)) ? null : now?.message, dismissed: page.dismissed });
  if (surface === "chapter") return;
  if (surface === "cover" && page.view) {
    show(slots.cover, [currentLanguage(), page.view.cover, page.view.bar, page.cards, notice, page.theory], () => coverPage(page.view.cover, page.cards, {
      choose: chooseOnCover, open, openTheory, awaited: page.theory, tools: pageTools(page.view.bar), ...coverStatus(notice) }));
    return;
  }
  if (!now) return;
  const busy = wire.pending("prepare") + wire.pending("solve") + wire.pending("validate") > 0;
  const app = { mode: wide, live: live() && !busy, ready: live(), busy, family: now.family, waiting: page.waiting, unsupported: page.unsupported, ask, open, home: goHome, howTo, openGuide, prepare, languageControl, soundButton: sounds.button,
                camera: (name) => scene?.setCamera(name), validating: Boolean(now.validation?.on), help: page.help, toggleHelp, visit, drawer: page.drawer, toggleDrawer, arrange, showCode: code.show,
                look: (fields) => ask("look", fields), setThick, folded: foldedOf(now), fold, adding: page.adding, showAdd: (card) => { page.adding = card; render(); }, guided: live() && guided(now),
                target: page.target, picks: page.draft && now.stage === 0 ? page.draft.picks.slice(0, -1) : null, setTarget,
                quality: { help: page.measured, inside: wide === "phone", toggleHelp: toggleMeasured, choose: (metric) => ask("look", { metric }), select: (element) => { page.element = element; page.node = null; render(); } },
                animating: page.animating, animate: () => { page.animating = !page.animating; render(); },
                fieldOpen: page.fieldOpen, toggleField: () => { page.fieldOpen = !page.fieldOpen; render(); } };
  const common = [currentLanguage(), wide, app.live, app.ready, app.busy, app.waiting, app.unsupported];
  const card = now.stage === 0 ? page.draft : null;
  Object.assign(slots.bench.dataset, { stage: now.stage, card: card ? "open" : "closed", drawer: page.drawer && hasColumn(now) ? "open" : "closed", column: hasColumn(now) ? "shown" : "none" });
  show(slots.head, [common, now.phases, now.phase, now.bench], () => headPanel(now, app));
  show(slots.stages, [common, now.stages], () => stagesPanel(now, app));
  const drawn = isThick(now), palette = [currentLanguage(), wide === "phone", now.stage, now.family, app.target, app.picks, drawn, app.ready];
  show(slots["scene-tools"], [palette, wide, hasColumn(now), page.drawer], () => [...(wide === "phone" ? [] : palettePanel(now, app)), ...sceneTools(now, app, hasColumn(now))]);
  const quality = page.held ? page.held.quality : now.quality.shown, measured = wide !== "phone" ? quality : null;
  show(slots.quality, [currentLanguage(), measured, page.measured, app.live], () => (measured ? qualityBox(measured, app.quality) : []));
  show(slots["quality-help"], [currentLanguage(), measured && page.measured], () => (measured && page.measured ? qualityHelp(measured.helps[page.measured]) : []));
  show(slots["guide-button"], [currentLanguage(), wide, now.family, now.stage, app.guided, Boolean(now.card)], () => guideButton(now, app));
  const strip = now.stage === 0 && (!card || wide === "desktop") ? now.prepare.strip : now.stage === 1 ? now.solver?.strip : null;
  show(slots.strip, [currentLanguage(), wide === "phone", strip], () => (wide === "phone" ? [] : stripPanel(strip, t("log"))));
  show(slots.toast, [currentLanguage(), wide === "phone", now.stage, now.solver?.toast], () => (now.stage === 1 && wide !== "phone" ? toastPanel(now.solver?.toast, app) : []));
  const { shown } = now.quality, legend = now.field ?? (shown && { title: shown.legend.title, legend: shown.legend, unit: "" });
  show(slots.legend, [currentLanguage(), wide, legend], () => (legend && wide !== "phone" ? legendPanel(legend) : []));
  const words = wide !== "phone" && now.stage === 2 ? now.field : null;
  show(slots.caption, [words?.deformation, words?.note, words?.words, wide, now.thick_words], () => (words ? captionPanel(words) : wide === "phone" ? [] : now.thick_words.map((text) => el("p", { text }))));
  slots.caption.dataset.of = words ? "field" : "thick";
  const hint = page.held ? page.held.hint : words?.words.hint;
  slots.hint.toggleAttribute("data-held", Boolean(page.held));
  show(slots.hint, [hint], () => (hint ? el("p", { text: hint }) : []));
  const beside = wide === "desktop" && page.help && now.validation?.column ? page.help : null;
  show(slots.note, [currentLanguage(), beside, beside && now.validation.column.topics, beside && now.validation.column.note], () => (beside ? notePanel(now.validation.column, beside) : []));
  show(slots.card, [common, card, page.at, now.lists], () => (card ? cardPanel(card, rowOf(now, card), now.mesh, page.at, {
    mode: wide, live: app.live, change, pick, step, close: () => ask("object.close"), remove: () => ask("object.delete", { object: card.object }) }) : []));
  show(slots.left, [common, now.stage, now.stage === 0 ? [now.lists, now.technologies, now.mesh.elements.length, now.phase, now.units, now.quality, now.thick, app.folded, app.adding, wide === "phone" && page.measured] : now.stage === 1 ? [now.solver?.options, now.solver?.types]
    : [now.field, page.animating, page.fieldOpen, app.validating]], () => (now.stage === 0 ? listsPanel(now, app) : now.stage === 1 ? (now.solver ? optionsPanel(now.solver, app) : []) : now.field ? fieldPanel(now.field, app) : []));
  show(slots.right, [common, now.stage, now.stage === 1 ? now.solver : [wide === "phone" && now.field, now.validation, page.help]],
    () => {
      const shown = now.stage === 1 && now.solver ? [wide === "phone" ? stripPanel(strip, t("log")) : [], solverPanel(now.solver, app)].flat() : now.stage === 2 && now.field ? resultPanel(now, app) : [];
      return wide === "drawer" && shown.length ? [drawerHead(app.toggleDrawer), ...shown] : shown;
    });
  show(slots.notice, [currentLanguage(), notice], () => noticePanel(notice, act));
  show(slots.foot, [common, now.stage, Boolean(card), now.prepare, now.history, now.status, now.solver?.solved, now.solver?.solve, now.validation?.on, now.validation?.offered, now.validation?.reason], () => footPanel(now, app));
  show(slots.status, [now.status], () => statusPanel(now));
  if (now.stage !== 1) code.shut();
  arrange();
  shade();
  if (measured && page.measured) placeHelp(slots["quality-help"], slots.quality, page.measured);
  if (beside) placeNote(slots.note, slots.right, beside);
  slots.right.inert = wide === "drawer" && !page.drawer;
  drawScene(now);
  arriveAt(card, wide);
}

// The Solver always has a column at the right; the results, while the validation is on.
const hasColumn = (now) => now.stage === 1 || (now.stage === 2 && Boolean(now.validation?.on));

// The Solver's cards fold where their column is too short for them; a phone scrolls.
const arrange = () => arrangeSolver(slots.left, slots.right, mode() !== "phone");

// The scene keeps its labels clear of what lies over it (data-over-scene): the card and the notice are not inside it, so
// each has a shade there, of its size.
function shade() {
  const area = slots["scene-area"].getBoundingClientRect();
  for (const name of ["card", "notice"]) {
    const over = slots[name].getBoundingClientRect(), box = slot(`shade-${name}`);
    const inside = over.width > 0 && over.bottom > area.top && over.top < area.bottom;
    box.hidden = !inside;
    if (inside) Object.assign(box.style, { left: `${over.left - area.left}px`, top: `${over.top - area.top}px`, width: `${over.width}px`, height: `${over.height}px` });
  }
}

const rowOf = (now, card) => now.lists.flatMap((list) => list.rows).find((row) => row.object === card.object);

// Where the reader's eyes go after a change of place: the card just opened, the list asked for, the top of a new stage.
function arriveAt(card, wide) {
  const now = bench();
  const place = `${now.bench}/${now.phase}/${now.stage}/${card ? card.object : ""}`;
  if (page.focusDrawer) {
    page.focusDrawer = false;
    slots.bench.querySelector(`[data-key="${page.drawer ? "drawer-close" : "drawer"}"]`)?.focus({ preventScroll: true });
  }
  if (page.focusCard && card) {
    page.focusCard = false;
    slots.card.querySelector("h2").tabIndex = -1;
    slots.card.querySelector("h2").focus({ preventScroll: true });
  }
  if (page.place !== place && wide === "phone") slots.panels.scrollTop = 0;
  if (page.place !== place) {
    slots.right.scrollTop = 0;
    if (!page.place?.startsWith(place.replace(/[^/]*$/, ""))) slots.left.scrollTop = 0;
    if (now.stage !== 0) page.pointed = null;
  }
  page.place = place;
  if (page.goTo && now.stage === 0) {
    const list = slots.left.querySelector(`[data-list="${page.goTo}"]`);
    if (foldedOf(now).includes(page.goTo)) { fold(page.goTo); return; }
    page.goTo = null;
    list?.scrollIntoView({ block: "center" });
    list?.querySelector("button.row")?.focus({ preventScroll: true });
  }
}

function chooseOnCover(family, place) {
  page.cards = { ...page.cards, [family]: place };
  if (!live()) firstView(place);                         // it is there when the reader opens it
  render();
}

// The keys of the cover: 0 opens the theory, 1 to 3 a bench, the arrows go from card to card, Esc goes back to the bench left open.
function coverKeys(event) {
  const cover = page.view?.surface === "cover" && !chapter ? page.view.cover : null;
  if (!cover || event.target.matches?.("select")) return;
  const family = cover.families[Number(event.key) - 1], step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
  if (event.key === "0") openTheory();
  else if (family) { const { bench: one, phase } = placeOnCard(cover, family, page.cards); open({ bench: one.bench, phase: phase.phase }); }
  else if (event.key === "Escape" && cover.open) open(cover.open);
  else if (step) {
    const ways = [...slots.cover.querySelectorAll(".way")], at = ways.indexOf(document.activeElement);
    ways[at < 0 ? 0 : Math.min(ways.length - 1, Math.max(0, at + step))]?.focus();
  } else return;
  event.preventDefault();
}

function barPanel() {
  const bar = page.view?.bar;
  return [
    el("button", { type: "button", class: "brand", "aria-label": `${t("name")}: ${t("back_to_cover")}`, title: t("back_to_cover"), data: { key: "brand" }, on: { click: toCover } },
      el("img", { src: "icons/app.svg", alt: "", width: "24", height: "24" }), el("span", { text: t("name") })),
    bar ? el("div", { class: "progress" }, ...bar.families.map((one) => el("div", { class: "family-progress", title: one.tip, role: "img", "aria-label": one.tip, data: { open: String(one.open), family: one.family } },
      el("span", { class: "caption", text: one.title }), el("span", { class: "progress-line" }, el("i", { vars: { "--share": String(one.share) } })), el("span", { class: "progress-text", text: one.text })))) : null,
    bar ? el("div", { class: "bar-tools" }, pageTools(bar)) : null,
  ];
}

// The tools of the page, on the cover and on the bar: the sound, the languages side by side, About.
function pageTools(bar) {
  const names = bar.languages.names.map((one) => ({ value: one.value, label: one.value.slice(0, 2).toUpperCase(), tip: one.label }));
  return [sounds.button(), choices({ kind: "segments", name: "language", label: bar.languages.label, items: names, value: currentLanguage(), onChoose: chooseLanguage }),
    iconButton({ name: "about", label: bar.about.label, picture: "info", look: "about-tool", onPress: () => openAbout(bar.about) })];
}

function coverStatus(notice) {
  if (!notice || notice.kind === "info") return { waits: null, notice: null };
  if (notice.kind !== "loading") return { waits: null, notice: noticePanel(notice, act) };
  return { waits: el("div", { class: "cover-loading" }, el("p", { text: t("loading_cover") }), meter(notice.fraction)), notice: null };
}

// Draws again when the time of a request says something new: the step, Cancel, the limit.
function plan(current, elapsed) {
  timers.forEach(clearTimeout);
  timers = current ? [200, 1000, LIMITS[mode()]].filter((at) => at > elapsed).map((at) => setTimeout(render, at - elapsed + 5)) : [];
}

// The second tap of a double tap, when the first one took its button away: it is not for what lies under it.
let lastClick = { at: -Infinity, x: 0, y: 0, name: null };
document.addEventListener("click", (event) => {
  if (event.detail === 0) return;                        // the keyboard, or a script
  const button = event.target.closest?.("button") ?? null, at = performance.now();
  const name = button?.dataset.key ?? button;             // drawn again, a button is another element with the same name
  const second = at - lastClick.at < 350 && Math.hypot(event.clientX - lastClick.x, event.clientY - lastClick.y) < 24 && name !== lastClick.name;
  if (second) { event.stopPropagation(); event.preventDefault(); return; }
  lastClick = { at, x: event.clientX, y: event.clientY, name };
}, true);
document.addEventListener("pointerdown", (event) => { pressed = !event.target.closest?.(".scene-stage, select"); }, true);      // the list of a select takes the pointer's end with it
for (const name of ["pointerup", "pointercancel"]) {
  addEventListener(name, () => setTimeout(() => { pressed = false; if (late) { late = false; render(); } }, 0), true);
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !event.defaultPrevented && !explained && !guide) {
    if (code.isOpen()) code.shut(true);
    else if (page.help) toggleHelp(page.help);
    else if (page.measured) toggleMeasured(page.measured);
    else if (page.draft && bench()?.stage === 0) ask("object.close");
    else if (page.drawer && mode() === "drawer") toggleDrawer();
  }
  if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.defaultPrevented) coverKeys(event);
  const now = bench();
  if (now && !event.ctrlKey && !event.metaKey && !event.altKey && !event.defaultPrevented && !explained && !guide && !code.isOpen() && mode() !== "phone" && !event.target.matches?.("input, select")) {
    const act = event.key.toLowerCase() === "t" && now.family !== "solid" && live() ? () => setThick(!isThick(now)) : shortcuts(now)[event.key];
    if (act) { event.preventDefault(); act(); }
  }
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.target.matches?.("input") && bench()?.stage === 0 && !guide) {
    const op = event.key.toLowerCase() === "y" || (event.key.toLowerCase() === "z" && event.shiftKey) ? "redo" : event.key.toLowerCase() === "z" ? "undo" : null;
    if (op && bench().history[op]) { event.preventDefault(); ask(op); }
  }
});
new ResizeObserver(arrange).observe(slots.right);
for (const query of [phoneScreen, drawerScreen]) query.addEventListener("change", render);
addEventListener("online", () => { if (wire.state.phase === "failed" && wire.state.error.startsWith("download")) { boot(); render(); } });

// ---------------------------------------------------------------- the start
async function supported() {
  if (typeof WebAssembly !== "object" || typeof Worker !== "function") return false;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
}

async function readJson(address) {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(address);
  return answer.json();
}

async function begin() {
  const language = browser.recall("language");
  setLanguage(LANGUAGES.includes(language) ? language : browserLanguage());
  const cover = firstView(null);                         // beside the texts, not after them
  loadTexts(await readJson("texts.json"));
  document.title = t("name");
  page.view = withDone(await cover);
  firstView({ bench: "Beam2", phase: "beam_axial" });     // the first card, there when the reader opens it
  render();
  page.unsupported = !(await supported());
  if (page.unsupported) window.firstWorker?.terminate();
  if (!page.unsupported) {
    stage3d = await importModule("./scene.js").then((module) => module.createScene, (error) => { sceneFailed(error); return null; });
    boot();
    whenIdle(() => {                                     // "How it works" goes on without the network
      for (const later of ["./chapter.js", "./howto.js", "./guide.js", "./results_guide.js"]) importModule(later).catch(() => {});
      const benches = page.view?.cover?.benches ?? [];
      for (const phase of new Set(benches.flatMap((one) => one.phases.map((each) => each.phase)))) fetch(`scenes/${phase}.json`).catch(() => {});
    });
  }
  render();
}

const whenIdle = (work) => (window.requestIdleCallback ?? ((later) => setTimeout(later, 2000)))(work);
begin();
return {  };
};

modulesOfThePage["bench.js"] = () => {
// The bench around the scene: its head, the three stages, the lists of the Pre-processing, the foot with the main button.
const { button, choices, iconButton, toggle } = moduleOf("controls.js");
const { el, icon } = moduleOf("dom.js");
const { elementPicture } = moduleOf("element.js");
const { openMenu } = moduleOf("menu.js");
const { isThick } = moduleOf("palette.js");
const { qualityBox } = moduleOf("quality.js");
const { t } = moduleOf("texts.js");

function headPanel(bench, app) {
  const { picker } = bench, last = bench.phases.at(-1);
  const phase = el("button", {
    type: "button", class: "phase-button", "aria-haspopup": "menu", "aria-expanded": "false", data: { key: "phase" }, title: picker.tip,
    "aria-label": t("change_phase", { number: bench.phase_number, title: bench.phase_title }),
    on: { click: (event) => openMenu(event.currentTarget, picker.heading, bench.phases.map((one) => ({
      number: one.number, label: one.title, detail: one.detail, note: one.state, done: one.done, ruled: one === last && bench.phases.length > 1,
      current: one.current, act: () => { if (!one.current) app.open({ bench: bench.bench, phase: one.phase }); },
    })), { heading: picker.heading, note: picker.note, extra: app.mode === "phone" ? el("div", { class: "menu-tools" }, app.languageControl(), app.soundButton()) : null }) },
  }, el("span", { class: "phase-bench", text: `${bench.title} · ${bench.subtitle.split(" · ")[0]}` }), el("span", { class: "phase-word", text: picker.label }),
     el("span", { class: "phase-dots", "aria-hidden": "true" }, ...bench.phases.map((one) => el("i", {
       data: { done: String(one.done), current: String(one.current) } }))),
     el("span", { class: "phase-name", text: `${bench.phase_number} · ${bench.phase_title}` }), icon("down"));
  return [
    iconButton({ name: "home", label: t("back_to_cover"), picture: "back", onPress: app.home }),
    el("div", { class: "bench-name" }, el("span", { class: "bench-icon" }, elementPicture(bench.drawing, 36, 36, true)),
      el("div", {}, el("h1", { text: bench.title }), el("p", { text: bench.subtitle }))),
    phase,
    button({ name: "how-to", label: t("how_it_works"), look: "accent how-to-button", picture: "play", onPress: app.howTo }),
  ];
}

function stagesPanel(bench, app) {
  const short = [t("tab_build"), t("tab_solve"), t("tab_result")];
  return el("ol", {}, ...bench.stages.map((stage, index) => {
    const locked = stage.state === "locked" || !app.live;
    const picture = stage.state === "locked" ? icon("lock") : stage.state === "done" ? icon("check") : String(index + 1);
    return el("li", { data: { state: stage.state } }, el("button", {
      type: "button", class: "stage", data: { key: `stage:${index}`, state: stage.state }, disabled: locked && stage.state !== "current",
      "aria-current": index === bench.stage ? "step" : null, on: { click: () => { if (index !== bench.stage) app.ask("stage", { stage: index }); } },
    }, el("span", { class: "stage-disc", "aria-hidden": "true" }, picture), el("span", { text: app.mode === "phone" ? short[index] : stage.label }),
       stage.state === "locked" ? el("span", { class: "only-heard", text: t("locked") }) : null));
  }));
}

// The Pre-processing: the mesh with the element's technologies and what it is coloured by, then the four lists.
function listsPanel(bench, app) {
  const { nodes, elements } = bench.mesh, { quality } = bench, phone = app.mode === "phone";
  const mesh = el("section", { class: "block mesh-block", data: { on: String(app.live && !bench.card) } },
    el("div", { class: "row still" }, icon("mesh"), el("span", { class: "row-words" }, el("strong", { text: t("mesh") }),
      el("small", { text: t("mesh_counts", { elements: elements.length, nodes: nodes.length }) })), icon("check", "good")),
    ...bench.technologies.map((one) => toggle({ name: `technology:${one.name}`, label: one.label, on: one.on, disabled: !app.live || !one.enabled, tip: one.tip,
      onChange: (on) => app.ask("technology", { name: one.name, on }) })),
    el("div", { class: "colour-by", title: quality.tip }, el("span", { text: quality.label }),
      choices({ kind: "segments", name: "quality", label: quality.label, items: quality.choices, value: quality.on, disabled: !app.live, onChoose: (on) => app.look({ quality: on }) })),
    phone && bench.family !== "solid" ? toggle({ name: "thick", label: t(bench.family === "shell" ? "thick_shell" : "thick"), on: isThick(bench), disabled: !app.live, onChange: app.setThick }) : null);
  return [el("p", { class: "units-line", text: bench.units }), mesh,
          phone && quality.shown ? el("section", { class: "block quality-panel" }, ...qualityBox(quality.shown, app.quality)) : null,
          ...bench.lists.map((list) => listBlock(list, app))];
}

// A list: its title folds it (▴ open, ▾ folded); folded, it says how many objects it has and whether they are complete.
function listBlock(list, app) {
  const { title, card } = list, folded = app.folded.includes(card), choosing = !folded && app.adding === card;
  const add = (kind) => { app.showAdd(null); app.ask("object.add", { kind }); };
  const adder = list.add.length === 0 ? null : iconButton({
    name: `add:${card}`, label: list.tip, picture: "plus", look: "square add", disabled: !app.live, "aria-expanded": list.add.length > 1 ? String(choosing) : null,
    onPress: () => {
      if (folded) app.fold(card);                        // what is added is seen
      if (list.add.length === 1) add(list.add[0].kind);
      else app.showAdd(choosing ? null : card);
    },
  });
  const does = t(folded ? "show_list" : "fold_list"), whole = !list.problem && list.rows.every((row) => row.complete);
  return el("section", { class: "block", data: { list: card }, "aria-labelledby": `list-${card}` },
    el("div", { class: "block-head" }, el("button", { type: "button", class: "fold", title: does, "aria-expanded": String(!folded), "aria-label": `${title} · ${does}`, data: { key: `fold:${card}` }, on: { click: () => app.fold(card) } },
      el("i", { "aria-hidden": "true", text: folded ? "▾" : "▴" }), el("h2", { id: `list-${card}`, text: title }), folded && list.rows.length ? el("span", { class: "count", text: String(list.rows.length) }) : null,
      folded ? icon(whole ? "check" : "warning", whole ? "good" : "missing") : null), adder),
    list.problem ? el("p", { class: "problem", text: list.problem }) : null,
    choosing ? el("div", { class: "add-menu", role: "group", "aria-label": list.tip }, ...list.add.map((item) => el("button", {
      type: "button", disabled: !item.enabled, title: item.enabled ? null : t("not_in_phase"), data: { key: `kind:${item.kind}` }, on: { click: () => add(item.kind) } }, item.label))) : null,
    folded ? null : list.rows.length === 0 ? el("p", { class: "empty", text: list.empty }) : el("ul", { class: "rows" }, ...list.rows.map((row) => objectRow(row, app))));
}

const objectRow = (row, app) => el("li", { data: { selected: String(row.selected) } },
  el("button", { type: "button", class: "row", disabled: !app.live, data: { key: `object:${row.object}` }, "aria-expanded": String(row.selected),
                 on: { click: () => app.ask(row.selected ? "object.close" : "object.open", row.selected ? {} : { object: row.object }) } },
    el("span", { class: "badge", "aria-hidden": "true", vars: { "--mark": row.colour }, text: row.badge }),
    el("span", { class: "row-words" }, el("strong", { text: row.name }), el("small", { text: row.subtitle, data: { missing: String(!row.complete) } })),
    icon(row.complete ? "check" : "warning", row.complete ? "good" : "missing"),
    el("span", { class: "only-heard", text: row.complete ? t("complete") : t("incomplete") })),
  row.deletable ? iconButton({ name: `delete:${row.object}`, label: t("delete", { name: row.name }), picture: "close", look: "square bare",
                               disabled: !app.live, onPress: () => app.ask("object.delete", { object: row.object }) }) : null);

// The foot: one main button, what the reader does next; the history beside it while the bench is being built.
function footPanel(bench, app) {
  const { waiting, busy } = app;
  const main = (name, label, enabled, onPress, extra = {}) => button({ name: "main", label, look: `main ${name}`, disabled: !enabled, onPress, ...extra });
  const words = (op, label) => (label ? t(`${op}_step`, { step: label }) : t(op));
  const history = (op, label) => iconButton({
    name: op, picture: op, label: words(op, label), title: `${words(op, label)} · ${op === "undo" ? "Ctrl+Z" : "Ctrl+Y"}`, disabled: !app.live || !label, onPress: () => app.ask(op) });
  if (bench.stage === 0) {
    // With something missing it says what is missing; the list it is of says it too
    const { missing } = bench.prepare;
    const first = bench.card && app.mode !== "desktop" ? main("close", t("finish"), app.live, () => app.ask("object.close"))
      : bench.prepare.done && !missing ? main("solver", t("to_solver"), true, () => app.ask("stage", { stage: 1 }), { picture: "go" })
      : main("prepare", waiting ? t("prepare_waiting") : missing ?? t("prepare"), !missing && !busy && !waiting && !app.unsupported, app.prepare);
    return [first, el("div", { class: "history" },
      button({ name: "restore", label: t("restore"), tip: t("restore_tip"), look: "quiet", picture: "restore", disabled: !app.live, onPress: () => app.ask("restore") }),
      history("undo", bench.history.undo), history("redo", bench.history.redo))];
  }
  if (bench.stage === 1) {
    const { solver } = bench;
    if (!solver) return [];
    if (!solver.solved) return [main("solve", t("solve"), !busy && solver.solve.enabled, () => app.ask("solve"))];
    return [main("results", t("see_results"), true, () => app.ask("stage", { stage: 2 }), { picture: "go" }),
            button({ name: "solve-again", label: t("solve_again"), look: "quiet solve-again", picture: "play", disabled: busy || !solver.solve.enabled, onPress: () => app.ask("solve") })];
  }
  const { validation } = bench;
  if (!validation) return [];
  // Locked, its reason is a small box over it: under a mouse while it is on the button, always on a touch screen
  if (!validation.offered) return [el("div", { class: "lock-note", id: "no-theory" }, el("strong", { text: validation.locked ?? "" }), el("span", { text: validation.reason ?? "" })),
                                   main("validate", t("validate"), false, null, { picture: "lock", description: "no-theory" })];
  return [button({ name: "main", label: validation.on ? t("close_validation") : t("validate"), look: validation.on ? "main opened" : "main",
                   disabled: busy, onPress: () => app.ask("validate", { on: !validation.on }) })];
}

const statusPanel = (bench) => bench.status.map((text) => el("span", { text }));

// Over the scene: the drawer's button; a phone, which has no axes to press, chooses the view here.
function sceneTools(bench, app, hasColumn) {
  const views = [["Isometric", t("view_isometric")], ["Front", t("view_front")], ["Top", t("view_top")], ["Right", t("view_right")]], phone = app.mode === "phone";
  return [
    phone ? el("button", { type: "button", class: "square", "aria-label": t("views"), title: t("views"), "aria-haspopup": "menu", "aria-expanded": "false", data: { key: "views" },
      on: { click: (event) => openMenu(event.currentTarget, t("views"), views.map(([name, label]) => ({ label, act: () => app.camera(name) }))) } }, icon("view")) : null,
    phone ? iconButton({ name: "fit", label: t("fit"), picture: "fit", onPress: () => app.camera("Fit") }) : null,
    app.mode === "drawer" && hasColumn ? el("button", { type: "button", class: "accent drawer-button", "aria-expanded": String(app.drawer), data: { key: "drawer" },
      on: { click: app.toggleDrawer } }, icon("panel"), el("span", { text: t("details") })) : null,
  ];
}

// The way into the guide of the element chosen, at the scene's upper right; an open card is under it, or takes its place.
function guideButton(bench, app) {
  if (bench.stage === 1 || (bench.card && app.mode !== "desktop") || (bench.stage === 2 && !bench.field)) return [];
  const label = t(bench.stage === 0 ? "guide" : "results_guide");
  const way = button({ name: "guide", label, tip: t(bench.stage === 0 ? "guide_tip" : "results_guide_tip"), look: "accent", picture: "book", disabled: !app.guided, onPress: app.openGuide });
  way.setAttribute("aria-label", label);            // a short screen shows only the book
  return [way];
}

function drawerHead(close) {
  return el("div", { class: "drawer-head" }, el("h2", { text: t("details") }), iconButton({ name: "drawer-close", label: t("close"), picture: "close", look: "square bare", onPress: close }));
}
return { drawerHead, footPanel, guideButton, headPanel, listsPanel, sceneTools, stagesPanel, statusPanel };
};

modulesOfThePage["camera.js"] = () => {
/*
 * CAE Fundamentals, the web version: the camera of the scene as arithmetic, the sums of cae_lab/scene/camera.py in the
 * same order (tests/test_web_scene.py compares the two on the same points). No page here: Node imports it too.
 *
 * A parallel projection. The three axes of a camera are the screen's right, the screen's down and the depth, which grows
 * to the viewer: right x up = toward the viewer, as X x Y = Z. A point of the screen is [x, y] in pixels, y downwards.
 *
 * The camera of the scene:  {axes, center, zoom, pan: [x, y], width, height, length}
 * What project() needs:     {axes, center, scale, x0, y0}  (frameOf makes it from the first)
 */

const rad = (degrees) => degrees * (Math.PI / 180);

/** The standard views: [azimuth, elevation]. */
const VIEWS = {
  Isometric: [rad(-34), rad(28)], Top: [0, Math.PI / 2], Bottom: [0, -Math.PI / 2], Front: [0, 0],
  Back: [Math.PI, 0], Right: [Math.PI / 2, 0], Left: [-Math.PI / 2, 0],
};
const ZOOM_LIMITS = [0.05, 30];            // by the hand
const FIT_LIMITS = [0.15, 4];              // by the fit
const FORCE_ARROW = 0.85;                  // the length of a force's arrow, in reference lengths of the bench

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** The axes of a camera that only turned about the vertical (azimuth) and leaned (elevation). */
function viewAxes(azimuth, elevation) {
  const c = Math.cos(azimuth), s = Math.sin(azimuth), p = Math.sin(elevation), q = Math.cos(elevation);
  return [[c, s, 0], [s * p, -c * p, -q], [s * q, -c * q, p]];
}

/** Pixels per unit of length: at zoom 1 the scene is 6.8 x 5.4 reference lengths. */
function screenScale(width, height, zoom, length) {
  return (Math.min(width / 6.8, height / 5.4) * zoom) / length;
}

/** What every projection of one picture shares. */
function frameOf(camera) {
  return {
    axes: camera.axes, center: camera.center, scale: screenScale(camera.width, camera.height, camera.zoom, camera.length),
    x0: camera.width / 2 + camera.pan[0], y0: camera.height / 2 + camera.pan[1],
  };
}

/** Positions [x, y, z] on the screen: [x, y, depth] each. */
function project(points, camera) {
  const { axes: [a, b, depth], center, scale, x0, y0 } = camera.scale === undefined ? frameOf(camera) : camera;
  return points.map((position) => {
    const x = position[0] - center[0], y = position[1] - center[1], z = position[2] - center[2];
    return [x0 + (a[0] * x + a[1] * y + a[2] * z) * scale, y0 + (b[0] * x + b[1] * y + b[2] * z) * scale,
            depth[0] * x + depth[1] * y + depth[2] * z];
  });
}

/** The position that project() puts at the point [x, y] of the screen with this depth. */
function unproject([x, y], depth, frame) {
  const u = (x - frame.x0) / frame.scale, v = (y - frame.y0) / frame.scale, [a, b, d] = frame.axes;
  return [0, 1, 2].map((i) => frame.center[i] + a[i] * u + b[i] * v + d[i] * depth);
}

/** The axes turned by an angle (its cosine and sine) about a unit axis given in camera coordinates. */
function turned(axes, axis, cosine, sine) {
  const columns = [0, 1, 2].map((k) => {
    const column = [axes[0][k], axes[1][k], axes[2][k]];
    const product = cross(axis, column), parallel = dot(axis, column) * (1 - cosine);
    return [0, 1, 2].map((i) => column[i] * cosine + product[i] * sine + axis[i] * parallel);
  });
  return [0, 1, 2].map((i) => columns.map((column) => column[i]));
}

/** The axes after a drag from start to end: an arcball, a complete rotation, roll included (null: it turned nothing). */
function orbit(axes, start, end, width, height) {
  const radius = Math.min(width, height) / 2;
  const sphere = (point) => {
    const x = (point[0] - width / 2) / radius, y = (point[1] - height / 2) / radius, length = Math.hypot(x, y);
    return length <= 1 ? [x, y, Math.sqrt(Math.max(0, 1 - length * length))] : [x / length, y / length, 0];
  };
  const a = sphere(start), b = sphere(end), axis = cross(a, b), sine = Math.sqrt(dot(axis, axis));
  if (sine < 1e-12) return null;
  return turned(axes, axis.map((v) => v / sine), clamp(dot(a, b), -1, 1), sine);
}

/** The zoom and the pan after a zoom that keeps the point `anchor` of the screen where it is. */
function zoomAbout(zoom, pan, factor, anchor, width, height) {
  const next = clamp(zoom * factor, ...ZOOM_LIMITS), origin = [width / 2, height / 2];
  return [next, [0, 1].map((i) => (pan[i] + origin[i] - anchor[i]) * (next / zoom) + anchor[i] - origin[i])];
}

/** Where the arrow of a nodal force ends. */
function forceTip(position, force, length) {
  const magnitude = Math.sqrt(dot(force, force));
  return position.map((x, i) => x + (force[i] / magnitude) * FORCE_ARROW * length);
}

/** The center and the zoom that show the positions, leaving `margins` pixels free across and down. */
function fit(positions, axes, width, height, length, margins) {
  const range = (values) => {
    let low = Infinity, high = -Infinity;
    for (const value of values) { low = Math.min(low, value); high = Math.max(high, value); }
    return [low, high];
  };
  const center = [0, 1, 2].map((i) => { const [low, high] = range(positions.map((p) => p[i])); return (low + high) / 2; });
  const extent = (axis) => {
    const [low, high] = range(positions.map((p) => dot(axis, p.map((v, i) => v - center[i]))));
    return Math.max(0.1 * length, high - low);
  };
  const scale = screenScale(width, height, 1, length);
  return [center, clamp(Math.min((width - margins[0]) / extent(axes[0]) / scale, (height - margins[1]) / extent(axes[1]) / scale),
                        ...FIT_LIMITS)];
}

/** The axes `share` of the way from one camera to another, by one turn about one axis (a camera's flight). */
function axesBetween(from, to, share) {
  if (share >= 1) return to;
  // R = to . from^T turns `from` into `to`, in camera coordinates
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => dot(to[i], from[j])));
  const cosine = clamp((R[0][0] + R[1][1] + R[2][2] - 1) / 2, -1, 1), angle = Math.acos(cosine);
  if (angle < 1e-9) return to;
  let axis = [R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1]];
  if (Math.PI - angle < 1e-4) {                    // half a turn: the axis is in R + I, not in R - R^T
    const k = [0, 1, 2].reduce((best, i) => (R[i][i] > R[best][best] ? i : best), 0);
    axis = [0, 1, 2].map((i) => R[i][k] + (i === k ? 1 : 0));
  }
  const norm = Math.sqrt(dot(axis, axis));
  return turned(from, axis.map((v) => v / norm), Math.cos(share * angle), Math.sin(share * angle));
}
return { FIT_LIMITS, FORCE_ARROW, VIEWS, ZOOM_LIMITS, axesBetween, cross, dot, fit, forceTip, frameOf, orbit, project, screenScale, unproject, viewAxes, zoomAbout };
};

modulesOfThePage["card.js"] = () => {
// The card of the open object: where it acts (tap in the scene, or step through the nodes) and what it is worth.
const { button, iconButton, numberField } = moduleOf("controls.js");
const { el } = moduleOf("dom.js");
const { t } = moduleOf("texts.js");

const AXIS = { x: "var(--axis-x)", y: "var(--axis-y)", z: "var(--axis-z)" };
const axisColour = (key) => AXIS[String(key).slice(-1).toLowerCase()] ?? "var(--scene-edge)";
const nodeName = (kind, id) => (kind === "nodes" ? "N" : "E") + String(id).padStart(2, "0");

// The value of a field with one of its entries changed, as object.change takes it.
function changedField(field, key, value) {
  if (field.field === "section") return { section: { [key]: value } };
  return { [field.field]: field.entries.map((entry) => (entry.key === key ? value : entry.value)) };
}

// card: the view's, with what was just picked; at: the piece the arrows are on;
// app: {mode, live, change(fields), pick(id), step(by), close(), remove()}
function cardPanel(card, row, mesh, at, app) {
  if (app.mode === "desktop") return deskCard(card, row, app);
  const beside = app.mode === "phone" && !card.rest && card.picked.length > 0 && card.picked.length <= 3;     // a line less on a phone
  return el("div", { class: "object-card" },
    el("div", { class: "card-head" },
      el("span", { class: "badge", "aria-hidden": "true", vars: { "--mark": row?.colour ?? "var(--steel-selected)" }, text: row?.badge ?? "" }),
      el("h2", { text: card.title }), beside ? chips(card) : null, iconButton({ name: "card-close", label: t("close"), picture: "close", look: "square bare", onPress: app.close })),
    card.rest ? el("p", { class: "aside", text: row?.subtitle ?? "" }) : picks(card, mesh, at, app, beside),
    ...card.fields.map((field) => fieldGroup(field, app)),
    row?.deletable ? button({ name: "card-delete", label: t("delete", { name: row.name }), look: "quiet danger", picture: "close", disabled: !app.live, onPress: app.remove }) : null);
}

// A mouse picks in the scene and has the ✕ of the row: only where the object acts and what it is worth. The window's.
function deskCard(card, row, app) {
  const { where, pending, lines, after } = card.texts;
  return el("div", { class: "object-card" },
    el("div", { class: "card-head" }, el("span", { class: "badge", "aria-hidden": "true", vars: { "--mark": row?.colour ?? "var(--steel-selected)" }, text: row?.badge ?? "" }),
      el("h2", { text: card.title }), iconButton({ name: "card-close", label: t("close"), picture: "close", look: "square bare", onPress: app.close }),
      el("p", { class: "card-where", data: { missing: String(pending) }, text: where })),
    lines.length ? el("div", { class: card.kind === "fixed" ? "card-lines fixed" : "card-lines" }, ...lines.map((text) => el("p", { text }))) : null,
    ...card.fields.map((field) => fieldGroup(field, app)),
    after.length ? el("div", { class: "card-after" }, ...after.map((text) => el("p", { text }))) : null,
    button({ name: "card-done", label: t("finish"), look: "main card-done", disabled: !app.live || !card.complete, onPress: app.close }));
}

const CHIPS = 12;                                        // names written; of a clamped edge of a shell, the first ones and how many more
function chips(card) {
  const names = [...card.picked].sort((a, b) => a - b).map((id) => nodeName(card.picks, id)), more = names.length - CHIPS;
  const shown = more > 1 ? [...names.slice(0, CHIPS), `+${more}`] : names;
  return shown.map((text) => el("span", { class: "chip", text }));
}

function picks(card, mesh, at, app, beside) {
  const nodes = card.picks === "nodes";
  const all = nodes ? mesh.nodes : mesh.elements;
  const current = all[at] ?? all[0];
  const name = nodeName(card.picks, current.id);
  const inside = card.picked.includes(current.id);
  return el("div", { class: "picks" },
    beside ? null : el("p", { class: "picked", data: { missing: String(card.picked.length === 0) } },
      card.picked.length === 0 ? t(nodes ? "pick_nodes" : "pick_elements") : chips(card)),
    el("div", { class: "pick-row", role: "group", "aria-label": t(nodes ? "nodes" : "elements") },
      iconButton({ name: "pick-previous", label: t("previous"), picture: "previous", disabled: !app.live, onPress: () => app.step(-1) }),
      el("output", { text: name }),
      iconButton({ name: "pick-next", label: t("next"), picture: "next", disabled: !app.live, onPress: () => app.step(1) }),
      button({ name: "pick-toggle", label: inside ? t("take_out") : t("put_in"), look: inside ? "accent" : "plain", disabled: !app.live, onPress: () => app.pick(current.id) })));
}

function fieldGroup(field, app) {
  const numbers = field.field === "total" || field.field === "section";
  return el("div", { class: "field", role: "group", "aria-label": field.label || field.entries.map((entry) => entry.label).join(", ") }, field.label ? el("h3", { text: field.label }) : null,
    numbers ? field.entries.map((entry) => numberField({
      name: `${field.field}:${entry.key}`, label: entry.label, colour: field.field === "total" ? axisColour(entry.key) : "var(--scene-edge)", unit: field.unit,
      value: entry.value, disabled: !app.live || !entry.enabled, signed: app.mode !== "desktop", tip: entry.enabled ? null : t("not_in_phase"), onCommit: (value) => app.change(changedField(field, entry.key, value)),
    })) : el("div", { class: "dofs" }, ...field.entries.map((entry) => el("button", {
      type: "button", class: "dof", role: "switch", "aria-checked": String(entry.value), disabled: !app.live || !entry.enabled,
      vars: { "--mark": axisColour(entry.key) }, data: { key: `${field.field}:${entry.key}` },
      on: { click: () => app.change(changedField(field, entry.key, !entry.value)) },
    }, el("span", { text: entry.label })))));
}
return { cardPanel, changedField, nodeName };
};

modulesOfThePage["chapter.js"] = () => {
// Chapter 0, "Why [K]{u} = {F}?": the laboratory behind the cover's theory card, laid out as a bench. Python keeps the state
// and writes every number and sentence (web/bridge_chapter.py); the page asks for each change and draws the answer.
const { sheet } = moduleOf("chapter_paint.js");
const { drawPlot, VIEWS } = moduleOf("chapter_plot.js");
const { drawPanel, drawScene, handlesOf, layoutOf, naturalPanel, panelLayout, stackedLayout } = moduleOf("chapter_scene.js");
const { modelTile, springPicture } = moduleOf("chapter_tiles.js");
const { button, iconButton } = moduleOf("controls.js");
const { el, icon } = moduleOf("dom.js");

// "u<sub>B</sub> (mm)" as elements
const typeset = (marked) => marked.split(/(<sub>.*?<\/sub>)/).filter(Boolean).map((one) => (one.startsWith("<sub>") ? el("sub", { text: one.slice(5, -6) }) : one));
const inside = (one, x, y) => x >= one.x && x <= one.x + one.width && y >= one.y && y <= one.y + one.height;

// options: {ask(fields), reducedMotion, words: {locked, close}, onClose}
function mountChapter(root, options) {
  const { ask, reducedMotion, words, onClose } = options;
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
  const lanes = el("div", { class: "chapter-lanes" }, canvas), panel = el("div", { class: "chapter-panel" }, panelCanvas, plot, chips);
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
    if (before !== plan.key && panel.clientWidth > 0) matrix.scrollIntoView({ block: "nearest" });      // under the panel, out of sight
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
    const stacked = panel.clientWidth > 0;                // the sheet gives the panel a box of its own, under the lanes (chapter.css)
    const { width, height } = scene.getBoundingClientRect();
    if (width < 50 || height < 50) return;
    at = stacked ? stackedLayout(canvas.getContext("2d"), lab, lanes.clientWidth) : layoutOf(lab, width, height, true);
    lanes.style.height = stacked ? `${at.height}px` : "";
    drawScene(sheet(canvas, at.width, at.height), lab, at, { tick, handle: pulling?.handle ?? hovered });
    let box = at.panel, ctx = null;
    if (stacked) {
      box = { x: 0.5, y: 0.5, width: panel.clientWidth - 1, stacked };
      box.height = Math.round(naturalPanel(panelCanvas.getContext("2d"), lab.plan, box));
      panelCanvas.style.height = `${box.height + 1}px`;
      ctx = sheet(panelCanvas, box.width + 1, box.height + 1);
    } else ctx = canvas.getContext("2d");
    drawPanel(ctx, lab, box);
    placeParts(ctx, box, stacked);
  }

  function placeParts(ctx, box, stacked) {
    const energy = energies[lab.model.count], view = VIEWS[energy.kind], { plot: room, chips: top } = panelLayout(ctx, lab.plan, box), offset = stacked ? 0 : box.x;
    plot.hidden = room === 0;
    if (room) {
      const wide = Math.min(box.width - 32, (room * view[0]) / view[1]);
      Object.assign(plot.style, { left: `${offset + (box.width - wide) / 2}px`, top: `${box.y + 40}px`, width: `${wide}px`, height: `${room}px` });
      plot.dataset.turns = String(energy.kind === "bowl");
      drawPlot(sheet(plot, wide, room), energy, lab.ball, turn, wide, room, stacked);
    }
    Object.assign(chips.style, { left: `${offset + 20}px`, top: `${top}px` });
    if (stacked) matrix.removeAttribute("style");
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
return { mountChapter };
};

modulesOfThePage["chapter_paint.js"] = () => {
// The pencils of Chapter 0's pictures, on a canvas: text with subscripts, arrows, small captions. A text may carry
// <sub>...</sub>, as Python writes it (cae_lab/chapter_zero_plan.py).
const UI = 'Selawik, "Segoe UI", system-ui, sans-serif', MATH = '"STIX Two Math", Cambria, serif', MONO = 'Consolas, "Cascadia Mono", "DejaVu Sans Mono", monospace';
const KICKER = 12, LABEL = 12, VALUE = 13, TAG = 14, FORMULA = 15;

const known = {};
// A colour of theme.css by its name; anything else is a colour already.
function ink(name) {
  if (!/^[a-z]/.test(name) || name.startsWith("rgb")) return name;
  return (known[name] ??= getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim());
}
const parts = (colour) => { const hex = ink(colour); return hex.startsWith("rgb") ? hex.match(/[\d.]+/g).slice(0, 3).map(Number) : [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)); };
const faded = (colour, alpha) => `rgba(${parts(colour).join(",")},${alpha})`;
function mix(first, second, share) {
  const a = parts(first), b = parts(second);
  return `rgb(${a.map((one, i) => Math.round(one + (b[i] - one) * share)).join(",")})`;
}

// A canvas of its box's size in the pixels of the screen, cleared: its context draws in CSS pixels.
function sheet(canvas, width, height) {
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

function widthOf(ctx, marked, size, { bold = false, family = UI } = {}) {
  return segments(marked).reduce((sum, [text, level]) => {
    ctx.font = face(level ? size * 0.72 : size, bold, family);
    return sum + ctx.measureText(text).width;
  }, 0);
}

// Writes on the baseline y; returns where it ends.
function write(ctx, x, y, marked, colour, size = LABEL, { bold = false, family = UI, anchor = "start" } = {}) {
  if (anchor !== "start") x -= widthOf(ctx, marked, size, { bold, family }) / (anchor === "middle" ? 2 : 1);
  ctx.fillStyle = ink(colour);
  for (const [text, level] of segments(marked)) {
    ctx.font = face(level ? size * 0.72 : size, bold, family);
    ctx.fillText(text, x, y - level * (level > 0 ? 0.38 : 0.28) * size);
    x += ctx.measureText(text).width;
  }
  return x;
}

function kickerFace(ctx) {
  ctx.font = face(KICKER, true, UI);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "1px";
}

function kickerWidth(ctx, text) {
  ctx.save();
  kickerFace(ctx);
  const { width } = ctx.measureText(text);
  ctx.restore();
  return width;
}

// Its letters closer where the title is longer than `most`
function kicker(ctx, x, y, text, colour = "secondary", most = Infinity) {
  ctx.save();
  kickerFace(ctx);
  const over = ctx.measureText(text).width - most;
  if (over > 0 && "letterSpacing" in ctx) ctx.letterSpacing = `${Math.max(0, 1 - over / text.length)}px`;
  ctx.fillStyle = ink(colour);
  ctx.fillText(text, x, y);
  const { width } = ctx.measureText(text);
  ctx.restore();
  return x + width;
}

function line(ctx, points, colour, width = 1, { dash = [], round = false, closed = false, fill = null } = {}) {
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

function disc(ctx, [x, y], radius, fill, colour = null, width = 1) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  if (fill) { ctx.fillStyle = ink(fill); ctx.fill(); }
  if (colour) { Object.assign(ctx, { strokeStyle: ink(colour), lineWidth: width }); ctx.stroke(); }
}

function box(ctx, x, y, width, height, radius, fill, colour = null, thick = 1) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  if (fill) { ctx.fillStyle = ink(fill); ctx.fill(); }
  if (colour) { Object.assign(ctx, { strokeStyle: ink(colour), lineWidth: thick }); ctx.stroke(); }
}

function arrow(ctx, [x0, y0], [x1, y1], colour, width = 3, head = 12) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length < 1) return;
  const ux = (x1 - x0) / length, uy = (y1 - y0) / length, size = Math.min(head, length), base = [x1 - ux * size, y1 - uy * size];
  line(ctx, [[x0, y0], base], colour, width);
  line(ctx, [[x1, y1], [base[0] - uy * size / 2, base[1] + ux * size / 2], [base[0] + uy * size / 2, base[1] - ux * size / 2]], null, 0, { fill: colour });
}
return { FORMULA, KICKER, LABEL, MATH, MONO, TAG, UI, VALUE, arrow, box, disc, faded, ink, kicker, kickerWidth, line, mix, sheet, widthOf, write };
};

modulesOfThePage["chapter_plot.js"] = () => {
// The energy of Chapter 0: the parabola of one spring, or the bowl of two as a surface the hand turns. The curves, the
// surface with its colours, the contours and the ball come from Python (web/bridge_chapter.py); here they are only
// projected, in parallel, as the window does (cae_lab/gui/chapter_zero_pictures.py, EnergyPlot).
const { arrow, box, disc, faded, ink, LABEL, line, MATH, widthOf, write } = moduleOf("chapter_paint.js");

const VIEWS = { parabola: [290, 212], bowl: [290, 260] };
const LEFT = 58, RIGHT = 278, TOP = 26, BOTTOM = 168, math = { family: MATH };

function drawPlot(ctx, energy, ball, turn, width, height, keepLetters = false) {
  const view = VIEWS[energy.kind], scale = Math.min(width / view[0], height / view[1]), letters = keepLetters ? LABEL / Math.min(1, scale) : LABEL;
  box(ctx, 0.5, 0.5, width - 1, height - 1, 8, "block", "border");
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(1, 1, width - 2, height - 2, 8);
  ctx.clip();
  ctx.scale(scale, scale);
  (energy.kind === "bowl" ? drawBowl : drawParabola)(ctx, energy, ball, turn, letters);
  ctx.restore();
}

// A name on its own ground, so that no line runs through it
function note(ctx, x, y, text, colour, letters, anchor = "middle") {
  const width = widthOf(ctx, text, letters, math), left = x - { start: 0, middle: width / 2, end: width }[anchor];
  ctx.fillStyle = ink("block");
  ctx.fillRect(left - 3, y - 12, width + 6, 16);
  write(ctx, left, y, text, colour, letters, math);
}

function drawParabola(ctx, energy, ball, _turn, letters) {
  const { range, end, noted, bottom } = energy;
  const x = (u) => LEFT + (u / end) * (RIGHT - LEFT), y = (joules) => BOTTOM - ((joules + range) / (2 * range)) * (BOTTOM - TOP);
  for (const [value, text] of energy.levels) {
    line(ctx, [[LEFT, y(value)], [RIGHT, y(value)]], value === 0 ? "field-border" : "scene-grid");
    if (text) write(ctx, LEFT - 6, y(value) + 4, text, "secondary", letters, { anchor: "end" });
  }
  for (const [value, text] of energy.marks) write(ctx, x(value), BOTTOM + 17, text, "secondary", letters, { anchor: "middle" });
  write(ctx, RIGHT, BOTTOM + 34, energy.axis, "secondary", letters, { family: MATH, anchor: "end" });
  const curve = (one, colour, thick, dash = []) => line(ctx, energy.curves.map((row) => [x(row[0]), y(row[one])]), colour, thick, { dash });
  curve(1, "ready", 1.5, [5, 4]);
  curve(2, "amber", 1.5, [5, 4]);
  curve(3, "accent", 2.5);
  note(ctx, x(noted[0]), y(noted[1]) - 9, "U", "ready", letters, "end");
  note(ctx, x(noted[0]), y(noted[2]) + 17, "\u2212W", "amber", letters, "start");
  line(ctx, [[x(bottom[0]) - 26, y(bottom[1])], [x(bottom[0]) + 26, y(bottom[1])]], "ready", 1.5);
  note(ctx, x(bottom[0]), y(bottom[1]) + 18, "\u2202\u03a0/\u2202u = 0", "ready", letters);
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

function drawBowl(ctx, energy, ball, turn, letters) {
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
  axisNames(ctx, energy, under, letters);
  const raised = ([x, y]) => [x, y - 6], at = raised(see(...ball.at));
  if (ball.down) { const end = raised(see(...ball.down)); arrow(ctx, at, end, "deep", 4.4, 11); arrow(ctx, at, end, "text", 2.2, 9); }
  disc(ctx, at, 7, "text", "deep", 2);
  write(ctx, 12, 22, ball.text, "text", letters + 1, math);
}

// u_B and u_C on the floor's front edges, pushed out of the floor, with their ends in mm, each short of the corner where the
// two edges meet: there one covered the other
function axisNames(ctx, energy, under, letters) {
  const centre = under(0, 0);
  const out = ([x, y], reach) => { const length = Math.hypot(x - centre[0], y - centre[1]) || 1; return [x + ((x - centre[0]) * reach) / length, y + ((y - centre[1]) * reach) / length]; };
  energy.axes.forEach(([name, end], axis) => {
    const point = (along, other) => (axis === 0 ? under(along, other) : under(other, along));
    const other = point(0, -0.5)[1] > point(0, 0.5)[1] ? -0.5 : 0.5, label = out(point(0, other), 16), tip = out(point(0.38, other), 14);
    note(ctx, label[0], label[1] + 5, name, "secondary", letters);
    note(ctx, tip[0], tip[1] + 5, end, "secondary", letters);
  });
}
return { VIEWS, drawPlot };
};

modulesOfThePage["chapter_scene.js"] = () => {
// The laboratory of Chapter 0 as the window draws it (cae_lab/gui/chapter_zero_pictures.py): the step's formula, the spring
// over the element on one x axis, and at the right the step's panel; on a screen without room for the panel, over it,
// the same drawing in the width there is, its labels in rows of their own. Every text and number is Python's (`lab`, what
// `chapter` answers); here are only the places. drawScene returns where the hand can pull and where the panel's parts are.
const { arrow, box, disc, faded, FORMULA, ink, KICKER, kicker, kickerWidth, LABEL, line, MATH, mix, MONO, TAG, VALUE, widthOf, write } = moduleOf("chapter_paint.js");

const MARGIN = 24, GAP = 36, WALL = 46, LOAD_ROOM = 130, DEPTH = [40, -26], DIM = 0.45, FORCE_SCALE = 0.0085, CHIPS = 84, STIFFNESS = 15, ASSEMBLY_GAP = 26;
const EDGE = 12, SHALLOW = [24, -26], PULL = 18, ROW = 52, UNIT_ROW = 18;             // without the panel at the side: margin, depth, shortest arrow, a second equation, "N/mm"
const REACH = { 1: 625, 2: 895 }, PULLED = { 1: 0.28, 2: 1 }, FACE = { 1: 0, 2: 74, 3: 64 };
const math = { family: MATH }, centred = { family: MATH, anchor: "middle" };
const spring = { A: () => mix("moment", "axis-z", 0.45), B: () => mix("moment", "axis-x", 0.55) };       // each spring's own ink, from step 2 on

// The ink of a part of an equation: "A" or "B" a spring's, "S" quiet, "" the text's.
const inkOf = (key, step) => (key in spring ? (step >= 2 ? spring[key]() : ink("secondary")) : ink(key ? "secondary" : "text"));

function layoutOf(lab, width, height, withPanel) {
  const { count, dimension } = lab.model, hero = height >= 600 ? 28 : 22, top = 12 + (hero > 22 ? 80 : 66);
  const cardWidth = width >= 1100 ? 392 : 280, cardLeft = withPanel ? width - MARGIN - cardWidth : width;
  const first = top + 128, lowest = height - 154;
  const second = lowest < first + 252 ? Math.max(first + 210, lowest) : first + 252 + (lowest - first - 252) / 2;
  const room = LOAD_ROOM + (dimension === 3 ? DEPTH[0] : 0), area = cardLeft - GAP - MARGIN;
  const scale = Math.max(0.2, Math.min(0.95, (area - WALL - room) / REACH[count]));
  const start = MARGIN + Math.max(0, (area - WALL - REACH[count] * scale - room) / 2), left = start + WALL, [ub, uc] = lab.u;
  const xs = count === 1 ? [left, left + scale * (380 + 160 * ub)] : [left, left + scale * (230 + 60 * ub), left + scale * (630 + 60 * uc)];
  return { width, height, hero, start, scale, xs, cardLeft, first: Math.round(first), second: Math.round(second), middle: Math.round((first + 6 + second) / 2),
           end: cardLeft - 8, row: 0, depth: DEPTH,
           panel: withPanel ? { x: cardLeft, y: 16, width: cardWidth, height: height - 32 } : null };
}

// The same without a panel at its side: the scene takes the width there is and says how tall it is. The farthest node and
// its load, at their largest, end inside it; two equations that do not fit side by side stand one under the other.
function stackedLayout(ctx, lab, width) {
  const { count, dimension } = lab.model, { plan } = lab, depth = dimension === 3 ? SHALLOW : [0, 0], start = EDGE, left = start + 32, room = width - EDGE / 2 - left;
  const widest = Math.max(...plan.forces_element.map((text) => widthOf(ctx, text, VALUE, math))), beyond = depth[0] + 17 + widest;
  const scale = Math.min(0.95, (room - beyond) / REACH[count], (room - beyond - PULL) / (REACH[count] - 85)), [ub, uc] = lab.u;
  const xs = count === 1 ? [left, left + scale * (380 + 160 * ub)] : [left, left + scale * (230 + 60 * ub), left + scale * (630 + 60 * uc)];
  const wide = (equations) => equationWidths(ctx, equations, VALUE).reduce((sum, one) => sum + one + 8, -8) > width - 2 * EDGE;
  const row = plan.step >= 2 && count > 1 && (wide(plan.equations_spring) || wide(plan.equations_element)) ? ROW : 0;
  const first = 220, middle = first + 132 + row, second = middle + 127 + (dimension === 3 ? 30 : 0);
  return { stacked: true, width, height: second + 161 + row, hero: 28, start, scale, xs, cardLeft: width, end: width - EDGE, row, depth, first, second, middle, panel: null };
}

// Neighbours that do not overlap: each centre as near its own as the widths, `gap` between them and the two ends allow.
function spread(wanted, widths, low, high, gap = 8) {
  let centres = [...wanted];
  for (let i = 1; i < centres.length; i += 1) {
    const overlap = centres[i - 1] + widths[i - 1] / 2 + gap - (centres[i] - widths[i] / 2);
    if (overlap > 0) { centres[i - 1] -= overlap / 2; centres[i] += overlap / 2; }
  }
  const over = centres.at(-1) + widths.at(-1) / 2 - high;
  if (over > 0) centres = centres.map((centre) => centre - over);
  const under = low - (centres[0] - widths[0] / 2);
  return under > 0 ? centres.map((centre) => centre + under) : centres;
}

// The centres of the labels of the loaded nodes: on their nodes, or beside them where one would write over the next.
const besideTheNext = (at, nodes, widths) => (at.stacked || nodes.some((x, i) => i > 0 && x - widths[i] / 2 < nodes[i - 1] + widths[i - 1] / 2) ? spread(nodes, widths, at.start, at.end) : nodes);

// A label over each loaded node, in one row.
function writeRow(ctx, at, y, texts, colour) {
  const nodes = at.xs.slice(1), widths = texts.map((text) => widthOf(ctx, text, TAG, math)), centres = besideTheNext(at, nodes, widths);
  texts.forEach((text, i) => write(ctx, centres[i], y, text, colour, TAG, centred));
}

const equationWidths = (ctx, equations, size) => equations.map((one) => Math.max(one.parts.reduce((sum, [text]) => sum + widthOf(ctx, text, size, math), 0), widthOf(ctx, one.numbers, size - 0.5, math)) + 20);

// What the hand can pull: a node or a face, the displacement it moves and the pixels of a millimetre.
function handlesOf(lab, at) {
  if (!lab.displacements.enabled) return [];
  const { count, dimension } = lab.model, perMm = at.scale * (count === 1 ? 160 : 60), lift = dimension === 3 ? -at.depth[1] : 0, height = FACE[dimension] || 28;
  return at.xs.slice(1).flatMap((x, index) => [
    { index, perMm, round: true, x: x - 15, y: at.first - 15, width: 30, height: 30 },
    { index, perMm, round: false, x: x - 12, y: at.second - height / 2 - lift - 10, width: 24 + (lift ? at.depth[0] : 0), height: height + lift + 20 }]);
}

function drawScene(ctx, lab, at, { tick = 1, handle = null } = {}) {
  const { plan } = lab, { step } = plan, { start, xs, first, second, middle } = at;
  const ground = ctx.createLinearGradient(0, 0, 0, at.height);
  ground.addColorStop(0, ink("view-top"));
  ground.addColorStop(1, ink("view-bottom"));
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, at.width, at.height);
  drawHero(ctx, plan, at, tick);
  line(ctx, [[start, middle], [at.stacked ? at.end : at.cardLeft - GAP / 2, middle]], "border");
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
  const [caption, formula] = plan.hero, room = (at.stacked ? at.end : at.cardLeft - GAP) - at.start;
  kicker(ctx, at.start, 34, caption, "accent");
  let size = at.hero;
  while (size > (at.stacked ? 12 : 16) && widthOf(ctx, `${formula} \u2713`, size, math) > room) size -= 1;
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
  // The loads in a row of their own: always in a stacked scene, and where a load and the name of the next spring have no room side by side
  const nameLeft = (i) => xs[i] + forces[i - 1] * FORCE_SCALE * scale + 16 + widthOf(ctx, plan.forces_spring[i - 1], TAG, math), nameWidth = (i) => widthOf(ctx, plan.spring_names[i], FORMULA, math);
  const inRows = at.stacked || (count > 1 && nameLeft(1) + nameWidth(1) > xs[2] - 9);
  wall(ctx, xs[0], y, 70);
  for (let i = 0; i < count; i += 1) {
    const a = xs[i] + 7, b = xs[i + 1] - 7, key = "AB"[i];
    coil(ctx, a, b, y, plan.step >= 2 ? inkOf(key, 2) : "steel-line");
    let name = (a + b) / 2;
    if (i > 0 && !inRows) name = Math.min(Math.max(name, nameLeft(i) + nameWidth(i) / 2), b - nameWidth(i) / 2 - 2);      // clear of the load of the node before, which rides over this coil
    write(ctx, name, y - (inRows ? 20 : 24), plan.spring_names[i], inkOf(key, plan.step), FORMULA, centred);
  }
  for (const x of xs) disc(ctx, [x, y], 6, "scene-node");
  for (let i = 0; i < count; i += 1) {
    const x = xs[i + 1], length = forces[i] * FORCE_SCALE * scale;
    if (i < count - 1) {
      line(ctx, [[x, y - 7], [x, y - 24]], "amber");
      arrow(ctx, [x, y - 24], [x + length, y - 24], "amber");
      if (!inRows) write(ctx, x + length + 8, y - 19, plan.forces_spring[i], "amber", TAG, math);
    } else {
      arrow(ctx, [x + 9, y], [x + 9 + length, y], "amber", 3.5, 13);
      if (!inRows) write(ctx, x + 17 + length, y + 5, plan.forces_spring[i], "amber", TAG, math);
    }
    const reach = pulled[i] * FORCE_SCALE * scale;
    if (Math.abs(reach) > 14) arrow(ctx, [x, y + 30], [x - reach, y + 30], green);
  }
  if (inRows) writeRow(ctx, at, y - 40, plan.forces_spring, "amber");
  writeRow(ctx, at, y - (inRows ? 62 : 52), plan.u_spring, "accent");
  drawBalance(ctx, lab, at, y + 62, plan.balance_spring, plan.equations_spring);
  write(ctx, xs[0] - 22, y + 62 + underBalance(ctx, plan, at, plan.support_spring, plan.balance_spring), plan.support_spring, "secondary", TAG, math);
}

// The support's force, a line under the balance; beside the slopes where they leave it room.
function underBalance(ctx, plan, at, support, readings) {
  if (plan.step >= 2) return 48 + at.row;
  const widths = readings.map(([text]) => widthOf(ctx, text, TAG, math)), first = besideTheNext(at, at.xs.slice(1), widths)[0] - widths[0] / 2;
  return at.stacked || at.xs[0] - 22 + widthOf(ctx, support, TAG, math) > first ? 24 : 0;
}

// Under each loaded node: its slope of the energy, quiet, in step 1; its equation, boxed, in step 2. Neighbours never overlap.
function drawBalance(ctx, lab, at, y, readings, equations) {
  const xs = at.xs.slice(1), { step } = lab.plan;
  if (step === 1) {
    const widths = readings.map(([text]) => widthOf(ctx, text, TAG, math)), centres = besideTheNext(at, xs, widths);
    centres.forEach((x, i) => write(ctx, x, y, readings[i][0], faded(readings[i][1] ? "ready" : "secondary", DIM), TAG, centred));
    return;
  }
  const low = at.stacked ? at.start : MARGIN;
  let size = VALUE, widths = equationWidths(ctx, equations, size);
  while (!at.row && size > 9 && widths.reduce((a, b) => a + b + 8, -8) > at.end - low) { size -= 0.5; widths = equationWidths(ctx, equations, size); }
  const centres = at.row ? xs.flatMap((x, i) => spread([x], [widths[i]], low, at.end)) : spread(xs, widths, low, at.end);
  equations.forEach((equation, i) => {
    const left = centres[i] - widths[i] / 2, top = y + i * at.row, wide = equation.parts.reduce((sum, [text]) => sum + widthOf(ctx, text, size, math), 0);
    box(ctx, left, top - 17, widths[i], 44, 6, "surface", faded(equation.balanced ? "ready" : "field-border", 0.85));
    equation.parts.reduce((x, [text, key]) => write(ctx, x, top, text, inkOf(key, step), size, math), centres[i] - wide / 2);
    write(ctx, centres[i], top + 19, equation.numbers, equation.balanced ? "ready" : "text", size - 0.5, centred);
  });
}

function drawElement(ctx, lab, at) {
  const { plan, forces, pulled } = lab, { count, dimension } = lab.model, { xs, scale, second: y } = at, height = FACE[dimension], bar = dimension === 1;
  const share = lab.face_nodes, green = faded("ready", PULLED[plan.step]), back = ([px, py]) => [px + at.depth[0], py + at.depth[1]];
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
  const lift = dimension === 3 ? -at.depth[1] : 0, least = at.stacked ? PULL : 26, below = y + Math.max(height / 2, 22) + 40, larger = bar ? 1 : 1.6;
  for (let i = 0; i < count; i += 1) {
    const x = xs[i + 1];
    for (const [[px, py], seen] of nodesOf(x)) {
      const inside = bar && i < count - 1, from = inside ? [px, py - 24] : [px + 8, py], colour = seen ? "amber" : faded("amber", 0.45);
      if (inside) line(ctx, [[px, py - 7], from], "amber");
      const end = [from[0] + Math.max(least, (forces[i] / share) * FORCE_SCALE * scale * larger), from[1]];
      arrow(ctx, from, end, colour);
      const text = plan.forces_element[i], width = widthOf(ctx, text, VALUE, math);
      box(ctx, end[0] + 3, end[1] - 7, width + 6, VALUE + 5, 3, faded("surface", 0.82));
      write(ctx, end[0] + 6, end[1] + 5, text, colour, VALUE, math);
      const back2 = (pulled[i] / share) * FORCE_SCALE * scale * larger;
      if (seen && Math.abs(back2) > 13 && (bar || px === x)) arrow(ctx, [px - 3, py + 13], [px - 3 - back2, py + 13], green, 2.5, 11);
    }
  }
  writeRow(ctx, at, y - height / 2 - lift - (bar ? 24 : 0) - 36, plan.u_element, "accent");
  drawBalance(ctx, lab, at, below, plan.balance_element, plan.equations_element);
  write(ctx, xs[0] - 22, below + underBalance(ctx, plan, at, plan.support_element, plan.balance_element), plan.support_element, "secondary", TAG, math);
}

// ---------------------------------------------------------------- the step's panel
const inlineRows = (ctx, plan, width) => plan.stiffness.every((row) => row.parts.reduce((sum, [text]) => sum + widthOf(ctx, text, STIFFNESS, math), 0) + 30
  + widthOf(ctx, row.note, LABEL) + widthOf(ctx, row.value, STIFFNESS, { family: MONO }) <= width - 40);
// "N/mm" ends the title's line; under it where the panel is too narrow for both.
const unitRow = (ctx, plan, { width, stacked }) => (plan.step >= 2 && kickerWidth(ctx, plan.stiffness_title) + widthOf(ctx, "N/mm", LABEL) + (stacked ? 50 : 42) > width ? UNIT_ROW : 0);
const stiffnessHeight = (plan, inline, unit) => 34 + unit + (Math.max(1, plan.stiffness.length) - 1) * (inline ? 28 : 44) + (inline ? 10 : 24);
const assemblyHeight = ({ labels, lines }, low) => 34 + 96 + 48 * labels.length + 78 + (low ? 24 * labels.length + 14 : 0) + 20 * Math.max(0, lines.length - 1) + 8;

// [K]{u} = {F} in numbers, its result under it where the line would take smaller letters than a stacked panel may have.
const assemblyWidth = (count) => 58 + 58 * count + 46 + 58;
const resultLow = (plan, { width, stacked }) => Boolean(stacked && plan.step >= 2 && assemblyWidth(plan.assembly.labels.length) > width - 40);
const plotRoom = (plan, { width, stacked }) => (stacked ? Math.min(330, Math.round((width - 32) * 0.9)) : plan.step === 1 ? 330 : 160);

// How tall the reckoning is, and the plot over it: as tall as the step leaves room for (0: too little).
function panelLayout(ctx, plan, panel) {
  const inline = inlineRows(ctx, plan, panel.width), unit = unitRow(ctx, plan, panel), low = resultLow(plan, panel), content = plan.step === 1 ? 226 : stiffnessHeight(plan, inline, unit) + ASSEMBLY_GAP + assemblyHeight(plan.assembly, low);
  const room = Math.min(plotRoom(plan, panel), panel.height - 66 - content - CHIPS), plot = room >= 100 ? room : 0;
  const top = panel.y + 44 + (plot ? plot + 22 : 16);
  return { inline, unit, low, content, plot, top, scale: Math.max(0.4, Math.min(1, (panel.y + panel.height - CHIPS - 4 - top) / content)), chips: panel.y + panel.height - CHIPS + 40 };
}
const naturalPanel = (ctx, plan, panel) => 66 + plotRoom(plan, panel) + (plan.step === 1 ? 226 : stiffnessHeight(plan, inlineRows(ctx, plan, panel.width), unitRow(ctx, plan, panel)) + ASSEMBLY_GAP + assemblyHeight(plan.assembly, resultLow(plan, panel))) + CHIPS + 6;

function drawPanel(ctx, lab, panel) {
  const { plan } = lab, { x, y, width, height } = panel, at = panelLayout(ctx, plan, panel), foot = y + height - CHIPS + 8;
  box(ctx, x, y, width, height, 12, "card", "border");
  kicker(ctx, x + 20, y + 30, plan.panel_title);
  if (plan.step === 1) drawEnergy(ctx, plan, panel, at.top);
  else {
    ctx.save();
    ctx.translate(x, at.top);
    ctx.scale(at.scale, at.scale);
    const wide = width / at.scale, next = stiffnessHeight(plan, at.inline, at.unit) + ASSEMBLY_GAP;
    drawStiffness(ctx, plan, wide, at);
    kicker(ctx, 20, next, plan.assembly_title);
    line(ctx, [[20, next + 10], [wide - 20, next + 10]], "border");
    drawAssembly(ctx, plan.assembly, wide, next + 34, at.low);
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

function drawStiffness(ctx, plan, width, { inline, unit }) {
  kicker(ctx, 20, 0, plan.stiffness_title, "secondary", width - 40);
  write(ctx, width - 20, unit && unit + 8, "N/mm", "secondary", LABEL, { anchor: "end" });
  line(ctx, [[20, 10], [width - 20, 10]], "border");
  plan.stiffness.forEach((row, i) => {
    const y = 34 + unit + i * (inline ? 28 : 44), right = row.parts.reduce((x, [text, key]) => write(ctx, x, y, text, inkOf(key, 2), STIFFNESS, math), 20);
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

function drawAssembly(ctx, plan, wide, y, low) {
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
  const needed = assemblyWidth(last), room = wide - 40;
  if (low) cells = cells.map((cell) => Math.min(cell, (cell * (room - 44)) / (58 * last + 46)));
  else if (needed > room) { const share = (room - 58) / (needed - 58); size = Math.max(9.5, 12.5 * share); cells = cells.map((cell) => cell * share); }
  let width = matrix(ctx, x, y + 10, plan.matrix.map((row) => row.map((text) => [[text, ink("text")]])), cells[0], size, { labels: plan.labels, dim: true, lit: plan.lit });
  at = x + width + 8;
  width = matrix(ctx, at, y + 10, plan.u.map((text, i) => [[[text, ink(i ? "accent" : "secondary")]]]), cells[1], size, { dim: true });
  if (low) { y += 24 * last + 14; at = x; width = 0; }
  write(ctx, at + width + 8, y + 16 + 12 * last, "=", "text", 15, centred);
  matrix(ctx, at + width + 18, y + 10, plan.result.map(([text, ok]) => [[[text, ink(ok ? "ready" : "text")]]]), cells[2], size, { dim: true });
  y += 24 * last + 34;
  plan.lines.forEach((text, i) => write(ctx, x, y + 20 * i, text, "secondary", VALUE, math));
}
return { drawPanel, drawScene, handlesOf, layoutOf, naturalPanel, panelLayout, stackedLayout };
};

modulesOfThePage["chapter_tiles.js"] = () => {
// The small drawings of Chapter 0: the six models of its column, and the spring of its head and of a wall.
const { svg } = moduleOf("dom.js");

const path = (points, more) => svg("path", { d: `M${points.map((one) => one.join(" ")).join("L")}${more.fill && more.fill !== "none" ? "Z" : ""}`, fill: "none", ...more });

// The model as the scene draws it, small: the wall, the bars or the pieces, their nodes.
function modelTile(count, dimension) {
  const y = 31 + (dimension === 3 ? 3 : 0), x0 = 14, length = 50 / count, wall = { stroke: "var(--disabled)", "stroke-width": 1.2 }, parts = [path([[x0 - 3, y - 12], [x0 - 3, y + 12]], wall)];
  for (let i = 0; i < 3; i += 1) parts.push(path([[x0 - 3, y - 8 + i * 8], [x0 - 7, y - 4 + i * 8]], wall));
  for (let i = 0; i < count; i += 1) {
    const a = x0 + i * length, b = a + length, edge = { class: "tile-edge", "stroke-width": 1 }, far = ([x, z]) => [x + 7, z - 5];
    if (dimension === 1) parts.push(path([[a + 2, y], [b - 2, y]], { stroke: "var(--steel-line)", "stroke-width": i === 0 ? 4 : 3, "stroke-linecap": "round" }));
    else {
      const front = [[a, y - 7], [b, y - 7], [b, y + 7], [a, y + 7]];
      if (dimension === 3) {
        parts.push(path([far(front[0]), far(front[1]), front[1], front[0]], { ...edge, fill: "color-mix(in srgb, var(--steel), var(--text) 10%)" }));
        if (i === count - 1) parts.push(path([front[1], far(front[1]), far(front[2]), front[2]], { ...edge, fill: "color-mix(in srgb, var(--steel), var(--deep) 30%)" }));
      }
      parts.push(path(front, { ...edge, fill: i === 0 ? "var(--steel)" : "color-mix(in srgb, var(--steel), var(--deep) 15%)" }));
    }
    for (const x of [a, b]) parts.push(svg("circle", { cx: x, cy: dimension === 1 ? y : y + 7, r: 2, fill: "var(--scene-node)" }));
  }
  return svg("svg", { viewBox: "0 0 78 62", width: 78, height: 62, "aria-hidden": "true" }, ...parts);
}

function springPicture() {
  const points = [[7, 20], [11, 20]];
  for (let x = 11; x < 35 - 6 + 1; x += 6) points.push([x + 1.5, 15], [x + 4.5, 25], [x + 6, 20]);
  return svg("svg", { viewBox: "0 0 40 40", width: 40, height: 40, "aria-hidden": "true" }, path([[7, 11], [7, 29]], { stroke: "var(--disabled)", "stroke-width": 2 }),
    path(points.slice(0, 14), { stroke: "var(--steel-line)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }), svg("circle", { cx: 33, cy: 20, r: 3, fill: "var(--scene-node)" }));
}
return { modelTile, springPicture };
};

modulesOfThePage["code_sheet.js"] = () => {
// The Python behind a formula, as it is in the repository (sources.json), in a sheet over the scene: the two guides'
// code and the Solver's. `area()` is what it covers; it closes with Esc, Close or a click outside.
const { el } = moduleOf("dom.js");

let sources = null;
const read = () => (sources ??= fetch("sources.json").then((answer) => { if (!answer.ok) throw new Error(String(answer.status)); return answer.json(); }));

// words(): {lines, close, escape, no_code}; enter(box): how it comes in; gone(): true when what it covers is leaving;
// rest(): where the keyboard goes when the button that opened it is no longer there.
function createCodeSheet({ area, words, enter = () => {}, gone = () => false, rest = () => null }) {
  let open = null;

  async function show(method, from) {
    shut();
    const mine = open = { from };
    const found = await read().then((all) => all[method.source], () => { sources = null; return null; });
    if (open !== mine || gone()) return;
    const [file] = method.source.split(":"), said = words(), lines = found ? found.lines : [];
    open.box = el("section", { class: "guide-code", role: "region", "aria-label": method.name, data: { overScene: "" } },
      el("header", {}, el("div", {}, el("code", { text: method.name }), el("small", { text: found ? `${file} · ${said.lines.replace("{first}", found.first).replace("{last}", found.first + lines.length - 1)}` : said.no_code })),
        el("button", { type: "button", class: "plain", data: { key: "guide-code-close" }, on: { click: () => shut(true) } }, el("span", { text: said.close }), el("kbd", { text: said.escape }))),
      el("div", { class: "guide-code-lines", tabindex: "0", data: { sideways: "" } }, el("pre", { class: "guide-code-numbers", "aria-hidden": "true", text: lines.map((_, i) => found.first + i).join("\n") }),
        el("pre", {}, ...lines.flatMap((pieces) => [...pieces.map((piece) => (typeof piece === "string" ? piece : el("span", { class: `code-${piece[0]}`, text: piece[1] }))), "\n"]))));
    open.back = el("div", { class: "guide-code-back", on: { click: () => shut(true) } });
    area().append(open.back, open.box);
    open.box.querySelector(".guide-code-lines").focus({ preventScroll: true });
    enter(open.box);
  }

  // back: the keyboard returns to what opened it.
  function shut(back = false) {
    const was = open;
    open = null;
    was?.box?.remove();
    was?.back?.remove();
    if (was && back) (was.from?.isConnected ? was.from : rest())?.focus({ preventScroll: true });
  }

  return { show, shut, isOpen: () => Boolean(open?.box) };
}
return { createCodeSheet };
};

modulesOfThePage["controls.js"] = () => {
// The controls of the page: drawn here, used by every panel. Each one says its role and its state.
const { el, icon, isBuilding } = moduleOf("dom.js");
const { changeSign, parseNumber } = moduleOf("numbers.js");
const { t } = moduleOf("texts.js");

// One choice among a few: the arrow keys move and choose, as in any group of radio buttons.
// kind: "segments" (side by side on a track), "chips" (they wrap), "options" (one a line) or "pair" (two small ones).
function choices({ kind, name, label, items, value, onChoose, disabled = false }) {
  const enabled = (item) => !disabled && item.enabled !== false;
  const inTab = items.find((item) => item.value === value && enabled(item)) ?? items.find(enabled);
  const buttons = items.map((item) => el("button", {
    type: "button", role: "radio", class: "choice", "aria-checked": String(item.value === value),
    disabled: !enabled(item), title: item.tip, tabindex: item === inTab ? "0" : "-1", data: { key: `${name}:${item.value}` },
    on: { click: () => { if (item.value !== value) onChoose(item.value); } },
  }, item.symbol ? el("i", { class: "symbol", "aria-hidden": "true", text: item.symbol }) : null,
     el("span", { text: item.label }), item.note ? el("small", { text: item.note }) : null));
  return el("div", { class: kind, role: "radiogroup", "aria-label": label, on: { keydown: (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const usable = buttons.filter((button) => !button.disabled);
    const at = usable.indexOf(document.activeElement);
    const next = usable[(at + step + usable.length) % usable.length];
    next?.focus();
    next?.click();
  } } }, ...buttons);
}

// One choice of a list that opens: its name at the left, the list filling the rest of the line.
function dropdown({ name, label, items, value, onChoose, disabled = false, tip = "", named = true }) {
  const list = el("select", { id: `choice-${name}`, disabled, title: tip, data: { key: name }, on: { change: (event) => onChoose(event.target.value) } },
    ...items.map((item) => el("option", { value: item.value, selected: item.value === value, disabled: item.enabled === false, text: item.label })));
  return el("div", { class: "dropdown" }, el("label", { class: named ? null : "only-heard", for: list.id, text: label }), el("span", { class: "dropdown-box" }, list, icon("down")));
}

function toggle({ name, label, on, onChange, disabled = false, tip = null }) {
  return el("button", {
    type: "button", role: "switch", class: "switch", "aria-checked": String(on), disabled, title: tip, data: { key: name },
    on: { click: () => onChange(!on) },
  }, el("span", { text: label }), el("span", { class: "switch-track", "aria-hidden": "true" }));
}

const written = (value) => String(value).replace("-", "\u2212");       // typeset, as in the window

// A number: comma or point, a button for the sign (a phone's decimal keyboard has none), its unit beside it.
function numberField({ name, label, colour, unit, value, disabled, onCommit, signed = true, tip = null }) {
  const warning = el("span", { class: "field-warning", id: `warning-${name}`, hidden: true });
  const input = el("input", {
    type: "text", inputmode: "decimal", autocomplete: "off", spellcheck: "false", class: "number", id: `field-${name}`,
    value: written(value), disabled, title: tip, "aria-describedby": warning.id, data: { key: name },
  });
  const say = (wrong) => {
    input.setAttribute("aria-invalid", String(wrong));
    warning.hidden = !wrong;
    warning.textContent = wrong ? t("not_a_number") : "";
  };
  const commit = () => {
    if (isBuilding() || !input.isConnected) return;
    if (input.value.trim() === "-") input.value = written(value);
    const number = parseNumber(input.value);
    say(number === null);
    if (number === null) return;
    delete input.dataset.dirty;
    if (number !== value) onCommit(number);
  };
  input.addEventListener("input", () => { input.dataset.dirty = "true"; if (parseNumber(input.value) !== null) say(false); });
  // The browser says no "change" of a text put back by a redraw (dom.js): Enter and leaving the field ask for it too.
  const finish = () => { if (input.dataset.dirty === "true") commit(); };
  input.addEventListener("change", finish);
  input.addEventListener("blur", finish);
  input.addEventListener("keydown", (event) => { if (event.key === "Enter") finish(); });
  input.addEventListener("focus", () => { if (input.dataset.dirty !== "true") input.select(); });
  const sign = !signed ? null : el("button", {
    type: "button", class: "square sign", disabled, "aria-label": t("change_sign", { field: label }), data: { key: `${name}:sign` },
    on: { click: () => {
      input.value = changeSign(input.value);
      if (input.value === "-") { input.dataset.dirty = "true"; input.focus(); input.setSelectionRange(1, 1); } else commit();
    } },
  }, icon("sign"));
  return el("div", { class: signed ? "number-row" : "number-row unsigned", vars: colour ? { "--mark": colour } : {} },
    el("label", { for: input.id, text: label }), sign, input, el("span", { class: "unit", text: unit }), warning);
}

function button({ name, label, look = "quiet", picture = null, disabled = false, onPress, pressed, description, tip }) {
  return el("button", {
    type: "button", class: look, disabled, title: tip, data: { key: name }, on: { click: onPress },
    "aria-pressed": pressed === undefined ? null : String(pressed), "aria-describedby": description,
  }, picture ? icon(picture) : null, el("span", { text: label }));
}

function iconButton({ name, label, picture, disabled = false, onPress, look = "square", ...rest }) {
  return el("button", {
    type: "button", class: look, "aria-label": label, title: label, disabled, data: { key: name }, on: { click: onPress }, ...rest,
  }, icon(picture));
}
return { button, choices, dropdown, iconButton, numberField, toggle };
};

modulesOfThePage["cover.js"] = () => {
// The cover: the name, one sentence and the tools at the top, the three benches side by side, each with its element drawn, its
// phases, its shape and its order, and the way into the theory under them. The names, the progress and the drawings come from
// web/bridge_cover.py; the sentence, the line of each phase, the shapes and the orders are the page's own (texts.json).
const { choices } = moduleOf("controls.js");
const { el, icon, svg } = moduleOf("dom.js");
const { elementPicture } = moduleOf("element.js");
const { t } = moduleOf("texts.js");

const PORTAL = "https://cassiomura.github.io/";      // the page the reader chose this site on, and the only way out of the cover

// The phases of a bench as a progression, none locked: a choice never opens the bench.
function track(name, label, phases, chosen, onChoose) {
  const stops = phases.map((phase) => el("button", {
    type: "button", role: "radio", class: "stop", "aria-checked": String(phase.phase === chosen), tabindex: phase.phase === chosen ? "0" : "-1",
    "aria-label": phase.done ? t("phase_done", { title: phase.title }) : phase.title,
    data: { key: `stop:${name}:${phase.phase}`, done: String(phase.done) }, on: { click: () => { if (phase.phase !== chosen) onChoose(phase.phase); } },
  }, el("span", { class: "stop-dot" }), el("span", { text: phase.title })));
  return el("div", { class: "track", role: "radiogroup", "aria-label": label, on: { keydown: (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const next = stops[stops.indexOf(document.activeElement) + step];
    next?.focus();
    next?.click();
  } } }, ...stops);
}

// The bench and the phase a card shows: what the reader chose on it, else what Python says it opens on.
function placeOnCard(cover, family, cards) {
  const chosen = cards[family.family] ?? {};
  const bench = cover.benches.find((one) => one.bench === (chosen.bench ?? family.bench));
  return { bench, phase: bench.phases.find((one) => one.phase === (chosen.phase ?? bench.phase)) ?? bench.phases[0] };
}

function benchCard(cover, family, cards, app) {
  const { bench, phase } = placeOnCard(cover, family, cards), name = family.family;
  const benches = cover.benches.filter((one) => one.family === name), alike = benches.filter((one) => one.shape === bench.shape);
  const choose = (next) => app.choose(name, { bench: next.bench, phase: phase.phase });
  const orderName = (order) => t(order === "quadratic" && name === "solid" ? "order_quadratic_solid" : `order_${order}`);
  return el("section", { class: "bench-card", "aria-labelledby": `family-${name}`, data: { next: String(cover.next === name), family: name } },
    el("div", { class: "card-words" }, el("h2", { id: `family-${name}` }, el("span", { text: `${family.title} ` }), el("small", { text: family.dimension })),
      el("p", { class: "card-case", text: t(`case_${phase.phase}`) })),
    el("div", { class: "card-drawing" }, elementPicture(phase.drawing, 300, 200)),
    track(name, cover.phases_label, bench.phases, phase.phase, (value) => app.choose(name, { bench: bench.bench, phase: value })),
    el("div", { class: "card-choices" },
      family.shapes.length ? choices({ kind: "segments", name: `shape:${name}`, label: cover.shape_label, value: bench.shape,
        items: family.shapes.map((shape) => ({ value: shape, label: t(`shape_${shape}`) })),
        onChoose: (shape) => choose(benches.filter((one) => one.shape === shape)[alike.indexOf(bench)]) }) : null,
      choices({ kind: "segments", name: `order:${name}`, label: cover.order_label, value: bench.bench,
        items: alike.map((one) => ({ value: one.bench, label: orderName(one.order) })), onChoose: (key) => choose(benches.find((one) => one.bench === key)) })),
    el("button", { type: "button", class: "way", "aria-label": `${family.name}, ${phase.title}`, data: { key: `open:${name}` },
                   on: { click: () => app.open({ bench: bench.bench, phase: phase.phase }) } }, el("span", { class: "card-mark" }, icon("go"))));
}

// The energy of a spring under a force, Pi(u) = k u^2 / 2 - F u: a parabola, and its minimum, where k u = F.
function energyPicture() {
  const points = Array.from({ length: 61 }, (_, i) => -1 + i / 30).map((u) => `${(120 + 100 * u).toFixed(1)} ${(10 + 62 * (1 - u * u)).toFixed(1)}`);
  return svg("svg", { class: "energy-picture", viewBox: "10 0 220 84", "aria-hidden": "true" },
    svg("path", { d: `M${points.join("L")}`, fill: "none", stroke: "var(--given)", "stroke-width": 2, "stroke-linecap": "round" }),
    svg("circle", { cx: 120, cy: 72, r: 6, fill: "var(--card)", stroke: "var(--accent)", "stroke-width": 3 }));
}

// cover: the view's; cards: {family: {bench, phase}} of what was chosen here; app: {choose(family, place), open(place), openTheory(), awaited,
// tools: the buttons at the top, waits: the line that Python is on its way, notice: what went wrong}
function coverPage(cover, cards, app) {
  const { theory } = cover, [first, ...rest] = cover.title.split(" ");
  return el("div", { class: "cover-page" },
    el("header", { class: "cover-head" },
      el("a", { class: "portal", href: PORTAL, "aria-label": t("back_to_portal"), data: { key: "portal" } }, icon("back"), el("span", { text: t("portal") })),
      el("h1", {}, el("span", { text: `${first} ` }), el("small", { text: rest.join(" ") })), el("div", { class: "cover-tools" }, app.tools),
      el("p", { class: "cover-lead", text: t("cover_lead") }),
      cover.open ? el("button", { type: "button", class: "quiet cover-back", data: { key: "back-to-bench" }, text: cover.back, on: { click: () => app.open(cover.open) } }) : null),
    app.notice,
    el("div", { class: "cover-list" }, ...cover.families.map((family) => benchCard(cover, family, cards, app)),
      el("button", { type: "button", class: "theory-card", "aria-label": theory.name, "aria-busy": String(app.awaited), data: { key: "theory" }, on: { click: app.openTheory } },
        el("span", { class: "card-words" }, el("strong", { text: theory.title }), el("span", { class: "card-case", text: theory.role })), energyPicture(),
        app.awaited ? el("i", { class: "spinner" }) : el("span", { class: "card-mark" }, icon("go")))),
    el("footer", { class: "cover-foot" }, el("p", { text: t("cover_rights") }), app.waits));
}
return { coverPage, placeOnCard };
};

modulesOfThePage["dom.js"] = () => {
// The elements of the page. Every text goes in as text, never as HTML.
const SVG = "http://www.w3.org/2000/svg";

// el("button", {class: "x", text: "y", on: {click}, data: {key: "z"}, "aria-label": "w"}, ...children)
// An attribute that is null, undefined or false is left out; true is an attribute with no value.
function el(tag, options = {}, ...children) {
  return fill(document.createElement(tag), options, children);
}

function svg(tag, options = {}, ...children) {
  return fill(document.createElementNS(SVG, tag), options, children);
}

function fill(node, options, children) {
  for (const [name, value] of Object.entries(options)) {
    if (value === null || value === undefined || value === false) continue;
    if (name === "text") node.textContent = value;
    else if (name === "class") node.setAttribute("class", value);
    else if (name === "on") for (const [event, act] of Object.entries(value)) node.addEventListener(event, act);
    else if (name === "data") Object.assign(node.dataset, value);
    else if (name === "vars") for (const [key, text] of Object.entries(value)) node.style.setProperty(key, text);
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

// An icon of icons/icons.svg, in the colour of the text around it.
function icon(name, extra = "") {
  return svg("svg", { class: `icon ${extra}`, "aria-hidden": "true", viewBox: "0 0 24 24" },
    svg("use", { href: `icons/icons.svg#${name}` }));
}

const shown = new WeakMap();
let building = false;
const isBuilding = () => building;

// Fills a slot of the page, only when what it shows (`key`, any plain value) changed. The keyboard stays where it was
// (by data-key), with what was being typed.
function show(slot, key, build) {
  const text = JSON.stringify(key);
  if (shown.get(slot) === text) return;
  shown.set(slot, text);
  const active = slot.contains(document.activeElement) ? document.activeElement : null;
  const typed = active?.matches("input") && active.dataset.dirty === "true"
    ? { value: active.value, start: active.selectionStart, end: active.selectionEnd, wrong: active.getAttribute("aria-invalid") === "true" } : null;
  const place = active?.dataset.key;
  building = true;                                       // an element that goes away with the focus is not an edit
  try {
    slot.replaceChildren(...[build()].flat().filter(Boolean));
  } finally {
    building = false;
  }
  if (!place) return;
  const again = slot.querySelector(`[data-key="${CSS.escape(place)}"]`);
  if (!again) return;
  again.focus({ preventScroll: true });
  if (typed) {
    again.value = typed.value;
    again.dataset.dirty = "true";
    again.setSelectionRange(typed.start, typed.end);
    if (typed.wrong) again.dispatchEvent(new Event("change"));     // the new field says again that it is not a number
  }
}
return { el, icon, isBuilding, show, svg };
};

modulesOfThePage["element.js"] = () => {
// The element of a bench drawn on its own: large on the cover, in its two colours (white: the corner
// nodes; the accent: the intermediate ones and the degrees of freedom), small in the head of a bench. The drawing comes from
// Python (cae_lab/scene/element_drawing.py, the window's); here it only becomes lines.
const { svg } = moduleOf("dom.js");

const line = (points, more) => svg("path", { d: `M${points.map((point) => point.map((v) => v.toFixed(2)).join(" ")).join("L")}`, fill: "none",
                                             "stroke-linecap": "round", "stroke-linejoin": "round", ...more });

// The head of an arrow, two for a rotation: back from its tip along the arrow.
function heads(from, to, double) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, u = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const at = (back, side) => [to[0] - u[0] * back - u[1] * side, to[1] - u[1] * back + u[0] * side];
  return (double ? [0, 7] : [0]).map((back) => line([at(back + 6, 3.6), at(back, 0), at(back + 6, -3.6)], { stroke: "var(--accent)", "stroke-width": 1.8 }));
}

// small: no arrows and no corner nodes, the intermediate nodes as amber dots.
function elementPicture(drawing, width, height, small = false) {
  const size = Math.min(width / Math.max(drawing.width, 1e-9), height / Math.max(drawing.height, 1e-9)) * 0.92;
  const at = ([x, y]) => [width / 2 + x * size, height / 2 + y * size];
  const dot = (point, r, more) => { const [cx, cy] = at(point); return svg("circle", { cx: cx.toFixed(2), cy: cy.toFixed(2), r, ...more }); };
  const edge = small ? 0.9 : 1.4;
  const faces = drawing.faces.map((face) => line([...face.points, face.points[0]].map(at), { fill: face.colour, stroke: "var(--scene-edge)", "stroke-width": edge }));
  const axis = drawing.line ? drawing.edges.map((ends) => line(ends.map(at), { stroke: "var(--steel-line)", "stroke-width": small ? 3 : 7 })) : [];
  const nodes = drawing.nodes.map((node) => {
    if (small) return node.intermediate && node.visible ? dot(node.at, Math.max(1.1, 0.055 * size), { fill: "var(--amber)" }) : null;
    return node.intermediate ? dot(node.at, 3.6, { fill: "var(--card)", stroke: node.visible ? "var(--accent)" : "var(--given)", "stroke-width": node.visible ? 2 : 1 })
      : dot(node.at, node.visible ? 4 : 2.6, { fill: node.visible ? "var(--text)" : "var(--given)" });
  });
  return svg("svg", { class: "element-picture", viewBox: `0 0 ${width} ${height}`, width, height, "aria-hidden": "true" }, ...axis, ...faces,
    ...(small ? [] : drawing.hidden_edges.map((ends) => line(ends.map(at), { stroke: "var(--scene-edge)", "stroke-width": 1, "stroke-dasharray": "4 3" }))), ...nodes,
    ...(small ? [] : drawing.arrows.flatMap((arrow) => [line([at(arrow.from), at(arrow.to)], { stroke: "var(--accent)", "stroke-width": 1.8 }), ...heads(at(arrow.from), at(arrow.to), arrow.double)])));
}
return { elementPicture };
};

modulesOfThePage["guide.js"] = () => {
// The Element guide: one element over the dimmed bench, and in the column the four pages of its formulation, [J], [B], [D]
// and [K]. A click on a formula shows the values of what it names. Python writes every page whole (web/README.md, "The
// guide"); here they are drawn, as the window draws them (cae_lab/gui/element_guide.py), for any family of elements.
//
//   const guide = mountGuide(slot, {camera, flightOf, ask, onClose, reducedMotion, words});
//   guide.show(page)    a page that Python sent
//   guide.settled(moved)   the bench has the node that was in the hand, or an undo: the page is asked again
//   guide.leave()       the way back to the bench, then onClose()
const { choices, iconButton } = moduleOf("controls.js");
const { createCodeSheet } = moduleOf("code_sheet.js");
const { el, icon, svg } = moduleOf("dom.js");
const { createGuideFrame, fitHeroes, signOf } = moduleOf("guide_frame.js");
const { createGuideScene } = moduleOf("guide_scene.js");
const { line, written } = moduleOf("math.js");

const PARTS = {                                          // the pictures of the parts, on a grid of 24
  axial: "M9.5 9h5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 13.500v-3A1.500 1.500 0 0 1 9.500 9ZM8 12H1.500M4.900 9.280 1.500 12l3.400 2.720M16 12h6.500M19.100 9.280 22.500 12l-3.400 2.720",
  torsional: "M3 9.500h18a1.500 1.500 0 0 1 1.500 1.500v2a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 13v-2A1.500 1.500 0 0 1 3 9.500ZM9 4.500C17 4.500 17 19.500 9 19.500M12.200 16.940 9 19.500l3.200 2.560",
  flexural_y: "M2.500 5v16M2.500 15Q13 15 21 7M21 13.500V8.600M18.760 11 21 8.200 23.240 11",
  flexural_z: "M2.500 3v16M2.500 11Q13 11 20 18M15.500 21.500 19.800 18.600M19.074 21.704 20.200 18.300 16.631 17.947",
  membrane: "M4.500 18.500 8.500 5.500h11L15.500 18.500ZM6.500 12H0.800M3.800 9.600 0.800 12l3 2.400M17.500 12h5.700M20.200 9.600 23.200 12l-3 2.400",
  plate: "M2 14 7 8.500h15L17 14M2 14Q9.500 21.500 17 14M22 8.500Q18.500 13 17 14M12 0.800V11.200M9.600 8.600 12 11.600 14.400 8.600",
};

// Where the reader left it: the page, the part and the point of each page. Kept while the page of the site is open.
const left = { type: null, page: 0, part: "", points: {}, open: {}, choice: { cell_row: 0, cell_column: 0, shape: 0, stress: 0 } };
const pointKey = (page, part) => (page === 1 ? part : "geometry");

function mountGuide(slot, { element, camera, flightOf, ask, onDrag, onHistory, onClose, reducedMotion, sound, soundButton, words }) {
  let page = null, python = false, natural = false, card = null;
  let way = null, steps = 0, undone = 0;                 // how a node moves; the steps made here, the only ones undone from here

  const wish = (changes = {}) => {
    Object.assign(left, changes);
    ask(asked());
  };
  const asked = () => ({ element, page: left.page, part: left.part, point: left.points[pointKey(left.page, left.part)] ?? 0 });
  const goTo = (index) => { if (index !== left.page) { sound("page-turn"); shut(); wish({ page: index }); body.scrollTop = 0; } };

  // ---------------------------------------------------------------- the frame
  const scene = createGuideScene({ words, camera, reducedMotion, onDrag: (fields) => onDrag(fields.act === "begin" ? { ...fields, guide: asked() } : fields), onPoint: (index) => {
    left.points[pointKey(left.page, left.part)] = index;
    wish();
  } });
  const rail = el("nav", { class: "guide-rail" }), title = el("div", { class: "guide-title" });
  const body = el("div", { class: "guide-body" }), foot = el("footer", { class: "guide-foot" }), corner = el("div", { class: "guide-corner" }), ways = el("div", { class: "guide-drag" });
  const place = () => { if (card) frame.placeCard(card.box, card.formula); };
  const frame = createGuideFrame(slot, { scene, over: [corner, ways], column: [rail, title, body, foot], flightOf, reducedMotion, soundButton, onPlace: place,
    onEscape() { if (code.isOpen()) code.shut(true); else if (card) shutCard(true); else return false; return true; },
    onKey(event) {                                       // only what was moved here is undone here, as in the window
      const key = event.key.toLowerCase(), again = key === "y" || (key === "z" && event.shiftKey);
      if (!(event.ctrlKey || event.metaKey) || event.altKey || !["z", "y"].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (scene.held()) { if (!again) scene.letGo(); return; }
      if (again && undone && onHistory("redo")) { undone -= 1; steps += 1; }
      if (!again && steps && onHistory("undo")) { steps -= 1; undone += 1; }
    },
    onLeave() { shut(); if (natural) { natural = false; scene.setNatural(false); } },
    onClose() { document.fonts.removeEventListener("loadingdone", fit); onClose(); } });
  const { area, leave } = frame;
  const code = createCodeSheet({ area: () => area, enter: (box) => frame.enter(box, 24), gone: frame.leaving, rest: () => body,
    words: () => ({ lines: page.words.lines, close: page.words.close_code, escape: page.words.escape, no_code: words.no_code }) });

  function drawFrame() {
    frame.drawHead(page);
    corner.replaceChildren(choices({ kind: "segments guide-segments", name: "guide-space", label: page.words.shown, value: natural ? "natural" : "global",
      items: [{ value: "global", label: page.words.global }, { value: "natural", label: page.words.natural }],
      onChoose: (value) => { natural = value === "natural"; scene.setNatural(natural); drawFrame(); corner.querySelector('[aria-checked="true"]').focus(); } }));
    rail.replaceChildren(...page.rail.map((one, index) => el("button", { type: "button", data: { state: index === page.page ? "current" : index < page.page ? "done" : "later", key: `guide-page:${index}` },
      "aria-current": index === page.page ? "page" : null, on: { click: () => goTo(index) } }, line(one.symbol, { class: "guide-symbol" }), el("span", { text: one.title }))));
    title.replaceChildren(el("h2", { text: page.title }), choices({ kind: "segments guide-segments small", name: "guide-content", label: page.title, value: python ? "python" : "formulas",
      items: [{ value: "formulas", label: page.words.formulation }, { value: "python", label: page.words.python }],
      onChoose: (value) => { python = value === "python"; shut(); drawFrame(); drawBody(); title.querySelector('[aria-checked="true"]').focus(); } }));
    drawWays();
    const last = page.page === page.rail.length - 1;
    foot.replaceChildren(page.page === 0 ? el("span") : el("button", { type: "button", class: "guide-previous", "aria-label": page.words.previous.replaceAll("$", ""), data: { key: "guide-previous" },
        on: { click: () => goTo(page.page - 1) } }, icon("previous"), line(page.rail[page.page - 1].symbol)),
      el("button", { type: "button", class: "guide-next", data: { key: "guide-next" }, on: { click: () => (last ? leave() : goTo(page.page + 1)) } }, line(page.words.next), last ? null : icon("next")));
  }

  // How a corner node moves, and the keys of it
  function drawWays() {
    const { drag } = page, now = way ?? drag.start, key = (text) => el("kbd", { text }), said = natural ? [] : [el("p", {}, drag.label, " · ", key("Esc"), ` ${drag.cancels} · `, key("Ctrl Z"), ` ${drag.undoes}`)];
    ways.replaceChildren(el("div", { class: "guide-ways", role: "radiogroup", "aria-label": drag.label }, ...drag.ways.map((one) => el("button", {
      type: "button", role: "radio", "aria-checked": String(one.way === now), "aria-label": one.tip, title: one.tip, disabled: natural || !one.enabled, data: { way: one.way, key: `guide-way:${one.way}` }, text: one.text,
      on: { click: () => { way = one.way; scene.setWay(way); drawWays(); ways.querySelector('[aria-checked="true"]').focus(); } } }))), ...said);
  }

  function drawBody() {
    if (python) {
      body.replaceChildren(el("p", { class: "guide-note", data: { tone: "quiet" }, text: page.words.live_code }), el("div", { class: "guide-methods" }, ...page.methods.map((method) => codeButton(method, method.summary))));
      return;
    }
    body.replaceChildren(...(page.wrong ? [el("p", { class: "guide-wrong", role: "alert", text: page.wrong })] : []), ...page.blocks.map(drawBlock));
    fit();
  }

  // ---------------------------------------------------------------- the blocks of a page
  const opens = (block, content, look) => {
    if (!block.opens?.length) return el("div", { class: look }, ...content);
    return el("button", { type: "button", class: `${look} opens`, title: page.words.open_values, "aria-expanded": "false", data: { opens: block.opens.join(" "), key: `guide-open:${block.opens[0]}` },
      on: { click: (event) => (card?.group === block.opens.join(" ") ? shutCard() : openCard(block.opens[0], block.opens.join(" "), event.currentTarget)) } }, ...content);
  };
  const natives = (values) => values.flatMap((value, i) => [i ? ", " : "", el("span", { class: `natural-${i}`, text: value })]);

  const fit = () => fitHeroes(body);
  document.fonts.addEventListener("loadingdone", fit);

  const BLOCKS = {
    parts: (block) => el("div", { class: "guide-parts", role: "radiogroup", "aria-label": block.label, on: { keydown: partKeys } }, ...block.parts.map((one) => el("button", {
      type: "button", role: "radio", "aria-checked": String(one.chosen), tabindex: one.chosen ? "0" : "-1", disabled: !one.enabled, title: one.enabled ? null : page.words.locked_part, data: { key: `guide-part:${one.part}` },
      on: { click: () => { if (!one.chosen) { shut(); wish({ part: one.part }); } } } }, svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("path", { d: PARTS[one.part] })), el("span", { text: one.label })))),
    point: (block) => el("div", { class: "guide-point" }, el("i", { class: "guide-diamond", "aria-hidden": "true" }), el("strong", { text: block.title }),
      block.hint ? el("small", { text: block.hint }) : el("code", {}, "(", ...natives(block.natural), ")")),
    coordinates: (block) => el("table", { class: "guide-coordinates" }, el("thead", {}, el("tr", {}, el("td"), ...block.axes.map((name) => el("th", { scope: "col", text: name })), el("td"))),
      el("tbody", {}, ...block.rows.map((row, r) => el("tr", {}, el("th", { scope: "row", text: row.name }),
        ...row.values.map((value, i) => el("td", { class: r === block.rows.length - 1 ? `natural-${i}` : null, text: value })), el("td", { class: "guide-unit", text: row.unit }))))),
    vector: (block) => opens(block, [column(block.left), ...block.middle.map(term), column(block.right)], block.main ? "guide-hero guide-vector" : "guide-vector"),
    hero: (block) => opens(block, written(block.formula), "guide-hero"),
    line: (block) => opens(block, [...block.formulas.map((one) => line(one, { class: "guide-formula" })), ...(block.closed ? [closedForm(block.closed)] : [])], `guide-line${block.centred ? " centred" : ""}`),
    formulas: (block) => el("div", { class: "guide-formulas" }, ...block.formulas.map((one) => line(one, { class: "guide-formula" }))),
    values: (block) => el("p", { class: "guide-values" }, ...block.parts.flatMap((part, i) => [i ? " · " : "", el("span", { text: part })]),
      block.check === null ? null : el("b", { data: { check: String(block.check) }, text: block.check ? " ✓" : " ⚠" })),
    note: (block) => el("p", { class: "guide-note", data: { tone: block.tone } }, ...written(block.text), block.unit ? el("code", { text: block.unit }) : null),
    material: (block) => el("div", { class: "guide-material" }, el("i", { class: block.metal, "aria-hidden": "true" }), el("div", {}, el("strong", { text: block.name }), el("small", { text: block.caption })),
      el("code", {}, ...block.constants.map((one) => el("span", { text: one })))),
    matrix: (block) => el("div", { class: "guide-matrix-room", data: { sideways: "" } }, matrixOf(block)),
    chosen: (block) => el("p", { class: "guide-chosen", "aria-live": "polite" }, ...written(block.by.reduce((texts, name) => texts[chosenOf(name, texts.length)], block.texts))),
    chips: (block) => el("div", {}, el("p", { class: "guide-note", data: { tone: "quiet" }, text: block.caption }), el("div", { class: "guide-chips", data: { many: String(block.chips.length > 9) } }, ...block.chips.map((chip, i) => el("button", {
      type: "button", "aria-pressed": String(i === chosenOf(block.by, block.chips.length)), data: { key: `guide-chip:${i}` }, on: { click: () => choose({ [block.by]: i }) } }, el("span", { text: chip.name }), " ", el("span", { data: { sign: signOf(chip.value) }, text: chip.value }))))),
    code: (block) => codeButton(block, ""),
    topic: (block) => {
      const inside = el("div", { class: "guide-topic-body", hidden: !left.open[block.name] }, ...block.blocks.map(drawBlock));
      const press = el("button", { type: "button", "aria-expanded": String(Boolean(left.open[block.name])), data: { key: `guide-topic:${block.name}` }, on: { click: () => {
        const on = left.open[block.name] = !left.open[block.name];
        if (!on && card && inside.contains(card.formula)) shutCard();
        inside.hidden = !on;
        press.setAttribute("aria-expanded", String(on));
      } } }, icon("next"), line(block.title, { class: "guide-topic-name", title: block.title.replaceAll("$", "") }), block.size ? el("span", { class: "guide-chip", text: block.size }) : null);
      return el("section", { class: "guide-topic" }, press, inside);
    },
  };
  // Column vectors: {left} = middle {right}, their braces as tall as they are
  const inside = (term) => term.formula.slice(1, -1), term = (one) => line(one.formula, { class: one.tone || null });
  const brace = (side) => svg("svg", { class: "guide-brace", viewBox: "0 0 10 100", preserveAspectRatio: "none", "aria-hidden": "true" },
    svg("path", { d: "M9 1C4.500 1 5.500 8 5.500 20V38C5.500 46 5 49 1 50C5 51 5.500 54 5.500 62V80C5.500 92 4.500 99 9 99", transform: side === "right" ? "translate(10 0) scale(-1 1)" : null }));
  const column = (terms) => (terms.length === 1 ? line(`$\\left\\{${inside(terms[0])}\\right\\}$`, { class: terms[0].tone || null })
    : el("span", { class: "guide-terms" }, brace("left"), el("span", {}, ...terms.map(term)), brace("right")));

  // What the reader chose inside the page: it only marks what is already there, on the page and in the scene
  const chosenOf = (name, count) => Math.min(left.choice[name], count - 1);
  function choose(changes) {
    Object.assign(left.choice, changes);
    redraw();
    scene.setChoice(left.choice);
  }
  function matrixOf(block) {
    const { rows, columns, values, tones, row, column: across, picks } = block, symbols = rows.length === 0;
    const r0 = row === null ? null : chosenOf(row, values.length), c0 = across === null ? null : chosenOf(across, values[0].length);
    const pick = (r, c) => choose({ ...(row === null ? {} : { [row]: r }), ...(across === null ? {} : { [across]: c }) });
    const step = (event) => {
      const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
      if (!by) return;
      event.preventDefault();
      const turn = (at, move, count) => (at === null ? 0 : (at + move + count) % count);
      pick(turn(r0, by[0], values.length), turn(c0, by[1], values[0].length));
    };
    return el("table", { class: "guide-matrix", data: { picks: String(picks), symbols: String(symbols), ...(picks ? { key: `guide-matrix:${row}` } : {}) }, tabindex: picks ? "0" : null, on: picks ? { keydown: step } : {} },
      symbols ? null : el("thead", {}, el("tr", {}, el("td"), ...columns.map((name, c) => el("th", { scope: "col", data: { marked: String(c === c0) } }, ...written(name))))),
      el("tbody", {}, ...values.map((line_, r) => el("tr", {}, symbols ? null : el("th", { scope: "row", class: tones[r] || null, data: { marked: String(r === r0) }, text: rows[r] }), ...line_.map((value, c) => el("td", {
        data: { sign: signOf(value), marked: String(r === r0 || c === c0), chosen: String(picks && r === r0 && c === c0) }, on: picks ? { click: () => pick(r, c) } : {}, text: value }))))));
  }
  const drawBlock = (block) => BLOCKS[block.kind](block);
  const closedForm = ({ factor, rows }) => el("span", { class: "guide-closed" }, line(factor), el("span", { class: "guide-brackets" }, el("span", { class: "guide-grid", vars: { "--columns": String(rows[0].length) } },
    ...rows.flat().map((one) => line(one)))));

  function partKeys(event) {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const usable = [...event.currentTarget.querySelectorAll("button:enabled")];
    const next = usable[(usable.indexOf(document.activeElement) + by + usable.length) % usable.length];
    next?.focus();
    next?.click();
  }

  // ---------------------------------------------------------------- the values of a formula
  function openCard(name, group, formula) {
    code.shut();
    const again = card !== null;
    if (card) card.formula.setAttribute("aria-expanded", "false");
    card?.box.remove();
    const found = page.cards.find((one) => one.name === name);
    if (!found) { card = null; return; }
    const box = el("section", { class: "guide-card", role: "region", "aria-label": found.title.replaceAll("$", "") },
      el("header", {}, line(found.title, { class: "guide-card-title" }), el("span", { class: "guide-size", text: found.size }), found.unit ? el("span", { class: "guide-chip", text: found.unit }) : null,
        found.choices.length ? choices({ kind: "segments guide-segments small", name: "guide-card", label: found.title.replaceAll("$", ""), value: name, items: found.choices.map((one) => ({ value: one.name, label: "" })),
          onChoose: (other) => { openCard(other, group, formula); card.box.querySelector('[aria-checked="true"]')?.focus(); } }) : null,
        iconButton({ name: "guide-card-close", label: page.words.close_card, picture: "close", look: "guide-close", onPress: () => shutCard(true) })),
      found.note ? el("p", { class: "guide-card-note" }, ...written(found.note)) : null,
      el("div", { class: "guide-card-table", tabindex: "0", data: { sideways: "" } }, el("table", {}, el("thead", {},
        found.groups.length ? el("tr", { class: "guide-groups" }, el("td"), ...found.groups.map((one) => el("th", { scope: "colgroup", colspan: one.columns, class: one.tone, text: one.name }))) : null,
        el("tr", {}, el("td"), ...found.columns.map((one) => el("th", { scope: "col" }, ...written(found.groups.length ? one.slice(1) : one))))),
        el("tbody", {}, ...found.rows.map((one, r) => el("tr", {}, el("th", { scope: "row" }, ...rowName(one)),
          ...found.values[r].map((value, c) => el("td", { data: { sign: signOf(value) }, title: found.units[r]?.[c] ?? null, text: value }))))))));
    found.choices.forEach((one, i) => box.querySelectorAll(".choice")[i].replaceChildren(line(one.title)));
    area.append(box);
    card = { name, group, box, formula };
    formula.setAttribute("aria-expanded", "true");
    place();
    if (!again) { sound("reveal"); frame.enter(box); }
  }
  const rowName = (text) => (text.includes("$") ? written(text) : text.split(/(\d+)/).filter(Boolean).map((piece) => (/\d/.test(piece) ? el("span", { text: piece }) : el("i", { text: piece }))));

  function shutCard(back = false) {
    if (!card) return;
    const { box, formula } = card;
    card = null;
    formula.setAttribute("aria-expanded", "false");
    if (back) formula.focus({ preventScroll: true });
    frame.exit(box);
  }

  // ---------------------------------------------------------------- the real Python source
  const codeButton = (method, summary) => el("button", { type: "button", class: "guide-method", title: method.name, data: { key: `guide-code:${method.source}` }, on: { click: (event) => { shutCard(); code.show(method, event.currentTarget); } } },
    el("span", {}, el("code", { text: method.name }), summary ? el("small", { text: summary }) : null), el("i", { "aria-hidden": "true", text: "↗" }));

  const shut = () => { shutCard(); code.shut(); };

  body.addEventListener("scroll", place);

  // The page again, where it was: the same place, the same card with its new numbers, the keyboard where it stood
  function redraw() {
    const active = frame.focused(), opened = card && { name: card.name, group: card.group }, at = body.scrollTop;
    drawBody();
    body.scrollTop = at;
    if (opened) {
      const formula = [...body.querySelectorAll("[data-opens]")].find((one) => one.dataset.opens === opened.group);
      if (formula) openCard(opened.name, opened.group, formula); else shutCard();
    }
    frame.focus(active);
  }

  return {
    show(next) {
      if (frame.leaving()) return;
      const active = frame.focused();
      page = next;
      if (left.type !== null && left.type !== page.type) left.open = {};
      left.type = page.type;
      left.part = page.part;
      if (page.point !== null) left.points[pointKey(page.page, page.part)] = page.point;
      drawFrame();
      redraw();
      scene.update(page, left.choice);
      frame.focus(active);
      frame.arrive();
    },
    settled(moved) {
      scene.settle();
      if (moved) { steps += 1; undone = 0; }
      wish();
    },
    start: () => wish(),
    leave,
    close: frame.close,
  };
}
return { mountGuide };
};

modulesOfThePage["guide_faces.js"] = () => {
// The faces of the one element of a guide, on the screen: which are turned to the reader, and their shade in its light.
const { cross, dot } = moduleOf("camera.js");
const { svg } = moduleOf("dom.js");

const LIGHT = [0.3, -0.4, 0.85];                         // where the light of the faces comes from

// A face lit by how it is turned: 0.5 to 0.86 of its colour
function shade(colour, light) {
  return `rgb(${[1, 3, 5].map((at) => Math.min(255, Math.floor(parseInt(colour.slice(at, at + 2), 16) * light + 20))).join(" ")})`;
}

// Every face with its outline and how far it is, the farthest first; `normal` faces the reader where `near` is true.
// faces: {nodes, both_sides}; places: the nodes in space; seen: the same on the screen; eye: towards the reader
function turnedFaces(faces, places, seen, eye) {
  const found = [];
  for (const corners of faces.nodes) {
    const at = corners.map((i) => places[i]), middle = [0, 1, 2].map((k) => at.reduce((sum, p) => sum + p[k], 0) / at.length);
    const from = at.map((p) => p.map((v, k) => v - middle[k]));
    let normal = [0, 0, 0];
    from.forEach((p, i) => { normal = cross(p, from[(i + 1) % from.length]).map((v, k) => v + normal[k]); });
    const long = Math.hypot(...normal);
    if (long === 0) continue;
    normal = normal.map((v) => v / long);
    if (faces.both_sides && dot(normal, eye) < 0) normal = normal.map((v) => -v);
    found.push({ corners, normal, near: dot(normal, eye) > 0, depth: corners.reduce((sum, i) => sum + seen[i][2], 0) / corners.length,
                 outline: `M${corners.map((i) => seen[i].slice(0, 2)).join("L")}Z` });
  }
  return found.sort((a, b) => a.depth - b.depth);
}

// The faces turned to the reader, in the colour of the material
const shadedFaces = (faces, places, seen, eye) => turnedFaces(faces, places, seen, eye).filter((one) => one.near)
  .map(({ normal, outline }) => svg("path", { class: "guide-face", d: outline, fill: shade(faces.colour, 0.5 + 0.36 * Math.max(0, dot(normal, LIGHT))) }));
return { shadedFaces, turnedFaces };
};

modulesOfThePage["guide_frame.js"] = () => {
// The frame of a guide, the Element guide and the Result guide: over the dimmed bench a head, the element and a column; the
// flight that brings the element from the bench and takes it back; Escape and the focus that stays inside.
const { el, icon } = moduleOf("dom.js");

const COMING = 400, GOING = 320, CARD_IN = 220, CARD_OUT = 140;      // ms
const quick = (x) => 1 - (1 - x) ** 5;

// scene: {box, setOpening, dispose}; over: what lies on the scene; column: the parts of the column; flightOf(): where the
// bench draws a place; onEscape(): true when it closed something of its own; onKey(event): the guide's own keys;
// soundButton(): the page's switch; onLeave(): before the way back; onPlace(): something moved under a card
function createGuideFrame(slot, { scene, over = [], column, flightOf, reducedMotion, soundButton, onClose, onEscape, onKey, onLeave, onPlace }) {
  let leaving = false, arrived = false;
  const head = el("header", { class: "guide-head" }), area = el("section", { class: "guide-area" }, ...over, scene.box);
  const root = el("div", { class: "guide", role: "dialog", "aria-modal": "true", tabindex: "-1" }, el("div", { class: "guide-shade" }), head, area, el("section", { class: "guide-column" }, ...column));
  slot.replaceChildren(root);
  root.focus({ preventScroll: true });

  function drawHead({ words, tag, type, summary }) {
    root.setAttribute("aria-label", words.guide);
    head.replaceChildren(icon("book", "guide-book"), el("h1", { text: words.guide }), el("i", { class: "guide-divider" }), el("code", { class: "guide-tag", text: tag }),
      el("strong", { text: type }), el("span", { class: "guide-summary", text: summary }), soundButton(),
      el("button", { type: "button", class: "guide-back", data: { key: "guide-back" }, on: { click: leave } }, icon("previous"), el("span", { text: words.back }), el("kbd", { text: words.escape })));
  }

  const still = (node, frames, duration) => (reducedMotion ? null : node.animate(frames, { duration, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }));
  const enter = (box, far = 16) => still(box, [{ opacity: 0, transform: `translateX(${far}px)` }, { opacity: 1, transform: "none" }], CARD_IN);
  function exit(box) {
    const out = still(box, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(12px)" }], CARD_OUT);
    if (out) out.onfinish = () => box.remove(); else box.remove();
  }

  // Beside the formula it opens from, never out of the scene.
  function placeCard(box, formula) {
    const room = area.getBoundingClientRect(), from = formula.getBoundingClientRect(), high = box.offsetHeight;
    box.style.top = `${Math.max(20, Math.min(from.top - room.top, room.height - high - 20))}px`;
  }

  // The element flies between where the bench draws it and its own place, while the bench darkens behind it.
  function fly(duration, coming, done) {
    const flight = flightOf?.() ?? null;
    if (reducedMotion || !flight) { root.style.setProperty("--here", coming ? "1" : "0"); done(); return; }
    const start = performance.now(), origin = scene.box.getBoundingClientRect();
    let over = false;
    const finish = () => { if (over) return; over = true; scene.setOpening(null); root.style.setProperty("--here", coming ? "1" : "0"); done(); };
    const step = (now) => {
      if (over || !root.isConnected) return;
      const time = Math.min(1, (now - start) / duration), share = coming ? quick(time) : 1 - quick(time);
      root.style.setProperty("--here", String(share));
      scene.setOpening((place, [x, y]) => { const [bx, by] = flight(place); return [bx - origin.left + (x - bx + origin.left) * share, by - origin.top + (y - by + origin.top) * share]; });
      if (time < 1) requestAnimationFrame(step); else finish();
    };
    root.style.setProperty("--here", coming ? "0" : "1");
    requestAnimationFrame(step);
  }

  function leave() {
    if (leaving) return;
    leaving = true;
    onLeave();
    if (arrived) fly(GOING, false, close); else close();
  }

  function close() {
    leaving = true;
    document.removeEventListener("keydown", keys, true);
    removeEventListener("resize", onPlace);
    scene.dispose();
    root.remove();
    onClose();
  }

  // Escape closes what is on top, the guide last.
  function keys(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!onEscape()) leave();
    } else if (event.key === "Tab") {
      const inside = [...root.querySelectorAll("button:enabled, select, [tabindex='0']")].filter((one) => one.tabIndex >= 0 && one.offsetParent !== null);
      const edge = event.shiftKey ? inside[0] : inside.at(-1);
      if (document.activeElement === edge || !root.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? inside.at(-1) : inside[0])?.focus(); }
    } else onKey?.(event);
  }
  document.addEventListener("keydown", keys, true);
  addEventListener("resize", onPlace);

  return {
    root, area, drawHead, enter, exit, placeCard, leave, close,
    leaving: () => leaving,
    arrive() { if (!arrived) { arrived = true; fly(COMING, true, () => {}); } },
    // The keyboard stays where it was after the page is drawn again.
    focused: () => (root.contains(document.activeElement) ? document.activeElement.dataset.key : null),
    focus(key) { if (key) root.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); },
  };
}

const signOf = (value) => (value === "0" ? "zero" : value.startsWith("−") ? "minus" : "plus");

// The page's formula in one line, whole: its letters give way to its width.
function fitHeroes(body) {
  for (const hero of body.querySelectorAll(".guide-hero")) {
    hero.style.fontSize = "";
    const { clientWidth: room, scrollWidth: wanted } = hero;
    if (wanted > room) hero.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(hero).fontSize) * (room - 24) / (wanted - 24) * 10) / 10 - 0.3}px`;
  }
}
return { createGuideFrame, fitHeroes, signOf };
};

modulesOfThePage["guide_scene.js"] = () => {
// The element of the Element guide, alone: its faces, its nodes, its Gauss points and the arrows of its axes, drawn as the
// window draws them (cae_lab/gui/guide_scene.py). A click on a Gauss point chooses it, a corner node is dragged. No number is computed here:
// positions, natural coordinates and arrows come from Python.
const { svg } = moduleOf("dom.js");
const { frameOf } = moduleOf("camera.js");
const { shadedFaces } = moduleOf("guide_faces.js");
const { createGuideView, diamond, freePlace, NARROW, nearestPoint, pill } = moduleOf("guide_view.js");
const { createHand } = moduleOf("scene_drag.js");

const REACH = 20;                                        // pixels around a point that choose it
const whole = (natural) => [...natural, 0, 0, 0].slice(0, 3);
const MATERIAL = 2;                                      // the page of [D], where the Gauss points stand back

// words: {scene, isometric, fit}; onPoint(index); camera: the bench's axes, the first look; onDrag(fields): the request "drag"
function createGuideScene({ words, camera, onPoint, onDrag, reducedMotion }) {
  let page = null, natural = false, choice = {}, way = null;     // way: how the mouse moves a node (page.drag.ways)
  const placeOf = (point) => (natural ? whole(point.natural) : point.position);
  const view = createGuideView({
    words, label: words.scene, camera, reducedMotion, draw,
    places: () => page?.nodes.map(placeOf), length: () => (natural ? 1 : page.length),
    tap(at) { const found = nearest(at); if (found !== null) onPoint(found); },
    hover(at) {
      const node = corner(at);
      view.box.classList.toggle("over", nearest(at) !== null);
      if (node) view.box.dataset.hand = "takes"; else delete view.box.dataset.hand;
    },
    step(by) { if (page?.gauss.length && page.point !== null) onPoint((page.point + by + page.gauss.length) % page.gauss.length); },
    leave() { view.box.classList.remove("over"); },
    hand: {
      take(at, pointer) { const node = pointer !== "touch" && corner(at); return Boolean(node) && hand.take({ node: node.id }, way ?? page.drag.start, at); },
      drag: (at, free) => hand.drag(at, free), drop: () => hand.drop(), cancel: () => hand.cancel(),
    },
  });
  const stop = new AbortController();
  const hand = createHand(view.box, { signal: stop.signal, frame: () => frameOf(view.view), size: () => [view.view.width, view.view.height], words: () => ({ axes: "" }), send: onDrag, changed: view.paint });
  // The corner node under a point; none in the natural coordinates, which are the same whatever the element
  function corner(at) {
    if (!page || natural || !view.view) return null;
    const found = nearestPoint(view.onScreen(page.nodes.map(placeOf)), at, REACH);
    return found !== null && page.nodes[found].corner ? page.nodes[found] : null;
  }

  function draw() {
    const nodes = view.onScreen(page.nodes.map(placeOf)), gauss = view.onScreen(page.gauss.map(placeOf));
    const middle = [0, 1].map((i) => nodes.reduce((sum, node) => sum + node[i], 0) / nodes.length);
    const lines = page.edges.map(([a, b]) => svg("path", { class: "guide-edge", d: `M${nodes[a].slice(0, 2)}L${nodes[b].slice(0, 2)}` }));
    const chosen = page.point;
    const back = page.page === MATERIAL ? " back" : "";
    const points = gauss.map((at, i) => (i === chosen
      ? svg("g", {}, svg("circle", { class: "guide-halo", cx: at[0], cy: at[1], r: 12 }), svg("path", { class: "guide-gauss chosen", d: diamond(at, 8) }))
      : svg("path", { class: `guide-gauss${back}`, d: diamond(at, 6) })));
    const dots = nodes.map((at) => svg("circle", { class: "guide-node", cx: at[0], cy: at[1], r: 4 }));
    const taken = [], names = [...page.nodes.map((node, i) => pill(node.name, nodes[i], middle, 28, "node", taken)),
                               ...(gauss[chosen] ? [pill(page.gauss[chosen].name, gauss[chosen], middle, 36, "gauss", taken)] : [])];
    if (NARROW.matches) for (const [x, y] of [...nodes, ...gauss]) taken.push([x - 5, y - 5, x + 5, y + 5]);
    const arrows = page.axes.filter((axis) => !natural || axis.natural).map((axis) => arrow(axis, taken));
    view.drawing.replaceChildren(...shadedFaces(page.faces, page.nodes.map(placeOf), nodes, view.view.axes[2]), ...lines, ...arrows, ...points, ...dots, ...names);
    view.drawing.classList.toggle("wrong", Boolean(page.wrong));
    view.drawing.classList.toggle("solid", page.faces.nodes.length > 0);
  }

  function arrow(axis, taken) {
    const now = axis.by === null ? 0 : choice[axis.by] ?? 0, place = natural ? axis.natural : axis;
    const [from, to] = view.onScreen([place.from, place.to]), long = Math.hypot(to[0] - from[0], to[1] - from[1]), group = svg("g", { class: `guide-arrow tone-${axis.tone}` });
    group.append(svg("path", { d: `M${from[0]} ${from[1]}L${to[0]} ${to[1]}`, "stroke-width": axis.lit[now] ? 4 : 2.5 }));
    if (long > 1) {
      const u = (to[0] - from[0]) / long, v = (to[1] - from[1]) / long, base = [to[0] - 10 * u, to[1] - 10 * v];
      group.append(svg("path", { class: "guide-axis-head", d: `M${to[0]} ${to[1]}L${base[0] - 4 * v} ${base[1] + 4 * u}L${base[0] + 4 * v} ${base[1] - 4 * u}Z` }));
    }
    const text = axis.names[now], wide = 7 * text.length, [px, py] = to;
    const around = [8, 20, 32].flatMap((far) => [[far, 4], [-wide - far, 4], [far, -far], [-wide - far, -far], [far, far + 8], [-wide - far, far + 8], [-wide / 2, -far], [-wide / 2, far + 8]]);
    const [x, y] = freePlace([[5, -5], ...around].map(([dx, dy]) => [px + dx, py + dy]), ([a, b]) => [a, b - 11, a + wide, b + 3], taken);
    group.append(svg("text", { x, y, text }));
    return group;
  }

  const nearest = (at) => (page?.gauss.length && page.point !== null && view.view ? nearestPoint(view.onScreen(page.gauss.map(placeOf)), at, REACH) : null);

  return {
    box: view.box,
    update(next, chosen) { const first = page === null; page = next; choice = chosen; if (first || !view.view) view.fit(); else view.paint(); },
    setChoice(chosen) { choice = chosen; view.paint(); },
    setWay(name) { hand.cancel(); way = name; },
    held: () => Boolean(hand.held()),
    letGo: hand.cancel,                                  // the page that puts it back is on its way
    settle: hand.end,                                    // the bench has it
    setNatural(on) { hand.cancel(); natural = on; view.fit(); },
    setOpening: view.setOpening,
    dispose() { hand.cancel(); stop.abort(); view.dispose(); },
  };
}
return { createGuideScene };
};

modulesOfThePage["guide_view.js"] = () => {
// The view of one element alone, of the Element guide and of the Result guide: the camera that turns, moves and zooms, the
// fit, the standard views, the way in and out, and what both draw the same way. What is on it is of the guide that asks.
const { axesBetween, frameOf, orbit, project, screenScale, viewAxes, VIEWS, zoomAbout } = moduleOf("camera.js");
const { el, svg } = moduleOf("dom.js");
const { listen } = moduleOf("scene_input.js");
const { createTriad } = moduleOf("triad.js");

const FREE = 110;                                        // pixels left around the element, for the names of its points
const CLOSE = 90;                                        // the same in a narrow scene
const LIMITS = [0.15, 8];
const NARROW = matchMedia("(max-width: 1023px)");
const PHONE = matchMedia("(max-width: 719px)");      // a scene with little room; no triad and no legend
const VIEW_FLIGHT = 380;                                 // ms
const range = (values) => [Math.min(...values), Math.max(...values)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const easeOut = (x) => 1 - (1 - x) ** 3;

// words: {isometric, fit, axes}; label: the scene's name; camera: the bench's axes, the first look; places(): what is
// fitted, length(): its reference length; reserve: pixels kept free on each side, where the scene is wide enough;
// margins(triad's height): [over, under], kept free in a narrow scene for what lies on it;
// aside(width): the boxes of what `draw` writes at the side of a wide scene, clear of which the element is fitted;
// draw(view): a new picture; tap, hover, step, leave, hand {take, drag, drop, cancel}: as scene_input.js says them
function createGuideView({ words, label, camera, reducedMotion, places, length, reserve = 0, margins = (triad) => [0, triad && triad + 20], aside = () => [], draw, tap, hover, step, leave = () => {}, hand = {} }) {
  const drawing = svg("svg", { class: "guide-drawing", "aria-hidden": "true" });
  const box = el("div", { class: "guide-scene", tabindex: "0", role: "img", "aria-label": label }, drawing);
  const triad = createTriad({ words, onView: look });
  box.append(triad.box);
  const stop = new AbortController();
  let view = null, touched = false, flight = 0, opening = null;

  const paint = () => {
    if (!view || !places()) return;
    drawing.setAttribute("viewBox", `0 0 ${view.width} ${view.height}`);
    draw(view);
    triad.draw(view.axes);
  };

  // The whole element in the middle; in a wide scene where a name of it would then be under a tool, the triad, the legend or
  // the cube, the largest that is clear of them, moved to the left or up.
  function fitted(from) {
    if (NARROW.matches) return fittedIn(from, beside() ? margins(triad.box.offsetHeight) : [0, 0]);
    const plain = fittedIn(from, [0, 0]), things = inTheWay();
    if (!covered(plain, things)) return plain;
    const clear = things.flatMap(([left]) => things.map(([, top]) => fittedIn(from, [0, Math.max(0, plain.height - top), Math.max(0, plain.width - left)])));
    return clear.filter((one) => !covered(one, things)).sort((a, b) => b.zoom - a.zoom)[0] ?? plain;
  }

  // The boxes [left, top, right, bottom] of what lies on the scene, in its pixels; the scene's own corner stands for "no margin"
  function inTheWay() {
    const room = box.getBoundingClientRect(), things = [...box.parentElement?.querySelectorAll(".triad, .results-cube:not([hidden]), .guide-drag > *") ?? []].map((one) => one.getBoundingClientRect())
      .filter((one) => one.width > 0).map((one) => [one.left - room.left, one.top - room.top, one.right - room.left, one.bottom - room.top]);
    return [...things, ...aside(room.width), [room.width, room.height, room.width, room.height]];
  }
  function covered(there, things) {
    const seen = project(places(), frameOf(there)), middle = [0, 1].map((k) => seen.reduce((sum, one) => sum + one[k], 0) / seen.length);
    return seen.some(([x, y]) => {
      const long = Math.hypot(x - middle[0], y - middle[1]) || 1, name = [x + 28 * (x - middle[0]) / long, y + 28 * (y - middle[1]) / long];
      return things.some((one) => meets([x - 6, y - 6, x + 6, y + 6], one, 0) || meets([name[0] - 15, name[1] - 10, name[0] + 15, name[1] + 10], one, 0));
    });
  }

  function fittedIn(from, [over, under, right = 0]) {
    const width = box.clientWidth, height = box.clientHeight, long = length(), all = places();
    const center = [0, 1, 2].map((i) => { const [low, high] = range(all.map((p) => p[i])); return (low + high) / 2; });
    const seen = [0, 1].map((k) => range(all.map((p) => dot(from[k], p.map((v, i) => v - center[i])))));
    const scale = screenScale(width, height, 1, long), least = 0.1 * long;
    let zoom = Math.max(LIMITS[0], Math.min(LIMITS[1], ...seen.map(([low, high], k) => ([width - right, height - over - under][k] - (NARROW.matches ? CLOSE : FREE)) / Math.max(least, high - low) / scale)));
    const room = width - FREE - 2 * reserve, drawn = (seen[0][1] - seen[0][0]) * scale * zoom;
    if (reserve && !right && room > 120 && drawn > room) zoom *= room / drawn;
    return { axes: from, center, zoom, pan: seen.map(([low, high], k) => -(low + high) * scale * zoom / 2 + (k ? over - under : -right) / 2), width, height, length: long };
  }

  function fit(from = view?.axes ?? camera) {
    if (!places() || box.clientWidth < 2) return;
    touched = false;
    view = fitted(from);
    paint();
  }

  function look(name) {
    cancelAnimationFrame(flight);
    const from = view, to = fitted(name === "Fit" ? view.axes : viewAxes(...VIEWS[name]));
    touched = false;
    if (reducedMotion || name === "Fit") { view = to; paint(); return; }
    const start = performance.now();
    const advance = (now) => {
      const share = Math.min(1, (now - start) / VIEW_FLIGHT), s = easeOut(share), mix = (a, b) => a + (b - a) * s;
      view = share >= 1 ? to : { ...to, axes: axesBetween(from.axes, to.axes, s), zoom: mix(from.zoom, to.zoom), pan: from.pan.map((v, i) => mix(v, to.pan[i])),
                                 center: from.center.map((v, i) => mix(v, to.center[i])) };
      paint();
      if (share < 1) flight = requestAnimationFrame(advance);
    };
    flight = requestAnimationFrame(advance);
  }

  const moved = (change) => { if (!view) return; cancelAnimationFrame(flight); touched = true; view = { ...view, ...change }; paint(); };
  listen(box, stop.signal, {
    turnFrom() {},
    turn(from, to) { const next = view && orbit(view.axes, from, to, view.width, view.height); if (next) moved({ axes: next }); },
    move([dx, dy]) { if (view) moved({ pan: [view.pan[0] + dx, view.pan[1] + dy] }); },
    zoom(by, anchor) {
      if (!view) return;
      const [zoom, pan] = zoomAbout(view.zoom, view.pan, by, anchor ?? [view.width / 2, view.height / 2], view.width, view.height);
      moved({ zoom, pan });
    },
    ...hand, tap, hover, step, pick() {}, leave, fit: () => look("Isometric"),
  });

  // Another page of the same element: something new may lie on it, as the cube of the stresses
  const settle = () => { if (view && !touched && !NARROW.matches && covered(view, inTheWay())) fit(); else paint(); };

  const watch = new ResizeObserver(() => { if (!view || !touched) fit(); else moved({ width: box.clientWidth, height: box.clientHeight }); });
  watch.observe(box);

  return {
    box, drawing, fit, look, paint, settle,
    get view() { return view; },
    // Positions on the screen; while the way from the bench lasts, `benches` says where the bench draws each of them.
    onScreen(positions, benches = positions) {
      const here = project(positions, frameOf(view));
      return opening ? here.map((point, i) => opening(benches[i], point)) : here;
    },
    opening: () => opening !== null,
    setOpening(from) { opening = from; paint(); },       // from(place, point): where a point is drawn meanwhile (null: it is over)
    dispose() { stop.abort(); watch.disconnect(); cancelAnimationFrame(flight); },
  };
}

const diamond = ([x, y], r) => `M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`;

// From 720 to 1023 px the scene stands beside the column and is narrower than its legend, its triad and an element need.
const beside = () => NARROW.matches && !PHONE.matches;

const TURNS = [0, 35, -35, 70, -70, 110, -110, 145, -145, 180].map((degrees) => degrees * Math.PI / 180);
const meets = (a, b, apart) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) - apart && Math.min(a[3], b[3]) > Math.max(a[1], b[1]) - apart;
// The first of `places` whose box [left, top, right, bottom] is over none of `taken`, which then has it too. In a narrow
// scene two of them are kept 2 px apart; in a wide one a name moves only when another is under it.
function freePlace(places, boxOf, taken) {
  const found = places.find((one) => !taken.some((other) => meets(boxOf(one), other, NARROW.matches ? 2 : -1))) || places[0];
  taken.push(boxOf(found));
  return found;
}

// The name of a point, pushed away from the middle of the element so that it never covers it; turned around
// its point where another name, of `taken`, is already there.
function pill(text, at, middle, far, kind, taken = []) {
  const dx = at[0] - middle[0], dy = at[1] - middle[1], long = Math.hypot(dx, dy), [u, v] = long > 1 ? [dx / long, dy / long] : [Math.SQRT1_2, -Math.SQRT1_2];
  const width = kind === "node" ? 30 : 34, boxOf = ([a, b]) => [a - width / 2, b - 10, a + width / 2, b + 10];
  const [x, y] = freePlace(TURNS.map((turn) => { const c = Math.cos(turn), n = Math.sin(turn); return [at[0] + (u * c - v * n) * far, at[1] + (v * c + u * n) * far]; }), boxOf, taken);
  return svg("g", { class: `guide-name ${kind}` }, svg("rect", { x: x - width / 2, y: y - 10, width, height: 20, rx: 10 }), svg("text", { x, y: y + 4.3, text }));
}

// The nearest of the points to a place of the screen, within `reach` pixels; else null.
function nearestPoint(points, at, reach) {
  if (points.length === 0) return null;
  const far = points.map(([x, y]) => Math.abs(x - at[0]) + Math.abs(y - at[1])), best = far.indexOf(Math.min(...far));
  return far[best] < reach ? best : null;
}
return { NARROW, beside, createGuideView, diamond, freePlace, meets, nearestPoint, pill };
};

modulesOfThePage["howto.js"] = () => {
// The "How it works" card: four steps, each a formula, a picture and one sentence. The scene (scenes/<phase>.json) is
// written by web/scenes/scenes.py, which computes every number and holds every word; here they are only drawn.
//
//   mountHowTo(container, {scene, language, reducedMotion, onClose}) -> {dispose()}
//
// The card is a modal dialog: Escape closes it (onClose), the arrow keys change the step, Tab stays inside, and the
// focus goes back to where it was when it is disposed of.

const SVG = "http://www.w3.org/2000/svg";
const APPEAR = 0.35;                                     // s a part takes to appear
const MOVE = 0.9, MOVING = 1.1;                          // s: when a moving part starts, and how long it moves
const ICONS = {
  close: "M3 3 L15 15 M15 3 L3 15",
  back: "M11 3 L5 9 L11 15",
  next: "M7 3 L13 9 L7 15",
  replay: "M14.5 9 A5.5 5.5 0 1 1 12.6 4.8 M12.8 1.6 L12.9 5.1 L9.4 5.3",
};
let cards = 0;

function mountHowTo(container, { scene, language, reducedMotion = false, onClose = () => {} }) {
  const words = scene[language];
  const opener = document.activeElement;
  const id = `howto-${++cards}`;
  let step = 0;
  let frame = 0;
  let parts = [];                                        // what plays: functions of the time in the step
  let shownWidth = 0, shownHeight = 0;
  const DRAWN = {
    matrix, then: arrowOn, sign: (item) => rich(element("span", "howto-sign"), item.text),
    term: (item) => { const made = cellOf(item); made.classList.add("howto-term"); return made; } };

  const title = element("h2", "howto-title", { id: `${id}-title` });
  const formula = element("div", "howto-formula");
  const stage = element("div", "howto-stage", { role: "img", tabindex: "-1" });
  const note = element("p", "howto-note");
  const sentence = element("p", "howto-sentence");
  const spoken = element("div", "howto-words", { "aria-live": "polite" });
  spoken.append(note, sentence);
  const back = button("back", () => go(step - 1));
  const next = button("next", () => go(step + 1));
  const replay = button("replay", play);
  const close = button("close", () => onClose());
  const segments = words.steps.map((each, i) => {
    const segment = element("button", "howto-segment", {
      type: "button", "aria-label": words.controls.step.replace("{number}", i + 1).replace("{title}", each.title) });
    segment.append(element("span"));
    segment.addEventListener("click", () => go(i));
    return segment;
  });

  const heading = element("div");
  const subtitle = element("p", "howto-subtitle");
  subtitle.textContent = words.title;
  heading.append(title, subtitle);
  const head = element("header", "howto-head");
  head.append(heading, close);
  const track = element("div", "howto-track", { role: "group", "aria-label": words.controls.steps });
  track.append(...segments);
  const foot = element("footer", "howto-foot");
  foot.append(back, track, replay, next);
  const card = element("section", "howto-card", { role: "dialog", "aria-modal": "true", "aria-labelledby": title.id, tabindex: "-1" });
  card.append(head, formula, stage, spoken, foot);
  const veil = element("div", "howto-veil");
  veil.append(card);
  veil.addEventListener("pointerdown", (event) => { if (event.target === veil) onClose(); });
  veil.addEventListener("keydown", keys);
  container.append(veil);

  const watcher = new ResizeObserver(() => {
    if (stage.clientWidth !== shownWidth || stage.clientHeight !== shownHeight) { show(); settle(); }
  });
  go(0);
  watcher.observe(stage);
  card.focus({ preventScroll: true });

  function button(name, action) {
    const made = element("button", `howto-button howto-${name}`, { type: "button", "aria-label": words.controls[name] });
    const icon = shape("svg", { viewBox: "0 0 18 18", width: 18, height: 18, "aria-hidden": "true" });
    icon.append(shape("path", { d: ICONS[name] }));
    made.append(icon);
    made.addEventListener("click", () => { if (made.getAttribute("aria-disabled") !== "true") action(); });
    return made;
  }

  function keys(event) {
    if (event.key === "Escape") onClose();
    else if (event.key === "ArrowRight") go(step + 1);
    else if (event.key === "ArrowLeft") go(step - 1);
    else if (event.key === "Tab") {
      const stops = [...card.querySelectorAll("button")];
      const at = stops.indexOf(document.activeElement);
      if (event.shiftKey ? at > 0 : at >= 0 && at < stops.length - 1) { event.stopPropagation(); return; }
      stops[event.shiftKey ? stops.length - 1 : 0].focus();
    } else { event.stopPropagation(); return; }          // the page behind hears no key while the card is open
    event.preventDefault();
    event.stopPropagation();
  }

  function go(to) {
    if (to < 0 || to >= words.steps.length) return;
    step = to;
    const now = words.steps[step];
    title.textContent = `${step + 1} · ${now.title}`;
    formula.replaceChildren(...now.formula.map((line) => {
      const made = element("div");
      made.append(...line.split(/\s{2,}/).map((piece) => rich(element("span"), piece)));
      return made;
    }));
    note.replaceChildren();
    rich(note, now.note);
    note.className = `howto-note ${now.note_ink ? `howto-ink-${now.note_ink}` : ""}`;
    note.hidden = !now.note;
    sentence.replaceChildren();
    rich(sentence, now.sentence);
    stage.setAttribute("aria-label", now.picture);
    segments.forEach((segment, i) => {
      segment.classList.toggle("howto-reached", i <= step);
      if (i === step) segment.setAttribute("aria-current", "step");
      else segment.removeAttribute("aria-current");
    });
    back.setAttribute("aria-disabled", String(step === 0));
    next.setAttribute("aria-disabled", String(step === words.steps.length - 1));
    show();
    stage.scrollTop = 0;
    play();
  }

  /** The stage of the step, laid out for its size; `parts` says how it plays. */
  function show() {
    parts = [];
    shownWidth = stage.clientWidth;
    shownHeight = stage.clientHeight;
    const inside = element("div", "howto-blocks");
    stage.replaceChildren(inside);
    const blocks = words.steps[step].stage;
    const beside = [];
    for (const block of blocks.filter((each) => each.block === "algebra")) {
      const made = algebra(block);
      beside.push(made);
      inside.append(made);
    }
    const taken = beside.reduce((sum, made) => sum + made.offsetHeight, 0);
    for (const block of blocks.filter((each) => each.block === "drawing"))
      inside.prepend(drawing(block, inside.clientWidth, Math.max(150, shownHeight - taken - 24)));
  }

  function play() {
    cancelAnimationFrame(frame);
    if (reducedMotion) { settle(); return; }
    let start = null;
    const last = Math.max(MOVE + MOVING, ...parts.map((part) => part.end));
    const tick = (now) => {
      start ??= now;
      const time = (now - start) / 1000;
      for (const part of parts) part.at(time);
      if (time < last) frame = requestAnimationFrame(tick);
    };
    for (const part of parts) part.at(0);
    frame = requestAnimationFrame(tick);
  }

  /** The end of the step at once: reduced motion, and a card that changed its size. */
  function settle() {
    cancelAnimationFrame(frame);
    for (const part of parts) part.at(Infinity);
  }

  function appears(node, after = 0) {
    parts.push({ end: after + APPEAR, at: (time) => { node.style.opacity = between((time - after) / APPEAR); } });
  }

  // ------------------------------------------------------------------------------ matrices
  function algebra(block) {
    const made = element("div", "howto-algebra");
    if (block.caption) {
      const caption = element("p", "howto-caption");
      made.append(rich(caption, block.caption));
    }
    const line = element("div", "howto-line");
    for (const group of block.groups) {
      const held = element("div", `howto-group ${group[0].item === "then" ? "howto-turning" : ""}`);
      for (const item of group) {
        const drawn = DRAWN[item.item](item);
        if (item.after) appears(drawn, item.after);
        held.append(drawn);
      }
      line.append(held);
    }
    made.append(line);
    if (block.after) appears(made, block.after);
    return made;
  }

  function cellOf(item) {
    const made = element("span", `howto-cell howto-look-${item.look} ${item.ink ? `howto-ink-${item.ink}` : ""}`);
    made.append(rich(element("span"), item.text));
    return made;
  }

  function arrowOn() {
    const icon = shape("svg", { viewBox: "0 0 44 18", width: 44, height: 18, class: "howto-then" });
    icon.append(shape("path", { d: "M2 9 H30", class: "howto-then-line" }), shape("path", { d: "M28 1 L42 9 L28 17 Z" }));
    return icon;
  }

  function matrix(item) {
    const made = element("div", `howto-matrix ${item.small ? "howto-small" : ""}`);
    if (item.caption) {
      const caption = element("div", `howto-caption howto-ink-${item.caption_ink || "quiet"}`);
      made.append(rich(caption, item.caption));
    }
    const grid = element("div", "howto-grid");
    const columns = item.cells[0].length + (item.rows ? 1 : 0);
    grid.style.gridTemplateColumns = `repeat(${columns}, auto)`;
    grid.dataset.columns = item.cells[0].length;
    if (item.columns) {
      if (item.rows) grid.append(element("span"));
      for (const name of item.columns) grid.append(rich(element("span", "howto-name"), name));
    }
    const first = 1 + (item.columns ? 1 : 0), left = item.rows ? 2 : 1;
    const bracket = element("span", "howto-brackets");
    bracket.style.gridArea = `${first} / ${left} / span ${item.cells.length} / span ${item.cells[0].length}`;
    item.cells.forEach((row, i) => {
      if (item.rows) grid.append(placed(rich(element("span", "howto-name howto-row"), item.rows[i]), first + i, 1));
      row.forEach((cell, j) => {
        const drawn = cellOf(cell);
        if (cell.after) appears(drawn, cell.after);
        grid.append(placed(drawn, first + i, left + j));
      });
    });
    grid.append(bracket);
    made.append(grid);
    return made;
  }

  function placed(node, row, column) {
    node.style.gridArea = `${row} / ${column}`;
    return node;
  }

  // ------------------------------------------------------------------------------ drawings
  /** A drawing in its own lengths, scaled to the room there is; letters and strokes keep their size in pixels. */
  function drawing(block, width, height) {
    const [x0, y0, x1, y1] = block.box;
    const [left, top, right, bottom] = block.pad;
    const scale = Math.min((width - left - right) / (x1 - x0), y1 > y0 ? (height - top - bottom) / (y1 - y0) : Infinity, 58);
    const wide = left + right + scale * (x1 - x0), high = top + bottom + scale * (y1 - y0);
    const place = ([x, y]) => [left + scale * (x - x0), top + scale * (y1 - y)];
    const sheet = shape("svg", { viewBox: `0 0 ${wide} ${high}`, width: wide, height: high, class: "howto-drawing" });
    for (const mark of block.marks) {
      const drawn = shape("g", { class: `howto-draw-${mark.draw} howto-ink-${mark.ink || "plain"}` });
      const paint = MARKS[mark.draw](mark, drawn, place, scale);
      sheet.append(drawn);
      if (mark.after) appears(drawn, mark.after);
      if (mark.to || mark.turn || mark.angle)
        parts.push({ end: MOVE + MOVING, at: (time) => paint(smooth((time - MOVE) / MOVING)) });
      paint(mark.to || mark.turn || mark.angle ? 0 : 1);
    }
    return sheet;
  }

  return {
    dispose() {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      veil.remove();
      opener?.focus?.({ preventScroll: true });
    },
  };
}

// Each mark puts its shapes in `group` and returns paint(share): where it stands, 0 before moving, 1 once arrived
const MARKS = {
  line(mark, group, place) {
    const path = shape("path", { "stroke-width": mark.width, "stroke-dasharray": mark.dash ? "4 5" : "none" });
    group.append(path);
    return (share) => path.setAttribute("d", polyline(mark.points.map((point, i) => {
      const [x, y] = place(moved(point, mark.to?.[i], share));
      const [dx, dy] = mark.shifts?.[i] ?? [0, 0];
      return [x + dx, y + dy];
    })));
  },
  /** A surface, or a face of a solid: a filled polygon. */
  area(mark, group, place) {
    const path = shape("path", { "stroke-width": 2 });
    group.append(path);
    return (share) => path.setAttribute("d", `${polyline(mark.points.map((point, i) => place(moved(point, mark.to?.[i], share))))} Z`);
  },
  node(mark, group, place) {
    const circle = shape("circle", { r: 6.5 });
    group.append(circle);
    return (share) => {
      const [x, y] = place(moved(mark.at, mark.to, share));
      circle.setAttribute("cx", x);
      circle.setAttribute("cy", y);
    };
  },
  wall(mark, group, place) {
    const [x, y] = place(mark.at), half = mark.half ?? 28;
    group.append(shape("path", { d: `M${x} ${y - half} V${y + half}`, "stroke-width": 3 }));
    for (let at = -half + 12; at <= half; at += 14)
      group.append(shape("path", { d: `M${x - 11} ${y + at} L${x} ${y + at - 11}`, "stroke-width": 2 }));
    return () => {};
  },
  arrow(mark, group, place) {
    const line = shape("path", { "stroke-width": 4 }), head = shape("path", { class: "howto-head-of-arrow" });
    group.append(line, head);
    const [dx, dy] = mark.by, length = Math.hypot(dx, dy), gap = mark.gap ?? 0;
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    line.setAttribute("d", `M${gap} 0 H${length - 10}`);
    head.setAttribute("d", `M${length - 13} -8 L${length} 0 L${length - 13} 8 Z`);
    return (share) => {
      const [x, y] = place(moved(mark.at, mark.to, share));
      group.setAttribute("transform", `translate(${x} ${y}) rotate(${angle})`);
    };
  },
  /** A moment: an arc about a point, counter-clockwise from `start`, `sweep` degrees long, its head at the end. */
  turn(mark, group, place) {
    const [x, y] = place(mark.at), [dx, dy] = mark.shift ?? [0, 0], [rx, ry] = mark.radius;
    const on = (degrees) => [x + dx + rx * Math.cos(degrees * Math.PI / 180), y + dy - ry * Math.sin(degrees * Math.PI / 180)];
    const end = mark.start + mark.sweep, tip = on(end), before = on(end - 14 * 32 / Math.max(rx, ry));
    const points = Array.from({ length: 33 }, (_, i) => on(mark.start + (mark.sweep - 10) * i / 32));
    const length = Math.hypot(tip[0] - before[0], tip[1] - before[1]) || 1;
    const along = [(tip[0] - before[0]) / length, (tip[1] - before[1]) / length];
    const base = [tip[0] - 11 * along[0], tip[1] - 11 * along[1]];
    group.append(shape("path", { d: polyline(points), "stroke-width": 3 }),
      shape("path", { class: "howto-head-of-arrow", d: `${polyline([[base[0] - 7 * along[1], base[1] + 7 * along[0]], tip,
        [base[0] + 7 * along[1], base[1] - 7 * along[0]]])} Z` }));
    return () => {};
  },
  /** A shaft seen from the side: the line painted along it winds as the ends turn, `turn` = [left, right] in degrees. */
  shaft(mark, group, place, scale) {
    const [x, y] = place(mark.at), length = mark.length * scale, r = mark.radius;
    const line = shape("path", { class: "howto-painted", "stroke-width": 2.5 });
    group.append(shape("rect", { x, y: y - r, width: length, height: 2 * r }),
      shape("rect", { class: "howto-shine", x, y: y - r + 5, width: length, height: 7 }), line);
    return (share) => line.setAttribute("d", polyline(Array.from({ length: 25 }, (_, i) => {
      const angle = (mark.turn[0] + (mark.turn[1] - mark.turn[0]) * i / 24) * share * Math.PI / 180;
      return [x + length * i / 24, y - r * Math.sin(angle)];
    })));
  },
  /** The section seen from its end, with a pointer that turns by `angle` degrees from the horizontal. */
  dial(mark, group, place) {
    const [x, y] = place(mark.at), cx = x + mark.shift[0], cy = y + mark.shift[1], r = mark.radius;
    const sector = shape("path", { class: "howto-sector" }), pointer = shape("path", { "stroke-width": 3 });
    group.append(shape("circle", { cx, cy, r }), sector,
      shape("path", { class: "howto-zero", d: `M${cx} ${cy} H${cx + r}`, "stroke-width": 1.5, "stroke-dasharray": "3 4" }), pointer);
    return (share) => {
      const angle = mark.angle * share * Math.PI / 180;
      const end = `${cx + r * Math.cos(angle)} ${cy - r * Math.sin(angle)}`;
      pointer.setAttribute("d", `M${cx} ${cy} L${end}`);
      sector.setAttribute("d", `M${cx} ${cy} L${cx + r} ${cy} A${r} ${r} 0 0 0 ${end} Z`);
    };
  },
  text(mark, group, place) {
    const [x, y] = place(mark.at), [dx, dy] = mark.shift;
    const text = shape("text", { x: x + dx, y: y + dy, "font-size": mark.size ?? 16, "text-anchor": mark.anchor ?? "middle" });
    let lowered = 0;
    for (const [piece, kind] of pieces(mark.text)) {
      const span = shape("tspan", kind ? { "font-size": "72%" } : {});
      const drop = kind === "sub" ? 5 : kind === "sup" ? -7 : 0;
      if (drop !== lowered) span.setAttribute("dy", drop - lowered);
      lowered = drop;
      span.textContent = piece;
      text.append(span);
    }
    group.append(text);
    return () => {};
  },
};

// ------------------------------------------------------------------------------ small tools
function element(name, className = "", attributes = {}) {
  const made = document.createElement(name);
  if (className) made.className = className.trim();
  for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
  return made;
}

function shape(name, attributes = {}) {
  const made = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
  return made;
}

/** "u_{2} = 1" as [["u", ""], ["2", "sub"], [" = 1", ""]]. */
function pieces(text) {
  return text.split(/([_^]\{[^}]*\})/).filter(Boolean).map((piece) =>
    /^[_^]\{/.test(piece) ? [piece.slice(2, -1), piece[0] === "_" ? "sub" : "sup"] : [piece, ""]);
}

/** A text of the scene inside `node`: its subscripts, its exponents and its coloured parts, <ink|text>. */
function rich(node, text) {
  for (const part of text.split(/(<\w+\|[^>]*>)/).filter(Boolean)) {
    const coloured = part.match(/^<(\w+)\|([^>]*)>$/);
    const into = coloured ? element("span", `howto-ink-${coloured[1]}`) : node;
    for (const [piece, kind] of pieces(coloured ? coloured[2] : part)) {
      const held = kind ? element(kind) : null;
      if (held) held.textContent = piece;
      into.append(held ?? piece);
    }
    if (coloured) node.append(into);
  }
  return node;
}

const between = (value) => Math.min(Math.max(value, 0), 1);
const smooth = (value) => { const t = between(value); return t * t * (3 - 2 * t); };
const moved = (from, to, share) => to ? [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share] : from;
const polyline = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
return { mountHowTo };
};

modulesOfThePage["math.js"] = () => {
// The formulas of the LAB, written there between $ in the small part of LaTeX it uses, as MathML: the browser typesets
// them with the font of fonts/stix-math.woff2. What it does not know stops it, and a test asks it every formula.
const { el } = moduleOf("dom.js");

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
function formula(latex) {
  const reader = new Reader(latex), nodes = [];
  while (reader.peek() !== undefined) nodes.push(reader.scripted());
  return make("math", { displaystyle: "true" }, ...nodes);
}

// A line of words with formulas between $: what goes in an element.
function written(source) {
  return source.split("$").map((piece, index) => (index % 2 ? formula(piece) : piece)).filter((piece) => piece !== "");
}

// The same line as an element of its own.
const line = (source, options = {}) => el("span", options, ...written(source));
return { formula, line, written };
};

modulesOfThePage["memory.js"] = () => {
// What the page remembers, each name in one of two places: `tab`, sessionStorage, forgotten when the tab closes (the model
// being edited, the sound); `browser`, localStorage, there when the reader comes back (the language, the phases done). Where
// the browser allows neither, this page's own memory. What is read may be from another version, or spoiled: the reader of a
// name checks it, and what is not JSON is as if nothing was kept.
const PREFIX = "cae-fundamentals.";

function memory(storage) {                               // storage(): asked each time, since a blocked one throws when it is named
  const kept = new Map();
  return {
    remember(name, value) {
      const text = JSON.stringify(value);
      kept.set(name, text);
      try {
        storage().setItem(PREFIX + name, text);
      } catch {
        // Blocked or full: the page's own memory still has it.
      }
    },
    recall(name) {
      let text = kept.get(name) ?? null;
      try {
        text = storage().getItem(PREFIX + name) ?? text;
      } catch {
        // Blocked: what this page kept.
      }
      try {
        return text === null ? null : JSON.parse(text);
      } catch {
        return null;
      }
    },
  };
}

const tab = memory(() => sessionStorage);
const browser = memory(() => localStorage);
return { browser, tab };
};

modulesOfThePage["menu.js"] = () => {
// A small list that opens under a button: the phases, what can be added, the views of the camera.
const { el, icon } = moduleOf("dom.js");

let open = null;                                         // {box, owner}

function closeMenu(refocus = false) {
  if (!open) return;
  const { box, owner } = open;
  open = null;
  box.remove();
  owner.setAttribute("aria-expanded", "false");
  if (refocus) owner.focus();
}

// items: [{label, note, picture, current, disabled, act}], or numbered ones with a line under the name: {number, detail, done,
// ruled (a rule over it)}; around the list: {heading, note, extra (an element under it)}.
function openMenu(owner, label, items, { heading = null, note = null, extra = null } = {}) {
  const again = open?.owner === owner;
  closeMenu();
  if (again) return;
  const list = el("div", { role: "menu", "aria-label": label }, ...items.map((item) => [item.ruled ? el("div", { class: "menu-rule", role: "separator" }) : null, el("button", {
    type: "button", role: item.current === undefined ? "menuitem" : "menuitemradio", class: item.number ? "menu-item numbered" : "menu-item", data: { done: String(Boolean(item.done)) }, disabled: item.disabled,
    "aria-checked": item.current === undefined ? null : String(item.current),
    on: { click: () => { closeMenu(true); item.act(); } },
  }, item.picture ? icon(item.picture) : null, item.number ? el("i", { class: "menu-number", text: item.number }) : null,
     el("span", { text: item.label }, item.detail ? el("small", { class: "menu-detail", text: item.detail }) : null),
     item.note ? el("small", { text: item.note }) : null)]));
  const box = el("div", { class: "menu" }, heading ? el("p", { class: "caption", text: heading }) : null, list, note ? el("p", { class: "menu-note", text: note }) : null, extra);
  document.body.append(box);
  const place = owner.getBoundingClientRect();
  const size = box.getBoundingClientRect();
  const wide = document.documentElement.clientWidth;
  const left = Math.max(8, Math.min(place.left, wide - size.width - 8));
  const under = place.bottom + 6 + size.height <= innerHeight - 8;
  box.style.left = `${left}px`;
  box.style.top = `${under ? place.bottom + 6 : Math.max(8, place.top - size.height - 6)}px`;
  owner.setAttribute("aria-expanded", "true");
  open = { box, owner };
  (list.querySelector('[aria-checked="true"]') ?? list.querySelector("button:not(:disabled)"))?.focus();
}

document.addEventListener("pointerdown", (event) => {
  if (open && !open.box.contains(event.target) && !open.owner.contains(event.target)) closeMenu();
});
document.addEventListener("keydown", (event) => {
  if (!open) return;
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeMenu(true); return; }
  if (event.key === "Tab") { closeMenu(true); return; }
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const buttons = [...open.box.querySelectorAll("[role^=menuitem]:not(:disabled)")];
  const at = buttons.indexOf(document.activeElement);
  if (at < 0) return;
  event.preventDefault();
  buttons[(at + step + buttons.length) % buttons.length].focus();
}, true);
addEventListener("resize", () => closeMenu());
addEventListener("wheel", (event) => { if (open && !open.box.contains(event.target)) closeMenu(); }, { passive: true });
return { closeMenu, openMenu };
};

modulesOfThePage["notice.js"] = () => {
// What the page says about its own state, one thing at a time, the most urgent first.
const { button } = moduleOf("controls.js");
const { el, icon } = moduleOf("dom.js");
const { t } = moduleOf("texts.js");

const LIMITS = { desktop: 3000, drawer: 3000, phone: 10000 };          // ms: past them the reader chooses

// What to say now, or null. state: {unsupported, wire, arriving, waiting, error, elapsed, patient, mode, message, picking, dismissed}
function noticeOf(state) {
  const { wire } = state;
  if (state.unsupported) return { kind: "error", picture: "warning", text: t("unsupported"), more: t("unsupported_use") };
  if (wire.phase === "failed") {
    const offline = wire.error.startsWith("download");
    return { kind: "error", picture: offline ? "offline" : "warning", text: offline ? t("offline") : t("start_failed"), more: offline ? t("offline_more") : null, actions: ["retry"] };
  }
  if (wire.phase === "stopped") return { kind: "error", picture: "warning", text: t("stopped"), more: t("stopped_more"), actions: ["retry"] };
  if (wire.phase === "loading" || state.arriving) {
    return { kind: "loading", text: state.revived ?? (state.waiting ? t("loading_waiting") : t("loading")), fraction: wire.fraction, actions: state.waiting ? ["forget"] : [] };
  }
  const { current } = wire;
  if (current && state.elapsed >= 200) {
    const slow = state.elapsed >= LIMITS[state.mode] && !state.patient;
    const step = current.progress?.text || t("computing");
    if (slow) return { kind: "computing", text: t("slow"), more: step, actions: ["wait", "cancel"] };
    if (current.op === "prepare" || current.op === "solve" || state.elapsed >= 1000) {
      return { kind: "computing", text: step, actions: state.elapsed >= 1000 ? ["cancel"] : [] };
    }
  }
  if (state.error) {
    const actions = { mechanism: ["supports"], internal: ["retry"] }[state.error.code] ?? [];
    return { kind: "error", picture: "warning", text: state.error.code === "internal" ? t("internal") : state.error.text, actions: [...actions, "dismiss"] };
  }
  if (state.message && state.message.text !== state.dismissed) {
    const wrong = state.message.kind === "error";
    return { kind: wrong ? "error" : "info", picture: wrong ? "warning" : "info", text: state.message.text, actions: ["dismiss"] };
  }
  return null;
}

const LABELS = { retry: "retry", forget: "cancel", wait: "keep_waiting", cancel: "cancel", supports: "see_supports", dismiss: "close" };

function noticePanel(notice, act) {
  if (!notice) return [];
  return el("div", { class: "notice", data: { kind: notice.kind } },
    notice.kind === "computing" ? el("span", { class: "spinner", "aria-hidden": "true" }) : notice.picture ? icon(notice.picture) : null,
    el("div", { class: "notice-words" }, el("p", { text: notice.text }), notice.more ? el("small", { text: notice.more }) : null,
      notice.fraction === undefined ? null : meter(notice.fraction)),
    ...(notice.actions ?? []).map((name) => name === "dismiss"
      ? el("button", { type: "button", class: "square bare", "aria-label": t("close"), data: { key: "notice:dismiss" }, on: { click: () => act(name) } }, icon("close"))
      : button({ name: `notice:${name}`, label: t(LABELS[name]), look: name === "cancel" || name === "forget" ? "plain" : "accent", onPress: () => act(name) })));
}

function meter(fraction) {
  return el("div", { class: "meter", role: "progressbar", "aria-label": t("loading_name"), "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(100 * fraction)) },
    el("i", { vars: { "--share": String(fraction) } }));
}
return { LIMITS, meter, noticeOf, noticePanel };
};

modulesOfThePage["numbers.js"] = () => {
// The numbers a reader types. "12,5" and "12.5" are the same number; an empty field is zero, as in the window.
const NUMBER = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)(e[+-]?\d+)?$/i;
const MINUS = /[\u2212\u2013]/g;               // the typeset minus and the dash some keyboards write

// The number of a text, or null when the text is not one number ("1.234,5" is ambiguous, so it is refused).
function parseNumber(text) {
  const typed = String(text).trim().replace(MINUS, "-");
  if (typed === "") return 0;
  if (!NUMBER.test(typed)) return null;
  const value = Number(typed.replace(",", "."));
  return Number.isFinite(value) ? value + 0 : null;
}

// The text with its sign changed; "-" when there is no number yet, for the reader to go on typing.
function changeSign(text) {
  const typed = String(text).trim().replace(MINUS, "-");
  if (typed.startsWith("-")) return typed.slice(1);
  if (parseNumber(typed) === 0) return "-";
  return "-" + typed.replace(/^\+/, "");
}
return { changeSign, parseNumber };
};

modulesOfThePage["palette.js"] = () => {
// The palette over the scene, at its upper left: what a click picks (Element or Node, while the bench is built) and the thick
// view of a beam or a shell, in every stage. Each tool has its key: 1, 2 and T. The window's: cae_lab/gui/lab_layout.py.
const { el, icon } = moduleOf("dom.js");
const { t } = moduleOf("texts.js");

// app: {target, picks (of an open card, which decides the target; else null), ready, setTarget(name), setThick(on)}
function palettePanel(bench, app) {
  const selecting = bench.stage === 0, thick = bench.family !== "solid", target = app.picks ?? app.target;
  const tool = (name, key, label, tip, state, press, disabled) => el("button", { type: "button", class: "tool", title: tip, "aria-label": label, disabled, data: { key: name }, ...state, on: { click: press } },
    icon(name.split(":").at(-1)), el("span", { text: label }), el("kbd", { "aria-hidden": "true", text: key }));
  const choice = (name, key) => tool(`target:${name}`, key, t(`select_${name}`), t(`select_${name}_tip`), { role: "radio", "aria-checked": String(target === name) }, () => app.setTarget(name), Boolean(app.picks));
  if (!selecting && !thick) return [];
  return [el("div", { class: "palette" },
    selecting ? el("div", { class: "palette-choice", role: "radiogroup", "aria-label": t("select") }, el("span", { class: "palette-caption", "aria-hidden": "true", text: t("select") }), choice("element", "1"), choice("node", "2")) : null,
    selecting && thick ? el("i", { class: "palette-rule", "aria-hidden": "true" }) : null,
    thick ? tool("thick", "T", t(bench.family === "shell" ? "thick_shell" : "thick"), t("thick_tip"), { "aria-pressed": String(isThick(bench)), class: "tool thick-tool" }, () => app.setThick(!isThick(bench)), !app.ready) : null)];
}

const isThick = (bench) => (bench.field ? bench.field.thick : bench.thick);
return { isThick, palettePanel };
};

modulesOfThePage["picture.js"] = () => {
// The bench as a still drawing (SVG), for a browser that cannot open the scene: the elements or
// their faces, the nodes, the supports and the loads of the view, seen by the scene's own first camera.
const { fit, forceTip, project, VIEWS, viewAxes } = moduleOf("camera.js");
const { svg } = moduleOf("dom.js");

const WIDE = 640, HIGH = 420;
const colourOf = { force: "var(--amber)", moment: "var(--moment)" };

function benchPicture(bench, label) {
  const { nodes, elements, faces, length } = bench.mesh;
  const at = new Map(nodes.map((node) => [node.id, node.position]));
  const axes = viewAxes(...VIEWS.Isometric);
  const loads = bench.marks.loads.map((load) => ({ ...load, from: at.get(load.node), to: forceTip(at.get(load.node), load.vector, length) }));
  const seen = nodes.map((node) => node.position).concat(loads.map((load) => load.to));
  const [center, zoom] = fit(seen, axes, WIDE, HIGH, length, [120, 90]);
  const camera = { axes, center, zoom, pan: [0, 0], width: WIDE, height: HIGH, length };
  const flat = (position) => project([position], camera)[0];
  const line = (from, to, colour, width) => {
    const [a, b] = [flat(from), flat(to)];
    return svg("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: colour, "stroke-width": width, "stroke-linecap": "round" });
  };
  const arrow = ({ kind, from, to }) => {
    const [a, b] = [flat(from), flat(to)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [x, y] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    const tip = [[b[0], b[1]], [b[0] - 12 * x - 5 * y, b[1] - 12 * y + 5 * x], [b[0] - 12 * x + 5 * y, b[1] - 12 * y - 5 * x]];
    return svg("g", {}, line(from, to, colourOf[kind], 3), svg("path", { d: `M${tip.map((p) => p.join(" ")).join("L")}Z`, fill: colourOf[kind] }));
  };
  const support = ({ node }) => {
    const [x, y] = flat(at.get(node));
    return svg("path", { d: `M${x - 9} ${y + 7}h18v9h-18ZM${x - 9} ${y + 16}l-5 7M${x} ${y + 16}l-5 7M${x + 9} ${y + 16}l-5 7`,
                         fill: "none", stroke: "var(--secondary)", "stroke-width": 1.8 });
  };
  const colour = new Map(elements.map((element) => [element.id, element.colour]));
  const drawn = faces.map((face) => ({ face, points: face.nodes.map((id) => flat(at.get(id))) }))      // the farthest first
    .map((one) => ({ ...one, depth: one.points.reduce((sum, point) => sum + point[2], 0) / one.points.length })).sort((a, b) => a.depth - b.depth)
    .map(({ face, points }) => svg("path", { d: `M${points.map((point) => `${point[0]} ${point[1]}`).join("L")}Z`, fill: colour.get(face.element),
                                             stroke: "var(--scene-edge)", "stroke-width": 0.8, "stroke-linejoin": "round" }));
  const surface = faces.length > 0;
  return svg("svg", { class: "bench-picture", viewBox: `0 0 ${WIDE} ${HIGH}`, role: "img", "aria-label": label },
    ...drawn, ...(surface ? [] : elements).map((element) => {
      const ends = [element.nodes[0], element.nodes[1]];
      return line(at.get(ends[0]), at.get(ends[1]), element.colour, 6);
    }),
    ...bench.marks.supports.map(support), ...loads.map(arrow),
    ...(surface ? [] : nodes).map((node) => {
      const [x, y] = flat(node.position);
      return svg("circle", { cx: x, cy: y, r: node.intermediate ? 3 : 4.5, fill: "var(--scene-node)", stroke: "var(--surface)", "stroke-width": 1.5 });
    }));
}
return { benchPicture };
};

modulesOfThePage["quality.js"] = () => {
// The mesh quality of the Pre-processing: the box at the scene's lower right, a row a metric, and the panel of a (?), how a
// metric is computed. Every number, sentence and figure comes from web/bridge_quality.py; the scene wears the colours.
const { el, svg } = moduleOf("dom.js");

const TALL = 54;                                         // px: the bars of the distribution

// quality: the view's `quality.shown`; app: {help, live, choose(metric), toggleHelp(metric), select(element), inside}
function qualityBox(quality, app) {
  const rows = quality.rows.map((row) => {
    const on = row.metric === quality.metric;
    return el("li", { class: "quality-row", data: { on: String(on), applies: String(row.applies) } },
      el("button", { type: "button", class: "quality-choice", role: "radio", "aria-checked": String(on), "aria-label": row.said, disabled: !row.applies, tabindex: on ? "0" : "-1",
                     data: { key: `metric:${row.metric}` }, on: { click: () => { if (!on) app.choose(row.metric); } } }),
      el("span", { "aria-hidden": "true", text: row.name }),
      el("button", { type: "button", class: "help-mark", "aria-label": row.help, title: row.help, "aria-expanded": String(app.help === row.metric), data: { key: `quality-help:${row.metric}` },
                     on: { click: () => app.toggleHelp(row.metric) } }, el("span", { "aria-hidden": "true", text: "?" })),
      ...row.values.map((text, index) => el("output", { "aria-hidden": "true", data: { worst: String(index === row.worst) }, text })));
  });
  const step = (event) => {                              // the arrows go to the next metric that applies
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key], usable = quality.rows.filter((row) => row.applies);
    if (!by || !event.target.matches(".quality-choice")) return;
    event.preventDefault();
    const at = usable.findIndex((row) => row.metric === quality.metric), next = usable[(at + by + usable.length) % usable.length].metric;
    event.currentTarget.querySelector(`[data-key="metric:${next}"]`).focus();
    if (next !== quality.metric) app.choose(next);
  };
  return [el("h2", { text: quality.title }),
    el("div", { class: "quality-table" }, el("div", { class: "quality-heads", "aria-hidden": "true" }, ...quality.headers.map((text) => el("span", { text }))),
      el("ul", { role: "radiogroup", "aria-label": quality.title, on: { keydown: step } }, ...rows)),
    app.inside && app.help ? el("div", { class: "quality-inside" }, ...qualityHelp(quality.helps[app.help])) : null,
    el("p", { class: "quality-tip", text: quality.tip }),
    ...(quality.uniform ? [el("p", { class: "quality-uniform", text: quality.uniform })]
      : [histogram(quality), el("button", { type: "button", class: "link", "aria-label": quality.worst.said, text: quality.worst.text, data: { key: "worst" }, on: { click: () => app.select(quality.worst.element) } })])];
}

// How many elements fall in each band of the scale, in the colours of the legend.
function histogram({ counts, counted, legend }) {
  const most = Math.max(...counts, 1);
  return el("div", { class: "histogram", role: "img", "aria-label": `${counted}: ${counts.join(", ")}` },
    el("div", { class: "histogram-bars" }, ...counts.map((count, band) => el("span", {}, count ? el("small", { text: String(count) }) : null,
      count ? el("i", { vars: { background: legend.colours[band], height: `${Math.max(3, (count / most) * (TALL - 14))}px` } }) : null))),
    el("div", { class: "histogram-scale" }, el("span", { text: legend.labels[0] }), el("span", { text: counted }), el("span", { text: legend.labels.at(-1) })));
}

// What a (?) says; on a beam only what the metric measures and why it applies or not.
function qualityHelp(help) {
  return [el("h3", { text: help.title }), el("p", { class: "quality-lead", text: help.lead }), help.reason ? el("p", { text: help.reason }) : null,
    help.figure ? figure(help.figure) : null, help.formula ? el("pre", { text: help.formula }) : null, help.symbols ? el("p", { text: help.symbols }) : null,
    help.scale ? el("div", { class: "quality-scale" }, el("div", { "aria-hidden": "true" }, ...help.scale.colours.map((colour) => el("i", { vars: { background: colour } }))),
      el("span", { text: help.scale.ideal }), el("span", { text: help.scale.worst })) : null].filter(Boolean);
}

// The figure of a metric (cae_lab/mesh_quality_reading.py FIGURES), on its grid of 230 x 96.
function figure(shapes) {
  const path = (points, closed) => `M${points.map((point) => point.join(" ")).join("L")}${closed ? "Z" : ""}`;
  const turn = (x, y, r, angle) => [x + r * Math.cos((angle * Math.PI) / 180), y - r * Math.sin((angle * Math.PI) / 180)];
  return svg("svg", { class: "quality-figure", viewBox: "0 0 230 96", "aria-hidden": "true" }, ...shapes.map(({ kind, at, colour, width, look, text }) => {
    const solid = look.includes("solid"), line = { stroke: width ? colour : "none", "stroke-width": width, fill: solid ? colour : "none",
      "stroke-dasharray": look.includes("dashed") ? `${4 * width} ${2 * width}` : look.includes("dotted") ? `${width} ${2 * width}` : null };
    if (kind === "text") return svg("text", { x: at[0], y: at[1] + 4, fill: colour, text });
    if (kind === "circle") return svg("circle", { cx: at[0], cy: at[1], r: at[2], ...line });
    if (kind === "arc") {
      const [x, y, r, from, to] = at;
      return svg("path", { d: `M${turn(x, y, r, from).join(" ")}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 0 ${turn(x, y, r, to).join(" ")}`, ...line });
    }
    if (kind === "element") return svg("path", { class: "quality-element", d: path(at, true), stroke: colour, "stroke-width": width });
    return svg("path", { d: path(at, solid || look.includes("closed")), ...line, "fill-opacity": solid ? 0.55 : null });
  }));
}

// The panel of a (?) beside its row, 8 px left of the box; above the box where the scene is too narrow for it.
function placeHelp(panel, box, metric, lane = 180) {
  if (panel.hidden || !panel.firstChild) return;
  const area = panel.parentElement.getBoundingClientRect(), place = box.getBoundingClientRect(), width = panel.offsetWidth, height = panel.offsetHeight;
  const mark = box.querySelector(`[data-key="quality-help:${metric}"]`).getBoundingClientRect(), left = place.left - area.left - 8 - width, clear = left >= lane;
  const top = clear ? mark.top + mark.height / 2 - area.top - height / 2 : place.top - area.top - 8 - height;
  panel.style.left = `${clear ? left : Math.max(8, place.right - area.left - width)}px`;
  panel.style.top = `${Math.max(16, Math.min(top, area.height - height - 16))}px`;
}
return { placeHelp, qualityBox, qualityHelp };
};

modulesOfThePage["results.js"] = () => {
// The Post-processing: the results and how they are drawn at the left; over the scene what is on show, its legend and how to
// read a value. The validation is validation.js. The words come with the field (web/bridge_field.py).
const { button, choices, dropdown, toggle } = moduleOf("controls.js");
const { el, icon } = moduleOf("dom.js");
const { t } = moduleOf("texts.js");
const { validationPanel } = moduleOf("validation.js");

function fieldPanel(field, app) {
  const { words } = field, ask = (fields) => app.ask("field", fields);
  const list = [
    el("section", { class: "option" }, el("h2", { class: "caption", text: words.results }),
      choices({ kind: "options results", name: "quantity", label: words.results, items: field.quantities.map((one) => ({ ...one, note: one.unit })), value: field.quantity, onChoose: (quantity) => ask({ quantity }) })),
  ];
  // The strain energy has one component: nothing to choose
  if (!field.energy) {
    const through = { value: "through", label: words.through };
    list.push(el("section", { class: "option" }, el("h2", { class: "caption", text: words.details }),
      dropdown({ name: "component", label: words.component, items: field.components, value: field.component, tip: words.component_tip, onChoose: (component) => ask({ component }) }),
      // A shell's stress: the layer it is read at (the whole thickness while it is drawn) and how its values are made
      field.layers.length ? dropdown({ name: "layer", label: words.layer, items: field.through ? [through] : field.layers, value: field.through ? "through" : field.layer,
        disabled: field.through || field.compared, onChoose: (layer) => ask({ layer }) }) : null,
      field.averagings.length ? dropdown({ name: "averaging", label: words.values, items: field.averagings, value: field.averaging, disabled: field.compared, tip: words.values_tip,
        onChoose: (averaging) => ask({ averaging }) }) : null));
  }
  const display = [el("section", { class: "option display" }, el("h2", { class: "caption", text: words.display }),
    app.family === "solid" || app.mode !== "phone" ? null : toggle({ name: "thick", label: t(app.family === "shell" ? "thick_shell" : "thick"), on: field.thick,
                                             onChange: app.setThick }),
    toggle({ name: "outline", label: words.outline, on: field.outline_on, disabled: !field.moves || app.validating, onChange: (outline) => ask({ outline }) }),
    dropdown({ name: "scale", label: words.scale, items: field.scales, value: field.scale, disabled: !field.moves, tip: words.scale_tip, onChoose: (scale) => ask({ scale }) }),
    button({ name: "animate", label: app.animating ? words.stop : words.animate, look: "plain wide", picture: app.animating ? "stop" : "play",
             pressed: app.animating, disabled: !field.factor, onPress: app.animate })), field.energy ? energyPanel(field.energy) : null];
  if (app.mode !== "phone") return [...list, ...display];
  return [
    el("button", { type: "button", class: "field-button", "aria-expanded": String(app.fieldOpen), data: { key: "field-button" }, on: { click: app.toggleField } },
      el("span", {}, el("strong", { text: field.title }), " ", el("small", { text: field.unit })), icon("down")),
    app.fieldOpen ? el("div", { class: "field-list" }, ...list) : null, bar(field), ...display,
  ];
}

// The energy balance: each energy with how it is computed.
const energyPanel = ({ title, rows }) => el("section", { class: "option energy" }, el("h2", { class: "caption", text: title }),
  el("dl", { class: "block" }, ...rows.map((row) => el("div", { title: row.tip }, el("dt", { text: row.name }), el("dd", { class: "energy-formula", text: row.formula }), el("dd", { text: row.value })))));

// What is on show, in words, at the scene's upper left.
const captionPanel = (field) => [el("p", { class: "caption", text: field.words.results }), ...[field.deformation, field.note].filter(Boolean).map((text) => el("p", { text }))];

// The legend of a phone: the bands side by side, every third edge written.
function bar({ legend, title, unit }) {
  const last = legend.labels.length - 1;
  return el("figure", { class: "legend-bar", role: "img", "aria-label": spoken(legend, title, unit) },
    el("div", { class: "legend-colours" }, ...legend.colours.map((colour) => el("i", { vars: { background: colour } }))),
    el("div", { class: "legend-edges" }, ...legend.labels.filter((_text, index) => index % 3 === 0 || index === last).map((text) => el("span", { text }))));
}

const spoken = (legend, title, unit) => t("legend_says", { title, unit, low: legend.labels[0], high: legend.labels.at(-1) });

// The legend of the desktop, over the scene: the largest value on top.
function legendPanel(field) {
  const { legend, title, unit, unit_line } = field;
  const edges = [...legend.labels].reverse();
  return el("figure", { role: "img", "aria-label": spoken(legend, title, unit) },
    el("figcaption", {}, el("strong", { text: title }), unit_line ? el("span", { text: unit_line }) : null),
    el("div", { class: "legend-column" },
      el("div", { class: "legend-colours" }, ...[...legend.colours].reverse().map((colour) => el("i", { vars: { background: colour } }))),
      el("div", { class: "legend-edges" }, ...edges.map((text) => el("span", { text })))));
}

// The right column: the validation while it is on. A phone has no room for the words over its scene: they are here.
function resultPanel(bench, app) {
  const { field, validation } = bench, shown = validation?.column ? validationPanel(validation.column, app) : [];
  if (app.mode !== "phone") return shown;
  return [...shown, el("section", { class: "block extremes" }, el("h2", { text: field.title }),
    el("ul", { class: "extreme-list" }, ...field.extremes.map((one) => el("li", {},
      el("i", { class: "swatch", "aria-hidden": "true", vars: { background: one.colour } }), el("span", { text: one.label }), el("strong", { text: one.text })))),
    ...[field.note, field.deformation].filter(Boolean).map((text) => el("p", { class: "aside", text })))];
}
return { captionPanel, fieldPanel, legendPanel, resultPanel };
};

modulesOfThePage["results_cube.js"] = () => {
// The small cube of the Result guide with the arrows of the stress tensor, seen by the camera of the scene: the sums of
// the window's (cae_lab/gui/stress_views.py StressTensorView). Plain arithmetic: Node imports it too.
const CUBE = { width: 236, height: 226, caption: 26 };
const HALF = 32, NORMAL = 30, SHEAR = 24;                // pixels: half an edge, a normal arrow, a shear arrow
const APART = 0.42;                                      // two shears on one face, side by side
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, by = 1) => a.map((v, i) => v + by * b[i]);
const times = (a, by) => a.map((v) => v * by);

// cube: of the contract (web/README.md, "The Result guide"); camera: the three axes of camera.js
function cubePicture(cube, camera) {
  const [right, down, depth] = camera, middle = [CUBE.width / 2, CUBE.caption + (CUBE.height - CUBE.caption - 22) / 2 + 4];
  const screen = (place) => [middle[0] + dot(right, place) * HALF, middle[1] + dot(down, place) * HALF];
  const side = (axis) => (dot(axis, depth) >= 0 ? 1 : -1);
  const faces = !cube.whole ? [] : cube.axes.map((axis, i) => {
    const [u, v] = cube.axes.filter((_, k) => k !== i), out = times(axis, side(axis));
    return { points: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => screen(add(add(out, u, a), v, b))), opacity: 0.30 + 0.18 * Math.abs(dot(axis, depth)) };
  });
  const arrows = cube.arrows.map((arrow) => {
    const { face, along, sign } = arrow, facing = side(arrow.normal), out = times(arrow.normal, facing);
    let from, to;
    if (face === along) {                                // tension leaves the face, compression comes onto it
      const base = cube.whole ? out : [0, 0, 0], away = NORMAL / HALF;
      [from, to] = sign > 0 ? [base, add(base, out, away)] : [add(base, out, away), base];
    } else {
      const direction = times(cube.axes[along], facing * sign), centre = add(out, cube.axes[3 - face - along], APART);
      from = add(centre, direction, -0.5 * SHEAR / HALF);
      to = add(from, direction, SHEAR / HALF);
    }
    return { from: screen(from), to: screen(to), colour: arrow.colour, width: arrow.width, lit: arrow.lit, label: arrow.lit || face === along ? arrow.label : null };
  });
  return { faces, arrows };
}
return { CUBE, cubePicture };
};

modulesOfThePage["results_guide.js"] = () => {
// The Result guide: one element of a solved bench over the dimmed bench, and in the column what the solution says at one of
// its points: displacements, nodal forces, strains, stresses, energy. Python writes every page whole (web/README.md, "The
// Result guide"); here they are drawn, as the window draws them (cae_lab/gui/result_guide.py), and every choice is asked.
//
//   const guide = mountResults(slot, {element, node, camera, flightOf, ask, onClose, reducedMotion, words});
//   guide.start(); guide.show(page, arrays); guide.leave(); guide.close()
const { choices, iconButton } = moduleOf("controls.js");
const { el, icon, svg } = moduleOf("dom.js");
const { createGuideFrame, fitHeroes, signOf } = moduleOf("guide_frame.js");
const { line, written } = moduleOf("math.js");
const { createResultsScene } = moduleOf("results_scene.js");

const SECTION = { side: 132, radius: 48, points: { centre: [0, 0], "+y": [1, 0], "-y": [-1, 0], "+z": [0, 1], "-z": [0, -1] } };
const BY_KEY = { ArrowRight: "+y", ArrowLeft: "-y", ArrowUp: "+z", ArrowDown: "-z", Home: "centre" };
const THICKNESS = { width: 372, height: 196, cut: [44, 104], top: 26, bottom: 166, start: 134, end: 252 };      // px: the window's own
const LETTER = 7.3;                                       // px: a digit of the numbers of a small matrix, in the mono face

function mountResults(slot, { element, node, camera, flightOf, ask, onClose, reducedMotion, sound, soundButton, words }) {
  let page = null, card = null, wanted = null;
  const unfolded = new Set();                            // the topics and the "?" the reader opened
  const wish = (fields) => ask({ element, ...fields });

  const scene = createResultsScene({ words, camera, reducedMotion, onPoint: (point) => { if (point !== page.point) wish({ point }); },
    onProbe: (value) => { wanted = value; if (value !== null) wish({ value }); } });
  const controls = el("div", { class: "results-controls" }), hint = el("p", { class: "results-hint" });
  const rail = el("div", { class: "results-rail" }), body = el("div", { class: "guide-body results-body" }), foot = el("footer", { class: "results-flow" });
  const place = () => { if (card) placeCard(); };
  const fit = () => fitHeroes(body);
  const frame = createGuideFrame(slot, { scene, over: [controls, hint], column: [rail, body, foot], flightOf, reducedMotion, soundButton, onPlace: place,
    onEscape() { if (!card) return false; shutCard(true); return true; },
    onLeave: () => shutCard(),
    onKey(event) {
      if (event.key.toLowerCase() === "t" && page?.words.thick && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); wish({ thick: !page.thick }); }
    },
    onClose() { document.fonts.removeEventListener("loadingdone", fit); onClose(); } });
  frame.root.classList.add("results");
  document.fonts.addEventListener("loadingdone", fit);
  body.addEventListener("scroll", place);

  // ---------------------------------------------------------------- around the page
  function drawFrame() {
    frame.drawHead(page);
    const named = page.words;
    controls.replaceChildren(choices({ kind: "segments guide-segments", name: "results-geometry", label: named.shown, value: page.geometry,
      items: [{ value: "original", label: named.original }, { value: "deformed", label: named.deformed }], onChoose: (geometry) => wish({ geometry }) }),
      page.geometry === "deformed" ? el("span", { class: "results-quiet", text: named.scale }) : "", page.field ? fieldList(named) : "",
      named.thick === "" ? "" : el("button", { type: "button", class: "results-thick", "aria-label": named.thick, "aria-pressed": String(page.thick), title: named.thick_hint, data: { key: "results-thick" }, on: { click: () => wish({ thick: !page.thick }) } },
        svg("svg", { viewBox: "0 0 20 12", "aria-hidden": "true" }, svg("rect", { x: 1, y: 2, width: 18, height: 8, rx: 4 }), svg("ellipse", { cx: 5, cy: 6, rx: 2, ry: 4 }), svg("path", { d: "M8 6h9" })),
        el("span", { text: named.thick }), el("kbd", { text: "T" })));
    hint.textContent = named.hint;
    let from = 0;
    rail.replaceChildren(...page.groups.map(({ title, pages }) => {
      const own = page.rail.slice(from, from + pages).map((one, i) => ({ ...one, index: from + i }));
      from += pages;
      return el("nav", { "aria-label": title }, el("small", { text: title }), el("div", { class: "guide-rail" }, ...own.map((one) => el("button", {
        type: "button", data: { state: one.index === page.page ? "current" : "later", key: `results-page:${one.page}` }, "aria-current": one.index === page.page ? "page" : null,
        on: { click: () => { if (one.index !== page.page) { shutCard(); body.scrollTop = 0; wish({ page: one.page }); } } } }, line(one.symbol, { class: "guide-symbol" }), el("span", { text: one.title })))));
    }));
    const { stages, arrows, stage } = page.flow;
    foot.replaceChildren(...stages.flatMap((one, i) => [
      el("div", { class: "flow-stage", data: { lit: String(i === stage) } }, line(one.symbol, { class: "flow-symbol" }), el("small", { text: one.caption })),
      arrows[i] ? el("div", { class: "flow-arrow" }, line(arrows[i].operator, { class: "flow-operator" }), el("i", { "aria-hidden": "true" }), line(arrows[i].equation, { class: "flow-equation" })) : ""]));
  }

  const fieldList = (named) => el("label", { class: "results-field" }, el("span", { class: "results-quiet", text: named.field }),
    el("select", { "aria-label": named.field_named, data: { key: "results-field" }, on: { change: (event) => wish({ field: event.target.value }) } },
      ...page.field.items.map((one) => el("option", { value: one.value, selected: one.value === page.field.value, text: one.label }))));

  function drawBody() {
    body.replaceChildren(el("div", { class: "results-heading" }, el("h2", { text: page.title }), el("div", { class: "results-chips" }, ...page.chips.map((one, i) => el("span", { data: { lit: String(i > 0) }, title: one.hint || null },
      el("small", { text: one.caption }), el("strong", { text: one.value }))))), ...page.blocks.map(drawBlock));
    fit();
  }

  // ---------------------------------------------------------------- the blocks of a page
  const help = (key, text) => el("button", { type: "button", class: "results-help", title: text, "aria-label": text, "aria-expanded": String(unfolded.has(key)), data: { key: `results-help:${key}`, help: "" },
    on: { click: () => { if (!unfolded.delete(key)) unfolded.add(key); drawBody(); body.querySelector(`[data-key="${CSS.escape(`results-help:${key}`)}"]`)?.focus({ preventScroll: true }); } } }, "?");

  // A vector or a matrix between its brackets; its numbers can be chosen where the page says of what.
  function book({ rows, columns, values, choice, chosen }, look = "") {
    const titled = columns.some(Boolean), wide = columns.length;
    const picks = (r, c) => (choice === "cell" ? [r, c] : r);
    const number = (text, r, c) => {
      const said = { "data-sign": signOf(text) };
      if (!choice) return el("span", { class: "book-number", ...said, text });
      const on = chosen !== null && chosen[0] === r && chosen[1] === c;
      return el("button", { type: "button", class: "book-number", ...said, "aria-pressed": String(on), "aria-label": `${plain(rows[r])}${titled ? `, ${plain(columns[c])}` : ""}: ${text}`, data: { key: `results-${choice}:${r}:${c}` },
        on: { click: () => wish({ [choice]: picks(r, c) }) }, text });
    };
    return el("div", { class: `book ${wide === 1 ? "vector" : "matrix"} ${look}`, vars: { "--columns": String(wide), "--least": `${12 + LETTER * Math.max(...values.flat().map((text) => text.length))}px` } },
      titled ? el("div", { class: "book-columns" }, ...columns.map((one) => el("span", {}, ...written(one)))) : null,
      el("div", { class: "book-rows" }, ...rows.map((one) => el("span", {}, ...written(one)))),
      el("div", { class: "book-numbers" }, ...values.flatMap((row, r) => row.map((text, c) => number(text, r, c)))));
  }
  const plain = (text) => text.replace(/[$\\{}_]/g, "");

  const BLOCKS = {
    hero: (block) => (block.opens.length === 0 ? el("div", { class: "guide-hero" }, ...written(block.formula))
      : el("button", { type: "button", class: "guide-hero opens", title: page.words.open_values, "aria-expanded": String(card !== null), data: { key: "results-values", opens: "values" },
          on: { click: () => (card ? shutCard() : openCard()) } }, ...written(block.formula))),
    note: (block) => el("p", { class: "guide-note", data: { tone: block.tone } }, ...written(block.text)),
    title: (block) => el("div", { class: "results-title" }, el("h3", { text: block.text }), block.help ? help(block.text, block.help) : null, block.help && unfolded.has(block.text) ? el("p", { text: block.help }) : null),
    book: (block) => book(block),
    pair: (block) => el("dl", { class: "results-pair" }, ...block.rows.flatMap((one) => [el("dt", { text: one.name }), el("dd", { text: one.value })])),
    magnitude: (block) => el("button", { type: "button", class: "results-magnitude", "aria-pressed": String(block.chosen), data: { key: "results-magnitude" }, on: { click: () => wish({ translation: -1 }) }, text: block.text }),
    section: sectionPicker,
    thickness,
    segments: (block) => el("div", { class: "results-views" }, block.title ? el("small", { text: block.title }) : null,
      choices({ kind: "segments guide-segments small", name: `results-${block.choice}`, label: block.title || page.words.averaging, value: block.value, items: block.items, onChoose: (value) => wish({ [block.choice]: value }) })),
    line: (block) => el("div", { class: `guide-line${block.centred ? " centred" : ""}` }, ...block.formulas.map((one) => line(one, { class: "guide-formula" }))),
    table: (block) => el("table", { class: "results-table" }, el("thead", {}, el("tr", {}, el("td"), ...block.columns.map((one) => el("th", { scope: "col", text: one })))),
      el("tbody", {}, ...block.rows.map((one) => el("tr", {}, el("th", { scope: "row", text: one.name }), ...one.values.map((text) => el("td", { data: { sign: text === "0" || text === "—" ? "zero" : "plus", written: text.includes("×") ? "" : "mono" }, text })))))),
    views: (block) => el("div", { class: "results-views" }, choices({ kind: "segments guide-segments small", name: "results-view", label: page.title, value: block.value, items: block.items, onChoose: (view) => wish({ view }) }), el("small", { text: block.signs })),
    centred: (block) => el("p", { class: "results-centred", text: block.text }),
    lead: (block) => el("p", { class: "results-lead", data: { tone: block.tone }, text: block.text }),
    mises: (block) => {
      const opened = unfolded.has("mises");
      return el("div", { class: "results-mises" }, el("div", { class: "results-mises-line", data: { lit: String(block.chosen) } },
        el("button", { type: "button", "aria-pressed": String(block.chosen), data: { key: "results-mises" }, on: { click: () => wish({ field: block.field }) } }, el("span", { text: block.name }), el("code", { text: block.value }), el("small", { text: block.unit })),
        help("mises", page.words.formula_used)),
        opened ? el("div", { class: "results-mises-formula" }, ...block.formulas.flatMap((group, i) => [el("small", { text: block.captions[i] }), ...group.map((one) => line(one))]),
          el("code", { text: block.code[0] }), el("small", { class: "results-file", text: block.code[1] })) : null);
    },
    topic: (block) => {
      const on = unfolded.has(block.name), inside = el("div", { class: "guide-topic-body", hidden: !on }, ...block.blocks.map(drawBlock));
      const press = el("button", { type: "button", "aria-expanded": String(on), data: { key: `results-topic:${block.name}` }, on: { click: () => {
        if (!unfolded.delete(block.name)) unfolded.add(block.name);
        inside.hidden = !unfolded.has(block.name);
        press.setAttribute("aria-expanded", String(!inside.hidden));
      } } }, icon("next"), line(block.title, { class: "guide-topic-name" }));
      return el("section", { class: "guide-topic" }, press, inside);
    },
    mohr,
  };
  const drawBlock = (block) => BLOCKS[block.kind](block);

  // The beam's circular section, seen along +x (y to the right, z up): its centre and four points of its edge.
  function sectionPicker(block) {
    const { side, radius, points } = SECTION, middle = side / 2, at = (name) => [middle + points[name][0] * radius, middle - points[name][1] * radius];
    const picture = svg("svg", { viewBox: `0 0 ${side} ${side}`, width: side, height: side, tabindex: "0", role: "radiogroup", "aria-label": block.label, "data-key": "results-section",
      on: { keydown: (event) => { const name = BY_KEY[event.key]; if (name && block.points.includes(name)) { event.preventDefault(); if (name !== block.chosen) wish({ section: name }); } } } },
      svg("circle", { class: "section-round", cx: middle, cy: middle, r: radius }), svg("path", { class: "section-y", d: `M${middle} ${middle}h${radius + 12}` }), svg("path", { class: "section-z", d: `M${middle} ${middle}v${-radius - 12}` }),
      svg("text", { x: middle + radius + 4, y: middle + 14, text: "y" }), svg("text", { x: middle + 6, y: middle - radius - 4, text: "z" }),
      ...block.points.map((name) => {
        const [x, y] = at(name), chosen = name === block.chosen;
        return svg("g", { class: "section-point", role: "radio", "aria-checked": String(chosen), "aria-label": name, "data-key": `results-section:${name}`, on: { click: () => { if (!chosen) wish({ section: name }); } } },
          svg("circle", { class: "section-reach", cx: x, cy: y, r: 15 }), svg("circle", { class: "section-dot", cx: x, cy: y, r: chosen ? 6 : 4.5 }));
      }));
    return el("div", { class: "results-section" }, picture, el("p", { text: block.note }));
  }

  // The component through a shell's thickness, from the bottom face to the top one; a click on a line reads that plane.
  function thickness(block) {
    const { width, height, cut: [from, to], top, bottom, start, end } = THICKNESS, up = (z) => (top + bottom) / 2 - z * (bottom - top) / 2;
    const low = Math.min(0, ...block.values), high = Math.max(0, ...block.values), long = high > low ? high - low : 1;
    const across = (value) => start + (value - low) / long * (end - start), zero = across(0), line = block.values.map((value, i) => `${across(value)} ${up(block.z[i])}`);
    const text = (x, y, look, words, anchor = "start") => svg("text", { x, y, class: look, "text-anchor": anchor, text: words });
    const pick = (layer) => { if (layer !== block.chosen) wish({ layer }); }, order = block.layers.map((one) => one.layer), here = order.indexOf(block.chosen);
    const picture = svg("svg", { class: "results-thickness", viewBox: `0 0 ${width} ${height}`, tabindex: "0", role: "radiogroup", "aria-label": block.title, "data-key": "results-layer",
      on: { keydown: (event) => { const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]; if (by && order[here + by]) { event.preventDefault(); pick(order[here + by]); } } } },
      svg("path", { class: "thickness-axis", d: `M30 ${bottom + 8}V${top - 14}M26 ${top - 6}L30 ${top - 16}L34 ${top - 6}` }), text(36, top - 8, "thickness-z", "z"), text(27, top + 4, "thickness-end", "t/2", "end"), text(27, bottom + 4, "thickness-end", "−t/2", "end"),
      svg("rect", { class: "thickness-cut", x: from, y: top, width: to - from, height: bottom - top, rx: 3 }), svg("path", { class: "thickness-middle", d: `M${from - 6} ${up(0)}H${to + 6}` }),
      svg("path", { class: "thickness-shade", d: `M${zero} ${up(block.z[0])}L${line.join("L")}L${zero} ${up(block.z.at(-1))}Z` }), svg("path", { class: "thickness-zero", d: `M${zero} ${top - 6}V${bottom + 6}` }), svg("path", { class: "thickness-line", d: `M${line.join("L")}` }),
      ...block.layers.map((one) => {
        const y = up(one.z), chosen = one.layer === block.chosen;
        return svg("g", { class: "thickness-layer", role: "radio", "aria-checked": String(chosen), "aria-label": `${one.name}: ${one.text}`, "data-key": `results-layer:${one.layer}`, on: { click: () => pick(one.layer) } },
          svg("rect", { class: "thickness-reach", x: 0, y: y - 18, width, height: 36 }), svg("path", { class: "thickness-value", d: `M${zero} ${y}H${across(one.value)}` }),
          chosen ? svg("circle", { cx: (from + to) / 2, cy: y, r: 4.5 }) : null, text(end + 10, y - 4, "thickness-name", one.name), text(end + 10, y + 12, "thickness-text", one.text));
      }), text(from - 10, bottom + 21, "thickness-end", block.thickness));
    return el("div", { class: "results-through" }, el("small", { class: "results-kicker", text: block.title }), picture, el("p", { class: "results-centred quiet", text: block.note }));
  }

  // Mohr's circles, laid out by Python in the window's size.
  function mohr(block) {
    const [width, height] = block.size, [left, top, wide, high] = block.area, right = left + wide, bottom = top + high, [zero, axis] = block.origin;
    const text = (x, y, look, words, anchor = "middle") => svg("text", { x, y, class: look, "text-anchor": anchor, text: words });
    return svg("svg", { class: "results-mohr", viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": block.marks.map((one) => one.text).join(", ") },
      ...block.across.flatMap((one) => [svg("path", { class: "mohr-grid", d: `M${one.at} ${top}V${bottom}` }), text(one.at, bottom + 15, "mohr-tick", one.text)]),
      ...block.up.flatMap((one) => [svg("path", { class: "mohr-grid", d: `M${left} ${one.at}H${right}` }), text(left - 4, one.at + 4, "mohr-tick", one.text, "end")]),
      svg("path", { class: "mohr-axis", d: `M${left} ${axis}H${right}${zero >= left && zero <= right ? `M${zero} ${top}V${bottom}` : ""}` }),
      text(left + wide / 2, height - 5, "mohr-title", block.titles[0]), svg("text", { class: "mohr-title", "text-anchor": "middle", transform: `translate(16 ${top + high / 2}) rotate(-90)`, text: block.titles[1] }),
      ...block.circles.filter((one) => one.radius > 0).map((one) => svg("circle", { cx: one.at[0], cy: one.at[1], r: one.radius, fill: "none", stroke: one.colour, "stroke-width": one.width })),
      ...(block.maximum ? [svg("circle", { class: "mohr-maximum", cx: block.maximum.at[0], cy: block.maximum.at[1], r: 3.5 }), text(block.maximum.at[0] + 6, block.maximum.at[1] - 4, "mohr-maximum", block.maximum.text, "start")] : []),
      ...block.marks.flatMap((one) => [svg("circle", { class: "mohr-mark", "data-chosen": String(one.chosen), cx: one.at[0], cy: one.at[1], r: one.chosen ? 5 : 3.5 }), svg("text", { class: "mohr-name", "data-chosen": String(one.chosen), x: one.at[0], y: one.below + 11, "text-anchor": "middle", text: one.text })]));
  }

  // ---------------------------------------------------------------- the numbers behind the page's formula
  const opener = () => body.querySelector('[data-opens="values"]');
  function openCard(again = false) {
    const found = page.card, formula = opener();
    card?.remove();
    card = null;
    if (!found || !formula) return;
    card = el("section", { class: "guide-card results-card", role: "region", "aria-label": found.title },
      el("header", {}, el("strong", { text: found.title }), found.help ? el("button", { type: "button", class: "results-help", title: found.help, "aria-label": found.help, "aria-expanded": String(unfolded.has("card")), data: { key: "results-card-help" },
        on: { click: () => { if (!unfolded.delete("card")) unfolded.add("card"); openCard(true); card?.querySelector('[data-key="results-card-help"]')?.focus({ preventScroll: true }); } } }, "?") : null, el("small", { text: found.context }), iconButton({ name: "results-card-close", label: page.words.close_card, picture: "close", look: "guide-close", onPress: () => shutCard(true) })),
      found.help && unfolded.has("card") ? el("p", { class: "results-card-help", text: found.help }) : null,
      el("div", { class: "results-card-rows", tabindex: "0", data: { sideways: "" } }, ...found.lines.map((one) => el("div", { class: "results-card-row", data: { ends: String(one.ends) } }, ...one.parts.map(cardPart)))));
    frame.area.append(card);
    formula.setAttribute("aria-expanded", "true");
    placeCard();
    if (!again) { sound("reveal"); frame.enter(card, 12); }
  }
  function cardPart(part) {
    if (part.kind === "operand") {
      return el("div", { class: "results-operand", data: { lit: String(part.lit), titled: String(part.symbol !== "") } }, part.symbol ? line(part.symbol) : null,
        el("div", { class: "results-operand-books" }, ...part.books.map((one) => el("div", {}, book(one, part.tight ? "dense" : ""), part.unit ? el("small", { text: part.unit }) : null))));
    }
    if (part.kind === "formula") return line(part.text, { class: `results-card-${part.role}` });
    if (part.kind === "whole") return el("button", { type: "button", class: "results-whole", data: { key: "results-whole" }, on: { click: () => wish({ whole: !page.whole }) } }, `${part.text}  ›`);
    return el(part.kind === "value" ? "code" : "p", { class: `results-card-${part.role}`, text: part.text });
  }
  function placeCard() {
    const legend = frame.area.clientWidth < 720 ? null : scene.legendLeft();     // a narrow scene has no room beside it
    card.style.right = `${Math.max(12, legend === null ? 12 : frame.area.clientWidth - legend + 12)}px`;
    card.style.maxWidth = `${frame.area.clientWidth - parseFloat(card.style.right) - 8}px`;
    if (opener()) frame.placeCard(card, opener());
  }
  function shutCard(back = false) {
    if (!card) return;
    const box = card;
    card = null;
    opener()?.setAttribute("aria-expanded", "false");
    if (back) opener()?.focus({ preventScroll: true });
    frame.exit(box);
  }

  return {
    show(next, arrays) {
      if (frame.leaving()) return;
      if ("probe" in next) { scene.say(wanted === null ? null : next.probe); return; }
      const active = frame.focused(), opened = card !== null;
      page = next;
      drawFrame();
      drawBody();
      scene.update(page, arrays);
      if (opened) { if (page.card && opener()) openCard(true); else shutCard(); }
      frame.focus(active);
      frame.arrive();
    },
    start: () => wish({ open: true, ...(node === null ? {} : { node }) }),
    leave: frame.leave,
    close: frame.close,
  };
}
return { mountResults };
};

modulesOfThePage["results_scene.js"] = () => {
// The element of the Result guide, alone: its axis or its faces in the bands of the field, its nodes and Gauss points, the forces of its
// nodes, the legend of the whole model, the stress cube and, in the thick view, the tube of its section or its thickness. Drawn as the window
// draws it (cae_lab/gui/result_guide_scene.py); every number, colour and position comes from Python.
const { el, icon, svg } = moduleOf("dom.js");
const { shadedFaces, turnedFaces } = moduleOf("guide_faces.js");
const { beside, createGuideView, diamond, freePlace, meets, nearestPoint, pill } = moduleOf("guide_view.js");
const { CUBE, cubePicture } = moduleOf("results_cube.js");
const { sweep, trianglesByElement } = moduleOf("scene_geometry.js");
const { legendArrays, Renderer } = moduleOf("scene_gl.js");
const { frameOf } = moduleOf("camera.js");
const { facetAt } = moduleOf("scene_pick.js");

const REACH = 20;                                        // pixels around a point that choose it
const RESERVE = 260;                                     // the stress cube at the left, the legend at the right
const AXIS = 6, THIN_AXIS = 2.6;                         // pixels: the axis alone, and inside its tube
const WORN = 0.82, GLASS = { opacity: 0.45, pale: 0.38 };          // a tube that wears a field, and one that does not
const DRAWN = ["surface", "envelope"];                   // of a shell or a solid: the bands on its faces, its thickness around them
const ARROW_SHARE = 0.35, LEAST_SIZE = 40;               // the longest force, of the element's size on the screen
const LEGEND = 190;                                      // pixels it takes at the right
const FLAT = { side: 24, bar: 59, high: 14, bottom: 96 };              // px: lying over the element, where the scene has no room at the right
const OPEN_CUBE = 244;                                   // pixels the open cube takes at the bottom, the triad behind it
const NARROW = 880;                                      // a scene narrower than this opens with the cube folded
const rgb = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255);
const at = (x, y, text, look, anchor = null) => svg("text", { x, y, class: look, "text-anchor": anchor, text });

let folded = null;                                       // the reader's choice for the cube, while the page is open

// words: {scene, isometric, fit, axes, fold}; onPoint(name); onProbe(value or null): the value of the tube under the pointer
function createResultsScene({ words, camera, onPoint, onProbe, reducedMotion }) {
  const canvas = el("canvas", { class: "guide-drawing", "aria-hidden": "true" }), front = svg("svg", { class: "guide-drawing", "aria-hidden": "true" });
  const cubeBox = el("div", { class: "results-cube", data: { overScene: "" }, hidden: true }), probe = el("div", { class: "results-probe", hidden: true });
  let page = null, brought = {}, lost = false, tube = null, runs = null, body = {}, renderer = null, legend = null, pointer = null;

  const points = () => page.scene.points;
  const view = createGuideView({
    words, label: words.scene, camera, reducedMotion, draw, reserve: RESERVE, margins: (triad) => [FLAT.bottom, triad ? OPEN_CUBE : 64],
    aside: (width) => (page?.scene.legend || page?.scene.key ? [[width - LEGEND - 26, 0, width, page.scene.legend ? 90 + 24 * page.scene.legend.colours.length : 100]] : []),
    places: () => page?.scene.points.filter((one) => one.kind === "node").map((one) => one.position), length: () => page.length,
    tap(place) { const found = nearest(place); if (found !== null) onPoint(points()[found].name); },
    hover(place) { view.box.classList.toggle("over", nearest(place) !== null); ask(place); },
    step(by) { if (page) onPoint(points()[(points().findIndex((one) => one.name === page.point) + by + points().length) % points().length].name); },
    leave() { view.box.classList.remove("over"); ask(null); },
  });
  view.box.insertBefore(canvas, view.drawing.nextSibling);
  canvas.after(front, cubeBox, probe);
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });       // else it never comes back
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    renderer.start();
    keep();
    view.paint();
  });

  const nearest = (place) => (page && view.view ? nearestPoint(view.onScreen(points().map((one) => one.position)), place, REACH) : null);
  const path = (from, to) => `M${from[0]} ${from[1]}L${to[0]} ${to[1]}`;

  // ---------------------------------------------------------------- a picture
  function draw({ width, height, axes }) {
    const { scene } = page, thick = Boolean(scene.tube) && !view.opening();
    front.setAttribute("viewBox", `0 0 ${width} ${height}`);
    view.drawing.replaceChildren(...(scene.axis ? axis(scene.axis, thick ? THIN_AXIS : AXIS) : []), ...(scene.axis ? forces() : []));
    if (scene.axis) drawTube(thick); else drawBody(!view.opening());
    const seen = view.onScreen(points().map((one) => one.position), points().map((one) => one.bench)), nodes = seen.filter((_, i) => points()[i].kind === "node");
    const middle = [0, 1].map((k) => nodes.reduce((sum, node) => sum + node[k], 0) / nodes.length), here = points().findIndex((one) => one.name === page.point);
    const marks = seen.map((place, i) => ({ place, one: points()[i], chosen: i === here })).sort((a, b) => (a.one.kind === "node") - (b.one.kind === "node"));
    const still = !view.opening(), taken = [];
    front.replaceChildren(...(scene.body ? [...skeleton(), ...forces()] : []), ...marks.map(mark),
      ...marks.filter(({ one, chosen }) => chosen || one.kind === "node").sort((a, b) => (b.one.kind === "node") - (a.one.kind === "node")).map(({ one, place }) => pill(one.name, place, middle, one.kind === "node" ? 28 : 36, one.kind, taken)),
      ...(still ? [...legendPicture(width, height), ...(thick ? flags(width) : [])] : []));
    if (still && !cubeBox.hidden) {
      const box = [16 + CUBE.width / 2, height - cubeBox.offsetHeight - 16];
      front.append(svg("path", { class: "results-link", d: path(seen[here], box) }));
      drawCube(axes);
    }
    cubeBox.style.visibility = still ? "" : "hidden";
  }

  function axis({ positions, bench, colours }, size) {
    const line = view.onScreen(positions, bench);
    if (!colours) return [svg("path", { class: "results-axis", d: `M${line.map((p) => p.slice(0, 2)).join("L")}`, "stroke-width": size })];
    return colours.map((colour, i) => svg("path", { d: path(line[i], line[i + 1]), stroke: colour, "stroke-width": size, "stroke-linecap": "round" }));
  }

  const mark = ({ one, place: [x, y], chosen }) => (one.kind === "node"
    ? svg("g", {}, chosen ? svg("circle", { class: "results-halo", cx: x, cy: y, r: 11 }) : null, svg("circle", { class: chosen ? "results-node" : "guide-node", cx: x, cy: y, r: chosen ? 5 : 4 }))
    : svg("g", {}, chosen ? svg("circle", { class: "guide-halo", cx: x, cy: y, r: 12 }) : null, svg("path", { class: chosen ? "guide-gauss chosen" : "guide-gauss", d: diamond([x, y], chosen ? 8 : 6) })));

  // The force of each node as an arrow, the longest a share of the element on the screen.
  function forces() {
    const { arrows } = page.scene, sizes = arrows.map((one) => Math.hypot(...one.force)), largest = Math.max(0, ...sizes);
    if (!(largest > 0) || view.opening()) return [];
    const nodes = view.onScreen(points().filter((one) => one.kind === "node").map((one) => one.position));
    const size = Math.max(LEAST_SIZE, ...[0, 1].map((k) => Math.max(...nodes.map((p) => p[k])) - Math.min(...nodes.map((p) => p[k]))));
    return arrows.flatMap(({ from, force }, i) => {
      const [start, ahead] = view.onScreen([from, from.map((v, k) => v + force[k] / largest * page.length)]), dx = ahead[0] - start[0], dy = ahead[1] - start[1], long = Math.hypot(dx, dy);
      if (long < 1e-6) return [];
      const u = dx / long, v = dy / long, reach = ARROW_SHARE * size * sizes[i] / largest, end = [start[0] + u * reach, start[1] + v * reach];
      return [svg("path", { class: "results-force", d: path(start, end) }),
              svg("path", { class: "results-force-head", d: `M${end[0] + 12 * u} ${end[1] + 12 * v}L${end[0] - 6 * v} ${end[1] + 6 * u}L${end[0] + 6 * v} ${end[1] - 6 * u}Z` })];
    });
  }

  // ---------------------------------------------------------------- the faces of a shell or a solid
  function keepBody(arrays) {
    for (const name of Object.keys(body)) renderer.drop(name);
    body = {};
    legend = null;
    if (page.scene.body.legend) legend = legendArrays(page.scene.body.legend, rgb);
    for (const name of DRAWN) {
      if (!arrays[`${name}.position`]) continue;
      const read = (part) => arrays[`${name}.${part}`], position = read("position");
      body[name] = { position, bench: read("bench"), translation: new Float32Array(position.length), normal: read("normal"), value: read("value"), index: read("index") };
      const colours = new Float32Array(position.length);
      if (name === "envelope") for (let i = 0; i < colours.length; i += 3) colours.set(rgb(page.scene.body.envelope.colour), i);
      renderer ??= new Renderer(canvas, { clear: true });
      renderer.keepSurface(name, body[name], colours);
    }
  }

  function drawBody(on) {
    const made = page.scene.body, any = on && Object.keys(body).length > 0;
    canvas.hidden = !any;
    if (!any) return;
    const { width, height } = view.view, ratio = Math.min(3, Math.max(1, devicePixelRatio));
    renderer.resize(Math.round(width * ratio), Math.round(height * ratio));
    renderer.begin(frameOf(view.view), [width, height], 40 * page.length, null);
    if (body.surface) renderer.drawSurface("surface", { factor: 0, legend, flat: true, through: true, opacity: made.opacity });
    if (body.envelope) renderer.drawSurface("envelope", { factor: 0, flat: true, opacity: made.envelope.opacity, ...(made.envelope.worn ? { legend } : { pale: GLASS.pale }) });
  }

  // What is drawn over the bands: the edges, the far ones dashed; a plain element whole; and on the way in and out, where
  // the bands are not drawn yet, the faces in the colour of their middle.
  function skeleton() {
    const { faces, edges, flat, worn, opacity, envelope } = page.scene.body, nodes = points().filter((one) => one.kind === "node"), eye = view.view.axes[2];
    const seen = view.onScreen(nodes.map((one) => one.position), nodes.map((one) => one.bench)), places = nodes.map((one) => one.position);
    const edge = ([a, b], look) => svg("path", { class: look, d: path(seen[a], seen[b]) });
    if (!worn && flat === null) return [...shadedFaces(faces, places, seen, eye), ...edges.map((one) => edge(one, "guide-edge")), ...outlines(envelope)];
    const turned = turnedFaces(faces, places, seen, eye), near = turned.filter((one) => one.near).map((one) => new Set(one.corners));
    const under = flat !== null ? turned.map((one) => svg("path", { d: one.outline, fill: flat, "fill-opacity": opacity })) : view.opening() ? pieces(opacity) : [];
    return [...under, ...outlines(envelope), ...edges.map((one) => edge(one, near.some((face) => one.every((node) => face.has(node))) ? "results-edge" : "results-edge far"))];
  }
  function pieces(opacity) {
    const { position, bench, value, index } = body.surface, { edges, colours } = page.scene.body.legend, at = (array, i) => [...array.subarray(3 * i, 3 * i + 3)];
    const count = value.length, seen = view.onScreen(Array.from({ length: count }, (_, i) => at(position, i)), Array.from({ length: count }, (_, i) => at(bench, i))), found = [];
    for (let i = 0; i < index.length; i += 3) {
      const corners = [...index.subarray(i, i + 3)], mean = corners.reduce((sum, one) => sum + value[one], 0) / 3, low = edges[0], high = edges.at(-1);
      const band = high > low ? Math.min(colours.length - 1, Math.max(0, Math.floor((mean - low) / (high - low) * colours.length))) : 0;
      found.push({ depth: corners.reduce((sum, one) => sum + seen[one][2], 0), piece: svg("path", { d: `M${corners.map((one) => seen[one].slice(0, 2)).join("L")}Z`, fill: colours[band], "fill-opacity": opacity }) });
    }
    return found.sort((a, b) => a.depth - b.depth).map((one) => one.piece);
  }
  const outlines = (envelope) => (!envelope || view.opening() ? [] : envelope.outlines.map((line) => { const [a, b] = view.onScreen(line); return svg("path", { class: "results-outline", d: path(a, b) }); }));

  const keep = () => (page.scene.body ? keepBody(brought) : keepTube(brought));

  // ---------------------------------------------------------------- Thick Beams
  function keepTube(arrays) {
    const made = page.scene.tube;
    tube = runs = legend = null;
    if (!made) return;
    if (made.worn) {
      tube = Object.fromEntries(["position", "translation", "normal", "value", "index", "element"].map((name) => [name, arrays[`tube.${name}`]]));
      runs = trianglesByElement(tube);
    } else {
      const { positions } = page.scene.axis;
      tube = sweep({ position: Float32Array.from(positions.flat()), translation: new Float32Array(3 * positions.length), value: made.values ? Float32Array.from(made.values) : null,
                     start: Int32Array.of(0, positions.length) }, [{ id: page.element, size: made.radius }]);
    }
    if (made.legend) legend = legendArrays(made.legend, rgb);
    renderer ??= new Renderer(canvas, { clear: true });
    const paint = rgb(made.colour), colours = new Float32Array(tube.position.length);
    for (let i = 0; i < colours.length; i += 3) colours.set(paint, i);
    renderer.keepSurface("tube", tube, colours);
  }

  function drawTube(on) {
    canvas.hidden = !on;
    if (!on) return;
    const { width, height } = view.view, ratio = Math.min(3, Math.max(1, devicePixelRatio));
    renderer.resize(Math.round(width * ratio), Math.round(height * ratio));
    renderer.begin(frameOf(view.view), [width, height], 40 * page.length, null);
    renderer.drawSurface("tube", { factor: page.scene.tube.worn && page.scene.tube.moved ? 1 : 0, legend, flat: !legend, ...(legend ? { opacity: WORN } : GLASS) });
  }

  // The largest and the smallest of the element on its tube.
  function flags(width) {
    const seen = view.onScreen(page.scene.flags.map((one) => one.position));
    return page.scene.flags.map(({ text, colour, ink }, i) => {
      const [x, y] = seen[i], long = 14 + 6.7 * text.length, above = y > 90, left = Math.min(Math.max(x, 4), width - long - 4), top = above ? y - 50 : y + 28;
      return svg("g", { class: "results-flag" }, svg("path", { d: path([x, y], [left, above ? top + 22 : top]) }), svg("circle", { cx: x, cy: y, r: 3 }),
        svg("rect", { x: left, y: top, width: long, height: 22, fill: colour }), svg("text", { x: left + long / 2, y: top + 15.5, fill: ink, text }));
    });
  }

  // The value of the tube under the pointer: read here from its triangle, written by Python.
  function ask(place) {
    const hit = place && runs && !canvas.hidden ? facetAt(place, tube, runs, [page.element], (i) => corner(i)) : null;
    pointer = hit ? place : null;
    if (!hit) probe.hidden = true;
    onProbe(hit?.value ?? null);
  }
  function corner(i) {
    const by = page.scene.tube.moved ? 1 : 0;
    return view.onScreen([[0, 1, 2].map((k) => tube.position[3 * i + k] + by * tube.translation[3 * i + k])])[0];
  }

  // ---------------------------------------------------------------- the legend, of the whole model
  const lines = (text, long) => {                        // two lines at the most, broken at a space
    if (text.length <= long) return [text];
    const cut = text.lastIndexOf(" ", long);
    return cut < 0 ? [text] : [text.slice(0, cut), text.slice(cut + 1)];
  };
  // The same lying down, the smallest at the left: every band, and of its limits as many as have room, the two ends always
  function flatLegend(width) {
    const { legend: shown, key } = page.scene, { side, bar, high } = FLAT, long = width - 2 * side, chars = Math.floor(long / 6.2);
    if (!shown) {
      if (!key) return [];
      return [at(side, 13, key.title, "results-legend-title"), ...lines(key.text, chars).map((text, i) => at(side, 30 + 15 * i, text, "results-legend-unit")),
              svg("path", { class: "results-force", d: `M${side} 62H${side + 70}` }), svg("path", { class: "results-force-head", d: `M${side + 82} 62L${side + 70} 56V68Z` })];
    }
    const count = shown.colours.length, step = long / count, across = (share) => side + share * long, lower = across(shown.low), upper = across(shown.high);
    const every = Math.ceil((1.5 * 7 * Math.max(...shown.labels.map((text) => text.length)) + 8) / step), end = 3.5 * page.tag.length;
    return [
      at(side, 13, shown.title, "results-legend-title"), at(side, 30, shown.unit, "results-legend-unit"),
      ...shown.colours.map((colour, i) => svg("rect", { class: "results-band", x: side + i * step, y: bar, width: step, height: high, fill: colour })),
      ...shown.labels.flatMap((text, i) => (i === count || (i % every === 0 && count - i >= every) ? [at(side + i * step, bar + high + 15, text, "results-legend-value", i === 0 ? "start" : i === count ? "end" : "middle")] : [])),
      svg("path", { class: "results-range", d: `M${lower} ${bar - 2}V${bar - 8}H${upper}V${bar - 2}` }), at(Math.min(Math.max((lower + upper) / 2, side + end), side + long - end), bar - 12, page.tag, "results-range-name", "middle"),
      shown.mark === null ? "" : svg("path", { class: "results-tick", d: `M${across(shown.mark)} ${bar - 3}v${high + 6}` }),
    ];
  }

  function legendPicture(width, height) {
    if (beside()) return flatLegend(width);
    const { legend: shown, key } = page.scene, left = width - LEGEND + 34, top = 16;
    if (!shown) {
      if (!key) return [];
      const y = top + 66;
      return [at(left - 30, top + 15, key.title, "results-legend-title"), ...lines(key.text, 30).map((text, i) => at(left - 30, top + 34 + 15 * i, text, "results-legend-unit")),
              svg("path", { class: "results-force", d: `M${left - 30} ${y}H${left + 40}` }), svg("path", { class: "results-force-head", d: `M${left + 52} ${y}L${left + 40} ${y - 6}V${y + 6}Z` })];
    }
    const count = shown.colours.length, first = top + 74, high = Math.max(12, Math.min(24, (height - first - 210) / count));
    const level = (share) => first + (1 - share) * count * high, upper = level(shown.high), lower = level(shown.low);
    return [
      ...lines(shown.title, 24).map((text, i) => at(left - 30, top + 13 + 15 * i, text, "results-legend-title")), ...lines(shown.unit, 28).map((text, i) => at(left - 30, top + 48 + 15 * i, text, "results-legend-unit")),
      ...shown.colours.map((colour, i) => svg("rect", { class: "results-band", x: left, y: first + (count - 1 - i) * high, width: 22, height: high, fill: colour })),
      ...shown.labels.map((text, i) => at(left + 30, first + (count - i) * high + 4, text, "results-legend-value")),
      svg("path", { class: "results-range", d: `M${left - 2} ${upper}H${left - 8}V${lower}H${left - 2}` }), at(left - 14, (upper + lower) / 2 + 4, page.tag, "results-range-name", "end"),
      shown.mark === null ? "" : svg("path", { class: "results-tick", d: `M${left - 3} ${level(shown.mark)}h28` }),
    ];
  }

  // ---------------------------------------------------------------- the stress cube
  function keepCube() {
    const { cube } = page.scene;
    cubeBox.hidden = !cube;
    if (!cube) return;
    const shut = folded ?? view.box.clientWidth < NARROW;
    const press = el("button", { type: "button", title: words.fold, "aria-label": words.fold, "aria-expanded": String(!shut), data: { key: "results-cube" },
      on: { click: () => { folded = !shut; keepCube(); view.paint(); press.isConnected || cubeBox.querySelector("button").focus(); } } }, icon("next"));
    cubeBox.replaceChildren(el("header", {}, el("span", { text: cube.title, title: cube.title }), press),
      ...(shut ? [] : [svg("svg", { viewBox: `0 0 ${CUBE.width} ${CUBE.height}`, width: CUBE.width, height: CUBE.height, "aria-hidden": "true" }), cube.note ? el("p", { text: cube.note }) : null].filter(Boolean)));
    cubeBox.classList.toggle("folded", shut);
  }

  const labelBox = ([a, b], wide) => [a, b - 10, a + wide, b + 3];
  // A line from `from` to `to`, `reach` pixels wide on each side, passes over the box
  function crosses(from, to, [left, top, right, bottom], reach) {
    let low = 0, high = 1;
    for (const [at, end, least, most] of [[from[0], to[0], left - reach, right + reach], [from[1], to[1], top - reach, bottom + reach]]) {
      if (Math.abs(end - at) < 1e-9) { if (at < least || at > most) return false; continue; }
      const [near, far] = [(least - at) / (end - at), (most - at) / (end - at)].sort((a, b) => a - b);
      low = Math.max(low, near); high = Math.min(high, far);
    }
    return low <= high;
  }

  function drawCube(axes) {
    const picture = cubeBox.querySelector("header + svg");
    if (!picture) return;
    const { faces, arrows } = cubePicture(page.scene.cube, axes);
    picture.replaceChildren(...faces.map((face) => svg("path", { class: "results-cube-face", d: `M${face.points.join("L")}Z`, "fill-opacity": face.opacity })),
      ...arrows.flatMap(({ from, to, colour, width, lit }) => {
        const dx = to[0] - from[0], dy = to[1] - from[1], long = Math.hypot(dx, dy), stroke = svg("path", { d: path(from, to), stroke: colour, "stroke-width": width, "stroke-linecap": "round" });
        if (long < 1) return [stroke];
        const u = dx / long, v = dy / long, size = lit ? 8 : 6.5, base = [to[0] - u * size, to[1] - v * size], half = 0.45 * size;
        return [stroke, svg("path", { fill: colour, d: `M${to[0]} ${to[1]}L${base[0] - v * half} ${base[1] + u * half}L${base[0] + v * half} ${base[1] - u * half}Z` })];
      }));
    const taken = [], placed = [];                        // each label at the tip of its arrow, or the nearest place free of the others; the chosen one first
    for (const { from, to, colour, label, lit } of arrows.filter((one) => one.label).sort((a, b) => b.lit - a.lit)) {
      const text = svg("text", { fill: colour, text: label });
      picture.append(text);
      const dx = to[0] - from[0], dy = to[1] - from[1], long = Math.max(1e-9, Math.hypot(dx, dy)), wide = text.getComputedTextLength(), x = to[0] + dx / long * 6 - (dx < 0 ? wide : 0), y = to[1] + dy / long * 6 + (dy > 0 ? 12 : -2);
      const inside = ([a, b]) => [Math.min(Math.max(2, a), CUBE.width - wide - 2), Math.min(Math.max(CUBE.caption + 12, b), CUBE.height - 4)];
      const aside = [[x, y], ...[14, -14, 28, -28].map((by) => [x, y + by]), [to[0] + 8, to[1] + 4], [to[0] - 8 - wide, to[1] + 4], [x, y + 42], [x, y - 42]].map(inside);
      placed.push({ text, wide, lit, middle: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], at: freePlace(aside, (at) => labelBox(at, wide), taken) });
    }
    // The chosen value is read whole: where an arrow passes over it, it goes to the place nearest its own arrow that is clear
    // of the arrows, of the other labels and, if there is one, of the edges of the cube
    const edges = faces.flatMap(({ points }) => points.map((point, i) => [point, points[(i + 1) % points.length]])), foot = cubeBox.querySelector("p")?.offsetTop ?? CUBE.height;
    placed.forEach((one, i) => {
      const covered = (box) => arrows.some(({ from, to }) => crosses(from, to, box, 4));
      if (one.lit && covered(taken[i])) {
        const places = [];
        for (let b = CUBE.caption + 12; b <= foot - 4; b += 4) for (let a = 2; a <= CUBE.width - one.wide - 2; a += 4) {
          const box = labelBox([a, b], one.wide);
          if (!covered(box) && !taken.some((other, k) => k !== i && meets(box, other, 2))) places.push({ at: [a, b], box, far: Math.hypot(Math.max(box[0] - one.middle[0], 0, one.middle[0] - box[2]), Math.max(box[1] - one.middle[1], 0, one.middle[1] - box[3])), cut: edges.some(([from, to]) => crosses(from, to, box, 1)) });
        }
        const best = places.sort((a, b) => a.cut - b.cut || a.far - b.far)[0];
        if (best) { one.at = best.at; taken[i] = best.box; }
      }
      one.text.setAttribute("x", one.at[0]);
      one.text.setAttribute("y", one.at[1]);
    });
  }

  return {
    box: view.box,
    legendLeft: () => (!beside() && (page?.scene.legend || page?.scene.key) ? view.box.clientWidth - LEGEND - 26 : null),
    update(next, arrays) {
      const first = page === null;
      page = next;
      brought = arrays;
      if (!lost) keep();
      keepCube();
      if (first || !view.view) view.fit(); else view.settle();
    },
    say(text) {
      if (!pointer || !text) { probe.hidden = true; return; }
      probe.textContent = text;
      probe.hidden = false;
      const [x, y] = pointer, left = x + 16 + probe.offsetWidth > view.box.clientWidth - 4 ? x - 12 - probe.offsetWidth : x + 16;
      Object.assign(probe.style, { left: `${left}px`, top: `${y + 12 + probe.offsetHeight > view.box.clientHeight - 4 ? y - 8 - probe.offsetHeight : y + 12}px` });
    },
    setOpening: view.setOpening,
    dispose() { view.dispose(); renderer?.dispose(); },
  };
}
return { createResultsScene };
};

modulesOfThePage["scene.js"] = () => {
/*
 * CAE Fundamentals, the web version: the scene of the bench. createScene(container, options) draws the view of
 * web/README.md in WebGL2 (the mesh and its field: scene_gl.js), on a 2D canvas over it (the marks: scene_marks.js) and
 * in HTML (the labels: scene_labels.js), and says what the reader points at. It decides no value and no colour band.
 *
 * A picture is drawn only when something changed: invalidate() asks for one at the next frame. Only a camera's flight
 * and the animation of the deformed shape ask for the next one themselves.
 */
const { VIEWS, axesBetween, fit, forceTip, frameOf, orbit, project, unproject, viewAxes, zoomAbout } = moduleOf("camera.js");
const { axisUnder, createHand, drawHandles, handles } = moduleOf("scene_drag.js");
const { elementEdges, faceEdges, faceUnder, facesOnScreen, flatFaces, hiddenNodes, middleOf, polylines, spacing } = moduleOf("scene_faces.js");
const { meshLines, sweep, trianglesByElement } = moduleOf("scene_geometry.js");
const { NoWebGL2, Renderer, legendArrays } = moduleOf("scene_gl.js");
const { listen } = moduleOf("scene_input.js");
const { Balloon, COMPACT_TEXTS, LabelLayer, leaderEnd, overlaps } = moduleOf("scene_labels.js");
const { drawForce, drawLeader, drawMoment, drawNode, drawRuler, drawSupport, drawTheory, drawTheoryAxis, drawTriad, momentArc, rulerWidth } = moduleOf("scene_marks.js");
const { facetAt, nearestAxis, nearestNode } = moduleOf("scene_pick.js");
const { createTriad } = moduleOf("triad.js");


const FLIGHT = 380;                               // ms: the camera's way to a standard view
const PERIOD = 2600;                              // ms: the deformed shape, from 0 to its factor and back
const REACH = { mouse: { node: 14, element: 5 }, pen: { node: 16, element: 10 }, touch: { node: 22, element: 22 } };
const RATIO = [1, 3];                             // device pixels a CSS pixel, at least and at most
const AXIS = 6, THIN_AXIS = 2.6;                  // pixels: an element's axis alone, and inside its tube
const GLASS = { opacity: 0.45, pale: 0.38 };       // a beam's section around its axis, as in the window
const OUTLINE = 0.27;                             // the opacity of its outline: each end's section, and the sides (scene_gl.js)
const SHELL_GLASS = { opacity: 0.45, pale: 0.38 };       // a shell's thickness around its result, as in the window
const NEAR = { mouse: 14, pen: 16, touch: 22 };   // pixels: the farthest a node of a surface is picked from; less in a fine mesh
const FADED = 0.35;                               // supports and loads while the theory is on show
const DIMMED = 0.3;                               // and before a result, those of a folded list, or all in the colours of the mesh quality
const CARD_LANE = 272;                            // pixels the fit leaves free at the right, for the card of an object
const TINT = { on: 240, off: 160 };               // ms: the colours of the mesh quality come in and go
const TOKENS = ["surface", "raised", "deep", "text", "secondary", "accent", "amber", "moment", "on-accent", "scene-grid", "scene-edge",
                "scene-node", "steel", "steel-selected", "aluminum-selected", "axis-x", "axis-y", "axis-z", "view-undeformed", "theory-ink"].map((name) => `--${name}`);

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const triple = (array, i) => [array[3 * i], array[3 * i + 1], array[3 * i + 2]];
const label2 = (letter, id) => letter + String(id).padStart(2, "0");      // N04, E12: as the window and the bridge name them

/** "#RRGGBB" as three numbers from 0 to 1. */
function rgb(colour) {
  const match = /^#([0-9a-f]{6})$/i.exec(colour);
  if (!match) throw new Error(`The scene needs a colour #RRGGBB, not "${colour}"`);
  return [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16) / 255);
}

/** The one of two inks that reads better on a colour (WCAG's contrast). */
function inkOn(colour, inks) {
  const light = (c) => rgb(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return inks.reduce((best, ink) => (contrast(light(ink), light(colour)) > contrast(light(best), light(colour)) ? ink : best));
}

/**
 * options: onPick, onRead, onDrag (the request "drag" of a node or an element in the hand; false when it cannot go), reducedMotion (as in the brief of the page), and `texts`: {scene, scene_help} or a function
 * that returns them, read again at each update(): the accessible name of the scene, how the keyboard moves it, and the
 * words of the axes at its corner (triad.js).
 */
function createScene(container, { onPick = () => {}, onRead = () => {}, onDrag = () => false, reducedMotion = false, texts = {} } = {}) {
  // ---------------------------------------------------------------- the page's part
  const stage = document.createElement("div");
  stage.className = "scene-stage";
  stage.tabIndex = 0;
  stage.setAttribute("role", "application");
  const canvas = document.createElement("canvas"), marks = document.createElement("canvas");
  for (const layer of [canvas, marks]) { layer.setAttribute("aria-hidden", "true"); stage.append(layer); }
  const renderer = new Renderer(canvas);          // throws NoWebGL2: nothing is on the page yet
  const pen = marks.getContext("2d");
  const help = document.createElement("p");
  help.className = "scene-help";
  help.id = `scene-help-${Math.random().toString(36).slice(2, 9)}`;
  stage.setAttribute("aria-describedby", help.id);
  stage.append(help);
  const labels = new LabelLayer(stage), balloon = new Balloon(stage);
  container.append(stage);

  const style = getComputedStyle(stage), colours = {};
  for (const token of TOKENS) {
    colours[token] = style.getPropertyValue(token).trim();
    if (!colours[token]) { stage.remove(); renderer.dispose(); throw new Error(`theme.css has no ${token}`); }
  }
  const face = style.fontFamily;

  // ---------------------------------------------------------------- what is on show
  let view = null, bench = null, field = null;    // the view of the bridge, its bench and its field
  let arrays = {};                                // the last ones that came
  let lines = null, tube = null, runs = null;     // the axes, the tube around them, its triangles by element
  let legend = null, moves = new Map();           // the legend for the shaders; node -> its translation
  let theory = [];                                // the theory's lines, as positions
  let surface = null, glass = null, apart = 0;    // the field on the faces, a shell's thickness around them; between two nodes
  let reading = null, readingAt = null;           // the balloon, and the position it speaks of
  let compact = false, animated = false, animationStart = null, share = 1;     // share: of the deformed shape drawn
  let marked = { nodes: new Set(), elements: new Set() };                      // highlight()
  let hovered = null, stepped = null;             // {node} or {element} under the pointer, or reached by the keyboard
  let finger = false;                             // the last point was a finger's
  let shown = null;                               // what the last picture placed: for picking and for the tests
  let key = "";                                   // the bench and the phase the camera was fitted to
  let camera = { axes: viewAxes(...VIEWS.Isometric), center: [0, 0, 0], zoom: 1, pan: [0, 0], width: 1, height: 1, length: 1 };
  let touched = false;                            // the reader moved the camera: a new size does not fit it again
  let flight = null, pivot = null, frame = 0, disposed = false, lost = false;
  let hover = null, hoverFrame = 0, said = "";    // the pointer's place, read once a frame; the last question of onRead
  let triad = null, triadWords = "";              // the axes at the corner; a phone has them drawn small, with no words
  let draggable = false, overAxis = null;         // whether the hand may take a piece now; the arrow under the pointer
  let picking = null, folded = new Set();         // what a click picks with no card open ("nodes", "elements", null: both); the lists folded
  const tint = { colours: new Map(), texts: new Map(), share: 0, goal: 0, from: 0, start: null };     // the mesh quality: element -> its colour, how far in
  let asked = null;                               // what the balloon speaks of, asked again when a shell is turned over

  const visible = () => camera.width > 1 && camera.height > 1 && document.visibilityState !== "hidden";
  const invalidate = () => { if (!frame && !disposed && !lost) frame = requestAnimationFrame(draw); };
  const factor = () => (field ? field.factor * share : 0);
  const moved = (node) => {
    const by = field && moves.get(node.id);
    return by ? node.position.map((v, k) => v + factor() * by[k]) : node.position;
  };
  const hasFaces = () => bench.mesh.faces.length > 0;     // a shell or a solid; a beam has none
  const isChosen = (kind, id) => Boolean(bench?.card?.picks === kind && bench.card.picked.includes(id));
  const quality = () => (field ? null : bench?.quality?.shown ?? null);
  const onlyPicks = () => bench?.card?.picks ?? picking;
  const between = (a, b, share) => a.map((v, i) => v + share * (b[i] - v));
  /** The colour of an element before a result: its material's, or that of its quality. */
  const worn = (element, own = element.colour) => (tint.share && tint.colours.has(element.id) ? between(rgb(own), rgb(tint.colours.get(element.id)), tint.share) : rgb(own));
  const isMarked = (kind, id) => marked[kind].has(id) || [hovered, stepped].some((one) => one?.[kind.slice(0, -1)] === id);

  // ---------------------------------------------------------------- the shapes, when the view changes
  function shapes() {
    for (const name of ["reference", "tube", "rims", "faces", "glass", "axes", "edges", "halo", "picked"]) renderer.drop(name);
    if (!bench) return;
    const { mesh } = bench, L = mesh.length, grid = [];
    for (let i = -3; i <= 7; i++) {
      for (const [from, to] of [[[i, -3, -0.08], [i, 7, -0.08]], [[-3, i, -0.08], [7, i, -0.08]]]) {
        grid.push({ from: from.map((v) => v * L), to: to.map((v) => v * L), colour: rgb(colours["--scene-grid"]) });
      }
    }
    renderer.keepStrokes("grid", grid);
    if (field?.outline && field.factor > 0) {
      const at = new Map(mesh.nodes.map((node) => [node.id, node.position]));
      renderer.keepStrokes("reference", elementEdges(mesh).map(([a, b]) => ({ from: at.get(a), to: at.get(b), colour: rgb(colours["--view-undeformed"]) })));
    }
    if (surface) {
      renderer.keepSurface("faces", surface);
      const start = arrays["edge.start"], edges = { position: arrays["edge.position"], translation: arrays["edge.translation"], start };
      renderer.keepStrokes("edges", polylines(edges, rgb(colours["--surface"])));
    }
    if (glass) {
      const own = new Map(mesh.elements.map((element) => [element.id, worn(element)])), data = new Float32Array(glass.position.length);
      glass.element.forEach((id, i) => data.set(own.get(id), 3 * i));
      renderer.keepSurface("glass", glass, data);
    }
    if (tube) {
      const own = new Map(mesh.elements.map((element) => [element.id, worn(element)])), data = new Float32Array(tube.position.length);
      if (!tube.value) tube.element.forEach((id, i) => data.set(own.get(id), 3 * i));
      renderer.keepSurface("tube", tube, data);
      if (tube.rims) renderer.keepStrokes("rims", tube.rims);
    }
    strokes();
  }

  /** The axes: in the bands of the field, or in the colour of each element (the accent when it is chosen). */
  function strokes() {
    if (hasFaces()) { if (!field) faces(); return; }
    const segments = [], accent = rgb(colours["--accent"]);
    bench.mesh.elements.forEach((element, i) => {
      const own = worn(element);
      const colour = !field && (isChosen("elements", element.id) || isMarked("elements", element.id)) ? accent : own;
      for (let s = lines.start[i]; s < lines.start[i + 1] - 1; s++) {
        segments.push({ from: triple(lines.position, s), to: triple(lines.position, s + 1), fromMove: triple(lines.translation, s),
                        toMove: triple(lines.translation, s + 1), values: lines.value ? [lines.value[s], lines.value[s + 1]] : null, colour });
      }
    });
    renderer.keepStrokes("axes", segments);
  }

  /** The faces before a result, lit as in the window, and their edges; what is chosen in its selected colour, its edges in
   *  the accent over everything. */
  function faces() {
    const { mesh } = bench, at = new Map(mesh.nodes.map((node) => [node.id, node.position]));
    const picked = mesh.elements.filter((element) => isChosen("elements", element.id) || isMarked("elements", element.id)), inside = new Set(picked);
    const selected = (colour) => (colour === colours["--steel"] ? colours["--steel-selected"] : colours["--aluminum-selected"]);
    const shape = flatFaces(mesh, (element) => worn(element, inside.has(element) ? selected(element.colour) : element.colour));
    const drawn = (pairs, colour) => pairs.map(([a, b]) => ({ from: at.get(a), to: at.get(b), colour })), around = elementEdges(mesh, picked);
    renderer.keepSurface("faces", shape, shape.colour);
    renderer.keepStrokes("edges", drawn(faceEdges(mesh), between(rgb(colours["--scene-edge"]), rgb(colours["--surface"]), tint.share)));
    renderer.keepStrokes("halo", drawn(tint.share ? around : [], rgb(colours["--deep"])));     // the accent over any colour of a band
    renderer.keepStrokes("picked", drawn(around, rgb(colours["--accent"])));
  }

  function readArrays() {
    lines = tube = runs = legend = surface = glass = null;
    moves = new Map();
    theory = [];
    if (!bench) return;
    const { mesh } = bench, got = (name) => arrays[name];
    if (field && got("node.translation")) {
      moves = new Map(mesh.nodes.map((node, i) => [node.id, triple(got("node.translation"), i)]));
      legend = legendArrays(field.legend, rgb);
    }
    if (hasFaces()) {
      apart = spacing(mesh);
      const read = (name) => ({ position: got(`${name}.position`), translation: got(`${name}.translation`), normal: got(`${name}.normal`),
                                value: got(`${name}.value`), index: got(`${name}.index`), element: got(`${name}.element`) });
      if (field && got("surface.position")) surface = read("surface");
      if (got("glass.position")) glass = read("glass");
    } else if (field && got("line.position")) {
      lines = { position: got("line.position"), translation: got("line.translation"), value: got("line.value"), start: got("line.start") };
    } else lines = meshLines(mesh);
    if (hasFaces()) { /* no axis and no tube */ } else if (field && got("tube.position")) {
      tube = { position: got("tube.position"), translation: got("tube.translation"), normal: got("tube.normal"), value: got("tube.value"),
               index: got("tube.index"), element: got("tube.element") };
      runs = trianglesByElement(tube);
    } else if (field ? field.thick : bench.thick) tube = sweep(lines, mesh.elements);
    const points = field && bench.validation?.on ? got("theory.position") : null, starts = got("theory.start");
    for (let i = 0; points && i < starts.length - 1; i++) {
      theory.push(Array.from({ length: starts[i + 1] - starts[i] }, (_, k) => triple(points, starts[i] + k)));
    }
  }

  // ---------------------------------------------------------------- the camera
  function framed() {
    const at = new Map(bench.mesh.nodes.map((node) => [node.id, node.position])), points = [...at.values()];
    for (const load of bench.marks.loads) {
      if (load.kind === "force" && Math.hypot(...load.vector)) points.push(forceTip(at.get(load.node), load.vector, bench.mesh.length));
    }
    return points;
  }

  /** The camera that shows the whole bench from these axes. */
  function fitted(axes) {
    const { width, height } = camera, length = bench.mesh.length;
    const margins = compact ? [Math.min(96, 0.3 * width), Math.min(140, 0.45 * height)]
      : [clamp(0.34 * width, 60, 380), clamp(0.3 * height, 60, 240)];
    const [center, zoom] = fit(framed(), axes, width, height, length, margins), lane = Math.min(CARD_LANE, 0.8 * margins[0]);
    return { ...camera, axes, center, zoom, pan: [compact ? 0 : margins[0] / 2 - lane, 0], length };
  }

  function fly(to) {
    pivot = null;
    const from = camera;
    flight = null;
    if (reducedMotion || !visible() || !key) camera = to;
    else flight = { from, to, start: null };
    invalidate();
  }

  function advance(now) {
    if (flight) {
      flight.start ??= now;
      const { from, to, start } = flight, t = clamp((now - start) / FLIGHT, 0, 1), s = 1 - (1 - t) ** 3;
      const mix = (a, b) => a + s * (b - a);
      camera = t >= 1 ? { ...to, width: camera.width, height: camera.height } : {
        ...camera, axes: axesBetween(from.axes, to.axes, s), center: from.center.map((v, i) => mix(v, to.center[i])),
        pan: from.pan.map((v, i) => mix(v, to.pan[i])), zoom: from.zoom * (to.zoom / from.zoom) ** s };
      if (t >= 1) flight = null;
    }
    if (tint.share !== tint.goal) {
      tint.start ??= now;
      const passed = clamp((now - tint.start) / TINT[tint.goal ? "on" : "off"], 0, 1);
      tint.share = tint.from + (tint.goal - tint.from) * passed;
      if (bench) shapes();
    }
    if (animated) {
      animationStart ??= now;
      share = (1 - Math.cos((2 * Math.PI * (now - animationStart)) / PERIOD)) / 2;
    }
  }

  /** The colours of the mesh quality: at once with another bench, else little by little. */
  function takeTint(atOnce) {
    const shows = quality(), goal = shows ? 1 : 0;
    if (shows) {
      tint.colours = new Map(shows.elements.map((one) => [one.element, one.colour]));
      tint.texts = new Map(shows.elements.map((one) => [one.element, one.text]));
    }
    if (atOnce || field || reducedMotion) tint.share = goal;
    else if (goal !== tint.goal) Object.assign(tint, { from: tint.share, start: null });
    tint.goal = goal;
  }

  function setCamera(name) {
    if (!bench) return;
    if (name !== "Fit" && !VIEWS[name]) throw new Error(`No such view: ${name}`);
    touched = false;
    fly(fitted(name === "Fit" ? camera.axes : viewAxes(...VIEWS[name])));
  }

  // ---------------------------------------------------------------- a picture
  function draw(now) {
    frame = 0;
    if (disposed || lost || !visible()) return;
    advance(now);
    const { width, height } = camera, at = frameOf(camera), ratio = marks.width / width;
    const place = (points) => project(points, at);
    // The depth of WebGL is from -1 to 1: far enough for the grid and for a shape magnified past the bench
    const reach = 14 * camera.length + 2 * Math.hypot(...camera.center) + (bench ? Math.min(bench.mesh.nodes.length, 60) * camera.length : 0);
    renderer.begin(at, [width, height], reach, rgb(colours["--surface"]));
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    shown = { nodes: [], axes: [], labels: [], heads: [] };
    if (!bench) { labels.place([], { bounds: [0, 0, 0, 0], taken: [], lines: [], texts: 0 }); return; }

    const inBands = Boolean(field && tube), options = { factor: factor(), legend: field ? legend : null };
    renderer.drawStrokes("grid", { width: 1 });
    renderer.drawStrokes("reference", { width: 1.2, dash: [5, 4] });
    if (hasFaces()) {
      renderer.drawSurface("faces", { ...options, flat: true, behind: true, unlit: field ? 0 : tint.share });
      renderer.drawStrokes("edges", { factor: factor(), width: 1, depth: true, lift: 2 });
      renderer.drawSurface("glass", { factor: factor(), flat: true, ...SHELL_GLASS });
      if (!field) for (const [name, wide] of [["halo", 5], ["picked", 2]]) renderer.drawStrokes(name, { width: wide });
    } else if (inBands) renderer.drawSurface("tube", options);
    else {
      renderer.drawStrokes("axes", { ...options, width: tube ? THIN_AXIS : AXIS, depth: Boolean(field) });       // under its glass
      renderer.drawSurface("tube", { ...options, ...GLASS });
      renderer.drawStrokes("rims", { factor: factor(), width: 1, opacity: OUTLINE });
    }
    drawMarks(place, at);
    hand.draw(pen, colours);
    if (reading && readingAt) {
      balloon.place(place([readingAt])[0], [width, height], finger, [...shown.labels.map((one) => one.box), ...shown.taken]);
    }
    if (reading && asked && field?.through && !flight) askAgain();
    if (flight || animated || tint.share !== tint.goal) invalidate();
  }

  /** The axes of the elements on the screen, with half the width of what is drawn around them. */
  function axesOnScreen(place, scale) {
    if (hasFaces()) return [];
    return bench.mesh.elements.map((element, i) => {
      const points = [];
      for (let s = lines.start[i]; s < lines.start[i + 1]; s++) {
        const by = triple(lines.translation, s);
        points.push(triple(lines.position, s).map((v, k) => v + factor() * by[k]));
      }
      return { id: element.id, points: place(points), half: Math.max(AXIS / 2, tube ? element.size * scale : 0) };
    });
  }

  /** How strong the supports or the loads are drawn. */
  const strength = (list) => (field ? (bench.validation?.on ? FADED : 1) : quality() || folded.has(list) ? DIMMED : 1);

  function drawMarks(place, at) {
    const { width, height } = camera, { mesh, marks: what } = bench, still = !animated;
    const screen = new Map(place(mesh.nodes.map(moved)).map((point, i) => [mesh.nodes[i].id, point]));
    const positions = new Map(mesh.nodes.map((node) => [node.id, moved(node)]));
    shown.faces = hasFaces() ? facesOnScreen(mesh, screen) : [];
    const hidden = hasFaces() ? hiddenNodes(mesh.nodes, screen, shown.faces, 1e-4 * mesh.length) : new Set();
    const inSight = mesh.nodes.filter((node) => !hidden.has(node.id) || isMarked("nodes", node.id));
    shown.nodes = inSight.map((node) => { const [x, y, depth] = screen.get(node.id); return { id: node.id, x, y, depth }; });
    shown.axes = axesOnScreen(place, at.scale);
    const taken = [], shafts = [], box = ([x, y], half) => taken.push([x - half, y - half, 2 * half, 2 * half]);
    pen.globalAlpha = strength("supports");
    for (const support of what.supports) {
      const [x, y] = screen.get(support.node), around = shown.axes.map((axis, i) => (
        mesh.elements[i].nodes.includes(support.node) ? axis.half : 0)), foot = y + Math.max(10, Math.max(0, ...around) + 3);
      drawSupport(pen, [x, foot], colours["--secondary"], colours["--raised"]);
      taken.push([x - 11, foot - 1, 20, 16]);
    }
    pen.globalAlpha = strength("loads");
    for (const { node, kind, vector } of what.loads) {
      if (!Math.hypot(...vector)) continue;
      const point = screen.get(node);
      if (kind === "force") {
        const [tip] = place([forceTip(positions.get(node), vector, mesh.length)]);
        drawForce(pen, point, tip, colours["--amber"]);
        shafts.push([point[0], point[1], tip[0], tip[1]]);
        box(tip, 9);
      } else {
        const arc = place(momentArc(positions.get(node), vector, mesh.length));
        drawMoment(pen, arc, colours["--moment"]);
        for (let i = 4; i < arc.length; i += 4) shafts.push([...arc[i - 4].slice(0, 2), ...arc[i].slice(0, 2)]);
        box(arc[arc.length - 1], 8);
      }
    }
    pen.globalAlpha = 1;
    const worn = new Map(mesh.nodes.map((node, i) => [node.id, field?.node_colours?.[i]]));   // a field of the nodes
    inSight.sort((a, b) => screen.get(a.id)[2] - screen.get(b.id)[2]).forEach((node) => {
      drawNode(pen, screen.get(node.id), { intermediate: node.intermediate, chosen: isChosen("nodes", node.id),
                                           hovered: isMarked("nodes", node.id), small: compact, colour: worn.get(node.id) }, colours);
      box(screen.get(node.id), 7);
    });
    if (theory.length) drawTheory(pen, theory.map(place), colours["--theory-ink"], !hasFaces());
    for (const { from, to, symbol } of still ? field && bench.validation?.column?.axes || [] : []) {
      const [start, end] = place([from, to]), size = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1;
      drawTheoryAxis(pen, start, end, symbol, colours["--theory-ink"], colours["--deep"]);
      shafts.push([start[0], start[1], end[0] + 26 * (end[0] - start[0]) / size, end[1] + 26 * (end[1] - start[1]) / size]);
    }

    const small = compact || width < 480, length = small ? 30 : 44, corner = length + 20;
    if (triad) triad.draw(at.axes);
    else taken.push([width - 2 * corner, height - 2 * corner, 2 * corner, 2 * corner]);
    if (!triad) shown.heads = drawTriad(pen, at.axes, { origin: [width - corner, height - corner], length }, colours, face);
    const own = stage.getBoundingClientRect(), foot = [small ? 14 : 20, height - 44, rulerWidth(at.scale, small ? 84 : 150) + 34, 44];
    const over = [...(container.parentElement ?? container).querySelectorAll("[data-over-scene]")].map((widget) => widget.getBoundingClientRect())
      .filter((box) => box.width).map((box) => [box.left - own.left, box.top - own.top, box.width, box.height]);        // the page's, over the scene
    taken.push(...over);
    if (!over.some((box) => overlaps(box, foot))) {                                     // the steps of the Solver take the ruler's place
      taken.push(drawRuler(pen, at.scale, { left: foot[0], bottom: height - (small ? 12 : 20), most: small ? 84 : 150 }, colours, face));
    }

    shown.handles = arrows(screen);
    if (shown.handles) {
      const { origin, tips } = shown.handles;
      drawHandles(pen, shown.handles, hand.held() ? hand.held().axis : overAxis, colours, face);
      for (const [, tip] of tips) { shafts.push([...origin, ...tip]); box(tip, 9); }
    }
    const wanted = wantedLabels(place, screen, still);
    for (const label of wanted) if (label.kind === "extreme") box(label.anchor, 5);
    const segments = shown.axes.flatMap(({ points }) => points.slice(1).map((point, i) => [points[i][0], points[i][1], point[0], point[1]]));
    shown.labels = labels.place(wanted, { bounds: [4, 4, width - 8, height - 8], taken, lines: [...segments, ...shafts],
                                          texts: compact ? COMPACT_TEXTS : Infinity, most: compact ? 90 : Infinity });
    for (const { label, box: at2 } of shown.labels) {
      if (label.kind === "tag") continue;
      const light = label.kind === "extreme" ? colours["--text"] : label.colour;
      pen.globalAlpha = label.faded ? FADED : 1;
      drawLeader(pen, label.anchor, leaderEnd(label.anchor, at2), light, label.kind === "extreme");
      pen.globalAlpha = 1;
    }
    shown.taken = taken;
  }

  /** The node or the element the arrows move: the chosen one, of what a click picks. */
  function chosenPiece() {
    if (!draggable || field || !bench?.hand) return null;
    const one = hand.held() ?? singleMark();
    if (picking === "nodes") return one?.node !== undefined && !isIntermediate(one.node) ? { node: one.node } : null;
    return one?.element !== undefined && elementOf(one.element) ? { element: one.element } : null;
  }
  const isIntermediate = (id) => Boolean(bench.mesh.nodes.find((node) => node.id === id)?.intermediate);
  function arrows(screen) {
    const piece = chosenPiece();
    if (!piece) return null;
    const points = (piece.node !== undefined ? [piece.node] : elementOf(piece.element).nodes).map((node) => screen.get(node));
    return points.every(Boolean) ? handles(points, camera.axes, camera.width, camera.height, bench.hand.plane) : null;
  }

  /** The labels this picture asks for, the ones that matter most first. */
  function wantedLabels(place, screen, still) {
    const wanted = [], one = stepped ?? hovered ?? singleMark(), chosen = field && singleMark();
    const named = still ? [one, chosen].filter((each, i, all) => each && (i === 0 ? !reading : JSON.stringify(each) !== JSON.stringify(all[0]))) : [];
    for (const [i, one] of named.entries()) {      // the reading says the name itself; over a result the chosen one keeps its own
      const isNode = one.node !== undefined, id = one.node ?? one.element;
      const axis = !isNode && shown.axes.find((other) => other.id === id), element = !isNode && hasFaces() && elementOf(id);
      const anchor = isNode ? screen.get(id) : element ? middleOf(element, (node) => screen.get(node)) : axis && middle(axis.points);
      if (anchor) {
        wanted.push({ key: `tag ${i}`, kind: "tag", text: [label2(isNode ? "N" : "E", id), !isNode && quality() && tint.texts.get(id)].filter(Boolean).join(" · "), anchor: anchor.slice(0, 2), colour: colours["--accent"],
                      prefer: (_w, h) => [anchor[0] + 12, anchor[1] - h - 10] });
      }
    }
    if (field && still) {
      field.extremes.forEach((extreme, i) => {
        const anchor = place([extreme.position])[0].slice(0, 2);
        wanted.push({ key: `extreme ${i}`, kind: "extreme", text: `${extreme.label} ${extreme.text}`, anchor, colour: extreme.colour,
                      ink: inkOn(extreme.colour, [colours["--on-accent"], colours["--text"]]),
                      prefer: (_w, h) => [anchor[0], anchor[1] > 90 ? anchor[1] - h - 28 : anchor[1] + 28] });
      });
    }
    if (field && !compact) { wanted.push(...nodeLabels(place, screen)); return wanted; }
    const loads = new Set(bench.lists.find((list) => list.card === "loads").rows.map((row) => row.object));
    const badges = bench.marks.badges.map((badge) => ({ badge, load: loads.has(badge.object) }));
    for (const { badge, load } of badges.sort((a, b) => b.load - a.load)) {
      const points = badge.nodes.map((node) => screen.get(node)).filter(Boolean);
      if (!points.length) continue;
      const anchor = [points.reduce((sum, p) => sum + p[0], 0) / points.length, Math.min(...points.map((p) => p[1]))];
      wanted.push({ key: `badge ${badge.object}`, kind: "badge", letter: badge.letter, text: badge.text, colour: badge.colour, anchor, faded: strength(load ? "loads" : "supports") < 1,
                    prefer: (w, h, disc) => (disc ? [anchor[0] - w / 2 - (load ? 0 : 22), anchor[1] - h - 18]
                      : load ? [anchor[0] - w / 2, anchor[1] - 78] : [anchor[0] - w - 34, anchor[1] - 54]) });
    }
    return wanted;
  }

  /** What acts on the nodes of a solved bench, written with its numbers (cae_lab/scene/annotations.py), equal ones once. */
  function nodeLabels(place, screen) {
    const at = new Map(bench.mesh.nodes.map((node) => [node.id, node])), forces = new Map(bench.marks.loads.filter((load) => load.kind === "force").map((load) => [load.node, load.vector]));
    const lift = { restraint: [0, 24], rotation: [0, 35], moment: [12, -12] };
    return bench.marks.labels.map(({ text, colour, at: places }, i) => {
      const points = places.map(({ node, what }) => (what === "force" ? place([forceTip(moved(at.get(node)), forces.get(node), bench.mesh.length)])[0]
        : [screen.get(node)[0] + lift[what][0], screen.get(node)[1] + lift[what][1]]));
      const anchor = [0, 1].map((k) => points.reduce((sum, point) => sum + point[k], 0) / points.length);
      return { key: `acts ${i}`, kind: "acts", text, colour, anchor, faded: Boolean(bench.validation?.on), prefer: (_w, h) => [anchor[0] + 10, anchor[1] - h / 2] };
    });
  }

  const singleMark = () => (marked.current?.id !== undefined ? { [marked.current.kind.slice(0, -1)]: marked.current.id }
    : marked.nodes.size === 1 && !marked.elements.size ? { node: [...marked.nodes][0] }
      : marked.elements.size === 1 && !marked.nodes.size ? { element: [...marked.elements][0] } : null);
  const elementOf = (id) => bench.mesh.elements.find((element) => element.id === id);
  const middle = (points) => {
    const half = (points.length - 1) / 2, a = points[Math.floor(half)], b = points[Math.ceil(half)];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };

  // ---------------------------------------------------------------- what is under a point
  /** {node} | {element}, and the position there. In a card, only what it picks. */
  function under(point, pointer) {
    if (!shown || !bench) return null;
    const reach = REACH[pointer], only = onlyPicks();
    if (hasFaces()) {                             // the node, near enough for a mesh this fine, else the face in front
      const wide = clamp(0.28 * apart * frameOf(camera).scale, 5, NEAR[pointer]);
      const node = only === "elements" ? null : nearestNode(point, shown.nodes, only === "nodes" ? Math.max(wide, NEAR[pointer]) : wide);
      if (node) return { node: node.id };
      const front = only === "nodes" ? null : faceUnder(point, shown.faces);
      return front && { element: front.element, at: unproject(point, front.depth, frameOf(camera)) };
    }
    const node = only === "elements" ? null : nearestNode(point, shown.nodes, reach.node);
    const axis = only === "nodes" ? null : nearestAxis(point, shown.axes, reach.element);
    // The middle of a short element is its own, even with a node within a finger's reach
    if (node && !(axis && axis.distance < 4 && axis.share > 0.3 && axis.share < 0.7 && node.distance > 8)) return { node: node.id };
    return axis ? { element: axis.id } : null;
  }

  /** The point of a tube that wears a field: {element, value, at}; a finger's is the nearest within its reach. */
  function facet(point, pointer) {
    if (!runs || !shown || animated) return null;
    const at = frameOf(camera), reach = REACH[pointer].element, near = shown.axes
      .filter((axis) => nearestAxis(point, [axis], reach)).map((axis) => axis.id);
    if (!near.length) return null;
    const place = (i) => {
      const by = triple(tube.translation, i);
      return project([triple(tube.position, i).map((v, k) => v + factor() * by[k])], at)[0];
    };
    for (let ring = 0; ring <= (pointer === "touch" ? reach : 0); ring += 5) {
      for (let k = 0; k < (ring ? 8 : 1); k++) {
        const angle = (k * Math.PI) / 4, tried = [point[0] + ring * Math.cos(angle), point[1] + ring * Math.sin(angle)];
        const hit = facetAt(tried, tube, runs, near, place);
        if (hit) return { element: hit.element, value: hit.value, at: unproject(tried, hit.depth, at) };
      }
    }
    return null;
  }

  function positionOf(what) {
    if (what.node !== undefined) return moved(bench.mesh.nodes.find((node) => node.id === what.node));
    if (what.at) return what.at;
    if (hasFaces()) {
      const at = new Map(bench.mesh.nodes.map((node) => [node.id, node]));
      return middleOf(elementOf(what.element), (id) => moved(at.get(id)));
    }
    const i = bench.mesh.elements.findIndex((element) => element.id === what.element);
    const s = Math.floor((lines.start[i] + lines.start[i + 1] - 1) / 2), t = Math.ceil((lines.start[i] + lines.start[i + 1] - 1) / 2);
    const by = [s, t].map((k) => triple(lines.position, k).map((v, a) => v + factor() * lines.translation[3 * k + a]));
    return by[0].map((v, a) => (v + by[1][a]) / 2);
  }

  /** Says what is read at a point, once for each thing: {node} | {element, value} | null. */
  // What a value read belongs to: the result on show, with or without the theory, in its language.
  function shownResult() {
    return field && JSON.stringify([view.language, field.quantity, field.component, field.scale, field.layer, field.through, field.averaging, bench.validation?.on]);
  }

  function read(what, at) {
    const answer = what && (what.node !== undefined ? { node: what.node } : { element: what.element, value: what.value ?? null });
    if (what) readingAt = at ?? positionOf(what);
    asked = answer;
    askAgain();
  }

  /** Asks for the value, when the question is another: through a shell's thickness, the face the camera sees is part of it. */
  function askAgain() {
    const seen = asked && field?.through ? camera.axes[2].map((v) => Math.round(100 * v)) : null;
    const now = JSON.stringify(asked && [asked, seen]);
    if (now === said) return;
    said = now;
    onRead(asked);
  }

  function readPointer(point, pointer) {
    if (animated) return null;
    const hit = field && facet(point, pointer), what = hit ?? under(point, pointer);
    read(what, what?.at);
    return what && (what.node !== undefined ? { node: what.node } : { element: what.element });
  }

  function mark(what) {                           // the thing under the pointer, in the accent
    if (JSON.stringify(what) === JSON.stringify(hovered)) return;
    hovered = what;
    if (bench && !field) strokes();
    invalidate();
  }

  // ---------------------------------------------------------------- the hand
  const touch = () => { flight = null; touched = true; invalidate(); };
  const listening = new AbortController(), { signal } = listening;
  const hand = createHand(stage, { signal, frame: () => frameOf(camera), size: () => [camera.width, camera.height], words: () => bench.hand, send: onDrag, changed: invalidate });
  listen(stage, signal, {
    take(point, pointer) {                        // an arrow of what is chosen, or a piece; a finger moves only what is chosen
      if (!draggable || !bench?.hand || !shown) return false;
      const chosen = chosenPiece(), axis = chosen && shown.handles ? axisUnder(point, shown.handles) : null, what = axis ? chosen : under(point, pointer);
      if (!what || (what.node !== undefined && isIntermediate(what.node))) return false;
      const piece = what.node !== undefined ? { node: what.node } : { element: what.element };
      if (pointer === "touch" && JSON.stringify(piece) !== JSON.stringify(chosen)) return false;
      if (!hand.take(piece, axis, point)) return false;
      flight = null;
      hovered = stepped = overAxis = null;
      if (JSON.stringify(piece) !== JSON.stringify(chosen)) onPick(piece);
      return true;
    },
    drag(point, free) { hand.drag(point, free); },
    drop() { hand.drop(); },
    cancel() { hand.cancel(); },
    turnFrom(point) {
      if (!bench) return;
      touch();
      const what = point && under(point, "mouse");
      const ends = [0, 1, 2].map((i) => bench.mesh.nodes.map((node) => node.position[i]));
      const middle3 = ends.map((values) => (Math.min(...values) + Math.max(...values)) / 2);
      pivot = what ? positionOf(what) : middle3;  // it turns about what is under the pointer, else about the bench's middle
      const [[x, y]] = project([pivot], camera);
      camera = { ...camera, center: pivot, pan: [x - camera.width / 2, y - camera.height / 2] };
    },
    turn(from, to) {
      if (!bench) return;
      touch();
      const axes = orbit(camera.axes, from, to, camera.width, camera.height);
      if (axes) camera = { ...camera, axes };
      mark(null);
    },
    move([dx, dy]) {
      if (!bench) return;
      touch();
      camera = { ...camera, pan: [camera.pan[0] + dx, camera.pan[1] + dy] };
    },
    zoom(by, anchor) {
      if (!bench) return;
      touch();
      const { width, height } = camera, [zoom, pan] = zoomAbout(camera.zoom, camera.pan, by, anchor ?? [width / 2, height / 2], width, height);
      camera = { ...camera, zoom, pan };
    },
    fit() { setCamera("Fit"); },
    tap(point, pointer) {
      if (!bench || !shown) return;
      const head = shown.heads.find((one) => Math.hypot(one.point[0] - point[0], one.point[1] - point[1]) < (pointer === "touch" ? 20 : 13));
      if (head) { setCamera(head.view); return; }
      finger = pointer === "touch";
      stepped = null;
      balloonAloud = false;
      const what = under(point, pointer);
      onPick(what && (what.node !== undefined ? { node: what.node } : { element: what.element }));
      said = "";
      const now = readPointer(point, pointer);
      mark(finger ? null : now);
      if (finger) stepped = now;                  // a finger has no hover: what it touched keeps its name
      invalidate();
    },
    hover(point) {
      finger = false;
      hover = point;
      hoverFrame ||= requestAnimationFrame(() => {
        hoverFrame = 0;
        if (disposed || !bench || !hover || !shown) return;
        const what = readPointer(hover, "mouse"), able = draggable && bench.hand, axis = able && shown.handles ? axisUnder(hover, shown.handles) : null;
        const follows = able && what?.node !== undefined && isIntermediate(what.node);
        stage.classList.toggle("over", Boolean(what));
        if (axis) stage.dataset.hand = "axis";
        else if (able && what && !follows) stage.dataset.hand = "takes";
        else delete stage.dataset.hand;
        stage.title = axis ? bench.hand.along[axis] : follows ? bench.hand.middle : "";
        if (axis !== overAxis) { overAxis = axis; invalidate(); }
        if (what) { stepped = null; balloonAloud = false; }
        mark(what);
      });
    },
    leave() { hover = overAxis = null; mark(null); if (!stepped) read(null); },
    step(by) {                                    // the next node or element, by its number
      if (!bench) return;
      const only = onlyPicks(), all = [
        ...(only === "elements" ? [] : bench.mesh.nodes.map((node) => ({ node: node.id }))),
        ...(only === "nodes" ? [] : bench.mesh.elements.map((element) => ({ element: element.id })))];
      const now = all.findIndex((one) => JSON.stringify(one) === JSON.stringify(stepped));
      stepped = all[now < 0 ? (by > 0 ? 0 : all.length - 1) : (now + by + all.length) % all.length];
      hovered = null;
      finger = false;
      balloonAloud = true;
      if (!field) strokes();
      const id = stepped.node ?? stepped.element;
      spoken.textContent = label2(stepped.node !== undefined ? "N" : "E", id);
      read(stepped);
      invalidate();
    },
    pick(clear = false) {
      if (clear) { stepped = null; if (bench && !field) strokes(); read(null); onPick(null); invalidate(); return; }
      if (stepped) onPick(stepped);
    },
  });
  let balloonAloud = false;                       // the reading was asked with the keyboard: a reader of the screen says it
  const spoken = document.createElement("p");     // the name of what the keyboard reached
  spoken.className = "scene-help";
  spoken.setAttribute("aria-live", "polite");
  stage.append(spoken);

  /** The axes to press, at the corner of a scene that has the room for them. */
  function takeTriad(words) {
    const text = JSON.stringify(words);
    if (text === triadWords) return;
    triadWords = text;
    placeTriad();
  }
  function placeTriad() {
    triad?.box.remove();
    triad = null;
    const words = JSON.parse(triadWords || "null");
    if (!words || compact) return;
    triad = createTriad({ words, onView: setCamera });
    stage.append(triad.box);
  }

  // ---------------------------------------------------------------- the size, the tab, the context
  function measure() {
    const width = stage.clientWidth, height = stage.clientHeight, ratio = clamp(window.devicePixelRatio || 1, ...RATIO);
    if (!width || !height) return;
    const size = [Math.round(width * ratio), Math.round(height * ratio)];
    const other = width !== camera.width || height !== camera.height;
    if (!other && canvas.width === size[0] && canvas.height === size[1]) return;
    renderer.resize(...size);
    [marks.width, marks.height] = size;
    camera = { ...camera, width, height };
    if (other && bench && !touched) {
      const axes = flight ? flight.to.axes : camera.axes;
      flight = null;
      camera = fitted(axes);
    }
    if (!disposed && !lost) { cancelAnimationFrame(frame); frame = 0; draw(performance.now()); }     // now: a canvas of a new size is empty
  }
  const sizes = new ResizeObserver(measure);
  sizes.observe(stage);
  let ratioQuery = null;
  const watchRatio = () => {                      // another screen, or the page's zoom
    ratioQuery?.removeEventListener("change", watchRatio);
    ratioQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    ratioQuery.addEventListener("change", watchRatio);
    measure();
  };
  document.addEventListener("visibilitychange", () => { animationStart = null; if (flight) flight.start = null; invalidate(); }, { signal });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();                       // else it never comes back
    lost = true;
    cancelAnimationFrame(frame);
    frame = 0;
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    renderer.start();
    shapes();
    invalidate();
  }, { signal });
  document.fonts?.ready.then(() => { if (!disposed) { labels.measureAgain(); invalidate(); } });
  watchRatio();

  // ---------------------------------------------------------------- what the page calls
  return {
    update(next, brought = null) {
      const wasShown = shownResult();
      hand.end();                                 // a view of the bench: what was in the hand is where it goes
      view = next;
      const words = typeof texts === "function" ? texts() : texts;
      stage.setAttribute("aria-label", words.scene ?? "");
      help.textContent = words.scene_help ?? "";
      takeTriad(words.triad ?? null);
      const before = bench;
      bench = next?.bench ?? null;
      field = bench?.field ?? null;
      if (brought) arrays = brought;
      else if (!field) arrays = {};               // the arrays of a field go with it
      const now = bench ? `${bench.bench} ${bench.phase}` : "";
      if (now !== key) { hovered = stepped = shown = null; marked = { nodes: new Set(), elements: new Set() }; }
      if (!field) { animated = false; share = 1; }
      if (!before || !bench || before.stage !== bench.stage) this.setReading(null);
      else if (shownResult() !== wasShown) {      // another result: the value read was of the one before
        this.setReading(null);
        if (stepped) read(stepped);
      }
      takeTint(now !== key);
      readArrays();
      shapes();
      if (bench && now !== key) {
        key = "";
        touched = false;
        fly(fitted(viewAxes(...VIEWS.Isometric)));
      }
      key = now;
      if (bench) camera = { ...camera, length: bench.mesh.length };
      invalidate();
    },
    /** Where what is in the hand is now (the answer of a "drag"), and the thickness around a shell. */
    hold(next, brought) {
      if (!hand.held() || !bench) return;
      const places = new Map(next.nodes.map((node) => [node.id, node.position])), mesh = next.mesh ?? bench.mesh;
      const nodes = mesh.nodes.map((node) => (places.has(node.id) ? { ...node, position: places.get(node.id) } : node));
      bench = { ...bench, mesh: { ...mesh, nodes }, quality: { ...bench.quality, shown: next.quality } };
      if (Object.keys(brought).length) arrays = brought;
      hand.hold(next);
      takeTint(true);
      readArrays();
      shapes();
      invalidate();
    },
    /** Whether a drag moves what is under it: while the bench is built, with no card open, and Python there. */
    setHand(on) {
      if (draggable === on) return;
      draggable = on;
      invalidate();
    },
    setReading(next) {
      reading = next;
      balloon.fill(next, balloonAloud);
      if (!next) { said = "null"; asked = null; }
      invalidate();
    },
    /** The way to a node or an element: marked and read; when it is near an edge or out of sight the camera moves over it, and
     *  never turns or zooms. */
    visit(what) {
      if (!bench || animated) return;
      const [[x, y]] = project([positionOf(what)], frameOf(camera)), { width, height } = camera, edge = Math.min(80, width / 4, height / 4);
      if (x < edge || y < edge || x > width - edge || y > height - edge) {
        touch();
        camera = { ...camera, pan: [camera.pan[0] + width / 2 - x, camera.pan[1] + height / 2 - y] };
      }
      stepped = what;
      hovered = null;
      finger = false;
      balloonAloud = true;
      said = "";
      read(what);
      invalidate();
    },
    setCamera,
    /** `only`: what a click picks with no card open; `lists`: the folded ones of the column, whose marks are faint. */
    setPicking(only, lists = []) {
      if (only === picking && lists.join() === [...folded].join()) return;
      if (only !== picking) { hovered = stepped = null; }
      picking = only;
      folded = new Set(lists);
      if (bench && !field) strokes();
      invalidate();
    },
    setAnimation(on) {
      const next = Boolean(on && field && field.factor > 0);
      if (next === animated) return;
      animated = next;
      animationStart = null;
      share = 1;
      if (animated) this.setReading(null);
      invalidate();
    },
    setCompact(on) {
      if (compact === Boolean(on)) return;
      compact = Boolean(on);
      stage.classList.toggle("compact", compact);
      placeTriad();
      if (bench && !touched) { flight = null; camera = fitted(camera.axes); }
      invalidate();
    },
    /** `current`: {kind: "nodes" | "elements", id}, the one that shows its name. */
    highlight({ nodes = [], elements = [], current = null } = {}) {
      marked = { nodes: new Set(nodes), elements: new Set(elements), current };
      if (bench && !field) strokes();
      invalidate();
    },
    camera: () => ({ ...camera, axes: camera.axes.map((axis) => [...axis]), center: [...camera.center], pan: [...camera.pan] }),
    /** For the tests and the page's own placing: what the last picture put on the screen, in CSS pixels. */
    placed: () => ({ nodes: shown?.nodes ?? [], taken: shown?.taken ?? [],
                     handles: shown?.handles ?? null, labels: (shown?.labels ?? []).map(({ label, box, disc }) => ({ kind: label.kind, text: label.text, box, disc })) }),
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(hoverFrame);
      listening.abort();
      sizes.disconnect();
      ratioQuery?.removeEventListener("change", watchRatio);
      renderer.dispose();
      stage.remove();
    },
  };
}
return { NoWebGL2, createScene };
};

modulesOfThePage["scene_drag.js"] = () => {
/*
 * CAE Fundamentals, the web version: a node or an element in the hand. The arrows X, Y, Z of what is chosen, what a drop
 * would join in yellow, the dashed ghost of a piece that an entity caught, the chip of the quarter turns beside the pointer,
 * and the gesture itself: scene.js says what is under the pointer, the page asks Python where the piece goes, and this file
 * draws what it answers (web/README.md, "Dragging"). The arrows are those of cae_lab/scene/dragging.py.
 */
const { project } = moduleOf("camera.js");

const HANDLE = 58;                         // pixels: the length of an arrow
const NEAR = 9, FROM = 0.3, TO = 1.2;             // an arrow is taken within NEAR pixels, along this part of it
const COLOURS = { X: "--axis-x", Y: "--axis-y", Z: "--axis-z" };

/** The arrows of a piece whose nodes are at these points: {anchor, origin, tips: [[axis, [x, y]]]}. */
function handles(points, [a, b], width, height, locked) {
  const xs = points.map((point) => point[0]), ys = points.map((point) => point[1]), mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const origin = [Math.min(width - 86, Math.max(70, Math.max(...xs) + 34)), Math.min(height - 105, Math.max(90, Math.min(...ys) - 25))], tips = [];
  ["X", "Y", "Z"].forEach((axis, i) => {
    const length = Math.hypot(a[i], b[i]);
    if (length >= 0.08 && !(locked && !locked.includes(axis))) tips.push([axis, [origin[0] + (a[i] / length) * HANDLE, origin[1] + (b[i] / length) * HANDLE]]);
  });
  return { anchor: [mean(xs), mean(ys)], origin, tips };
}

/** The axis whose arrow is under a point, or null. */
function axisUnder([x, y], { origin, tips }) {
  let best = null;
  for (const [axis, tip] of tips) {
    const u = tip[0] - origin[0], v = tip[1] - origin[1], t = ((x - origin[0]) * u + (y - origin[1]) * v) / HANDLE ** 2, s = Math.min(1, t);
    const distance = Math.hypot(x - origin[0] - s * u, y - origin[1] - s * v);
    if (t >= FROM && t <= TO && distance <= NEAR && (!best || distance < best.distance)) best = { axis, distance };
  }
  return best?.axis ?? null;
}

// ---------------------------------------------------------------- what is drawn
function path(ctx, points, colour, width, dash = [], fill = null) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function ring(ctx, [x, y], radius, colour, width, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

const faint = (colour, share) => `color-mix(in srgb, ${colour} ${100 * share}%, transparent)`;

function drawHandles(ctx, { anchor, origin, tips }, active, colours, font) {
  path(ctx, [anchor, origin], faint(colours["--secondary"], 0.4), 1, [1, 3]);
  ctx.font = `13px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [axis, tip] of tips) {
    const colour = colours[COLOURS[axis]], u = (tip[0] - origin[0]) / HANDLE, v = (tip[1] - origin[1]) / HANDLE;
    path(ctx, [origin, tip], colour, active === axis ? 4 : 2.6);
    path(ctx, [tip, [tip[0] - 10 * u - 4 * v, tip[1] - 10 * v + 4 * u], [tip[0] - 10 * u + 4 * v, tip[1] - 10 * v - 4 * u]], colour, 1, [], colour);
    ctx.fillStyle = colour;
    ctx.fillText(axis, tip[0] + 12 * u, tip[1] + 12 * v);
  }
  ring(ctx, origin, 4, colours["--accent"], 1.5, colours["--surface"]);
}

/** What a drop joins, and where the hand holds a piece that was caught. `place(positions)`: their points on the screen. */
function drawJoins(ctx, { joins, pairs, ghost }, place, colours) {
  const yellow = colours["--amber"];
  for (const edge of ghost) path(ctx, place(edge), faint(colours["--secondary"], 0.4), 1, [5, 4]);
  for (const face of joins) {
    const points = place(face);
    if (points.length === 1) ring(ctx, points[0], 12, faint(yellow, 0.75), 2, faint(yellow, 0.15));
    else path(ctx, points, faint(yellow, 0.75), 2, [], points.length > 2 ? faint(yellow, 0.15) : null);
  }
  for (const pair of pairs) {
    const points = place(pair);
    path(ctx, points, faint(yellow, 0.5), 1, [1, 3]);
    for (const point of points) ring(ctx, point, 15, faint(yellow, 0.67), 1.3, faint(yellow, 0.18));
  }
}

/** The keys X, Y, Z beside the pointer, "turn 90°" and the turns so far; an axis the phase locks is greyed, never hidden. */
class TurnChip {
  constructor(container) {
    this.node = document.createElement("div");
    this.node.className = "turn-chip";
    this.node.hidden = true;
    container.append(this.node);
  }

  fill({ axes, turn }, { turned, turns }) {
    const part = (tag, text, fields = {}) => Object.assign(document.createElement(tag), { textContent: text, ...fields });
    this.node.replaceChildren(...["X", "Y", "Z"].map((axis) => part("kbd", axis, { className: `turn-${axes.includes(axis) ? axis.toLowerCase() : "locked"}${turned.includes(axis) ? " turned" : ""}` })),
                              part("span", turn), ...(turns ? [part("strong", turns)] : []));
    this.node.hidden = false;
  }

  place([x, y], width, height) {
    if (this.node.hidden) return;
    const left = Math.max(8, Math.min(x + 18, width - this.node.offsetWidth - 8)), top = Math.max(8, Math.min(y + 26, height - this.node.offsetHeight - 8));
    this.node.style.transform = `translate(${left}px, ${top}px)`;
  }
}

/**
 * The gesture. `frame()`: the camera as camera.js projects with; `size()`: [width, height] of the scene; `words()`: the
 * view's block "hand"; `send(fields)`: the request "drag", false when Python cannot take it; `changed()`: draw again.
 */
function createHand(stage, { signal, frame, size, words, send, changed }) {
  const chip = new TurnChip(stage);
  let held = null;                                // {node} or {element}, axis, start, last, free, reading, dropped

  const camera = () => { const { axes, center, scale, x0, y0 } = frame(); return { axes, center, scale, origin: [x0, y0] }; };
  function end() {
    if (!held) return;
    held = null;
    chip.node.hidden = true;
    delete stage.dataset.hand;
    changed();
  }
  function cancel() {
    if (!held || held.dropped) return;
    held.dropped = true;                          // the view that puts everything back is on its way
    chip.node.hidden = true;
    if (!send({ act: "cancel" })) end();
  }
  // While something is held the keys are its own, wherever the focus is; a window left in the middle lets it go
  addEventListener("keydown", (event) => {
    if (!held || held.dropped) return;
    const axis = event.key.toUpperCase();
    if (event.key === "Escape") cancel();
    else if (["X", "Y", "Z"].includes(axis) && !event.ctrlKey && !event.metaKey) { if (held.element !== undefined && words().axes.includes(axis)) send({ act: "turn", axis, back: event.shiftKey }); }
    else if (event.key !== "Alt" && event.key !== "Shift") return;       // Alt alone would open the browser's menu
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true, signal });
  addEventListener("blur", cancel, { signal });

  return {
    held: () => held,
    /** Takes {node} or {element}; false: Python cannot answer now. */
    take(what, axis, start) {
      if (held || !send({ act: "begin", ...what, axis, camera: camera() })) return false;
      held = { ...what, axis, start, last: start, free: false, reading: null, dropped: false };
      stage.dataset.hand = "holds";
      return true;
    },
    drag(point, free) {
      if (!held || held.dropped) return;
      Object.assign(held, { last: point, free });
      send({ act: "move", travel: [point[0] - held.start[0], point[1] - held.start[1]], free, camera: camera() });
      changed();
    },
    drop() {
      if (!held || held.dropped) return;
      held.dropped = true;
      chip.node.hidden = true;
      if (!send({ act: "drop" })) end();
    },
    cancel,
    end,
    /** What Python answered of it. */
    hold(reading) {
      held.reading = reading;
      if (held.element !== undefined && !held.dropped) chip.fill(words(), reading);
    },
    draw(ctx, colours) {
      if (!held?.reading) return;
      drawJoins(ctx, held.reading, (positions) => project(positions, frame()), colours);
      chip.place(held.last, ...size());
    },
  };
}
return { HANDLE, axisUnder, createHand, drawHandles, drawJoins, handles };
};

modulesOfThePage["scene_faces.js"] = () => {
/*
 * CAE Fundamentals, the web version: the faces of a shell or a solid (mesh.faces of web/README.md): the shape drawn before
 * a result, their edges, and what the scene asks of them on the screen: which one is under a point, which nodes they hide.
 * Plain arithmetic: no WebGL and no page here.
 */
const { cross } = moduleOf("camera.js");

const triple = (array, i) => [array[3 * i], array[3 * i + 1], array[3 * i + 2]];
const pairName = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`);
const minus = (a, b) => a.map((v, i) => v - b[i]);
const mean = (points) => points[0].map((_, i) => points.reduce((sum, point) => sum + point[i], 0) / points.length);

/** Every face before a result: triangles about its centre, one normal a face, the colour of its element. */
function flatFaces(mesh, colourOf) {
  const at = new Map(mesh.nodes.map((node) => [node.id, node.position])), colour = new Map(mesh.elements.map((one) => [one.id, colourOf(one)]));
  const position = [], normal = [], colours = [], index = [];
  for (const face of mesh.faces) {
    const around = face.nodes.map((id) => at.get(id)), centre = mean(around), first = position.length / 3;
    let across = [0, 0, 0];
    around.forEach((point, i) => {
      const part = cross(minus(point, centre), minus(around[(i + 1) % around.length], centre));
      across = across.map((v, k) => v + part[k]);
      index.push(first, first + 1 + i, first + 1 + ((i + 1) % around.length));
    });
    const size = Math.hypot(...across) || 1, unit = across.map((v) => v / size), own = colour.get(face.element);
    for (const point of [centre, ...around]) { position.push(...point); normal.push(...unit); colours.push(...own); }
  }
  return { position: new Float32Array(position), translation: new Float32Array(position.length), normal: new Float32Array(normal),
           colour: new Float32Array(colours), value: null, index: new Uint32Array(index) };
}

/** The edges of the faces, each one once: [[node, node]]; an intermediate node cuts its edge in two. */
function faceEdges(mesh) {
  const found = new Map();
  for (const { nodes } of mesh.faces) nodes.forEach((a, i) => { const b = nodes[(i + 1) % nodes.length]; found.set(pairName(a, b), [a, b]); });
  return [...found.values()];
}

/** The edges of some elements between their corners, each one once, the ones inside a solid too: [[node, node]]. */
function elementEdges(mesh, elements = mesh.elements) {
  const found = new Map();
  for (const { nodes } of elements) for (const [i, j] of mesh.edges) found.set(pairName(nodes[i], nodes[j]), [nodes[i], nodes[j]]);
  return [...found.values()];
}

/** The polylines of an array of points as segments {from, to, fromMove, toMove, colour}. */
function polylines({ position, translation, start }, colour) {
  const segments = [];
  for (let line = 0; line < start.length - 1; line++) {
    for (let s = start[line]; s < start[line + 1] - 1; s++) {
      segments.push({ from: triple(position, s), to: triple(position, s + 1), fromMove: triple(translation, s), toMove: triple(translation, s + 1), colour });
    }
  }
  return segments;
}

/** The mean distance between the ends of the edges drawn: how close two nodes are. */
function spacing(mesh) {
  const at = new Map(mesh.nodes.map((node) => [node.id, node.position])), edges = faceEdges(mesh);
  return edges.reduce((sum, [a, b]) => sum + Math.hypot(...minus(at.get(a), at.get(b))), 0) / (edges.length || 1);
}

/** The faces where they are on the screen, `screen`: node -> [x, y, depth]. */
function facesOnScreen(mesh, screen) {
  return mesh.faces.map(({ element, nodes }) => {
    const points = nodes.map((id) => screen.get(id)), xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    return { element, nodes, points, centre: mean(points), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
             nearest: Math.max(...points.map((p) => p[2])) };
  });
}

/** How near the viewer a face is over a point of the screen, or null: it is not there. */
function depthOver({ points, centre, box }, [x, y]) {
  if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) return null;
  let best = null;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length], ux = p[0] - centre[0], uy = p[1] - centre[1], vx = q[0] - centre[0], vy = q[1] - centre[1];
    const area = ux * vy - uy * vx, wx = x - centre[0], wy = y - centre[1];
    if (Math.abs(area) < 1e-9) continue;
    const s = (wx * vy - wy * vx) / area, t = (ux * wy - uy * wx) / area;
    if (s < -1e-9 || t < -1e-9 || s + t > 1 + 1e-9) continue;
    const depth = centre[2] + s * (p[2] - centre[2]) + t * (q[2] - centre[2]);
    if (best === null || depth > best) best = depth;
  }
  return best;
}

/** The face in front at a point of the screen: {element, depth}, or null. */
function faceUnder(point, faces) {
  let best = null;
  for (const face of faces) {
    if (best && face.nearest <= best.depth) continue;
    const depth = depthOver(face, point);
    if (depth !== null && (!best || depth > best.depth)) best = { element: face.element, depth };
  }
  return best;
}

/** The nodes a face not its own hides, and the ones no face has (inside a solid): a set of IDs. `margin`: a depth. */
function hiddenNodes(nodes, screen, faces, margin) {
  const own = new Map(nodes.map((node) => [node.id, new Set()])), hidden = new Set();
  for (const face of faces) for (const id of face.nodes) own.get(id).add(face);
  for (const { id } of nodes) {
    const point = screen.get(id), mine = own.get(id), limit = point[2] + margin;
    if (!mine.size || faces.some((face) => face.nearest > limit && !mine.has(face) && (depthOver(face, point) ?? -Infinity) > limit)) hidden.add(id);
  }
  return hidden;
}

/** The middle of an element, `place(node)`: where each of its nodes is. */
const middleOf = (element, place) => mean(element.nodes.map(place));
return { depthOver, elementEdges, faceEdges, faceUnder, facesOnScreen, flatFaces, hiddenNodes, middleOf, polylines, spacing };
};

modulesOfThePage["scene_geometry.js"] = () => {
/*
 * CAE Fundamentals, the web version: the shapes the scene draws, as plain arrays. No WebGL and no page here.
 *
 * Lines: the axis of every element, sampled: {position, translation (n x 3), value (n) or null, start (elements + 1)}.
 * Tube:  a surface around them: {position, translation, normal (n x 3), value (n) or null, index (t x 3), element (n)}.
 * They are the arrays of web/README.md; where the view brings none, they are made here from the mesh.
 */
const { cross } = moduleOf("camera.js");

const SIDES = 24;                                 // the corners of a section drawn without a field over its edge

/** The straight axes of the elements, from one end node to the other: before a result there are no samples. */
function meshLines(mesh) {
  const at = new Map(mesh.nodes.map((node) => [node.id, node.position]));
  const position = new Float32Array(mesh.elements.length * 6);
  mesh.elements.forEach((element, i) => {
    position.set(at.get(element.nodes[0]), i * 6);
    position.set(at.get(element.nodes[1]), i * 6 + 3);
  });
  return { position, translation: new Float32Array(position.length), value: null,
           start: Int32Array.from({ length: mesh.elements.length + 1 }, (_, i) => 2 * i) };
}

/** Two unit vectors across a direction. */
function across(direction) {
  const norm = Math.hypot(...direction) || 1, unit = direction.map((v) => v / norm);
  const side = cross(unit, Math.abs(unit[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]), length = Math.hypot(...side);
  const first = side.map((v) => v / length);
  return [first, cross(unit, first), unit];
}

/** The circular section of each element carried along its axis, closed at both ends; each point has its axis's value. */
function sweep(lines, elements) {
  const position = [], translation = [], normal = [], value = [], element = [], index = [], rims = [], ink = [0.93, 0.95, 0.97];
  const point = (sample, offset, outward, id) => {
    for (let k = 0; k < 3; k++) {
      position.push(lines.position[3 * sample + k] + offset[k]);
      translation.push(lines.translation[3 * sample + k]);
      normal.push(outward[k]);
    }
    if (lines.value) value.push(lines.value[sample]);
    element.push(id);
    return element.length - 1;
  };
  elements.forEach(({ id, size: radius }, i) => {
    const first = lines.start[i], last = lines.start[i + 1] - 1;
    if (!(radius > 0) || last <= first) return;
    const [u, v, axis] = across([0, 1, 2].map((k) => lines.position[3 * last + k] - lines.position[3 * first + k]));
    const ring = Array.from({ length: SIDES }, (_, j) => {
      const angle = (2 * Math.PI * j) / SIDES;
      return u.map((x, k) => Math.cos(angle) * x + Math.sin(angle) * v[k]);
    });
    const edge = ring.map((outward) => outward.map((x) => radius * x));
    let before = null;
    for (let sample = first; sample <= last; sample++) {
      const now = ring.map((outward, j) => point(sample, edge[j], outward, id));
      if (before) {
        now.forEach((corner, j) => {
          const next = (j + 1) % SIDES;
          index.push(before[j], corner, now[next], before[j], now[next], before[next]);
        });
      }
      before = now;
    }
    for (const [sample, sign] of [[first, -1], [last, 1]]) {      // the two ends
      const outward = axis.map((x) => sign * x), centre = point(sample, [0, 0, 0], outward, id);
      const rim = edge.map((offset) => point(sample, offset, outward, id));
      rim.forEach((corner, j) => index.push(centre, corner, rim[(j + 1) % SIDES]));
      const [at, move] = [lines.position, lines.translation].map((of) => [0, 1, 2].map((k) => of[3 * sample + k]));
      const round = edge.map((offset) => offset.map((x, k) => at[k] + x));
      round.forEach((from, j) => rims.push({ from, to: round[(j + 1) % SIDES], fromMove: move, toMove: move, values: null, colour: ink }));
    }
  });
  return { position: new Float32Array(position), translation: new Float32Array(translation), normal: new Float32Array(normal),
           value: lines.value ? new Float32Array(value) : null, index: new Uint32Array(index), element: new Int32Array(element), rims };
}

/** The first and the last triangle of each element of a tube (its vertices are kept together): element -> [[from, to]]. */
function trianglesByElement(tube) {
  const runs = new Map();
  for (let t = 0; t < tube.index.length; t += 3) {
    const id = tube.element[tube.index[t]], own = runs.get(id), last = own && own[own.length - 1];
    if (last && last[1] === t) last[1] = t + 3;
    else if (own) own.push([t, t + 3]);
    else runs.set(id, [[t, t + 3]]);
  }
  return runs;
}
return { across, meshLines, sweep, trianglesByElement };
};

modulesOfThePage["scene_gl.js"] = () => {
/*
 * CAE Fundamentals, the web version: what the scene draws in WebGL2: the grid, the axes of the elements, the tubes
 * around them and the faces of a shell or a solid. It knows no view: scene.js gives it arrays and a camera's frame.
 *
 * A field is coloured per fragment: the interpolated value looks for its band among the legend's edges
 * (edges[i] <= value < edges[i + 1], the last band its upper edge too), so that no colour is ever a mix of two.
 */

/** This browser (or this machine) has no WebGL2: the page says so instead of a scene. */
class NoWebGL2 extends Error {
  constructor() { super("WebGL2 is not available"); this.name = "NoWebGL2"; }
}

const MAX_BANDS = 32;

// Where a point is on the screen: camera.js's project(), in CSS pixels, then in WebGL's own coordinates.
const CAMERA = `
uniform vec3 u_right, u_down, u_depth, u_center;
uniform vec2 u_origin, u_size;
uniform float u_scale, u_range, u_factor;
vec3 project(vec3 position) {
  vec3 p = position - u_center;
  return vec3(u_origin + vec2(dot(u_right, p), dot(u_down, p)) * u_scale, dot(u_depth, p));
}
vec4 clip(vec3 point) {
  return vec4(point.x / u_size.x * 2.0 - 1.0, 1.0 - point.y / u_size.y * 2.0, -point.z / u_range, 1.0);
}`;

const BANDS = `
uniform int u_bands;                      // 0: no field, the colour of the element
uniform float u_edges[${MAX_BANDS + 1}];
uniform vec3 u_colours[${MAX_BANDS}];
vec3 bandColour(float value) {
  int band = 0;
  if (u_edges[u_bands] > u_edges[0]) {    // a constant field: the first band, as in the window
    for (int i = 1; i < u_bands; i++) if (value >= u_edges[i]) band = i;
  }
  return u_colours[band];
}`;

const SURFACE_VERTEX = `#version 300 es
precision highp float;
in vec3 a_position, a_translation, a_normal, a_colour;
in float a_value;
out float v_value, v_facing;
out vec3 v_colour, v_normal;
${CAMERA}
void main() {
  gl_Position = clip(project(a_position + u_factor * a_translation));
  v_value = a_value;
  v_facing = dot(a_normal, u_depth);
  v_normal = v_facing < 0.0 ? -a_normal : a_normal;      // a face shows either side
  v_colour = a_colour;
}`;

const SURFACE_FRAGMENT = `#version 300 es
precision highp float;
in float v_value, v_facing;
in vec3 v_colour, v_normal;
uniform float u_opacity, u_pale, u_unlit;   // u_unlit: how much of the face's own colour, with no light on it
uniform bool u_flat;                      // a flat face: the window's shade, and no shade at all over a field
out vec4 colour;
${BANDS}
void main() {
  float facing = clamp(v_facing, 0.0, 1.0);
  vec3 seen;
  if (u_flat) {
    float light = 0.5 + 0.36 * max(0.0, dot(v_normal, vec3(0.3, -0.4, 0.85)));
    seen = u_bands > 0 ? bandColour(v_value) : mix(mix(min(v_colour * light + 20.0 / 255.0, 1.0), v_colour, u_unlit), vec3(1.0), u_pale);
  } else if (u_bands > 0) {
    // The legend's own colour; only the rim that turns away is darker, so that the tube still looks round
    seen = bandColour(v_value) * mix(0.6, 1.0, smoothstep(0.05, 0.5, facing));
  } else {
    seen = mix(min(v_colour * 0.85 + 20.0 / 255.0, 1.0), vec3(1.0), u_pale) * mix(0.63, 1.12, facing);     // the window's glass
  }
  colour = vec4(seen * u_opacity, u_opacity);
  if (!u_flat && u_bands == 0 && u_opacity < 1.0) {        // the glass's outline: a pixel of the text's colour where it turns away
    float turned = v_facing * v_facing, rim = 0.27 * (1.0 - smoothstep(0.4, 1.4, turned / max(fwidth(turned), 1e-6)));
    colour = colour * (1.0 - rim) + vec4(vec3(0.93), 1.0) * rim;
  }
}`;

// A line of u_width pixels whatever the zoom: a rectangle around the segment, on the screen.
const STROKE_VERTEX = `#version 300 es
precision highp float;
in vec3 a_from, a_to, a_fromMove, a_toMove, a_colour;
in vec2 a_values;
uniform float u_width, u_lift;            // u_lift: pixels nearer the viewer, so that a face does not cut its own edges
out float v_value, v_along;
out vec3 v_colour;
${CAMERA}
void main() {
  vec3 from = project(a_from + u_factor * a_fromMove), to = project(a_to + u_factor * a_toMove);
  float end = float(gl_VertexID & 1), side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 line = to.xy - from.xy;
  float size = max(length(line), 1e-6);
  vec2 unit = line / size;
  vec3 point = mix(from, to, end);
  point.xy += vec2(-unit.y, unit.x) * side * u_width * 0.5 + unit * (end * 2.0 - 1.0) * 0.25;
  point.z += u_lift / u_scale;
  gl_Position = clip(point);
  v_value = mix(a_values.x, a_values.y, end);
  v_along = end * size;
  v_colour = a_colour;
}`;

const STROKE_FRAGMENT = `#version 300 es
precision highp float;
in float v_value, v_along;
in vec3 v_colour;
uniform vec2 u_dash;                      // pixels on, pixels off; 0 off: one stroke
uniform float u_opacity;
out vec4 colour;
${BANDS}
void main() {
  if (u_dash.y > 0.0 && mod(v_along, u_dash.x + u_dash.y) > u_dash.x) discard;
  colour = vec4((u_bands > 0 ? bandColour(v_value) : v_colour) * u_opacity, u_opacity);
}`;

function build(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);                      // it goes with the program
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`The scene's shader: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = {};
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0); i++) {
    const name = gl.getActiveUniform(program, i).name.replace("[0]", "");
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

class Renderer {
  /** `clear`: what is behind the canvas shows through (the tube of the Result guide). */
  constructor(canvas, { clear = false } = {}) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl2", { antialias: true, alpha: clear, powerPreference: "low-power" });
    if (!this.gl) throw new NoWebGL2();
    this.shapes = new Map();                      // name -> {vao, buffers, count, indexed}
    this.start();
  }

  /** The programs: at the start and again after a lost context came back (its shapes are gone: they are set again). */
  start() {
    this.shapes.clear();
    this.surface = build(this.gl, SURFACE_VERTEX, SURFACE_FRAGMENT);
    this.stroke = build(this.gl, STROKE_VERTEX, STROKE_FRAGMENT);
  }

  /** Keeps a shape: `attributes` = {a_name: [Float32Array, numbers a vertex]}; `index` for a surface. */
  keep(name, { program, attributes, index = null, instances = false }) {
    const gl = this.gl;
    this.drop(name);
    const vao = gl.createVertexArray(), buffers = [];
    gl.bindVertexArray(vao);
    let count = 0;
    for (const [attribute, [data, size]] of Object.entries(attributes)) {
      const place = gl.getAttribLocation(program.program, attribute), buffer = gl.createBuffer();
      count = data.length / size;
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      if (place < 0) continue;
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, 0, 0);
      if (instances) gl.vertexAttribDivisor(place, 1);
    }
    if (index) {
      const buffer = gl.createBuffer();
      buffers.push(buffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      count = index.length;
    }
    gl.bindVertexArray(null);
    this.shapes.set(name, { vao, buffers, count, indexed: Boolean(index) });
  }

  keepSurface(name, tube, colours) {
    const vertices = tube.position.length / 3;
    this.keep(name, { program: this.surface, index: tube.index, attributes: {
      a_position: [tube.position, 3], a_translation: [tube.translation, 3], a_normal: [tube.normal ?? new Float32Array(3 * vertices), 3],
      a_value: [tube.value ?? new Float32Array(vertices), 1], a_colour: [colours ?? new Float32Array(3 * vertices), 3] } });
  }

  /** Segments [{from, to, fromMove, toMove, values: [a, b], colour: [r, g, b]}], drawn as lines of a width in pixels. */
  keepStrokes(name, segments) {
    const flat = (read, size) => {
      const data = new Float32Array(segments.length * size);
      segments.forEach((segment, i) => data.set(read(segment), i * size));
      return [data, size];
    };
    const still = [0, 0, 0];
    this.keep(name, { program: this.stroke, instances: true, attributes: {
      a_from: flat((s) => s.from, 3), a_to: flat((s) => s.to, 3), a_fromMove: flat((s) => s.fromMove ?? still, 3),
      a_toMove: flat((s) => s.toMove ?? still, 3), a_values: flat((s) => s.values ?? [0, 0], 2),
      a_colour: flat((s) => s.colour ?? still, 3) } });
  }

  drop(name) {
    const shape = this.shapes.get(name);
    if (!shape) return;
    this.gl.deleteVertexArray(shape.vao);
    shape.buffers.forEach((buffer) => this.gl.deleteBuffer(buffer));
    this.shapes.delete(name);
  }

  resize(width, height) {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  /** A new picture: `frame` (camera.js), the size in CSS pixels, how far along the view things are, the ground's colour (null: none). */
  begin(frame, size, range, ground) {
    const gl = this.gl;
    this.frame = { ...frame, size, range };
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.depthMask(true);
    gl.clearColor(...(ground ? [...ground, 1] : [0, 0, 0, 0]));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthFunc(gl.LEQUAL);
  }

  use({ program, uniforms: at }, { factor = 0, legend = null, opacity = 1 }) {
    const gl = this.gl, { axes, center, scale, x0, y0, size, range } = this.frame;
    gl.useProgram(program);
    gl.uniform3fv(at.u_right, axes[0]);
    gl.uniform3fv(at.u_down, axes[1]);
    gl.uniform3fv(at.u_depth, axes[2]);
    gl.uniform3fv(at.u_center, center);
    gl.uniform2f(at.u_origin, x0, y0);
    gl.uniform2fv(at.u_size, size);
    gl.uniform1f(at.u_scale, scale);
    gl.uniform1f(at.u_range, range);
    gl.uniform1f(at.u_factor, factor);
    gl.uniform1f(at.u_opacity, opacity);
    gl.uniform1i(at.u_bands, legend ? legend.colours.length / 3 : 0);
    if (legend) {
      gl.uniform1fv(at.u_edges, legend.edges);
      gl.uniform3fv(at.u_colours, legend.colours);
    }
    return at;
  }

  drawStrokes(name, { width, dash = [0, 0], depth = false, lift = 0, ...options }) {
    const shape = this.shapes.get(name), gl = this.gl;
    if (!shape?.count) return;
    const at = this.use(this.stroke, options);
    gl.uniform1f(at.u_width, width);
    gl.uniform1f(at.u_lift, lift);
    gl.uniform2fv(at.u_dash, dash);
    (depth ? gl.enable : gl.disable).call(gl, gl.DEPTH_TEST);
    gl.bindVertexArray(shape.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.count);
  }

  /** `flat`: faces, not tubes; `behind`: a little farther than they are, so that their own edges show whole;
   *  `pale`: how far toward white (a glass); `unlit`: how much of its colour as it is;
   *  `through`: one element, its far faces seen through the near ones. */
  drawSurface(name, { flat = false, behind = false, pale = 0, unlit = 0, through = false, ...options }) {
    const shape = this.shapes.get(name), gl = this.gl;
    if (!shape?.count) return;
    const at = this.use(this.surface, options);
    gl.uniform1i(at.u_flat, flat ? 1 : 0);
    gl.uniform1f(at.u_pale, pale);
    gl.uniform1f(at.u_unlit, unlit);
    gl.enable(gl.DEPTH_TEST);
    (behind ? gl.enable : gl.disable).call(gl, gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 2);
    gl.bindVertexArray(shape.vao);
    const draw = () => gl.drawElements(gl.TRIANGLES, shape.count, gl.UNSIGNED_INT, 0);
    if (through) {                                // one element, its far faces seen through the near ones
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      for (const side of [gl.FRONT, gl.BACK]) {   // culled: first the faces turned to the reader, then the others
        gl.cullFace(side);
        draw();
      }
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      return;
    }
    if ((options.opacity ?? 1) < 1) {             // only the nearest face shows: the depths first, then the colour
      gl.colorMask(false, false, false, false);
      draw();
      gl.colorMask(true, true, true, true);
    }
    draw();
  }

  dispose() {
    [...this.shapes.keys()].forEach((name) => this.drop(name));
    this.gl.deleteProgram(this.surface.program);
    this.gl.deleteProgram(this.stroke.program);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** The legend of a field for the shaders; `read(colour)`: [r, g, b] from 0 to 1. */
function legendArrays({ edges, colours }, read) {
  if (colours.length > MAX_BANDS) throw new Error(`The scene draws at most ${MAX_BANDS} bands`);
  return { edges: new Float32Array(edges), colours: new Float32Array(colours.flatMap(read)) };
}
return { NoWebGL2, Renderer, legendArrays };
};

modulesOfThePage["scene_input.js"] = () => {
/*
 * CAE Fundamentals, the web version: the gestures of the scene. One finger or the left button drags what take() accepts and
 * else turns, as the middle button does; two fingers or the right button move, a pinch or the wheel zooms about the point, a tap or a click picks; the arrows turn, + and - zoom.
 * It says what the hand did ({take, drag, drop, cancel, turnFrom, turn, move, zoom,
 * tap, hover, step, pick, fit, leave}); scene.js decides what it means.
 */

const CLICK = { mouse: 5, touch: 9, pen: 7 };     // pixels a press may move and still be a click
const STEP = 24;                                  // pixels of a drag that an arrow key stands for
const ZOOM_STEP = 1.12;                           // a notch of the wheel, a press of + or -

function listen(element, signal, hand) {
  const pressed = new Map();                      // pointer id -> where it is now
  let start = null;                               // the press that may still be a click: {point, pointer}
  let moving = false;                             // the right or the middle button moves
  let holding = false;                            // a node or an element is in the hand
  let pinched = false;                            // two fingers were down: lifting one is not a tap
  const on = (name, act, options = {}) => element.addEventListener(name, act, { signal, ...options });
  const place = (event) => {
    const box = element.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const pair = () => {
    const [a, b] = [...pressed.values()];
    return { middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], apart: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) };
  };

  on("pointerdown", (event) => {
    if (event.pointerType === "mouse" && pressed.size) return;     // a second button of the mouse: the first decides
    element.setPointerCapture(event.pointerId);
    pressed.set(event.pointerId, place(event));
    if (pressed.size === 1) {
      moving = event.button === 2 || event.shiftKey;
      pinched = false;
      start = { point: place(event), pointer: event.pointerType || "mouse", picks: event.button === 0 };
    } else {
      if (holding) { holding = false; hand.cancel(); }       // a second finger: it was not a drag
      start = null;
      pinched = true;
    }
  });
  on("pointermove", (event) => {
    const now = place(event);
    if (!pressed.has(event.pointerId)) {
      if (event.pointerType !== "touch") hand.hover(now);
      return;
    }
    const before = pressed.get(event.pointerId);
    if (pressed.size === 2) {
      const last = pair();
      pressed.set(event.pointerId, now);
      const next = pair();
      hand.move([next.middle[0] - last.middle[0], next.middle[1] - last.middle[1]]);
      hand.zoom(next.apart / last.apart, next.middle);
      return;
    }
    if (pressed.size > 2) { pressed.set(event.pointerId, now); return; }
    if (start) {
      if (Math.hypot(now[0] - start.point[0], now[1] - start.point[1]) < CLICK[start.pointer]) return;
      holding = !moving && start.picks && !event.ctrlKey && Boolean(hand.take?.(start.point, start.pointer));
      if (!moving && !holding) hand.turnFrom(start.point);
      start = null;
    }
    pressed.set(event.pointerId, now);
    if (holding) hand.drag(now, event.altKey);
    else if (moving) hand.move([now[0] - before[0], now[1] - before[1]]);
    else hand.turn(before, now);
  });
  const release = (event, tapped) => {
    if (!pressed.delete(event.pointerId)) return;
    if (holding) { holding = false; if (tapped) hand.drop(); else hand.cancel(); }
    if (tapped && start && start.picks && !pinched) hand.tap(start.point, start.pointer);
    start = null;
    if (pressed.size === 1) hand.turnFrom([...pressed.values()][0]);     // one finger is left: it turns from here
  };
  on("pointerup", (event) => release(event, true));
  on("pointercancel", (event) => release(event, false));
  on("lostpointercapture", (event) => release(event, false));
  on("pointerleave", () => { if (!pressed.size) hand.leave(); });
  on("contextmenu", (event) => event.preventDefault());
  on("wheel", (event) => {
    event.preventDefault();
    if (holding) return;                          // over the scene the wheel zooms; anywhere else the page scrolls
    const notches = event.deltaMode === 1 ? event.deltaY / 3 : event.deltaMode === 2 ? event.deltaY : event.deltaY / 100;
    const strength = event.ctrlKey ? 8 : 1;       // a pinch on a trackpad comes as a small wheel with Ctrl
    hand.zoom(ZOOM_STEP ** -Math.max(-6, Math.min(6, notches * strength)), place(event));
  }, { passive: false });

  on("keydown", (event) => {
    if (event.target !== element || event.ctrlKey || event.metaKey || event.altKey) return;
    const arrow = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[event.key];
    if (arrow) {
      if (event.shiftKey) hand.move(arrow);
      else {
        const middle = [element.clientWidth / 2, element.clientHeight / 2];
        hand.turnFrom(null);
        hand.turn(middle, [middle[0] + arrow[0], middle[1] + arrow[1]]);
      }
    } else if (event.key === "+" || event.key === "=") hand.zoom(ZOOM_STEP, null);
    else if (event.key === "-" || event.key === "_") hand.zoom(1 / ZOOM_STEP, null);
    else if (event.key === "Home") hand.fit();
    else if (event.key === "PageDown") hand.step(1);
    else if (event.key === "PageUp") hand.step(-1);
    else if (event.key === "Enter" || event.key === " ") hand.pick();
    else if (event.key === "Escape") hand.pick(true);
    else return;
    event.preventDefault();
  });
}
return { listen };
};

modulesOfThePage["scene_labels.js"] = () => {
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
const COMPACT_TEXTS = 3;                   // on a phone, the labels that keep their text
const DISC = 24;                           // pixels: a letter alone

const overlaps = (a, b, gap = 0) => a[0] < b[0] + b[2] + gap && b[0] < a[0] + a[2] + gap
  && a[1] < b[1] + b[3] + gap && b[1] < a[1] + a[3] + gap;       // boxes are [left, top, width, height]

function clamped([left, top, width, height], bounds) {
  return [Math.max(bounds[0], Math.min(bounds[0] + bounds[2] - width, left)),
          Math.max(bounds[1], Math.min(bounds[1] + bounds[3] - height, top)), width, height];
}

/** A segment [x0, y0, x1, y1] enters a box (Liang-Barsky). */
function crosses([x0, y0, x1, y1], [left, top, width, height]) {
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
function freePlace(preferred, bounds, taken, clear = () => true, most = Infinity) {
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
const leaderEnd = ([x, y], [left, top, width, height]) =>
  [Math.max(left, Math.min(left + width, x)), Math.max(top, Math.min(top + height, y))];

class LabelLayer {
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
class Balloon {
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
return { Balloon, COMPACT_TEXTS, DISC, LabelLayer, crosses, freePlace, leaderEnd, overlaps };
};

modulesOfThePage["scene_marks.js"] = () => {
/*
 * CAE Fundamentals, the web version: the marks over the mesh, on a 2D canvas above the WebGL one, as the window's painter
 * draws them (cae_lab/gui/scene_view.py): nodes, supports, forces and moments, the theory's shape, the lines of the
 * labels, the axes and the ruler. Sizes are in CSS pixels; `at` says where a position is on the screen.
 */
const { across } = moduleOf("scene_geometry.js");

const TRIAD_AXES = [["X", "--axis-x", "Right"], ["Y", "--axis-y", "Back"], ["Z", "--axis-z", "Top"]];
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
function drawForce(ctx, from, tip, colour) {
  const size = Math.hypot(tip[0] - from[0], tip[1] - from[1]);
  if (size < 12) { disc(ctx, from, 5, null, colour, 2.4); disc(ctx, from, 1.8, colour); return; }
  const back = (size - 9) / size;
  stroke(ctx, [from, from.map((v, i) => v + (tip[i] - v) * back)], colour, 2.8);
  head(ctx, from, tip, colour);
}

/** The arc of a moment about its vector, the way the right hand turns: positions from its start to its tip. */
function momentArc(position, vector, length) {
  const [u, v] = across(vector), radius = MOMENT_RADIUS * length, points = [];
  for (let i = 0; i <= 40; i++) {
    const angle = ((300 * i) / 40) * (Math.PI / 180);
    points.push(position.map((x, k) => x + radius * (Math.cos(angle) * u[k] + Math.sin(angle) * v[k])));
  }
  return points;
}

function drawMoment(ctx, points, colour) {
  stroke(ctx, points.slice(0, -1), colour, 2.2);
  head(ctx, points[points.length - 4], points[points.length - 1], colour, 10, 4.5);
}

/** A support: the ground under its node and its tube (which movements it stops, its badge and the list say). */
function drawSupport(ctx, [x, y], colour, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(x - 7, y, 14, 8);
  stroke(ctx, [[x - 7, y], [x + 7, y], [x + 7, y + 8], [x - 7, y + 8]], colour, 1.5, { close: true });
  for (const offset of [-6, 0, 6]) stroke(ctx, [[x + offset, y + 8], [x + offset - 4, y + 13]], colour, 1.5);
}

/** A node: a disc, or a square when it is an intermediate one, in the `colour` a result gives it; the chosen in the accent,
 *  ringed. */
function drawNode(ctx, point, { intermediate, chosen, hovered, small, colour }, colours) {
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
function drawTheory(ctx, lines, colour, ends) {
  for (const line of lines) stroke(ctx, line, colour, 1.8, { dash: [7, 6] });
  if (ends) for (const line of lines) for (const end of [line[0], line[line.length - 1]]) disc(ctx, end, 5.5, null, colour, 1.5);
}

/** A coordinate of the theory, on the bench: a dot at its origin, an arrow to its tip, its symbol past it, on a halo of the
 *  scene's deep colour that keeps it in sight over a result (cae_lab/gui/scene_view.py draw_reference_axis). */
function drawTheoryAxis(ctx, start, end, symbol, colour, halo) {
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

function drawLeader(ctx, from, to, colour, dot) {
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) > 1) stroke(ctx, [from, to], colour, 1.2);
  if (dot) disc(ctx, from, 3, colour);
}

/** The global axes at the scene's lower right: {origin, length}. Returns the head of each, for a click. */
function drawTriad(ctx, axes, { origin, length }, colours, font) {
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
function rulerWidth(scale, most) {
  const fits = most / scale, power = 10 ** Math.floor(Math.log10(fits));
  return Math.max(...[1, 2, 5].map((m) => m * power).filter((v) => v <= fits * (1 + 1e-9))) * scale;
}

/** The ruler: the largest 1, 2 or 5 x 10^k millimetres that fits `most` pixels; its box, for the labels. */
function drawRuler(ctx, scale, { left, bottom, most }, colours, font) {
  const width = rulerWidth(scale, most), length = width / scale;
  const colour = colours["--secondary"], write = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3, useGrouping: false });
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
return { TRIAD_AXES, drawForce, drawLeader, drawMoment, drawNode, drawRuler, drawSupport, drawTheory, drawTheoryAxis, drawTriad, momentArc, rulerWidth };
};

modulesOfThePage["scene_pick.js"] = () => {
/*
 * CAE Fundamentals, the web version: what is under a point of the screen. Plain arithmetic over what is drawn.
 */

/** The nearest of the nodes [{id, x, y, depth}] within `reach` pixels; of two at one place, the one in front. */
function nearestNode(point, nodes, reach) {
  let best = null;
  for (const node of nodes) {
    const distance = Math.hypot(node.x - point[0], node.y - point[1]);
    if (distance > reach) continue;
    if (!best || distance < best.distance - 0.5 || (distance < best.distance + 0.5 && node.depth > best.depth)) {
      best = { id: node.id, distance, depth: node.depth };
    }
  }
  return best;
}

/** The nearest of the axes [{id, points: [[x, y, depth]], half (pixels)}] within `reach` pixels of its edge, with where
 *  along the axis the point is (0 to 1). */
function nearestAxis(point, axes, reach) {
  let best = null;
  for (const { id, points, half } of axes) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay, ad] = points[i - 1], [bx, by, bd] = points[i], ux = bx - ax, uy = by - ay;
      const t = Math.max(0, Math.min(1, ((point[0] - ax) * ux + (point[1] - ay) * uy) / (ux * ux + uy * uy || 1)));
      const distance = Math.max(0, Math.hypot(ax + t * ux - point[0], ay + t * uy - point[1]) - half);
      const depth = ad + t * (bd - ad);
      if (distance > reach) continue;
      if (!best || distance < best.distance || (distance === best.distance && depth > best.depth)) {
        best = { id, distance, depth, share: (i - 1 + t) / (points.length - 1) };
      }
    }
  }
  return best;
}

/** The front triangle of a tube over the point: {element, value, depth}. `runs`: trianglesByElement; `elements`: the ones
 *  whose axis is near, so that a picture's thousands of triangles are not all tried; `place(vertex)`: [x, y, depth]. */
function facetAt(point, tube, runs, elements, place) {
  let best = null;
  for (const element of elements) {
    for (const [from, to] of runs.get(element) ?? []) {
      for (let t = from; t < to; t += 3) {
        const corners = [tube.index[t], tube.index[t + 1], tube.index[t + 2]], [p, q, r] = corners.map(place);
        const ux = q[0] - p[0], uy = q[1] - p[1], vx = r[0] - p[0], vy = r[1] - p[1], area = ux * vy - uy * vx;
        if (Math.abs(area) < 1e-9) continue;
        const wx = point[0] - p[0], wy = point[1] - p[1];
        const s = (wx * vy - wy * vx) / area, w = (ux * wy - uy * wx) / area;
        if (s < 0 || w < 0 || s + w > 1) continue;
        const mix = (a, b, c) => a + s * (b - a) + w * (c - a), depth = mix(p[2], q[2], r[2]);
        if (!best || depth > best.depth) best = { element, depth, value: mix(...corners.map((i) => tube.value[i])) };
      }
    }
  }
  return best;
}
return { facetAt, nearestAxis, nearestNode };
};

modulesOfThePage["solver.js"] = () => {
// The Solver: its numbered options at the left, the three cards of what is solved at the right (the received system, the
// constraints, the solution), the steps as they ran over the scene and the word of a solved bench. Every text and every
// cell of a picture comes from web/bridge_solver.py.
const { button, choices } = moduleOf("controls.js");
const { el, icon, svg } = moduleOf("dom.js");
const { line } = moduleOf("math.js");
const { t } = moduleOf("texts.js");

const CARDS = { received: 1, constraints: 2, solution: 3 };       // a card and its group of options: the same step
const STEPS = { storage: 1, method: 2, penalty_exponent: 2, linear_solver: 3, tolerance_exponent: 3 };
const SLIDERS = { method: "penalty_exponent", linear_solver: "tolerance_exponent" };
const FLASH = 700;                                               // ms: the card of an option just changed
let focused = 2, flashing = null, helped = false;

// ---------------------------------------------------------------- the options
function optionsPanel(solver, app) {
  const { options, types } = solver;
  const change = (fields) => {
    focused = STEPS[Object.keys(fields)[0]];
    flash(focused);
    app.ask("options", fields);
  };
  const kind = types.find((one) => one.on);
  const group = (name, items, beside = null) => {
    const option = options[name], slider = options[SLIDERS[name]], step = STEPS[name];
    return el("section", { class: "solver-group", data: { step }, on: linked(step) },
      el("header", {}, el("i", { class: "solver-number", "aria-hidden": "true", text: String(option.number) }), el("h2", { class: "caption", text: option.label }), beside),
      choices({ kind: "options", name, label: option.label, items, value: option.value, disabled: app.busy, onChoose: (value) => change({ [name]: value }) }),
      slider.choices[0].enabled ? decades(SLIDERS[name], slider, app.busy, (value) => change({ [SLIDERS[name]]: value })) : null,
      option.hint ? el("p", { class: "option-hint", text: option.hint }) : null);
  };
  return [
    el("h2", { class: "caption solver-title", text: solver.title }),
    group("method", options.method.choices),
    group("linear_solver", options.linear_solver.choices.filter((one) => kind.solvers.includes(one.value)),
      choices({ kind: "pair", name: "solver-type", label: options.linear_solver.label, items: types.map((one) => ({ value: one.linear_solver, label: one.label, tip: one.tip })),
                value: kind.linear_solver, disabled: app.busy, onChoose: (linear_solver) => change({ linear_solver }) })),
  ];
}

// A factor 10^n, one decade a step: what it is now on top, what each end trades below.
function decades(name, option, disabled, onChoose) {
  const written = (value) => option.choices.find((one) => one.value === Number(value)).label;
  const now = el("output", { for: `slider-${name}`, text: written(option.value) });
  return el("div", { class: "decades" },
    el("div", {}, el("label", { for: `slider-${name}`, text: option.label }), now),
    el("input", { type: "range", id: `slider-${name}`, min: option.choices[0].value, max: option.choices.at(-1).value, step: 1, value: option.value, disabled, "aria-valuetext": written(option.value), data: { key: name },
      on: { input: (event) => { now.textContent = written(event.target.value); event.target.setAttribute("aria-valuetext", now.textContent); },
            change: (event) => { if (Number(event.target.value) !== option.value) onChoose(Number(event.target.value)); } } }),
    el("div", { class: "decades-ends" }, ...option.ends.map((text) => el("small", { text }))));
}

// ---------------------------------------------------------------- the cards
function solverPanel(solver, app) {
  const { received, constraints, solution } = solver.cards;
  const words = (text, look = "", tag = "p") => (text ? el(tag, { class: `solver-note ${look}`, text }) : null);
  const math = (text, look = "") => line(text, { class: `solver-math ${look}`, data: { sideways: "" } });
  const code = (one) => el("button", { type: "button", class: "solver-code", data: { key: `solver-code:${one.source}` }, on: { click: (event) => app.showCode(one, event.currentTarget) } },
    el("span", {}, ...one.link.split(/(?<=_)/).flatMap((piece) => [piece, el("wbr")])));                // a long name breaks at its _
  const storage = solver.options.storage;
  return [
    card("received", received, app,
      el("div", { class: "solver-figure" }, picture(received.picture),
        el("div", {}, math(received.equation, "start"), words(received.counts), words(storage.label, "small"),
          choices({ kind: "pair", name: "storage", label: storage.label, items: storage.choices, value: storage.value, disabled: app.busy,
                    onChoose: (value) => { focused = 1; flash(1); app.ask("options", { storage: value }); } }),
          words(received.bands, "bands"))),
      math(received.assembly, "start small")),
    card("constraints", constraints, app,
      math(constraints.operation),
      el("div", { class: "solver-figure" }, picture(constraints.picture),
        el("div", {}, el("h3", { class: "caption", text: constraints.kicker }), words(constraints.size), words(constraints.legend, constraints.mode))),
      math(constraints.system), words(constraints.caption, "when-room"), math(constraints.reactions), words(constraints.unknowns, "when-room"), words(constraints.shell),
      constraints.motion ? el("p", { class: "solver-row" }, el("span", { text: constraints.motion.name }), el("strong", { class: "penalty", text: constraints.motion.value })) : null,
      code(constraints.code)),
    card("solution", solution, app,
      ...solution.formulas.map((text) => math(text, solution.plot || solution.formulas.length > 2 ? "small" : "")), words(solution.note),
      solution.plot ? convergence(solution.plot) : null, code(solution.code), residual(solution.residual, app)),
  ];
}

function card(name, one, app, ...content) {
  const step = CARDS[name];
  return el("section", { class: "block step-card", data: { step, card: name, lit: String(flashing === step) }, on: linked(step) },
    el("h2", {}, el("button", { type: "button", class: "step-head", "aria-expanded": "true", data: { key: `card:${name}` }, on: { click: () => { focused = step; app.arrange(); } } },
      one.number ? el("i", { text: String(one.number) }) : null, el("span", { text: one.title }), el("small", { text: one.time ?? one.state }))),
    el("div", { class: "step-body" }, ...content), el("p", { class: "solver-note step-summary", text: one.summary }));
}

// The non-zeros of a matrix, one colour a cell, and where one displacement component ends and the next begins.
function picture({ side, size, cells, colours, parts }) {
  const canvas = el("canvas", { width: size, height: size }), draw = canvas.getContext("2d");
  colours.forEach((colour, digit) => {
    draw.fillStyle = colour;
    for (let at = cells.indexOf(String(digit)); at >= 0; at = cells.indexOf(String(digit), at + 1)) draw.fillRect(at % size, Math.floor(at / size), 1, 1);
  });
  const lines = parts.flatMap((share) => [`M${share * side} 0V${side}`, `M0 ${share * side}H${side}`]).join("");
  return el("div", { class: "solver-picture", "aria-hidden": "true", vars: { "--side": `${side}px` } }, canvas,
    lines ? svg("svg", { viewBox: `0 0 ${side} ${side}` }, svg("path", { d: lines })) : null);
}

// The residual of each iteration on a logarithmic axis, and the tolerance it stops at.
function convergence(plot) {
  const at = (share) => ({ "--at": String(share) });
  return el("figure", { class: "convergence", role: "img", "aria-label": plot.said },
    svg("svg", { viewBox: "0 0 1 1", preserveAspectRatio: "none", "aria-hidden": "true" },
      svg("path", { class: "tolerance", d: `M0 ${plot.tolerance.at}H1` }), svg("path", { class: "residuals", d: `M${plot.points.map((point) => point.join(" ")).join("L")}` })),
    el("span", { class: "low", vars: at(0), text: plot.top }), el("span", { class: "low tolerance", vars: at(plot.tolerance.at), text: plot.tolerance.text }), el("span", { class: "end", vars: at(plot.end.at), text: plot.end.text }));
}

function residual({ name, value, help }, app) {
  const said = el("p", { class: "solver-note", id: "residual-help", hidden: !helped, text: help });
  const mark = el("button", { type: "button", class: "help-mark", "aria-label": name, title: help, "aria-expanded": String(helped), "aria-controls": said.id, data: { key: "residual-help" },
    on: { click: () => { helped = !helped; said.hidden = !helped; mark.setAttribute("aria-expanded", String(helped)); app.arrange(); } } }, el("span", { "aria-hidden": "true", text: "?" }));
  return el("div", { class: "solver-residual" }, el("p", { class: "solver-row" }, el("span", { text: name }), mark, el("strong", { data: { solved: String(value !== "—") }, text: value })), said);
}

// ---------------------------------------------------------------- a card and its options answer each other
const lit = (step, on) => { for (const one of document.querySelectorAll(`[data-step="${step}"]`)) one.dataset.lit = String(on || flashing === step); };
const linked = (step) => ({ pointerenter: () => lit(step, true), pointerleave: () => lit(step, false) });

function flash(step) {
  flashing = step;
  lit(step, true);
  setTimeout(() => { if (flashing === step) { flashing = null; lit(step, false); } }, FLASH);
}

// All the cards whole when they fit in the column; else the one in use, without its picture when even it does not fit.
function arrangeSolver(left, right, folds) {
  const cards = [...right.querySelectorAll(".step-card")];
  if (!cards.length) return;
  const show = (compact, tight) => {
    for (const one of cards) {
      const open = !compact || Number(one.dataset.step) === focused;
      Object.assign(one.dataset, { open: String(open), tight: String(open && tight) });
      one.querySelector(".step-head").setAttribute("aria-expanded", String(open));
    }
    left.dataset.compact = String(compact);
  };
  const fits = () => right.scrollHeight <= right.clientHeight;
  show(false, false);
  if (!folds || fits()) return;
  show(true, false);
  if (!fits()) show(true, true);
}

// ---------------------------------------------------------------- over the scene
function stripPanel(strip, name) {
  if (!strip) return [];
  return el("section", { class: "strip", "aria-label": name },
    el("header", {}, el("h2", { class: "caption", text: strip.heading }), strip.time ? el("strong", { text: strip.time }) : null),
    strip.steps.length ? el("ol", {}, ...strip.steps.map((step) => el("li", { data: { done: String(step.done) } }, el("span", { text: step.text }), el("small", { text: step.time })))) : null,
    ...strip.lines.map((text) => el("p", { data: { warning: String(strip.warning) }, text })));
}

function toastPanel(toast, app) {
  if (!toast) return [];
  return el("section", { class: "toast" }, icon("check", "good"), el("div", {}, el("strong", { text: toast.title }), el("small", { text: toast.time })),
    button({ name: "toast-results", label: t("see_results"), look: "main", onPress: () => app.ask("stage", { stage: 2 }) }));
}
return { arrangeSolver, optionsPanel, solverPanel, stripPanel, toastPanel };
};

modulesOfThePage["sound.js"] = () => {
// The sounds of the window, off until the reader turns them on: one at a time, no queue. Which act has a sound is said by Python
// (`sound` of an answer) and by the guides; which of two gives way is the window's rule (cae_lab/shared/cues.py), its table in sounds/.
const { el, icon } = moduleOf("dom.js");

// The rule alone, for a table {burst, cues: {name: [seconds, priority]}}; times in seconds
function cueRule({ burst, cues }) {
  let last, cue, until, priority;
  const forget = () => { [last, cue, until, priority] = [-Infinity, null, 0, 0]; };
  forget();
  return {
    forget,
    allows: (name, now) => Object.hasOwn(cues, name) && !(now - last < burst && (cues[name][1] === 1 || name === cue)) && !(now < until && cues[name][1] < priority),
    played(name, now) { [last, cue, until, priority] = [now, name, now + cues[name][0], cues[name][1]]; },
  };
}

// words(): {on, off}, what a press does; remember(on), started: as the reader left it; a sound that fails is silence
function createSounds({ words, remember, started }) {
  let on = false, ready = null, playing = null;          // ready: a promise of {context, rule, buffers}, or of null

  async function load() {
    const context = new AudioContext(), table = await fetch("sounds/sounds.json").then((answer) => answer.json());
    const buffers = await Promise.all(Object.keys(table.cues).map(async (name) => [name, await context.decodeAudioData(await (await fetch(`sounds/${name}.wav`)).arrayBuffer())]));
    return { context, rule: cueRule(table), buffers: new Map(buffers) };
  }
  const stop = () => { playing?.stop(); playing = null; };

  function turn(next) {
    on = next;
    if (on) ready ??= load().catch(() => { ready = null; return null; });
    else { stop(); ready?.then((player) => player?.rule.forget()); }
    for (const button of document.querySelectorAll(".sound-button")) dress(button);
  }

  async function play(name) {
    if (!on || !name) return;
    const asked = performance.now(), player = await ready;
    if (!on || !player || performance.now() - asked > 250) return;          // late, it would answer nothing
    const now = asked / 1000;
    if (!player.rule.allows(name, now)) return;
    player.context.resume().catch(() => {});
    stop();
    playing = player.context.createBufferSource();
    playing.buffer = player.buffers.get(name);
    playing.connect(player.context.destination);
    playing.start();
    player.rule.played(name, now);
  }

  function dress(button) {
    const text = on ? words().off : words().on;
    button.replaceChildren(icon(on ? "sound-on" : "sound-off"));
    button.title = text;
    button.setAttribute("aria-label", text);
    button.setAttribute("aria-pressed", String(on));
    return button;
  }
  // One switch for the page, on the bar and in the head of each guide
  const button = () => dress(el("button", { type: "button", class: "sound-button", data: { key: "sound" }, on: { click: () => { turn(!on); remember(on); } } }));

  if (started) turn(true);
  return { play, button };
}
return { createSounds, cueRule };
};

modulesOfThePage["texts.js"] = () => {
// The page's own words (texts.json), in the language the reader chose.
let table = {};
let language = "en";
const LANGUAGES = ["pt_BR", "en", "es"];
const TAGS = { pt_BR: "pt-BR", en: "en", es: "es" };       // as HTML names them

const loadTexts = (texts) => { table = texts; };
const currentLanguage = () => language;

function setLanguage(code) {
  language = LANGUAGES.includes(code) ? code : "en";
  document.documentElement.lang = TAGS[language];
}

const browserLanguage = () => ({ pt: "pt_BR", es: "es" }[(navigator.language || "").toLowerCase().split("-")[0]] ?? "en");

// The text of a key, its {gaps} filled.
function t(key, values = {}) {
  const text = table[language]?.[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (gap, name) => values[name] ?? gap);
}

// The text of a key that may not exist (a symbol of a quantity), or null.
const maybe = (key) => table[language]?.[key] ?? null;
return { LANGUAGES, browserLanguage, currentLanguage, loadTexts, maybe, setLanguage, t };
};

modulesOfThePage["triad.js"] = () => {
// The global axes seen by the camera of a scene, at its corner: a head or a negative end looks along its axis, the ball
// brings the isometric view back; above it, the fit and the isometric view. The one of the window: cae_lab/gui/navigation.py.
const { el, icon, svg } = moduleOf("dom.js");

const LENGTH = 40, NEGATIVE = 0.45, ORIGIN = [78, 88], HIDDEN = 22;
const AXES = [["X", "Right", "Left"], ["Y", "Back", "Front"], ["Z", "Top", "Bottom"]];

// words: {isometric, fit, axes: {Right: "...", ...}}; onView(name): a view of camera.js, or "Fit"
function createTriad({ words, onView }) {
  const picture = svg("svg", { viewBox: "0 0 158 160", width: 158, height: 160, "aria-hidden": "true" });
  const tool = (name, label, picture) => el("button", { type: "button", class: "triad-tool", title: label, "aria-label": label, on: { click: () => onView(name) } }, icon(picture));
  const box = el("div", { class: "triad", data: { overScene: "" }, on: { pointerdown: (event) => event.stopPropagation(), pointermove: (event) => event.stopPropagation() } }, picture, tool("Fit", words.fit, "fit"), tool("Isometric", words.isometric, "home"));
  const handle = (at, view, ...shapes) => svg("g", { class: "triad-handle", on: { click: () => onView(view) } }, svg("title", { text: words.axes?.[view] ?? view }),
    svg("circle", { class: "triad-reach", cx: at[0], cy: at[1], r: 13 }), ...shapes);

  function draw(axes) {
    const seen = AXES.map(([name, positive, negative], i) => ({ name, positive, negative, x: axes[0][i] * LENGTH, y: axes[1][i] * LENGTH, depth: axes[2][i] }))
      .filter((axis) => Math.hypot(axis.x, axis.y) >= HIDDEN * LENGTH / 46).sort((a, b) => a.depth - b.depth);
    picture.replaceChildren(...seen.map(({ name, positive, negative, x, y }) => {
      const [ox, oy] = ORIGIN, long = Math.hypot(x, y), u = x / long, v = y / long, head = [ox + x, oy + y], base = [head[0] - 11 * u, head[1] - 11 * v];
      const tail = [ox - x * NEGATIVE, oy - y * NEGATIVE];
      return svg("g", { class: `triad-${name.toLowerCase()}` },
        svg("path", { class: "triad-back", d: `M${ox} ${oy}L${tail}` }),
        handle(tail, negative, svg("circle", { class: "triad-tail", cx: tail[0], cy: tail[1], r: 3.5 })),
        svg("path", { class: "triad-line", d: `M${ox} ${oy}L${base}` }),
        handle(head, positive, svg("path", { class: "triad-head", d: `M${head}L${base[0] - 5 * v} ${base[1] + 5 * u}L${base[0] + 5 * v} ${base[1] - 5 * u}Z` }),
          svg("text", { x: head[0] + 11 * u, y: head[1] + 11 * v + 4.5, text: name })));
    }), handle(ORIGIN, "Isometric", svg("circle", { class: "triad-ball", cx: ORIGIN[0], cy: ORIGIN[1], r: 6 })));
  }
  return { box, draw };
}
return { createTriad };
};

modulesOfThePage["validation.js"] = () => {
// The validation's column: the solution of the bench beside the analytical one, in one page. The verdict, a row for each
// quantity with its largest relative error, the two values where the chosen one differs most, the hypotheses of the
// theory. A (?) opens one panel: the note of the case, or the formulas of a quantity. Every text comes from
// web/bridge_validation.py.
const { el, icon } = moduleOf("dom.js");
const { line, written } = moduleOf("math.js");

const NOTE = "note";                              // the (?) of the verdict; that of a row is its quantity

function validationPanel(column, app) {
  const { heads, theory, largest } = column;
  const inside = app.mode !== "desktop";                 // with no room beside the column, a panel opens under its (?)
  const help = (key, label) => el("button", { type: "button", class: "help-mark", "aria-label": label, title: label, "aria-expanded": String(app.help === key), data: { key: `help:${key}` },
    on: { click: () => app.toggleHelp(key) } }, el("span", { "aria-hidden": "true", text: "?" }));
  const panel = (key) => (inside && app.help === key ? el("div", { class: "note-inside" }, ...notePanel(column, key)) : null);
  return [el("section", { class: "validation verdict", data: { agrees: String(column.agrees) } },
    el("div", { class: "verdict-line" }, el("h2", {}, column.agrees ? icon("check") : null, el("span", { text: column.verdict })), help(NOTE, heads.note)),
    panel(NOTE),
    column.stiffness ? el("p", { class: "stiffness", text: column.stiffness }) : null,
    el("hr"),
    el("div", { class: "error-head caption" }, ...heads.errors.map((text) => el("span", { text }))),
    el("ul", { class: "errors" }, ...column.rows.map((row) => el("li", {},
      el("div", { class: "error-row", data: { on: String(row.on) } },
        el("button", { type: "button", class: "error-choice", "aria-pressed": String(row.on), "aria-label": `${row.label} · ${row.error} %`, data: { key: `compared:${row.quantity}` }, on: { click: () => app.ask("field", row.shows) } }),
        el("i", { class: "symbol", "aria-hidden": "true", text: row.symbol }), el("span", { "aria-hidden": "true", text: row.label }), row.help ? help(row.quantity, row.help) : null,
        el("output", { "aria-hidden": "true", class: row.agrees ? "good" : "missing", text: row.error })),
      panel(row.quantity)))),
    column.zeros ? el("p", { class: "aside", text: column.zeros }) : null,
    el("hr"),
    ...(largest ? [el("h3", { class: "caption", text: heads.largest }), pair(largest),
      el("button", { type: "button", class: "link", text: largest.link, data: { key: "largest" }, on: { click: () => app.visit(largest) } }), el("hr")] : []),
    el("h3", { class: "caption", text: heads.theory }), el("strong", { text: theory.name }),
    el("ul", { class: "lines" }, ...theory.hypotheses.map((text) => el("li", { text }))))];
}

// The two values as bars on one scale: the difference between them is that of their lengths.
function pair({ bars, zero }) {
  return el("dl", { class: "pair-bars" }, ...bars.map(({ name, text, span: [from, to] }, index) => el("div", { class: index ? "analytical" : "cae" },
    el("dt", { text: name }),
    el("i", { class: "pair-track", "aria-hidden": "true" }, el("i", { vars: { left: `${100 * from}%`, width: `${100 * (to - from)}%` } }), zero === null ? null : el("b", { vars: { left: `${100 * zero}%` } })),
    el("dd", { text }))));
}

// What a (?) opens.
function notePanel(column, key) {
  if (key === NOTE) return column.note.map((text, index) => (index ? el("p", { class: index === 1 ? "note-lead" : null, text }) : el("h3", { text })));
  const topic = column.topics[key];
  if (!topic) return [];
  return [el("h3", { text: topic.title }),
    ...topic.formulas.map((source) => el("p", { class: "note-formula", data: { sideways: "" } }, ...written(source))),
    topic.symbols.length ? el("hr") : null,
    el("dl", { class: "note-symbols" }, ...topic.symbols.map((one) => el("div", { data: { coordinate: String(one.coordinate) } }, el("dt", {}, line(`$${one.symbol}$`)), el("dd", { text: one.text }), el("dd", { text: one.value })))),
    topic.note ? el("p", { class: "aside", text: topic.note }) : null].filter(Boolean);
}

// The panel beside the column, level with its (?), inside the scene; a formula wider than it is written smaller.
function placeNote(slot, column, key) {
  if (!slot.firstChild || slot.hidden) return;
  for (const formula of slot.querySelectorAll(".note-formula")) {
    formula.style.fontSize = "";
    const wide = formula.scrollWidth, room = formula.clientWidth;
    if (wide > room) formula.style.fontSize = `${Math.floor(0.97 * 10 * parseFloat(getComputedStyle(formula).fontSize) * room / wide) / 10}px`;
  }
  const area = slot.parentElement.getBoundingClientRect(), mark = column.querySelector(`[data-key="${CSS.escape(`help:${key}`)}"]`)?.getBoundingClientRect();
  const centre = mark ? mark.top + mark.height / 2 - area.top : area.height / 2, room = area.height - 32;
  slot.style.maxHeight = `${room}px`;
  slot.style.top = `${Math.max(16, Math.min(Math.max(16, centre - 20), area.height - slot.offsetHeight - 16))}px`;
}
return { NOTE, notePanel, placeNote, validationPanel };
};

modulesOfThePage["wire.js"] = () => {
// The wire to Python: one request at a time to the worker, the next ones in a queue. It knows nothing of the page.
//
//   const wire = createWire({makeWorker, onState, onReply, now});
//   wire.start()             a new worker (the old one ends, its requests with it)
//   wire.ask(op, fields)     queues a request; false when it repeats the last one in line
//
// onState()                         something of `wire.state` changed
// onReply(request, reply, arrays)   an answer that still counts
//
// state.phase: "idle" | "loading" | "ready" | "failed" (the start failed) | "stopped" (it died after it had started)

const REPEAT_MS = 350;                                   // the second tap of a double tap comes within this time
const REPEATABLE = new Set(["read", "drag", "guide", "results", "chapter", "field", "object.change", "language", "boot", "open"]);

const MOVES = new Set(["pull", "descend"]);

function createWire({ makeWorker, onState, onReply, now = () => performance.now() }) {
  let worker = null;
  let version = null;
  let nextId = 1;
  let queue = [];
  let current = null;                                    // the request in the worker: {id, op, fields, since, progress}
  let revision = -1;                                     // of the last accepted view
  let last = { key: "", at: -Infinity };
  const state = { phase: "idle", fraction: 0, error: "", current: null };

  const changed = (fields) => { Object.assign(state, fields, { current }); onState(state); };
  const keyOf = (op, fields) => op + JSON.stringify(fields);

  function start() {
    stop();
    changed({ phase: "loading", fraction: 0, error: "" });
    worker = makeWorker();
    const mine = worker;
    worker.onmessage = (event) => { if (mine === worker) receive(event.data); };
    worker.onerror = (event) => {
      event.preventDefault?.();
      if (mine === worker) die(event.message || "");
    };
    worker.onmessageerror = () => { if (mine === worker) die(""); };
    worker.postMessage({ type: "start" });
  }

  function stop() {
    if (worker) worker.terminate();
    worker = null;
    queue = [];
    current = null;
    revision = -1;
    last = { key: "", at: -Infinity };
  }

  function die(error) {
    const phase = state.phase === "loading" ? "failed" : "stopped";
    stop();
    changed({ phase, error });
  }

  function receive(message) {
    if (message.type === "loading") changed({ fraction: message.fraction });
    else if (message.type === "ready") { version = message.version; changed({ phase: "ready", fraction: 1 }); next(); }
    else if (message.type === "failed") die(message.error);
    else if (message.type === "post") progress(JSON.parse(message.text));
    else if (message.type === "reply") reply(JSON.parse(message.text), message.arrays);
  }

  function ask(op, fields = {}) {
    const key = keyOf(op, fields);
    const before = queue.at(-1) ?? current;              // the last alone: A, B, A ends in A
    if (before && keyOf(before.op, before.fields) === key && fields.act !== "turn") return false;       // two turns are two
    if (!REPEATABLE.has(op)) {
      if (last.key === key && now() - last.at < REPEAT_MS) return false;
      last = { key, at: now() };
    }
    if (op === "read" || op === "guide") queue = queue.filter((request) => request.op !== op);
    if (op === "results") queue = queue.filter((request) => request.op !== op || !("value" in request.fields));     // only the last value under the pointer
    if (op === "chapter" && MOVES.has(fields.act)) queue = queue.filter((request) => request.op !== op || request.fields.act !== fields.act);     // only where the hand is now
    if (op === "drag" && fields.act === "move") queue = queue.filter((request) => request.op !== op || request.fields.act !== "move");
    queue.push({ id: nextId++, op, fields, since: 0, progress: null });
    next();
    return true;
  }

  function next() {
    if (state.phase !== "ready" || current || queue.length === 0) return;
    current = queue.shift();
    current.since = now();
    const { id, op, fields } = current;
    worker.postMessage({ type: "ask", text: JSON.stringify({ v: version, id, op, ...fields }) });
    changed({});
  }

  function progress(message) {
    if (!current || message.id !== current.id) return;
    current.progress = message.progress;
    changed({});
  }

  function reply(answer, arrays) {
    if (!current || answer.id !== current.id) return;    // of a request that no longer exists
    const request = current;
    current = null;
    // A reading of a model already changed, or about to change, is not shown.
    const late = request.op === "read"
      ? answer.revision !== revision || request.fields.revision !== revision || queue.some((other) => other.op !== "read")
      : answer.revision < revision;
    if (!late) {
      if (request.op !== "read" && answer.view) revision = answer.revision;
      onReply(request, answer, arrays);
    }
    changed({});
    next();
  }

  return {
    state, start, stop, ask,
    // The requests asked and not answered whose name begins with `prefix`.
    pending: (prefix = "") => queue.concat(current ? [current] : []).filter((request) => request.op.startsWith(prefix)).length,
    revision: () => revision,
  };
}
return { createWire };
};

moduleOf("app.js");
