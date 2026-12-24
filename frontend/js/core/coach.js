/** Stockfish bar and mistake coach for a board made by createExplorer. */
import { Chess } from "/vendor/chessjs/chess.js";
import { h, button, onLeave } from "./dom.js";
import { analyse, formatScore, stopEngine } from "./engine.js";
import { addMove } from "./tree.js";

const DEPTH = 14;
const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const SIDE = { w: "White", b: "Black" };
const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Plain facts about a move: mate, check, capture, and what the moved piece now attacks. */
function explain(game, move) {
  if (game.isCheckmate()) return "checkmate";
  const enemy = move.color === "w" ? "b" : "w";
  const facts = [];
  if (move.captured) facts.push(`takes the ${NAMES[move.captured]}`);
  if (game.inCheck()) facts.push("gives check");
  const targets = game.board().flat().filter((p) => p && p.color === enemy && p.type !== "k" && p.type !== "p"
    && game.attackers(p.square, move.color).includes(move.to)
    && (VALUE[p.type] > VALUE[move.piece] || !game.isAttacked(p.square, enemy)));
  if (targets.length) facts.push(`attacks the ${targets.map((p) => `${NAMES[p.type]} on ${p.square}`).join(" and the ")}`);
  return facts.join(", ") || "improves the position";
}

export function createCoach(explorer) {
  const fill = h("div", { style: "background:#f4f1e8;height:50%;transition:height .3s" });
  const bar = h("div", { role: "img", "aria-label": "Evaluation bar",
    style: "width:18px;flex:none;display:flex;flex-direction:column-reverse;background:#33302c;border:1px solid var(--line);border-radius:4px;overflow:hidden" }, fill);
  const score = h("div", { class: "eval" }, "—");
  const advice = h("div", { class: "feedback", role: "status" });
  const lesson = h("div", {});
  const toggle = h("input", { type: "checkbox", checked: true, onchange: () => update(explorer.current) });
  const arrows = h("input", { type: "checkbox", checked: true, onchange: () => drawArrow() });
  const bestBox = h("input", { type: "checkbox", onchange: () => update(explorer.current) });
  const bestText = h("p", {});
  const panel = h("section", { class: "card stack" }, h("h3", {}, "Stockfish coach"),
    h("label", { class: "row" }, toggle, "Engine on"), h("label", { class: "row" }, arrows, "Show suggestion arrow"),
    h("label", { class: "row" }, bestBox, "Always show the best move"), score, bestText, advice, lesson);
  // Put the bar to the left of the board.
  const board = explorer.board.element;
  const row = h("div", { style: "display:flex;gap:8px" });
  board.replaceWith(row);
  board.style.flex = "1";
  row.append(bar, board);

  // The board draws the arrow itself, so it follows the squares in both the 3D and the flat view.
  let suggestion = null; // { from, to }
  const drawArrow = () => explorer.board.setArrow(arrows.checked ? suggestion : null);
  const suggest = (move) => { suggestion = move; drawArrow(); };

  const orient = () => {
    bar.style.flexDirection = explorer.board.orientation === "white" ? "column-reverse" : "column";
  };
  const onKey = () => setTimeout(orient);
  explorer.boardColumn.addEventListener("click", orient);
  document.addEventListener("keydown", onKey);
  onLeave(() => document.removeEventListener("keydown", onKey));

  const cache = new Map();
  let ticket = 0;
  let challenge = null; // { node, best }: the position where the learner can punish a mistake
  let path = []; // positions of the punishment that is being shown
  let timer;
  onLeave(() => clearTimeout(timer));

  const say = (text, tone = "") => { advice.className = `feedback ${tone}`; advice.textContent = text; };

  async function evaluate(fen) {
    const game = new Chess(fen);
    if (game.isCheckmate()) return { cp: game.turn() === "w" ? -10000 : 10000, mate: null, pv: [], over: "Checkmate" };
    if (game.isDraw()) return { cp: 0, mate: null, pv: [], over: "Draw" };
    if (cache.has(fen)) return cache.get(fen);
    const mine = ticket;
    const [best] = await analyse(fen, { depth: DEPTH });
    if (mine !== ticket || !best) return null;
    cache.set(fen, best);
    return best;
  }

  function showScore(line) {
    score.textContent = line.over ?? formatScore(line);
    fill.style.height = `${line.mate !== null ? (line.mate > 0 ? 100 : 0) : 50 + 50 * Math.tanh(line.cp / 400)}%`;
  }

  /** Lists the punishing moves with a reason for each, and lets the learner put them on the board. */
  function punishment(node, pv) {
    const game = new Chess(node.fen);
    const steps = pv.slice(0, 5).map((uci) => {
      const number = game.moveNumber();
      const move = game.move(toMove(uci));
      return { san: move.san, label: `${number}${move.color === "w" ? "." : "…"} ${move.san}`, why: explain(game, move), color: move.color };
    });
    const solver = steps[0].color;
    const reveal = () => {
      challenge = null;
      lesson.replaceChildren(h("ul", {}, steps.map((s) => h("li", {}, h("strong", {}, s.label),
        ` (${s.color === solver ? "punish" : "best reply"}): ${s.why}.`))),
        button("Play it on the board", () => play(node, steps), { "data-action": "play" }));
    };
    challenge = { node, best: steps[0].san };
    suggest(toMove(pv[0]));
    lesson.replaceChildren(h("p", {}, h("strong", {}, `${SIDE[solver]} can punish it with ${steps[0].san}`), ` (${steps[0].why}).`),
      button("Show the whole line", reveal, { class: "btn primary" }));
  }

  /** Plays the punishment move by move, slowly enough for each animation to finish. */
  function play(node, steps) {
    clearTimeout(timer);
    path = steps.reduce((nodes, s) => [...nodes, addMove(nodes.at(-1), s.san)], [node]);
    const step = (i) => {
      if (!advice.isConnected || !path[i]) return;
      explorer.go(path[i]);
      timer = setTimeout(() => { if (explorer.current === path[i]) step(i + 1); }, 1000);
    };
    step(explorer.current === node ? 1 : 0);
  }

  async function update(node) {
    ticket++;
    const mine = ticket;
    orient();
    stopEngine();
    suggest(null);
    bestText.textContent = "";
    if (path.includes(node)) { // keep the explanation on screen while the punishment is shown
      say("Showing the punishment. Use Back and Next to replay it.");
      const next = path[path.indexOf(node) + 1];
      if (next) suggest({ from: next.lastMove[0], to: next.lastMove[1] });
      const line = await evaluate(node.fen).catch(() => null);
      if (line && mine === ticket) showScore(line);
      return;
    }
    path = [];
    clearTimeout(timer);
    lesson.replaceChildren();
    if (!toggle.checked) { score.textContent = "—"; fill.style.height = "50%"; return say("Engine is off."); }
    const solved = challenge && node.parent === challenge.node ? node.san === challenge.best : null;
    const wanted = challenge?.best;
    challenge = null;
    say("Stockfish is thinking…");
    try {
      const before = node.parent ? await evaluate(node.parent.fen) : null;
      if (mine !== ticket) return;
      const after = await evaluate(node.fen);
      if (!after || mine !== ticket) return;
      showScore(after);
      if (bestBox.checked && after.pv.length) {
        const best = new Chess(node.fen).move(toMove(after.pv[0]));
        bestText.textContent = `Best move for ${SIDE[best.color]}: ${best.san}`;
        suggest(toMove(after.pv[0]));
      }
      if (!before) return say("Play or step through a move and I will check it.");

      const mover = node.parent.fen.split(" ")[1];
      const sign = mover === "w" ? 1 : -1;
      const loss = sign * (before.cp - after.cp);
      const stillWinning = sign * after.cp > 500;
      const praise = solved === true ? `Well done, ${node.san} is the punishing move. ` : solved === false ? `Stockfish preferred ${wanted}. ` : "";
      if (loss < 90 || stillWinning) return say(`${praise}${node.san} is a sound move.`, "good");

      const better = before.pv[0] ? new Chess(node.parent.fen).move(toMove(before.pv[0])).san : null;
      const kind = loss >= 200 ? "a blunder" : "a mistake";
      say(`${praise}${node.san} is ${kind} by ${SIDE[mover]}.${better && better !== node.san ? ` ${better} was better.` : ""}`, "bad");
      if (after.pv.length) punishment(node, after.pv);
    } catch (error) {
      say(error.message, "bad");
    }
  }

  return { panel, update };
}