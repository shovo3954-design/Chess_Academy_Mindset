// Checks every position and move with chess.js, then asks Stockfish whether each exercise solution is sound.
// Usage: node tests/verify_content.mjs [--engine]
import { readFileSync, readdirSync } from "node:fs";
import { Chess } from "../frontend/vendor/chessjs/chess.js";
import { startEngine } from "../tools/engine.mjs";

const load = (dir) => readdirSync(new URL(`../data/${dir}/`, import.meta.url))
  .filter((f) => f.endsWith(".json"))
  .flatMap((f) => JSON.parse(readFileSync(new URL(`../data/${dir}/${f}`, import.meta.url))));

let failures = 0;
const fail = (where, message) => { failures++; console.log(`FAIL ${where}: ${message}`); };
const san = (entry) => (typeof entry === "string" ? entry : entry[0]);

function play(fen, moves, where) {
  const game = new Chess(fen);
  for (const move of moves) {
    try {
      const made = game.move(san(move), { strict: true });
      if (made.san !== san(move)) fail(where, `expected ${made.san}, written ${san(move)}`);
    } catch { fail(where, `illegal move ${san(move)}`); return game; }
  }
  return game;
}

const exercises = [];
for (const lesson of load("openings")) lesson.lines.forEach((l, i) => play(undefined, l.moves, `${lesson.id} line ${i}`));
for (const lesson of [...load("middlegame"), ...load("endgame")]) {
  lesson.exercises.forEach((ex, i) => exercises.push({ ...ex, where: `${lesson.id}:${i}` }));
  lesson.review.forEach((r) => { if (!(r.answer >= 0 && r.answer < r.options.length)) fail(lesson.id, "bad review answer"); });
}
load("puzzles").forEach((p) => exercises.push({ ...p, where: p.id, unique: true }));
for (const ex of exercises) {
  play(ex.fen, ex.solution, ex.where);
  (ex.accept ?? []).forEach((line) => play(ex.fen, line, ex.where));
}

if (process.argv.includes("--engine")) {
  const engine = startEngine();
  for (const ex of exercises) {
    const game = new Chess(ex.fen);
    const [top, second] = await engine.analyse(ex.fen, { depth: 20, multipv: 2 });
    // Generated puzzles must have one winning move (for mates: one fastest mate).
    if (ex.unique && second && (top.mate ? second.mate > 0 && second.mate <= top.mate : second.cp >= 250)) {
      fail(ex.where, `not unique: second move scores ${second.cp}`);
    }
    for (const first of [ex.solution[0], ...(ex.accept ?? []).map((l) => l[0])]) {
      const copy = new Chess(game.fen());
      const move = copy.move(first);
      if (copy.isCheckmate()) continue;
      let score;
      if (copy.isDraw()) score = 0;
      else score = -(await engine.analyse(copy.fen(), { depth: 20, multipv: 1 }))[0].cp;
      // Sound = keeps the result: a win stays clearly won, a draw stays level, otherwise within 0.6 pawns.
      const sound = (top.cp > 300 && score > 300) || (Math.abs(top.cp) < 60 && score > -60) || score >= top.cp - 60;
      if (!sound) {
        const best = new Chess(ex.fen).move({ from: top.move.slice(0, 2), to: top.move.slice(2, 4), promotion: top.move[4] }).san;
        fail(ex.where, `${move.san} scores ${score}, engine prefers ${best} (${top.cp})`);
      }
    }
  }
  engine.quit();
}
console.log(`${exercises.length} exercises checked, ${failures} failure(s)`);
process.exit(failures ? 1 : 0);
