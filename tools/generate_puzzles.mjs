// Builds original puzzles from engine-played games: a position qualifies only when exactly one move wins.
// Usage: node tools/generate_puzzles.mjs [count]   -> writes data/puzzles/generated.json
import { writeFileSync } from "node:fs";
import { Chess } from "../frontend/vendor/chessjs/chess.js";
import { startEngine } from "./engine.mjs";

const TARGET = Number(process.argv[2] ?? 60);
const OUT = new URL("../data/puzzles/generated.json", import.meta.url);
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const QUOTA = { "Hanging piece": 0.15, Fork: 0.25, "Mate in 1": 0.15, "Mate in 2": 0.15, "Mate in 3": 0.1, "Winning material": 0.3 };
let seed = 20261222;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

const engine = startEngine();
const puzzles = [];
const uci = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const material = (game, color) => game.board().flat().filter(Boolean)
  .reduce((sum, p) => sum + (p.type === "k" ? 0 : VALUE[p.type] * (p.color === color ? 1 : -1)), 0);
const winsOnlyOnce = ([a, b]) => a && a.cp >= 300 && (!b || b.cp <= 90);

/** Extend the solution while the solver still has a single winning move. */
async function solve(fen) {
  const game = new Chess(fen);
  const color = game.turn();
  const start = material(game, color);
  const solution = [];
  let mate = null;
  for (let ply = 0; ply < 7; ply += 2) {
    const lines = await engine.analyse(game.fen(), { depth: 16, multipv: 2 });
    const unique = mate ? lines[0].mate && !(lines[1]?.mate > 0 && lines[1].mate <= lines[0].mate) : winsOnlyOnce(lines);
    if (!unique) break;
    if (ply === 0) mate = lines[0].mate > 0 && lines[0].mate <= 3 ? lines[0].mate : null;
    solution.push(game.move(uci(lines[0].move)).san);
    if (game.isGameOver() || (!mate && material(game, color) - start >= 2 && ply >= 2)) break;
    const reply = lines[0].pv[1];
    if (!reply) break;
    solution.push(game.move(uci(reply)).san);
  }
  if (solution.length % 2 === 0) solution.pop();
  if (!solution.length) return null;
  const replay = new Chess(fen);
  solution.forEach((m) => replay.move(m));
  if (mate) return replay.isCheckmate() ? { solution, mate } : null;
  // The advantage must be visible on the board, after the opponent's best capture.
  const after = await engine.analyse(replay.fen(), { depth: 12, multipv: 1 });
  if (after[0]) {
    for (const m of after[0].pv.slice(0, 2)) replay.move(uci(m));
  }
  return material(replay, color) - start >= 2 ? { solution, mate: null } : null;
}

function classify(fen, { solution, mate }) {
  if (mate) return `Mate in ${mate}`;
  const game = new Chess(fen);
  const color = game.turn();
  const enemy = color === "w" ? "b" : "w";
  const move = game.move(solution[0]);
  const targets = game.board().flat().filter((p) => p && p.color === enemy && p.type !== "p"
    && game.attackers(p.square, color).includes(move.to)
    && (p.type === "k" || VALUE[p.type] > VALUE[move.piece] || !game.isAttacked(p.square, enemy)));
  if (targets.length >= 2) return "Fork";
  const before = new Chess(fen);
  if (move.captured && solution.length === 1 && !before.isAttacked(move.to, enemy)) return "Hanging piece";
  return "Winning material";
}

const RATING = { "Hanging piece": 600, "Mate in 1": 700, Fork: 1100, "Mate in 2": 1300, "Winning material": 1400, "Mate in 3": 1700 };

for (let games = 0; puzzles.length < TARGET && games < 1500; games++) {
  const game = new Chess();
  for (let ply = 0; ply < 90 && !game.isGameOver() && puzzles.length < TARGET; ply++) {
    const moves = game.moves({ verbose: true });
    if (ply < 6 || random() < 0.14) {
      game.move(moves[Math.floor(random() * moves.length)]);
      if (ply >= 12 && !game.isGameOver()) {
        const quick = await engine.analyse(game.fen(), { depth: 10, multipv: 2 });
        if (winsOnlyOnce(quick)) {
          const fen = game.fen();
          const solved = await solve(fen);
          if (solved) {
            const theme = classify(fen, solved);
            const count = puzzles.filter((p) => p.theme === theme).length;
            if (count < Math.ceil(TARGET * QUOTA[theme])) {
              const rating = RATING[theme] + (solved.solution.length > 1 ? 200 : 0);
              const level = rating <= 900 ? "beginner" : rating <= 1400 ? "intermediate" : "advanced";
              puzzles.push({ id: `g${String(puzzles.length + 1).padStart(4, "0")}`, fen, solution: solved.solution, theme, rating, level });
              writeFileSync(OUT, `[\n${puzzles.map((p) => JSON.stringify(p)).join(",\n")}\n]\n`);
              console.log(puzzles.length, theme);
              break; // one puzzle per game keeps positions varied
            }
          }
        }
      }
    } else {
      const [best] = await engine.analyse(game.fen(), { depth: 5, multipv: 1 });
      game.move(uci(best.move));
    }
  }
}
engine.quit();
console.log(`done: ${puzzles.length}`);
