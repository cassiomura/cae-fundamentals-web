// What the page says about its own state, one thing at a time, the most urgent first.
import { button } from "./controls.js";
import { el, icon } from "./dom.js";
import { t } from "./texts.js";

export const LIMITS = { desktop: 3000, drawer: 3000, phone: 10000 };          // ms: past them the reader chooses

// What to say now, or null. state: {unsupported, wire, arriving, waiting, error, elapsed, patient, mode, message, picking, dismissed}
export function noticeOf(state) {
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

export function noticePanel(notice, act) {
  if (!notice) return [];
  return el("div", { class: "notice", data: { kind: notice.kind } },
    notice.kind === "computing" ? el("span", { class: "spinner", "aria-hidden": "true" }) : notice.picture ? icon(notice.picture) : null,
    el("div", { class: "notice-words" }, el("p", { text: notice.text }), notice.more ? el("small", { text: notice.more }) : null,
      notice.fraction === undefined ? null : meter(notice.fraction)),
    ...(notice.actions ?? []).map((name) => name === "dismiss"
      ? el("button", { type: "button", class: "square bare", "aria-label": t("close"), data: { key: "notice:dismiss" }, on: { click: () => act(name) } }, icon("close"))
      : button({ name: `notice:${name}`, label: t(LABELS[name]), look: name === "cancel" || name === "forget" ? "plain" : "accent", onPress: () => act(name) })));
}

export function meter(fraction) {
  return el("div", { class: "meter", role: "progressbar", "aria-label": t("loading_name"), "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(100 * fraction)) },
    el("i", { vars: { "--share": String(fraction) } }));
}
