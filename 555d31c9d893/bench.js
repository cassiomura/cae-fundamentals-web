// The bench around the scene: its head, the three stages, the lists of the Pre-processing, the foot with the main button.
import { button, iconButton, toggle } from "./controls.js";
import { el, icon } from "./dom.js";
import { openMenu } from "./menu.js";
import { t } from "./texts.js";

export function headPanel(bench, app) {
  const name = [bench.title, bench.geometry_label].filter(Boolean).join(" · ");
  const phase = el("button", {
    type: "button", class: "phase-button", "aria-haspopup": "menu", "aria-expanded": "false", data: { key: "phase" },
    "aria-label": t("change_phase", { number: bench.phase_number, title: bench.phase_title }),
    on: { click: (event) => openMenu(event.currentTarget, t("phases"), bench.phases.map((one) => ({
      label: `${one.number} · ${one.title}`, note: one.done ? t("done") : "", picture: one.done ? "check" : null,
      current: one.phase === bench.phase, act: () => { if (one.phase !== bench.phase) app.open({ bench: bench.bench, phase: one.phase }); },
    })), app.mode === "phone" ? app.languageControl() : null) },
  }, el("span", { class: "phase-bench", text: `${bench.geometry_label ?? bench.title} · ${bench.nodes_label}` }), el("span", { class: "phase-word", text: t("phase") }),
     el("span", { class: "phase-dots", "aria-hidden": "true" }, ...bench.phases.map((one) => el("i", {
       data: { done: String(one.done), current: String(one.phase === bench.phase) } }))),
     el("span", { class: "phase-name", text: `${bench.phase_number} · ${bench.phase_title}` }), icon("down"));
  return [
    iconButton({ name: "home", label: t("back_to_cover"), picture: "back", onPress: app.home }),
    el("div", { class: "bench-name" }, el("h1", { text: name }), el("p", { text: `${bench.order_label} · ${bench.nodes_label}` })),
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

// The Pre-processing: the mesh with the element's technologies, then the four lists.
export function listsPanel(bench, app) {
  const { nodes, elements } = bench.mesh;
  const mesh = el("section", { class: "block mesh-block" },
    el("div", { class: "row still" }, icon("mesh"), el("span", { class: "row-words" }, el("strong", { text: t("mesh") }),
      el("small", { text: t("mesh_counts", { elements: elements.length, nodes: nodes.length }) }))),
    ...bench.technologies.map((one) => toggle({ name: `technology:${one.name}`, label: one.label, on: one.on, disabled: !app.live || !one.enabled,
      onChange: (on) => app.ask("technology", { name: one.name, on }) })));
  return [mesh, ...bench.lists.map((list) => listBlock(list, app))];
}

function listBlock(list, app) {
  const add = (kind) => app.ask("object.add", { kind });
  const adder = list.add.length === 0 ? null : iconButton({
    name: `add:${list.card}`, label: list.add.length === 1 ? list.add[0].label : t("add_to", { list: list.title }), picture: "plus", look: "square add",
    disabled: !app.live || !list.add.some((item) => item.enabled), "aria-haspopup": list.add.length > 1 ? "menu" : null,
    onPress: (event) => {
      if (list.add.length === 1) add(list.add[0].kind);
      else openMenu(event.currentTarget, list.title, list.add.map((item) => ({ label: item.label, picture: "plus", disabled: !item.enabled, act: () => add(item.kind) })));
    },
  });
  return el("section", { class: "block", data: { list: list.card }, "aria-labelledby": `list-${list.card}` },
    el("div", { class: "block-head" }, el("h2", { id: `list-${list.card}`, text: list.title }), adder),
    el("ul", { class: "rows" }, ...list.rows.map((row) => el("li", { data: { selected: String(row.selected) } },
      el("button", { type: "button", class: "row", disabled: !app.live, data: { key: `object:${row.object}` }, "aria-expanded": String(row.selected),
                     on: { click: () => app.ask(row.selected ? "object.close" : "object.open", row.selected ? {} : { object: row.object }) } },
        el("span", { class: "badge", "aria-hidden": "true", vars: { "--mark": row.colour }, text: row.badge }),
        el("span", { class: "row-words" }, el("strong", { text: row.name }), el("small", { text: row.subtitle, data: { missing: String(!row.complete) } })),
        icon(row.complete ? "check" : "warning", row.complete ? "good" : "missing"),
        el("span", { class: "only-heard", text: row.complete ? t("complete") : t("incomplete") })),
      row.deletable ? iconButton({ name: `delete:${row.object}`, label: t("delete", { name: row.name }), picture: "close", look: "square bare",
                                   disabled: !app.live, onPress: () => app.ask("object.delete", { object: row.object }) }) : null))));
}

// The foot: one main button, what the reader does next; the history beside it while the bench is being built.
export function footPanel(bench, app) {
  const { waiting, busy } = app;
  const main = (name, label, enabled, onPress, extra = {}) => button({ name: "main", label, look: `main ${name}`, disabled: !enabled, onPress, ...extra });
  const history = (op, label) => iconButton({
    name: op, picture: op, label: label ? t(`${op}_step`, { step: label }) : t(op), disabled: !app.live || !label, onPress: () => app.ask(op) });
  if (bench.stage === 0) {
    // Pressed with something missing, it is answered with what is missing, and where: never a button that says nothing
    const first = bench.card ? main("close", t("finish"), app.live, () => app.ask("object.close"))
      : bench.prepare.done ? main("solver", t("to_solver"), true, () => app.ask("stage", { stage: 1 }), { picture: "go" })
      : main("prepare", waiting ? t("prepare_waiting") : t("prepare"), !busy && !waiting && !app.unsupported, app.prepare);
    return [first, el("div", { class: "history" },
      button({ name: "restore", label: t("restore"), look: "quiet", picture: "restore", disabled: !app.live || !(bench.history.undo || bench.history.redo), onPress: () => app.ask("restore") }),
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
  if (!validation.offered) return [main("validate", t("validate"), false, null, { picture: "lock", description: "no-theory" }),
                                   el("p", { class: "foot-note", id: "no-theory", text: validation.reason ?? "" })];
  return [button({ name: "main", label: validation.on ? t("close_validation") : t("validate"), look: validation.on ? "accent wide" : "main",
                   disabled: busy, onPress: () => app.ask("validate", { on: !validation.on }) })];
}

export function statusPanel(bench) {
  return [el("span", { text: t("mesh_counts", { elements: bench.mesh.elements.length, nodes: bench.mesh.nodes.length }) }), el("span", { text: t("units") })];
}

export function sceneTools(bench, app) {
  const views = [["Isometric", t("view_isometric")], ["Front", t("view_front")], ["Top", t("view_top")], ["Right", t("view_right")]];
  return [
    el("button", { type: "button", class: "square", "aria-label": t("views"), title: t("views"), "aria-haspopup": "menu", "aria-expanded": "false", data: { key: "views" },
      on: { click: (event) => openMenu(event.currentTarget, t("views"), views.map(([name, label]) => ({ label, act: () => app.camera(name) }))) } }, icon("view")),
    iconButton({ name: "fit", label: t("fit"), picture: "fit", onPress: () => app.camera("Fit") }),
    app.mode === "drawer" && bench.stage > 0 ? el("button", { type: "button", class: "accent drawer-button", "aria-expanded": String(app.drawer), data: { key: "drawer" },
      on: { click: app.toggleDrawer } }, icon("panel"), el("span", { text: t("details") })) : null,
  ];
}

export function drawerHead(close) {
  return el("div", { class: "drawer-head" }, el("h2", { text: t("details") }), iconButton({ name: "drawer-close", label: t("close"), picture: "close", look: "square bare", onPress: close }));
}
