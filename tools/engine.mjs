// Minimal UCI driver for the bundled Stockfish WebAssembly build, for use from Node.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const ENGINE = fileURLToPath(new URL("../frontend/vendor/stockfish/stockfish-19-lite-single.js", import.meta.url));

export function startEngine() {
  // The vendor script is CommonJS while this package is ES modules, so copy it beside a .cjs name.
  const child = spawn(process.execPath, [prepare()], { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout });
  const send = (command) => child.stdin.write(`${command}\n`);

  /** Returns the top `multipv` moves as [{ move, cp, mate, pv }]. */
  function analyse(fen, { depth = 18, multipv = 2 } = {}) {
    return new Promise((resolve) => {
      const best = [];
      const onLine = (line) => {
        const match = line.match(/multipv (\d+) score (cp|mate) (-?\d+).*? pv (.+)/);
        if (match && !/bound/.test(line)) {
          const value = Number(match[3]);
          const pv = match[4].split(" ");
          best[match[1] - 1] = { move: pv[0], pv, cp: match[2] === "cp" ? value : Math.sign(value) * (10000 - Math.abs(value)), mate: match[2] === "mate" ? value : null };
        }
        if (line.startsWith("bestmove")) { lines.off("line", onLine); resolve(best); }
      };
      lines.on("line", onLine);
      send(`setoption name MultiPV value ${multipv}`);
      send(`position fen ${fen}`);
      send(`go depth ${depth}`);
    });
  }
  send("uci");
  return { analyse, send, quit: () => { send("quit"); child.stdin.end(); } };
}

import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

function prepare() {
  const dir = mkdtempSync(join(tmpdir(), "sf-"));
  const script = join(dir, "stockfish-19-lite-single.cjs");
  copyFileSync(ENGINE, script);
  copyFileSync(join(dirname(ENGINE), "stockfish-19-lite-single.wasm"), join(dir, "stockfish-19-lite-single.wasm"));
  return script;
}
