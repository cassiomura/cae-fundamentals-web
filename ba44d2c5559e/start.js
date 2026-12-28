// The first script of the page: Python begins to download and to start while the page itself is still arriving, not after
// it. The worker starts on its own (worker.js) and app.js takes it with the first `makeWorker` of the wire (which leaves
// null here: too late to make one).
if (window.firstWorker === undefined && typeof WebAssembly === "object" && typeof Worker === "function") window.firstWorker = new Worker("worker.js");
