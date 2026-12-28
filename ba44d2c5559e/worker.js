// The Web Worker that runs the bench in Python: Pyodide and NumPy, then app.zip (the engine, the plain part of the LAB
// and bridge.py). Every number comes from that code. The messages are in web/README.md, "The wire", and below:
//   page to worker    {type: "start"}: tell how the start goes, {type: "ask", text}
//   worker to page    {type: "loading", stage, fraction}, {type: "ready", version}, {type: "failed", error},
//                     {type: "post", text}, {type: "reply", text, arrays: {name: TypedArray}}
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.29.5/full/";
const VERSION = Number("5");
const APP = "/app";
let bridge = null;
let stage = null;                                        // the last one said: the page may begin to listen after it

const loading = (name, fraction) => {
  stage = { type: "loading", stage: name, fraction };
  postMessage(stage);
};

async function download(address) {
  const response = await fetch(address);
  if (!response.ok) throw new Error(address + ": " + response.status);
  return response.arrayBuffer();
}

async function start() {
  let pyodide, zip;
  try {
    loading("python", 0.05);
    const program = download("app.zip");                 // beside Python's own files, not after them; so is NumPy
    program.catch(() => {});                             // its failure is said below, by the await
    importScripts(PYODIDE + "pyodide.js");
    loading("python", 0.2);
    // Its library from here, already compiled (web/python/make.py): compiled from text at each visit, it took a third of the start
    pyodide = await loadPyodide({ indexURL: PYODIDE, stdLibURL: new URL("python/python_stdlib.zip", location.href).href, packages: ["numpy"] });
    loading("app", 0.8);
    zip = await program;
  } catch (error) {
    throw new Error("download: " + (error?.message ?? error));     // the page says "no connection"
  }
  pyodide.unpackArchive(zip, "zip", { extractDir: APP });
  pyodide.runPython("import sys; sys.path.insert(0, '" + APP + "')");
  bridge = pyodide.pyimport("bridge").Bridge((text) => postMessage({ type: "post", text }));
}

// A NumPy array copied out of WebAssembly's memory, so that it can be handed to the page.
function copied(array) {
  const buffer = array.getBuffer();
  try {
    const length = buffer.nbytes / buffer.itemsize;
    return buffer.data.slice(buffer.offset, buffer.offset + length);
  } finally {
    buffer.release();
  }
}

function answer(request) {
  const result = bridge.handle(request);
  const arrays = {};
  const table = result.get(1);
  try {
    if (table) {
      const names = table.keys();
      for (const name of names) {
        const array = table.get(name);
        arrays[name] = copied(array);
        array.destroy();
      }
      names.destroy();
    }
    const buffers = Object.values(arrays).map((array) => array.buffer);
    postMessage({ type: "reply", text: result.get(0), arrays }, buffers);
  } finally {
    table?.destroy?.();
    result.destroy();
  }
}

const started = start();                                 // at once: start.js makes this worker before the page is there
started.catch(() => {});                                 // its failure is said when the page listens, below

onmessage = async ({ data }) => {
  try {
    if (data.type === "start") {
      if (stage) postMessage(stage);
      await started;
      postMessage({ type: "ready", version: VERSION });
    } else if (data.type === "ask") {
      answer(data.text);
    }
  } catch (error) {                                      // `handle` never raises: here Python itself is gone
    postMessage({ type: "failed", error: String(error?.message ?? error) });
  }
};
