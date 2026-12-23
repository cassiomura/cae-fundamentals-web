/*
 * CAE Fundamentals, the web version: the gestures of the scene. One finger or the left button drags what take() accepts and
 * else turns, as the middle button does; two fingers or the right button move, a pinch or the wheel zooms about the point, a tap or a click picks; the arrows turn, + and - zoom.
 * It says what the hand did ({take, drag, drop, cancel, turnFrom, turn, move, zoom,
 * tap, hover, step, pick, fit, leave}); scene.js decides what it means.
 */

const CLICK = { mouse: 5, touch: 9, pen: 7 };     // pixels a press may move and still be a click
const STEP = 24;                                  // pixels of a drag that an arrow key stands for
const ZOOM_STEP = 1.12;                           // a notch of the wheel, a press of + or -

export function listen(element, signal, hand) {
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
