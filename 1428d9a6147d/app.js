// The page: it keeps the last view Python sent, draws it, and sends what the reader does. It computes nothing.
//
// Before Python is ready the views come from start/ (what the bridge answers to a new reader, a file a phase, written with
// the site): the cover, the phases and the scenes work at once, and "Generate system" waits for its turn.
import { openAbout } from "./about.js";
import { drawerHead, guideButton, headPanel, footPanel, listsPanel, sceneTools, stagesPanel, statusPanel } from "./bench.js";
import { cardPanel, nodeName } from "./card.js";
import { createCodeSheet } from "./code_sheet.js";
import { dropdown } from "./controls.js";
import { coverPage, placeOnCard } from "./cover.js";
import { el, show } from "./dom.js";
import { recall, remember } from "./memory.js";
import { project, viewAxes, VIEWS } from "./camera.js";
import { closeMenu } from "./menu.js";
import { LIMITS, meter, noticeOf, noticePanel } from "./notice.js";
import { isThick, palettePanel } from "./palette.js";
import { benchPicture } from "./picture.js";
import { placeHelp, qualityBox, qualityHelp } from "./quality.js";
import { captionPanel, fieldPanel, legendPanel, resultPanel } from "./results.js";
import { createSounds } from "./sound.js";
import { arrangeSolver, optionsPanel, solverPanel, stripPanel, toastPanel } from "./solver.js";
import { browserLanguage, currentLanguage, loadTexts, setLanguage, t } from "./texts.js";
import { NOTE, notePanel, placeNote } from "./validation.js";
import { createWire } from "./wire.js";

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

const sounds = createSounds({ words: () => page.view.bar.sound, remember: (on) => remember("sound", on), started: recall("sound") === true });

// ---------------------------------------------------------------- the wire
const wire = createWire({
  makeWorker: () => new Worker("worker.js"),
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
  wire.ask("boot", { language: currentLanguage(), snapshot: recall("snapshot") });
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
  if (answer.snapshot) remember("snapshot", answer.snapshot);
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
  page.view = view;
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
  remember("language", code);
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
    const [{ mountHowTo }, answer] = await Promise.all([import("./howto.js"), fetch(`scenes/${phase}.json`)]);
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
  const mount = await (stage === 0 ? import("./guide.js").then((one) => one.mountGuide) : import("./results_guide.js").then((one) => one.mountResults)).catch(() => null);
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
  const mount = await import("./chapter.js").then((one) => one.mountChapter).catch(() => null);
  page.theory = false;
  if (!mount) { page.error = { code: "page", text: t("theory_failed") }; render(); return; }
  if (chapter || !live() || page.view?.surface !== "cover") return;
  chapterShown = false;
  chapter = mount(slots.chapter, { ask: (fields) => ask("chapter", fields), mode, reducedMotion: calm.matches, words: { locked: () => t("locked"), close: () => t("close") },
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
  show(slots.bar, [currentLanguage(), page.view?.bar], barPanel);
  const elapsed = state.current ? performance.now() - state.current.since : 0;
  plan(state.current, elapsed);
  const notice = page.held ? null : noticeOf({ unsupported: page.unsupported, wire: state, arriving: page.arriving, waiting: page.waiting, revived: page.revived, error: page.error, elapsed,
                            patient: page.patient, mode: wide, message: now?.message?.kind === "info" && (page.draft || onStrip(now, wide)) ? null : now?.message, dismissed: page.dismissed });
  if (surface === "chapter") return;
  if (surface === "cover" && page.view) {
    show(slots.cover, [currentLanguage(), page.view.cover, page.cards, notice, page.theory], () => coverPage(page.view.cover, page.cards, {
      choose: chooseOnCover, open, openTheory, awaited: page.theory, status: coverStatus(notice) }));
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
  show(slots.head, [common, now.phases, now.phase, now.title], () => headPanel(now, app));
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
    el("div", { class: "brand" }, el("img", { src: "icons/app.svg", alt: "", width: "24", height: "24" }), el("span", { text: t("name") })),
    bar ? el("div", { class: "progress" }, ...bar.families.map((one) => el("div", { class: "family-progress", title: one.tip, role: "img", "aria-label": one.tip, data: { open: String(one.open), family: one.family } },
      el("span", { class: "caption", text: one.title }), el("span", { class: "progress-line" }, el("i", { vars: { "--share": String(one.share) } })), el("span", { class: "progress-text", text: one.text })))) : null,
    bar ? el("div", { class: "bar-tools" }, sounds.button(), languageControl(), el("button", { type: "button", class: "about-button", "aria-label": bar.about.label, title: bar.about.label, data: { key: "about" },
      text: "i", on: { click: () => openAbout(bar.about) } })) : null,
  ];
}

function coverStatus(notice) {
  if (!notice || notice.kind === "info") return null;
  if (notice.kind !== "loading") return noticePanel(notice, act);
  return el("div", { class: "cover-loading" }, meter(notice.fraction), el("p", { text: t("loading_cover") }));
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
  loadTexts(await readJson("texts.json"));
  setLanguage(recall("language") ?? browserLanguage());
  document.title = t("name");
  page.view = await firstView(null);
  firstView({ bench: "Beam2", phase: "beam_axial" });     // the first card, there when the reader opens it
  render();
  page.unsupported = !(await supported());
  if (!page.unsupported) {
    stage3d = await import("./scene.js").then((module) => module.createScene, (error) => { sceneFailed(error); return null; });
    boot();
    whenIdle(() => {                                     // "How it works" goes on without the network
      for (const later of ["./chapter.js", "./howto.js", "./guide.js", "./results_guide.js"]) import(later).catch(() => {});
      const benches = page.view?.cover?.benches ?? [];
      for (const phase of new Set(benches.flatMap((one) => one.phases.map((each) => each.phase)))) fetch(`scenes/${phase}.json`).catch(() => {});
    });
  }
  render();
}

const whenIdle = (work) => (window.requestIdleCallback ?? ((later) => setTimeout(later, 2000)))(work);
begin();
