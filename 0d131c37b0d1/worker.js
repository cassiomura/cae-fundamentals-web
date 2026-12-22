// The Web Worker that runs the bench in Python: Pyodide and NumPy, then app.zip (the engine, the plain part of the LAB
// and bridge.py). Every number comes from that code. The messages are in web/README.md, "The wire", and below:
//   page to worker    {type: "start"}, {type: "ask", text}
//   worker to page    {type: "loading", stage, fraction}, {type: "ready", version}, {type: "failed", error},
//                     {type: "post", text}, {type: "reply", text, arrays: {name: TypedArray}}
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.29.5/full/";
const VERSION = Number("1");
const APP = "/app";
let bridge = null;

const loading = (stage, fraction) => postMessage({ type: "loading", stage, fraction });

async function download(address) {
  const response = await fetch(address);
  if (!response.ok) throw new Error(address + ": " + response.status);
  return response.arrayBuffer();
}

async function start() {
  let pyodide, zip;
  try {
    loading("python", 0.05);
    const program = download("app.zip");                 // beside Python's own files, not after them
    program.catch(() => {});                             // its failure is said below, by the await
    importScripts(PYODIDE + "pyodide.js");
    pyodide = await loadPyodide({ indexURL: PYODIDE });
    loading("numpy", 0.5);
    await pyodide.loadPackage("numpy", { messageCallback: () => {} });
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

onmessage = async ({ data }) => {
  try {
    if (data.type === "start") {
      await start();
      postMessage({ type: "ready", version: VERSION });
    } else if (data.type === "ask") {
      answer(data.text);
    }
  } catch (error) {                                      // `handle` never raises: here Python itself is gone
    postMessage({ type: "failed", error: String(error?.message ?? error) });
  }
};
