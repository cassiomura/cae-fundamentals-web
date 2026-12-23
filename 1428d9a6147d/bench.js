// The bench around the scene: its head, the three stages, the lists of the Pre-processing, the foot with the main button.
import { button, choices, iconButton, toggle } from "./controls.js";
import { el, icon } from "./dom.js";
import { elementPicture } from "./element.js";
import { openMenu } from "./menu.js";
import { isThick } from "./palette.js";
import { qualityBox } from "./quality.js";
import { t } from "./texts.js";

export function headPanel(bench, app) {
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

export function stagesPanel(bench, app) {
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
export function listsPanel(bench, app) {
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
export function footPanel(bench, app) {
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

export const statusPanel = (bench) => bench.status.map((text) => el("span", { text }));

// Over the scene: the drawer's button; a phone, which has no axes to press, chooses the view here.
export function sceneTools(bench, app, hasColumn) {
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
export function guideButton(bench, app) {
  if (bench.stage === 1 || (bench.card && app.mode !== "desktop") || (bench.stage === 2 && !bench.field)) return [];
  const label = t(bench.stage === 0 ? "guide" : "results_guide");
  const way = button({ name: "guide", label, tip: t(bench.stage === 0 ? "guide_tip" : "results_guide_tip"), look: "accent", picture: "book", disabled: !app.guided, onPress: app.openGuide });
  way.setAttribute("aria-label", label);            // a short screen shows only the book
  return [way];
}

export function drawerHead(close) {
  return el("div", { class: "drawer-head" }, el("h2", { text: t("details") }), iconButton({ name: "drawer-close", label: t("close"), picture: "close", look: "square bare", onPress: close }));
}
