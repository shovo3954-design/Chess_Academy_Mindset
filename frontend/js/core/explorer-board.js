/** Board with move list, back/forward navigation and variations, used by lessons and analysis. */
import { createBoard } from "./board.js";
import { h, button, onLeave } from "./dom.js";
import { addMove, createNode, pathTo } from "./tree.js";

export function createExplorer(initialRoot, { onChange, orientation = "white", emptyNote = "" } = {}) {
  let root = initialRoot;
  let current = root;
  const remembered = new Map(); // which child "Next" follows at each branch
  const board = createBoard({ orientation, onMove: (move) => {
    const known = current.children.some((c) => c.san === move.san);
    const child = addMove(current, move.san);
    if (!known) child.own = true;
    go(child);
  } });
  const note = h("p", { class: "note" });
  const variations = h("div", { class: "row" });
  const moveList = h("div", { class: "moves" });
  const prev = button("◀ Back", () => current.parent && go(current.parent), { "data-action": "prev" });
  const next = button("Next ▶", () => forward(), { "data-action": "next" });

  const nextChild = (node) => remembered.get(node) ?? node.children[0];
  const forward = () => current.children.length && go(nextChild(current));

  function line() {
    const nodes = pathTo(current);
    for (let n = nextChild(current); n; n = nextChild(n)) nodes.push(n);
    return nodes;
  }

  function go(node) {
    current = node;
    if (node.parent) remembered.set(node.parent, node);
    board.set(node.fen, { lastMove: node.lastMove });
    render();
    onChange?.(node);
  }

  function render() {
    note.textContent = current.note || (current.own ? "Your own move. Use Back to return to the lesson." : current === root ? emptyNote : "");
    prev.disabled = !current.parent;
    next.disabled = !current.children.length;
    variations.replaceChildren(...(current.children.length > 1
      ? [h("span", { class: "muted" }, "Variations:"), ...current.children.map((c) =>
        button(c.own ? `${c.san} (yours)` : c.san, () => go(c), { title: c.name }))]
      : []));
    moveList.replaceChildren(...line().flatMap((n, i) => {
      const [, turn, , , , number] = n.parent.fen.split(" ");
      const label = turn === "w" ? `${number}.` : i === 0 ? `${number}…` : null;
      return [label && h("span", { class: "num" }, label),
        h("button", { type: "button", class: n === current ? "current" : "", onclick: () => go(n) }, n.san)];
    }).filter(Boolean));
  }

  const onKey = (event) => {
    if (!board.element.isConnected || event.target.closest("input, textarea, select, dialog")) return;
    const actions = { ArrowLeft: () => prev.click(), ArrowRight: () => next.click(), Home: () => go(root), f: board.flip };
    if (actions[event.key]) { event.preventDefault(); actions[event.key](); }
  };
  document.addEventListener("keydown", onKey);
  onLeave(() => document.removeEventListener("keydown", onKey));

  go(root);
  return {
    board,
    go,
    /** Make Next follow the path to this node, and return to the start. */
    follow(node) {
      for (let n = node; n.parent; n = n.parent) remembered.set(n.parent, n);
      go(root);
    },
    reset(fen) { root = createNode(fen); remembered.clear(); go(root); },
    load(newRoot) { root = newRoot; remembered.clear(); go(root); },
    get current() { return current; },
    boardColumn: h("div", { class: "board-wrap" }, board.element,
      h("div", { class: "row board-controls" }, button("Restart", () => go(root), { "data-action": "restart" }), prev, next, button("Flip", board.flip, { "data-action": "flip" })),
      h("p", { class: "muted" }, "Keys: ← → to step, Home to restart, F to flip.")),
    panel: h("div", { class: "stack" }, note, variations, moveList),
  };
}
