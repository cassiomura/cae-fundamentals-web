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

export function createWire({ makeWorker, onState, onReply, now = () => performance.now() }) {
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
