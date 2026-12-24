/**
 * Reusable board: chess.js decides what is legal, a view (3D or flat) draws it.
 * The owner supplies positions with set() and receives legal moves through onMove.
 */
import { Chess } from "/vendor/chessjs/chess.js";
import { h, button, onLeave } from "./dom.js";
import { createView2d } from "./board-view2d.js";
import { createView3d, supports3d, disable3d } from "./board3d/view3d.js";
import { prefers3d, setPrefers3d } from "./board-prefs.js";

const PIECES = "/vendor/pieces/{piece}.svg";

export function createBoard({ onMove, onSquare, orientation = "white" } = {}) {
  const host = h("div", { class: "board-host" });
  const tools = h("div", { class: "board-tools" });
  const element = h("div", { class: "board", role: "img", "aria-label": "Chessboard" }, host, tools);
  const state = { fen: new Chess().fen(), orientation, enabled: true, selected: null, lastMove: null, hint: null, arrow: null };
  let view;

  const game = () => new Chess(state.fen, { skipValidation: true });
  const legalFrom = (square) => (state.enabled && !onSquare ? game().moves({ square, verbose: true }) : []);
  const canMove = (square) => legalFrom(square).length > 0;

  function snapshot() {
    const position = game();
    return {
      fen: state.fen, orientation: state.orientation, lastMove: state.lastMove, selected: state.selected, hint: state.hint, arrow: state.arrow,
      targets: new Map(state.selected ? legalFrom(state.selected).map((m) => [m.to, Boolean(m.captured)]) : []),
      checked: position.inCheck() ? position.findPiece({ type: "k", color: position.turn() })[0] : null,
    };
  }
  const render = (options) => view.update(snapshot(), options);

  function askPromotion(color) {
    return new Promise((resolve) => {
      const dialog = h("dialog", { class: "promotion" }, h("p", {}, "Promote to"));
      const close = (piece) => { dialog.close(); dialog.remove(); resolve(piece); };
      dialog.append(h("div", { class: "row" }, ["q", "r", "b", "n"].map((p) =>
        button(h("img", { src: PIECES.replace("{piece}", color + p.toUpperCase()), alt: { q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[p] }), () => close(p), { "data-piece": p }))));
      dialog.addEventListener("cancel", () => close(null));
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  async function attempt(from, to) {
    const candidates = legalFrom(from).filter((m) => m.to === to);
    state.selected = null;
    if (!candidates.length) return render();
    const fenBefore = state.fen;
    const promotion = candidates[0].promotion ? await askPromotion(candidates[0].color) : undefined;
    if (promotion === null || state.fen !== fenBefore) return set(state.fen, { lastMove: state.lastMove });
    const position = game();
    const move = position.move({ from, to, promotion });
    set(position.fen(), { lastMove: [from, to] });
    onMove?.(move, position);
  }

  function click(square) {
    if (onSquare) return onSquare(square);
    if (state.selected && legalFrom(state.selected).some((m) => m.to === square)) return attempt(state.selected, square);
    state.selected = state.selected !== square && canMove(square) ? square : null;
    render();
  }

  const drop = (from, to) => attempt(from, to);
  drop.isLegal = (from, to) => legalFrom(from).some((m) => m.to === to);
  const dragStart = (square) => { state.selected = square; render(); };

  /** The position editor (onSquare) stays flat so every square is easy to hit. */
  function mount() {
    view?.destroy();
    const handlers = { canMove, onDrop: drop, onClick: click, onDragStart: dragStart, draggable: !onSquare, onFail: () => { disable3d(); mount(); } };
    const use3d = !onSquare && prefers3d() && supports3d();
    view = use3d ? createView3d(host, handlers) : createView2d(host, handlers);
    element.dataset.view = use3d ? "3d" : "2d";
    render({ animate: false });
    view.resize(element.clientWidth);
    drawTools(use3d);
  }

  function drawTools(use3d) {
    if (onSquare || !supports3d()) return tools.replaceChildren();
    const small = (label, action, name) => button(label, action, { class: "btn small", "data-action": name });
    tools.replaceChildren(
      use3d ? small("Reset view", () => view.resetCamera(), "reset-view") : "",
      use3d ? small("Top view", () => view.topView(), "top-view") : "",
      small(use3d ? "2D board" : "3D board", () => { setPrefers3d(!use3d); mount(); }, "toggle-view"));
  }

  function set(fen, { lastMove = null, animate = true } = {}) {
    Object.assign(state, { fen, lastMove, selected: null, hint: null, arrow: null });
    render({ animate });
  }

  function setOrientation(color) {
    state.orientation = color;
    render();
  }

  mount();
  const observer = new ResizeObserver(() => view.resize(element.clientWidth));
  observer.observe(element);
  onLeave(() => { observer.disconnect(); view.destroy(); });
  element.squarePoint = (square) => view.squarePoint(square);

  return {
    element, set, setOrientation,
    flip: () => setOrientation(state.orientation === "white" ? "black" : "white"),
    enable: (on) => { state.enabled = on; state.selected = null; render(); },
    showHint: (square) => { state.hint = square; render(); },
    /** Points from one square to another ({ from, to }), or clears the arrow (null). */
    setArrow: (arrow) => { state.arrow = arrow; render(); },
    get fen() { return state.fen; },
    get orientation() { return state.orientation; },
  };
}
