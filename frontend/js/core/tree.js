/** Variation tree: merges several move lines into one explorable game. */
import { Chess } from "/vendor/chessjs/chess.js";

export function createNode(fen, parent = null, move = null) {
  return { fen, parent, san: move?.san ?? null, lastMove: move ? [move.from, move.to] : null, note: "", name: "", own: false, children: [] };
}

/** Returns the existing child for this move, or appends a new one. */
export function addMove(node, san) {
  const game = new Chess(node.fen);
  const move = game.move(san);
  let child = node.children.find((c) => c.san === move.san);
  if (!child) {
    child = createNode(game.fen(), node, move);
    node.children.push(child);
  }
  return child;
}

export function buildTree(lines, startFen = new Chess().fen()) {
  const root = createNode(startFen);
  for (const line of lines) {
    let node = root;
    for (const entry of line.moves) {
      const [san, note = ""] = typeof entry === "string" ? [entry] : entry;
      node = addMove(node, san);
      node.note ||= note;
      node.name ||= line.name ?? "";
    }
  }
  return root;
}

export function pathTo(node) {
  const path = [];
  for (let n = node; n.parent; n = n.parent) path.unshift(n);
  return path;
}
