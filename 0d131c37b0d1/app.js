// The page: it keeps the last view Python sent, draws it, and sends what the reader does. It computes nothing.
//
// Before Python is ready the views come from start.json (what the bridge answers to a new reader, written with the
// site): the cover, the phases and the scenes work at once, and "Generate system" waits for its turn.
import { drawerHead, headPanel, footPanel, listsPanel, sceneTools, stagesPanel, statusPanel } from "./bench.js";
import { cardPanel, nodeName } from "./card.js";
import { choices } from "./controls.js";
import { coverPage } from "./cover.js";
import { el, show } from "./dom.js";
import { recall, remember } from "./memory.js";
import { closeMenu } from "./menu.js";
import { LIMITS, meter, noticeOf, noticePanel } from "./notice.js";
import { benchPicture } from "./picture.js";
import { fieldPanel, legendPanel, resultPanel } from "./results.js";
import { optionsPanel, solverPanel } from "./solver.js";
import { browserLanguage, currentLanguage, LANGUAGES, loadTexts, setLanguage, t } from "./texts.js";
import { createWire } from "./wire.js";

const slot = (id) => document.getElementById(id);
const slots = Object.fromEntries(["bar", "cover", "bench", "head", "stages", "scene", "scene-area", "scene-tools", "legend", "panels", "card", "left",
                                  "right", "notice", "foot", "status", "how-to", "said", "warned"].map((id) => [id, slot(id)]));
const phoneScreen = matchMedia("(max-width: 719px)");
const drawerScreen = matchMedia("(max-width: 1199px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const page = {
  view: null, arrays: null, start: {},
  chosen: { bench: "Beam2", phase: "beam_axial" },       // on the cover
  where: null,                                           // the bench the reader is in: {bench, phase}
  arriving: false,                                       // the first answers of a new worker: shown together
  waiting: false,                                        // "Generate system" was asked before Python was ready
  error: null, dismissed: null, patient: false, revived: null, deaths: 0,
  draft: null, at: 0,                                    // the open object with what was just picked; the piece the arrows are on
  drawer: false, fieldOpen: false, animating: false, unsupported: false,
};
let scene = null, stage3d = null, timers = [], pressed = false, late = false;

const mode = () => (phoneScreen.matches ? "phone" : drawerScreen.matches ? "drawer" : "desktop");
const bench = () => page.view?.bench ?? null;
const live = () => wire.state.phase === "ready" && !page.arriving;

// ---------------------------------------------------------------- the wire
const wire = createWire({
  makeWorker: () => new Worker("worker.js"),
  onState: (state) => {
    if (state.phase === "stopped") revive();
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
  if (request.op === "read") {
    if (answer.ok && answer.reading) { scene?.setReading(answer.reading); page.reading = answer.reading; }
    return;
  }
  if (answer.snapshot) remember("snapshot", answer.snapshot);
  if (answer.view) {
    page.view = answer.view;
    if (!answer.view.bench?.field) page.arrays = null;
    else if (Object.keys(arrays ?? {}).length > 0) page.arrays = arrays;
  }
  if (request.op === "boot") {
    // A tab that came back: where the browser's history says it was, on the cover or in the bench
    if (answer.view?.surface === "bench" && !page.where && history.state?.bench) page.where = placeOf(answer.view);
    if (answer.view?.surface === "bench" && !page.where) wire.ask("home", { language: currentLanguage() });
    if (page.where) wire.ask("open", { language: currentLanguage(), ...page.where });
    if (page.waiting) wire.ask("prepare", { language: currentLanguage() });
  }
  if (page.arriving && wire.pending() === 0) { page.arriving = false; page.waiting = false; page.revived = null; }
  if (page.arriving) return;
  page.deaths = 0;
  if (answer.view) arrive();
  if (!answer.ok && answer.error?.code !== "stale") page.error = answer.error;
  else if (page.error?.code !== "scene") page.error = null;            // a scene that did not open is still so
  if (!answer.ok && page.error) say(page.error.text, true);
  const now = bench();
  if (answer.ok && request.op === "prepare" && now?.prepare.done && now.stage === 0) ask("stage", { stage: 1 });
  if (answer.ok && request.op === "solve") say(t("solved"));
  if (request.op === "validate" && answer.ok && now?.validation?.on) { page.drawer = true; say(now.validation.verdict); }
}

// What the page keeps beside the view, once a view is shown.
function arrive() {
  const now = bench();
  page.where = page.view.surface === "bench" ? placeOf(page.view) : null;
  if (now) page.chosen = { ...page.where };
  if (wire.pending("object.change") === 0) page.draft = now?.card ?? null;
  if (!now?.field?.factor) page.animating = false;
  if (now?.stage !== 2) page.fieldOpen = false;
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
  page.view = { ...page.view, bench: { ...now, stage: 0, solver: null, field: null, validation: null, prepare: { ...now.prepare, done: false, steps: [] },
    stages: now.stages.map((stage, index) => ({ ...stage, state: index === 0 ? "current" : "locked" })) } };
}

// ---------------------------------------------------------------- what the reader does
const startView = (place) => page.start[currentLanguage()]?.[place ? `${place.bench}/${place.phase}` : "cover"] ?? null;

function open(place) {
  closeMenu();
  page.error = null;
  page.chosen = place;
  if (live()) { ask("open", place); return; }
  if (!startView(place)) return;
  page.where = place;
  page.waiting = false;
  page.view = startView(place);
  page.arrays = null;
  arrive();
  render();
}

function home() {
  closeMenu();
  if (live()) { ask("home"); return; }
  page.where = null;
  page.waiting = false;
  page.view = startView(null) ?? page.view;
  arrive();
  render();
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
  if (live()) ask("language");
  else page.view = startView(page.where) ?? page.view;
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
  if (!now || !target || !live()) { if (!target) scene?.setReading(null); return; }
  if (now.stage !== 0) return;                           // in the results the scene asks for the value itself (onRead)
  if (page.draft) {
    const id = page.draft.picks === "nodes" ? target.node : target.element;
    if (id !== undefined) pick(id);
    return;
  }
  const there = now.marks.badges.filter((badge) => target.node !== undefined && badge.nodes.includes(target.node));
  if (there.length > 0) ask("object.open", { object: there[0].object });
}

function readAt(target) {
  if (!target) { scene?.setReading(null); return; }
  const now = bench();
  if (!live() || now?.stage !== 2 || !now.field) return;
  ask("read", { revision: wire.revision(), value: target.value ?? null, ...(target.node === undefined ? { element: target.element } : { node: target.node }) });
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
addEventListener("popstate", () => { if (!history.state?.bench && page.where) home(); });
function goHome() {
  if (history.state?.bench) history.replaceState(null, "");
  home();
}

// ---------------------------------------------------------------- "How it works"
let explained = null;
async function howTo() {
  const phase = bench()?.phase;
  if (!phase || explained) return;
  const language = currentLanguage();
  try {
    const [{ mountHowTo }, answer] = await Promise.all([import("./howto.js"), fetch(`scenes/${phase}.json`)]);
    if (!answer.ok) throw new Error(String(answer.status));
    const told = await answer.json();
    if (explained || bench()?.phase !== phase) return;       // asked twice, or the reader went elsewhere
    explained = mountHowTo(slots["how-to"], { scene: told, language, reducedMotion: calm.matches, onClose: () => { explained?.dispose(); explained = null; } });
  } catch {
    page.error = { code: "page", text: t("how_to_failed") };
    render();
  }
}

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

function drawScene(now) {
  if (page.unsupported || stage3d === null) {
    show(slots.scene, [now.bench, now.phase, now.marks, currentLanguage()], () => benchPicture(now, t("picture_of", { phase: now.phase_title })));
    return;
  }
  if (!scene) {
    try {
      slots.scene.replaceChildren();
      slots.scene.hidden = true;                         // the still picture gives its place
      scene = stage3d(slots["scene-area"], { onPick, onRead: readAt, reducedMotion: calm.matches, texts: () => ({ scene: t("scene"), scene_help: t("scene_help") }) });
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
  scene.setAnimation(page.animating);
  const marked = { nodes: [], elements: [] };
  const card = page.draft;
  if (now.stage === 0 && card && !card.rest) {
    marked[card.picks] = [...card.picked];
    const pieces = card.picks === "nodes" ? now.mesh.nodes : now.mesh.elements;
    marked.current = { kind: card.picks, id: pieces[page.at]?.id };
    if (!marked[card.picks].includes(marked.current.id)) marked[card.picks].push(marked.current.id);
  } else if (page.pointed) marked.nodes = [page.pointed];
  const text = JSON.stringify(marked);
  if (text !== page.marked) { page.marked = text; scene.highlight(marked); }
}

// ---------------------------------------------------------------- the picture of the page
function languageControl() {
  return choices({ kind: "segments language", name: "language", label: t("language"), value: currentLanguage(),
                   items: LANGUAGES.map((code) => ({ value: code, label: t(`language_${code}`) })), onChoose: chooseLanguage });
}

function render() {
  if (pressed) { late = true; return; }                  // never under a finger: the button it is on must stay
  const now = bench();
  const wide = mode();
  document.body.dataset.mode = wide;
  const state = wire.state;
  const surface = page.view?.surface ?? "cover";
  slots.cover.hidden = surface !== "cover" || !page.view;
  slots.bench.hidden = surface !== "bench";
  document.body.dataset.surface = surface;
  show(slots.bar, [currentLanguage(), progressOf()], barPanel);
  const elapsed = state.current ? performance.now() - state.current.since : 0;
  plan(state.current, elapsed);
  const notice = noticeOf({ unsupported: page.unsupported, wire: state, arriving: page.arriving, waiting: page.waiting, revived: page.revived, error: page.error, elapsed,
                            patient: page.patient, mode: wide, message: page.draft && now?.message?.kind === "info" ? null : now?.message, dismissed: page.dismissed });
  if (surface === "cover" && page.view) {
    show(slots.cover, [currentLanguage(), page.view.cover, page.chosen, notice], () => coverPage(page.view.cover, page.chosen, {
      choose: (chosen) => { page.chosen = chosen; render(); keepStop(); }, open, status: coverStatus(notice) }));
    return;
  }
  if (!now) return;
  const busy = wire.pending("prepare") + wire.pending("solve") + wire.pending("validate") > 0;
  const app = { mode: wide, live: live() && !busy, ready: live(), busy, waiting: page.waiting, unsupported: page.unsupported, ask, open, home: goHome, howTo, prepare, languageControl,
                camera: (name) => scene?.setCamera(name), drawer: page.drawer, toggleDrawer,
                animating: page.animating, animate: () => { page.animating = !page.animating; render(); },
                fieldOpen: page.fieldOpen, toggleField: () => { page.fieldOpen = !page.fieldOpen; render(); } };
  const common = [currentLanguage(), wide, app.live, app.ready, app.busy, app.waiting, app.unsupported];
  const card = now.stage === 0 ? page.draft : null;
  Object.assign(slots.bench.dataset, { stage: now.stage, card: card ? "open" : "closed", drawer: page.drawer && now.stage > 0 ? "open" : "closed" });
  show(slots.head, [common, now.phases, now.phase, now.title], () => headPanel(now, app));
  show(slots.stages, [common, now.stages], () => stagesPanel(now, app));
  show(slots["scene-tools"], [currentLanguage(), wide, now.stage, page.drawer], () => sceneTools(now, app));
  show(slots.legend, [currentLanguage(), wide, now.field?.legend, now.field?.title], () => (now.field && wide !== "phone" ? legendPanel(now.field) : []));
  show(slots.card, [common, card, page.at, now.lists], () => (card ? cardPanel(card, rowOf(now, card), now.mesh, page.at, {
    mode: wide, live: app.live, change, pick, step, close: () => ask("object.close"), remove: () => ask("object.delete", { object: card.object }) }) : []));
  show(slots.left, [common, now.stage, now.stage === 0 ? [now.lists, now.technologies, now.mesh.elements.length, now.phase] : now.stage === 1 ? now.solver?.options
    : [now.field, page.animating, page.fieldOpen]], () => (now.stage === 0 ? listsPanel(now, app) : now.stage === 1 ? (now.solver ? optionsPanel(now.solver, app) : []) : now.field ? fieldPanel(now.field, app) : []));
  show(slots.right, [common, now.stage, now.stage === 1 ? [now.solver, now.prepare] : [now.field, now.validation]],
    () => {
      const shown = now.stage === 1 && now.solver ? solverPanel(now) : now.stage === 2 && now.field ? resultPanel(now) : [];
      return wide === "drawer" && shown.length ? [drawerHead(app.toggleDrawer), ...shown] : shown;
    });
  show(slots.notice, [currentLanguage(), notice], () => noticePanel(notice, act));
  show(slots.foot, [common, now.stage, Boolean(card), now.prepare, now.history, now.solver?.solved, now.solver?.solve, now.validation?.on, now.validation?.offered], () => footPanel(now, app));
  show(slots.status, [currentLanguage(), now.mesh.nodes.length, now.mesh.elements.length], () => statusPanel(now));
  shade();
  slots.right.inert = wide === "drawer" && !page.drawer;
  drawScene(now);
  arriveAt(card, wide);
}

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
    page.goTo = null;
    list?.scrollIntoView({ block: "center" });
    list?.querySelector("button.row")?.focus({ preventScroll: true });
  }
}

function keepStop() {
  slots.cover.querySelector('[data-key="stop:chosen"]')?.focus({ preventScroll: true });
}

// How much of the beams is done: the cover counts its phases, the bench those of its own.
function progressOf() {
  for (const one of page.view?.cover?.benches ?? []) page.done = { ...page.done, [one.bench]: one.phases };
  const now = bench();
  if (now) page.done = { ...page.done, [now.bench]: now.phases };
  const phases = Object.values(page.done ?? {}).flat();
  return { done: phases.filter((phase) => phase.done).length, total: phases.length };
}

function barPanel() {
  const { done, total } = progressOf();
  return [
    el("div", { class: "brand" }, el("img", { src: "icons/app.svg", alt: "", width: "24", height: "24" }), el("span", { text: t("name") })),
    total ? el("div", { class: "progress" }, el("span", { class: "caption", text: t("beam") }),
      el("span", { class: "progress-line", "aria-hidden": "true" }, el("i", { vars: { "--share": String(done / total) } })), el("span", { text: t("done_of", { done, total }) })) : null,
    languageControl(),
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
document.addEventListener("pointerdown", (event) => { pressed = !event.target.closest?.(".scene-stage"); }, true);
for (const name of ["pointerup", "pointercancel"]) {
  addEventListener(name, () => setTimeout(() => { pressed = false; if (late) { late = false; render(); } }, 0), true);
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !event.defaultPrevented && !explained) {
    if (page.draft && bench()?.stage === 0) ask("object.close");
    else if (page.drawer && mode() === "drawer") toggleDrawer();
  }
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.target.matches?.("input") && bench()?.stage === 0) {
    const op = event.key.toLowerCase() === "y" || (event.key.toLowerCase() === "z" && event.shiftKey) ? "redo" : event.key.toLowerCase() === "z" ? "undo" : null;
    if (op && bench().history[op]) { event.preventDefault(); ask(op); }
  }
});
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

async function begin() {
  const read = async (address) => { const answer = await fetch(address); if (!answer.ok) throw new Error(address); return answer.json(); };
  loadTexts(await read("texts.json"));
  setLanguage(recall("language") ?? browserLanguage());
  document.title = t("name");
  page.start = await read("start.json").catch(() => ({}));
  page.view = startView(null);
  render();
  page.unsupported = !(await supported());
  if (!page.unsupported) {
    stage3d = await import("./scene.js").then((module) => module.createScene, (error) => { sceneFailed(error); return null; });
    boot();
    whenIdle(() => {                                     // "How it works" goes on without the network
      import("./howto.js").catch(() => {});
      for (const place of page.start[currentLanguage()]?.cover?.cover.benches[0]?.phases ?? []) fetch(`scenes/${place.phase}.json`).catch(() => {});
    });
  }
  render();
}

const whenIdle = (work) => (window.requestIdleCallback ?? ((later) => setTimeout(later, 2000)))(work);
begin();
