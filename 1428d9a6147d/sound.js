// The sounds of the window, off until the reader turns them on: one at a time, no queue. Which act has a sound is said by Python
// (`sound` of an answer) and by the guides; which of two gives way is the window's rule (cae_lab/shared/cues.py), its table in sounds/.
import { el, icon } from "./dom.js";

// The rule alone, for a table {burst, cues: {name: [seconds, priority]}}; times in seconds
export function cueRule({ burst, cues }) {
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
export function createSounds({ words, remember, started }) {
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
