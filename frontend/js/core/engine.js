/** Stockfish in a Web Worker. Searches run one at a time; a new request stops the previous one. */
import { onLeave } from "./dom.js";

let worker;
let listener = () => {};
let queue = Promise.resolve();
let generation = 0; // lets a newer request cancel searches that have not started

function start() {
  if (worker) return;
  worker = new Worker("/vendor/stockfish/stockfish-19-lite-single.js");
  worker.onmessage = (event) => listener(String(event.data));
  worker.postMessage("uci");
}

export function stopEngine() {
  generation++;
  worker?.postMessage("stop");
}

/** Scores are from White's point of view. Resolves to [{ uci, pv, cp, mate, depth }]. */
export function analyse(fen, { depth = 16, multipv = 1, onUpdate } = {}) {
  stopEngine();
  const ticket = generation;
  const run = () => new Promise((resolve, reject) => {
    if (ticket !== generation) return resolve([]);
    start();
    const sign = fen.split(" ")[1] === "w" ? 1 : -1;
    const lines = [];
    worker.onerror = () => { worker = undefined; reject(new Error("The engine could not start in this browser.")); };
    listener = (text) => {
      const m = text.match(/depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+).*? pv (.+)/);
      if (m && !/bound/.test(text)) {
        const value = sign * Number(m[4]);
        const pv = m[5].split(" ");
        lines[m[2] - 1] = { depth: Number(m[1]), uci: pv[0], pv, mate: m[3] === "mate" ? value : null, cp: m[3] === "cp" ? value : Math.sign(value) * (10000 - Math.abs(value)) };
        onUpdate?.(lines);
      }
      if (text.startsWith("bestmove")) resolve(lines);
    };
    worker.postMessage(`setoption name MultiPV value ${multipv}`);
    worker.postMessage(`position fen ${fen}`);
    worker.postMessage(`go depth ${depth}`);
  });
  queue = queue.then(run, run);
  return queue;
}

export const formatScore = (line) => (line.mate !== null ? `${line.mate > 0 ? "+" : "−"}M${Math.abs(line.mate)}` : `${line.cp >= 0 ? "+" : "−"}${Math.abs(line.cp / 100).toFixed(2)}`);
export const leaveEngine = () => onLeave(stopEngine);
