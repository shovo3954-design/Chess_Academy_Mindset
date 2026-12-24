/** Exercise runner shared by lessons, opening practice, tactics, review and challenge mode. */
import { Chess } from "/vendor/chessjs/chess.js";
import { createBoard } from "./board.js";
import { h, button, onLeave } from "./dom.js";
import { analyse, formatScore } from "./engine.js";

/**
 * exercise: { fen?, solution[], accept?[][], playerColor?, hint?, why?, notes?[], alternatives?(ply, san) }
 * options:  { onResult(correct), onDone(correct), engineCheck, actions[] }
 */
export function createTrainer(exercise, { onResult, onDone, engineCheck = false, actions = [] } = {}) {
  const start = exercise.fen ?? new Chess().fen();
  const side = exercise.playerColor ?? new Chess(start).turn();
  const board = createBoard({ orientation: side === "w" ? "white" : "black", onMove: handleMove });
  const feedback = h("div", { class: "feedback", role: "status", "aria-live": "polite" });
  const lines = [exercise.solution, ...(exercise.accept ?? [])];
  let game, ply, reported, mistakes, finished, hints, timer;

  const say = (text, tone = "") => { feedback.className = `feedback ${tone}`; feedback.textContent = text; };
  const report = (correct) => { if (!reported) { reported = true; onResult?.(correct); } };
  const candidates = () => lines.filter((line) => game.history().every((san, i) => line[i] === san));
  const show = (move) => board.set(game.fen(), { lastMove: move && [move.from, move.to] });

  function autoplay() {
    board.enable(false);
    timer = setTimeout(() => {
      const move = game.move(candidates()[0][ply++]);
      show(move);
      if (!finishIfDone()) board.enable(true);
    }, 450);
  }

  function finishIfDone() {
    if (ply < candidates()[0].length && !game.isCheckmate()) return false;
    finished = true;
    board.enable(false);
    report(true);
    say(exercise.why ?? "Line complete.", "good");
    onDone?.(mistakes === 0 && hints === 0);
    return true;
  }

  async function handleMove(move) {
    const expected = candidates().map((line) => line[ply]);
    if (expected.includes(move.san) || new Chess(move.after).isCheckmate()) {
      game.move(move.san);
      ply++;
      say(exercise.notes?.[ply - 1] || `${move.san} is correct.`, "good");
      if (!finishIfDone()) autoplay();
      return;
    }
    const other = exercise.alternatives?.(ply, move.san);
    const retract = () => { board.set(game.fen()); board.enable(true); };
    board.enable(false);
    if (other) {
      say(`${move.san} is a good move from the ${other}. Play this line's move instead.`);
      timer = setTimeout(retract, 700);
      return;
    }
    if (engineCheck) {
      say(`Checking ${move.san} with Stockfish…`);
      const verdict = await compareWithEngine(move, expected[0]).catch(() => null);
      if (!feedback.isConnected) return;
      if (verdict?.sound) {
        say(`Stockfish rates ${move.san} about as highly (${verdict.text}), but it is not the technique this exercise teaches. Try again.`);
        return retract();
      }
      say(`${move.san} is not the answer.${verdict ? ` Stockfish evaluation (White's view): ${verdict.text}.` : ""}`, "bad");
    } else {
      say(`${move.san} is legal, but it is not the move here. ${mistakes ? "Use the hint if you are stuck." : "Try again."}`, "bad");
    }
    mistakes++;
    report(false);
    timer = setTimeout(retract, 600);
  }

  async function compareWithEngine(move, expectedSan) {
    const best = new Chess(game.fen());
    best.move(expectedSan);
    const score = async (position) => {
      if (position.isDraw() || position.isStalemate()) return { cp: 0, mate: null };
      return (await analyse(position.fen(), { depth: 14 }))[0];
    };
    const wanted = await score(best);
    const got = await score(new Chess(move.after));
    const sign = side === "w" ? 1 : -1;
    const [w, g] = [sign * wanted.cp, sign * got.cp];
    const sound = (w > 300 && g > 300) || (Math.abs(w) < 60 && g > -60) || (w <= 300 && Math.abs(w) >= 60 && g >= w - 60);
    return { sound, text: `${formatScore(got)} against ${formatScore(wanted)} for the lesson move` };
  }

  function hint() {
    if (finished) return;
    hints++;
    report(false);
    const next = candidates()[0][ply];
    const move = new Chess(game.fen()).move(next);
    board.showHint(hints > 1 || !exercise.hint ? move.from : null);
    say(hints > 1 ? `Move the piece on ${move.from}.` : exercise.hint ?? `Look at the piece on ${move.from}.`);
  }

  function solve() {
    if (finished) return;
    clearTimeout(timer);
    mistakes++;
    report(false);
    board.enable(false);
    const rest = candidates()[0].slice(ply);
    say(`Solution: ${rest.join(" ")}. ${exercise.why ?? ""}`);
    const step = () => {
      const move = game.move(rest.shift());
      ply++;
      show(move);
      if (rest.length) timer = setTimeout(step, 700);
      else { finished = true; onDone?.(false); }
    };
    step();
  }

  function restart() {
    clearTimeout(timer);
    game = new Chess(start);
    ply = 0; mistakes = 0; hints = 0; finished = false;
    show();
    board.enable(true);
    say(game.turn() === side ? `Your move (${side === "w" ? "White" : "Black"}).` : "Watch the first move…");
    if (game.turn() !== side) autoplay();
  }

  restart();
  onLeave(() => clearTimeout(timer));

  const element = h("div", { class: "trainer" },
    h("div", { class: "board-wrap" }, board.element,
      h("div", { class: "row board-controls" }, button("Restart", restart), button("Flip board", board.flip))),
    h("div", { class: "stack" },
      exercise.prompt && h("h2", {}, exercise.prompt), feedback,
      h("div", { class: "row" }, button("Hint", hint, { "data-action": "hint" }), button("Show solution", solve, { "data-action": "solution" }), actions)));
  return { element };
}
