/** Flat board view: chessboard2 draws the pieces, an overlay grid draws the highlights. */
import { Chessboard2 } from "/vendor/chessboard2/chessboard2.min.mjs";
import { h } from "./dom.js";
import { arrowOutline } from "./arrow.js";

const FILES = "abcdefgh";
const PIECES = "/vendor/pieces/{piece}.svg";
const SVG = "http://www.w3.org/2000/svg";

export function createView2d(host, { canMove, onDrop, onClick, draggable }) {
  const target = h("div", {});
  const overlay = h("div", { class: "board-overlay", "aria-hidden": "true" });
  const root = h("div", { class: "board-flat" }, target, overlay);
  const layer = document.createElementNS(SVG, "svg");
  layer.setAttribute("viewBox", "0 0 8 8");
  layer.setAttribute("class", "board-arrow");
  layer.setAttribute("aria-hidden", "true");
  root.append(layer);
  host.append(root);
  let state = null;
  let board = null;
  let downSquare = null;
  let lastSet = 0;

  function squareNames() {
    const names = [];
    for (let rank = 8; rank >= 1; rank--) for (const file of FILES) names.push(file + rank);
    return state.orientation === "white" ? names : names.reverse();
  }

  function squareAt(event) {
    const box = overlay.getBoundingClientRect();
    const column = Math.floor(((event.clientX - box.left) / box.width) * 8);
    const row = Math.floor(((event.clientY - box.top) / box.height) * 8);
    return column >= 0 && column < 8 && row >= 0 && row < 8 ? squareNames()[row * 8 + column] : null;
  }

  function paintArrow() {
    if (!state.arrow) return layer.replaceChildren();
    const names = squareNames();
    const centre = (square) => [(names.indexOf(square) % 8) + 0.5, Math.floor(names.indexOf(square) / 8) + 0.5];
    const [x1, y1] = centre(state.arrow.from);
    const [x2, y2] = centre(state.arrow.to);
    const shape = document.createElementNS(SVG, "polygon");
    shape.setAttribute("points", arrowOutline(Math.hypot(x2 - x1, y2 - y1)).map((point) => point.join(",")).join(" "));
    shape.setAttribute("transform", `translate(${x1} ${y1}) rotate(${(Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI})`);
    layer.replaceChildren(shape);
  }

  function paint() {
    paintArrow();
    const { lastMove, selected, hint, checked, targets } = state;
    overlay.replaceChildren(...squareNames().map((name, i) => {
      const classes = [];
      if (lastMove?.includes(name)) classes.push("last");
      if (selected === name) classes.push("selected");
      if (hint === name) classes.push("hint");
      if (checked === name) classes.push("check");
      if (targets.has(name)) classes.push("target", targets.get(name) ? "capture" : "quiet");
      return h("div", {
        class: classes.join(" "), "data-square": name,
        "data-file": i >= 56 ? name[0] : undefined, "data-rank": i % 8 === 0 ? name[1] : undefined,
      });
    }));
  }

  // Listen on window: while a piece is held, chessboard2's floating copy sits under the pointer.
  const press = (event) => { downSquare = squareAt(event); };
  const release = (event) => {
    const square = downSquare && squareAt(event);
    const pressed = downSquare;
    downSquare = null;
    if (square && square === pressed) onClick(square); // drags are reported by chessboard2
  };
  root.addEventListener("pointerdown", press);
  window.addEventListener("pointerup", release);

  function create() {
    board = Chessboard2(target, {
      position: state.fen.split(" ")[0], orientation: state.orientation, pieceTheme: PIECES, draggable,
      onDragStart: ({ square }) => canMove(square),
      onDrop: ({ source, target: to }) => {
        // Illegal drops slide back. Legal ones stay; chess.js then supplies the full position.
        if (source === to || !onDrop.isLegal(source, to)) return "snapback";
        setTimeout(() => onDrop(source, to));
        return undefined;
      },
    });
  }

  return {
    update(next, { animate = true } = {}) {
      const previous = state;
      state = next;
      if (board) {
        if (previous.orientation !== next.orientation) board.orientation(next.orientation);
        if (previous.fen !== next.fen) {
          // chessboard2 0.5 throws if a new position interrupts a running animation, so rapid updates jump.
          const settled = performance.now() - lastSet > 450;
          lastSet = performance.now();
          board.position(next.fen.split(" ")[0], animate && settled);
        }
      }
      paint();
    },
    /** chessboard2 measures its container, so it is created once the element is on the page. */
    resize(width) {
      if (!width) return;
      if (board) board.resize();
      else create();
    },
    squarePoint(square) {
      const box = overlay.querySelector(`[data-square="${square}"]`).getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    },
    destroy() {
      window.removeEventListener("pointerup", release);
      board?.destroy();
      root.remove();
    },
  };
}
