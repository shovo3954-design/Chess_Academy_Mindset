/** Free exploration: set up positions, FEN/PGN, engine evaluation and the Lichess explorer. */
import { api } from "../core/api.js";
import { h, button, pageHead } from "../core/dom.js";
import { createExplorer } from "../core/explorer-board.js";
import { createNode, addMove, pathTo } from "../core/tree.js";
import { createBoard } from "../core/board.js";
import { analyse, formatScore, stopEngine, leaveEngine } from "../core/engine.js";
import { Chess, validateFen } from "/vendor/chessjs/chess.js";

const START = new Chess().fen();

export async function analysisView(params) {
  leaveEngine();
  const fen = h("input", { class: "fen", "aria-label": "FEN", spellcheck: false });
  const pgn = h("textarea", { "aria-label": "PGN", placeholder: "Paste a PGN game here, then Import. Export writes the current line here." });
  const message = h("div", { class: "feedback", role: "status" });
  const evaluation = h("div", { class: "eval" }, "—");
  const pvList = h("ol", {});
  const explorerBox = h("div", {});
  const engineOn = h("input", { type: "checkbox", onchange: () => evaluate() });
  const opponent = h("input", { type: "checkbox", onchange: () => reply() });
  const say = (text, tone = "") => { message.className = `feedback ${tone}`; message.textContent = text; };

  const sanLine = (start, pv) => {
    const game = new Chess(start);
    return pv.slice(0, 6).map((uci) => game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san).join(" ");
  };

  function statusText(position) {
    const game = new Chess(position);
    const side = game.turn() === "w" ? "White" : "Black";
    if (game.isCheckmate()) return `Checkmate. ${side} is mated.`;
    if (game.isStalemate()) return "Stalemate. The game is drawn.";
    if (game.isInsufficientMaterial()) return "Draw: insufficient material.";
    if (game.isDrawByFiftyMoves()) return "Draw by the fifty-move rule.";
    return `${side} to move${game.inCheck() ? " (in check)" : ""}.`;
  }

  /** Repetition needs the whole game, not just the current FEN. */
  function repetition(node) {
    const key = (n) => n.fen.split(" ").slice(0, 4).join(" ");
    let count = 0;
    for (let n = node; n; n = n.parent) if (key(n) === key(node)) count++;
    return count >= 3;
  }

  let explorer;
  async function evaluate() {
    pvList.replaceChildren();
    evaluation.textContent = "—";
    if (!explorer || !engineOn.checked) return stopEngine();
    const position = explorer.current.fen;
    if (new Chess(position).isGameOver()) return;
    const draw = (lines) => {
      if (explorer.current.fen !== position || !engineOn.checked) return;
      evaluation.textContent = `${formatScore(lines[0])}  (depth ${lines[0].depth})`;
      pvList.replaceChildren(...lines.map((l) => h("li", {}, `${formatScore(l)}  ${sanLine(position, l.pv)}`)));
    };
    analyse(position, { depth: 18, multipv: 3, onUpdate: draw }).catch((e) => say(e.message, "bad"));
  }

  async function reply() {
    const node = explorer.current;
    if (!opponent.checked || new Chess(node.fen).turn() === explorer.board.orientation[0]) return;
    if (new Chess(node.fen).isGameOver()) return;
    const [best] = await analyse(node.fen, { depth: 12 }).catch(() => []);
    if (!best || explorer.current !== node || !opponent.checked) return;
    const game = new Chess(node.fen);
    const move = game.move({ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), promotion: best.uci[4] });
    explorer.go(addMove(node, move.san));
  }

  function onChange(node) {
    fen.value = node.fen;
    say(repetition(node) ? "Draw by threefold repetition." : statusText(node.fen));
    explorerBox.replaceChildren();
    if (!explorer) return;
    // The engine answers only after a new move, not while stepping back through the game.
    if (opponent.checked && !node.children.length && new Chess(node.fen).turn() !== explorer.board.orientation[0]) reply();
    else evaluate();
  }

  const requested = params.get("fen");
  const startFen = requested && validateFen(requested).ok ? requested : START;
  explorer = createExplorer(createNode(startFen), { onChange, orientation: startFen.split(" ")[1] === "b" ? "black" : "white" });
  onChange(explorer.current);

  function loadFen(value) {
    const check = validateFen(value.trim());
    if (!check.ok) return say(`Invalid FEN: ${check.error}`, "bad");
    const game = new Chess(value.trim());
    const waiting = game.turn() === "w" ? "b" : "w";
    if (game.isAttacked(game.findPiece({ type: "k", color: waiting })[0], game.turn())) return say("Invalid position: the side not to move is in check.", "bad");
    explorer.reset(value.trim());
  }

  function importPgn() {
    const source = new Chess();
    try { source.loadPgn(pgn.value); } catch (error) { return say(`Could not read that PGN: ${error.message}`, "bad"); }
    const moves = source.history({ verbose: true });
    if (!moves.length) return say("That PGN contains no moves.", "bad");
    const root = createNode(moves[0].before);
    moves.reduce((node, move) => addMove(node, move.san), root);
    explorer.load(root);
    say(`Imported ${moves.length} half-moves (main line only). Press Next to replay.`, "good");
  }

  function exportPgn() {
    const nodes = pathTo(explorer.current);
    const game = new Chess(nodes[0]?.parent.fen ?? explorer.current.fen);
    nodes.forEach((n) => game.move(n.san));
    pgn.value = game.pgn();
  }

  async function lookup() {
    explorerBox.replaceChildren(h("p", { class: "muted" }, "Loading…"));
    try {
      const data = await api.explorer(explorer.current.fen);
      const total = (m) => m.white + m.draws + m.black;
      explorerBox.replaceChildren(h("p", {}, data.opening?.name ?? ""), h("table", {},
        h("tr", {}, ["Move", "Games", "White", "Draw", "Black"].map((t) => h("th", {}, t))),
        data.moves.map((m) => h("tr", {}, h("td", {}, m.san), h("td", {}, total(m).toLocaleString()),
          [m.white, m.draws, m.black].map((v) => h("td", {}, `${Math.round((100 * v) / total(m))}%`))))),
        h("p", { class: "muted" }, "Data: Lichess opening explorer."));
    } catch (error) {
      explorerBox.replaceChildren(h("p", { class: "muted" }, error.message));
    }
  }

  // Position editor: pick a piece, click squares, then start exploring from the result.
  function openEditor() {
    const draft = new Chess(explorer.current.fen, { skipValidation: true });
    let selected = "wP";
    const turn = h("select", { "aria-label": "Side to move", value: draft.turn() }, h("option", { value: "w" }, "White to move"), h("option", { value: "b" }, "Black to move"));
    turn.value = draft.turn();
    const editor = createBoard({ onSquare: (square) => {
      draft.remove(square);
      if (selected && !draft.put({ type: selected[1].toLowerCase(), color: selected[0] }, square)) say("Each side can have only one king.", "bad");
      editor.set(draft.fen(), { animate: false });
    } });
    editor.set(draft.fen(), { animate: false });
    const palette = h("div", { class: "row palette" }, ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP", ""].map((code) =>
      button(code ? h("img", { src: `/vendor/pieces/${code}.svg`, alt: code }) : "✕", () => {
        selected = code;
        for (const b of palette.children) b.setAttribute("aria-pressed", b.dataset.code === code);
      }, { "data-code": code, "aria-pressed": code === selected })));
    const close = () => { dialog.close(); dialog.remove(); };
    const dialog = h("dialog", { style: "width:min(460px,95vw)" }, h("h3", {}, "Set up a position"), editor.element, palette,
      h("div", { class: "row" }, turn,
        button("Clear board", () => { draft.clear(); editor.set(draft.fen()); }),
        button("Use position", () => {
          // Castling and en passant rights are left empty for edited positions.
          const value = `${draft.fen().split(" ")[0]} ${turn.value} - - 0 1`;
          close();
          loadFen(value);
        }, { class: "btn primary" }),
        button("Cancel", close)));
    document.body.append(dialog);
    dialog.showModal();
  }

  return h("div", { class: "stack" }, pageHead("Analysis board", "Explore any legal position. Engine numbers are Stockfish's calculation, not lesson advice."),
    h("div", { class: "trainer" }, explorer.boardColumn, h("div", { class: "stack" },
      message, explorer.panel,
      h("section", { class: "card stack" }, h("h3", {}, "Stockfish"),
        h("label", { class: "row" }, engineOn, "Show evaluation (from White's side)"),
        h("label", { class: "row" }, opponent, "Engine plays the side at the top"), evaluation, pvList),
      h("section", { class: "card stack" }, h("h3", {}, "Position"), fen,
        h("div", { class: "row" }, button("Load FEN", () => loadFen(fen.value)), button("Set up position", openEditor), button("Start position", () => explorer.reset(START))),
        pgn, h("div", { class: "row" }, button("Import PGN", importPgn), button("Export PGN", exportPgn))),
      h("section", { class: "card stack" }, h("h3", {}, "Opening explorer"), button("Look up this position", lookup), explorerBox))));
}
