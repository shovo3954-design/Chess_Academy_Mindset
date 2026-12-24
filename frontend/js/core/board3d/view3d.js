/** 3D board view: piece meshes, highlights, animation, picking, dragging and camera rotation. */
import { ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, Plane, Raycaster, Shape, Vector2, Vector3 } from "/vendor/three/three.bundle.min.js";
import { Chess } from "/vendor/chessjs/chess.js";
import { h } from "../dom.js";
import { arrowOutline } from "../arrow.js";
import { pieceGeometry } from "./pieces.js";
import { FILES, disable3d, getStage, squareX, squareZ, supports3d } from "./stage.js";

export { supports3d, disable3d };

const HOME = (48 * Math.PI) / 180;
const TOP = (89 * Math.PI) / 180;
const LOWEST = (28 * Math.PI) / 180;
const SCALE = 0.95;
const SQUASH = 1;
const KNIGHT_YAW = { w: Math.PI - 0.35, b: Math.PI + 0.35 }; // turned so the head profile is visible
const sideAngle = (orientation) => (orientation === "white" ? 0 : Math.PI);
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
// Drawn over the pieces so a suggestion is never hidden behind one.
const arrowMaterial = new MeshBasicMaterial({ color: "#15a04a", transparent: true, opacity: 0.8, depthTest: false, depthWrite: false });
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createView3d(parent, { canMove, onDrop, onClick, onDragStart, onFail }) {
  const root = h("div", { class: "board-3d" });
  parent.append(root);
  let stage;
  try { stage = getStage(); } catch (error) {
    console.warn("3D board unavailable:", error.message);
    root.remove();
    setTimeout(onFail);
    return { update() {}, resize() {}, destroy() {}, resetCamera() {}, topView() {}, squarePoint: () => ({ x: 0, y: 0 }) };
  }
  const { renderer, scene, camera, materials } = stage;
  const pieceLayer = new Group();
  const markLayer = new Group();
  const pieces = new Map(); // square -> mesh
  const tweens = new Set();
  const size = { width: 0, height: 0 };
  const angles = { azimuth: null, elevation: HOME };
  let state = null;
  let frame = 0;
  let press = null;
  const view = {};

  const owns = () => stage.owner === view;

  const solid = () => [...pieces.values()].filter((mesh) => !mesh.userData.ghost);

  /** A screen point (in camera units) where the piece can be seen, or null if it is fully hidden. */
  function visiblePoint(mesh, among) {
    const height = mesh.geometry.boundingBox.max.y * mesh.scale.y;
    const point = new Vector3();
    for (const part of [0.45, 0.7, 0.95, 0.2]) {
      point.set(mesh.position.x, height * part, mesh.position.z).project(camera);
      ray.setFromCamera(pointer.set(point.x, point.y), camera);
      if (ray.intersectObjects(among, false)[0]?.object === mesh) return point;
    }
    return null;
  }

  /** Turns see-through any piece that completely hides another one, so both can be seen and clicked. */
  function reveal() {
    for (const mesh of pieces.values()) {
      mesh.userData.ghost = false;
      mesh.material = materials[mesh.userData.code[0]];
    }
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    for (const mesh of pieces.values()) {
      if (mesh.userData.ghost || visiblePoint(mesh, solid())) continue;
      const height = mesh.geometry.boundingBox.max.y * mesh.scale.y;
      const point = new Vector3(mesh.position.x, height * 0.6, mesh.position.z).project(camera);
      ray.setFromCamera(pointer.set(point.x, point.y), camera);
      for (const { object } of ray.intersectObjects(solid(), false)) {
        if (object === mesh) break;
        object.userData.ghost = true;
        object.material = materials[`${object.userData.code[0]}Ghost`];
      }
    }
  }

  function draw() {
    frame = 0;
    if (!owns() || !size.width) return;
    const now = performance.now();
    for (const tween of tweens) {
      const t = Math.min(1, (now - tween.start) / tween.duration);
      tween.step(ease(t));
      if (t === 1) { tweens.delete(tween); tween.done?.(); }
    }
    if (!tweens.size) reveal();
    renderer.render(scene, camera);
    if (tweens.size) schedule(); // frames are only drawn while something moves
  }
  function schedule() { frame ||= requestAnimationFrame(draw); }

  function tween(duration, step, done) {
    if (reducedMotion() || !duration) { step(1); done?.(); }
    else tweens.add({ start: performance.now(), duration, step, done });
    schedule();
  }
  function finishTweens() {
    for (const item of [...tweens]) { tweens.delete(item); item.step(1); item.done?.(); }
  }

  function makePiece(code, square) {
    const geometry = pieceGeometry(code[1]);
    geometry.boundingBox ?? geometry.computeBoundingBox();
    const mesh = new Mesh(geometry, materials[code[0]]);
    mesh.userData = { code, square };
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.scale.set(SCALE, SCALE * SQUASH, SCALE);
    if (code[1] === "n") mesh.rotation.y = KNIGHT_YAW[code[0]];
    if (code[1] === "b") mesh.rotation.y = -0.5;
    mesh.position.set(squareX(square), 0, squareZ(square));
    pieceLayer.add(mesh);
    return mesh;
  }

  function slide(mesh, square) {
    const from = mesh.position.clone();
    const to = new Vector3(squareX(square), 0, squareZ(square));
    const distance = from.distanceTo(to);
    const lift = mesh.userData.code[1] === "n" ? 1.3 : 0.25;
    mesh.userData.square = square;
    tween(distance < 0.01 ? 0 : 220 + distance * 25, (t) => {
      mesh.position.lerpVectors(from, to, t);
      mesh.position.y += Math.sin(t * Math.PI) * lift;
    });
  }

  function discard(mesh, animate) {
    tween(animate ? 320 : 0, (t) => {
      mesh.scale.set(1, SQUASH, 1).multiplyScalar(SCALE * Math.max(0.001, 1 - t));
      mesh.position.y = Math.sin(t * Math.PI) * 0.7;
    }, () => pieceLayer.remove(mesh));
  }

  function appear(mesh, animate) {
    tween(animate ? 360 : 0, (t) => mesh.scale.set(1, SQUASH, 1).multiplyScalar(SCALE * Math.max(0.001, t)));
  }

  /** Moves the existing meshes to match the new position, so pieces travel instead of jumping. */
  function arrange(fen, animate) {
    finishTweens();
    const wanted = new Map(new Chess(fen, { skipValidation: true }).board().flat().filter(Boolean)
      .map((p) => [p.square, p.color + p.type]));
    const free = [];
    for (const [square, mesh] of pieces) {
      if (wanted.get(square) !== mesh.userData.code) { free.push(mesh); pieces.delete(square); }
    }
    const missing = [...wanted].filter(([square]) => !pieces.has(square));
    const gap = (mesh, square) => Math.hypot(mesh.position.x - squareX(square), mesh.position.z - squareZ(square));
    const take = (code, square) => {
      const best = free.filter((m) => m.userData.code === code).sort((a, b) => gap(a, square) - gap(b, square))[0];
      if (best) free.splice(free.indexOf(best), 1);
      return best;
    };
    for (const [square, code] of missing) {
      let mesh = animate ? take(code, square) : undefined;
      if (mesh) { slide(mesh, square); pieces.set(square, mesh); continue; }
      // Promotion: the pawn travels to the last rank, then the new piece grows in its place.
      const pawn = animate && code[1] !== "p" && /[18]$/.test(square) ? take(`${code[0]}p`, square) : undefined;
      mesh = makePiece(code, square);
      pieces.set(square, mesh);
      if (pawn) {
        mesh.visible = false;
        const from = pawn.position.clone();
        tween(260, (t) => pawn.position.lerpVectors(from, mesh.position.clone().setY(0), t), () => {
          pieceLayer.remove(pawn);
          mesh.visible = true;
          appear(mesh, true);
        });
      } else appear(mesh, animate);
    }
    free.forEach((mesh) => discard(mesh, animate));
  }

  let arrowMesh = null;

  function paintArrow() {
    arrowMesh?.geometry.dispose();
    arrowMesh = null;
    if (!state.arrow) return;
    const { from, to } = state.arrow;
    const dx = squareX(to) - squareX(from);
    const dz = squareZ(to) - squareZ(from);
    const shape = new Shape(arrowOutline(Math.hypot(dx, dz)).map(([x, y]) => new Vector2(x, y)));
    const geometry = new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false }).rotateX(-Math.PI / 2);
    arrowMesh = new Mesh(geometry, arrowMaterial);
    arrowMesh.position.set(squareX(from), 0.05, squareZ(from));
    arrowMesh.rotation.y = Math.atan2(-dz, dx);
    arrowMesh.renderOrder = 10;
    markLayer.add(arrowMesh);
  }

  function paintMarks() {
    markLayer.clear();
    paintArrow();
    const add = (kind, square, y) => {
      const [geometry, material] = stage.marks[kind];
      const mesh = new Mesh(geometry, material);
      mesh.position.set(squareX(square), y, squareZ(square));
      markLayer.add(mesh);
    };
    state.lastMove?.forEach((square) => add("last", square, 0.012));
    if (state.selected) add("selected", state.selected, 0.014);
    if (state.checked) add("check", state.checked, 0.016);
    for (const [square, capture] of state.targets) add(capture ? "capture" : "quiet", square, 0.02);
    if (state.hint) add("hint", state.hint, 0.022);
  }

  function aim() {
    stage.aim(angles.azimuth, angles.elevation, size.width, size.height);
    // Text is flipped with the camera so it reads upright from the learner's side.
    const turn = Math.cos(angles.azimuth) < 0 ? Math.PI : 0;
    stage.labels.forEach((label) => { label.rotation.y = turn; });
    schedule();
  }

  function swing(azimuth, elevation) {
    const from = { ...angles };
    const delta = Math.atan2(Math.sin(azimuth - from.azimuth), Math.cos(azimuth - from.azimuth));
    tween(520, (t) => {
      angles.azimuth = from.azimuth + delta * t;
      angles.elevation = from.elevation + (elevation - from.elevation) * t;
      aim();
    });
  }

  /** Takes over the shared canvas. */
  function claim() {
    if (owns()) return;
    stage.owner?.release();
    stage.owner = view;
    root.append(renderer.domElement);
    scene.add(pieceLayer, markLayer);
  }

  view.release = () => {
    finishTweens();
    scene.remove(pieceLayer, markLayer);
    stage.owner = null;
  };

  view.update = (next, { animate = true } = {}) => {
    const previous = state;
    state = next;
    if (angles.azimuth === null) angles.azimuth = sideAngle(next.orientation);
    if (!previous || previous.fen !== next.fen) arrange(next.fen, animate && Boolean(previous) && owns());
    paintMarks();
    if (previous && previous.orientation !== next.orientation) {
      if (owns() && size.width) swing(sideAngle(next.orientation), angles.elevation);
      else angles.azimuth = sideAngle(next.orientation);
    }
    schedule();
  };

  view.resize = (width) => {
    if (!root.isConnected || !width) return;
    claim();
    size.width = width;
    size.height = Math.round(width * 0.88);
    renderer.setSize(size.width, size.height);
    aim();
    draw();
  };

  const ray = new Raycaster();
  const pointer = new Vector2();
  const floor = new Plane(new Vector3(0, 1, 0), 0);
  const hit = new Vector3();
  function cast(event) {
    const box = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(pointer, camera);
  }
  function squareOnBoard() {
    if (!ray.ray.intersectPlane(floor, hit)) return null;
    const file = Math.floor(hit.x + 4);
    const rank = Math.floor(4 - hit.z);
    return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? FILES[file] + (rank + 1) : null;
  }
  /**
   * The body of the piece under the pointer is what was clicked. The square behind it wins when it is
   * a highlighted target and only the piece's upper half covers it, or the piece cannot move.
   */
  function squareAt(event, ignore) {
    cast(event);
    const beneath = squareOnBoard();
    const first = (list) => ray.intersectObjects(list, false)[0];
    const found = first(solid().filter((mesh) => mesh !== ignore));
    if (!found) return beneath ?? first([...pieces.values()])?.object.userData.square ?? null;
    const seen = found.object.userData.square;
    if (seen === state.selected || state.targets.has(seen)) return seen;
    const upper = found.point.y > found.object.geometry.boundingBox.max.y * found.object.scale.y * 0.5;
    if (state.targets.has(beneath) && (upper || !canMove(seen))) return beneath;
    return !canMove(seen) && canMove(beneath) ? beneath : seen;
  }

  function down(event) {
    if (event.button > 0 && event.button !== 2) return;
    finishTweens();
    const square = event.button === 0 ? squareAt(event) : null;
    press = { id: event.pointerId, square, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, mode: null };
    root.setPointerCapture(event.pointerId);
  }
  function move(event) {
    if (!press || event.pointerId !== press.id) return;
    if (!press.mode && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) {
      const draggable = press.square && pieces.has(press.square) && canMove(press.square);
      press.mode = draggable ? "drag" : "rotate";
      if (draggable) { press.mesh = pieces.get(press.square); onDragStart(press.square); }
    }
    if (press.mode === "drag") {
      cast(event);
      if (ray.ray.intersectPlane(floor, hit)) press.mesh.position.set(hit.x, 0.55, hit.z);
      schedule();
    } else if (press.mode === "rotate") {
      angles.azimuth -= (event.clientX - press.lastX) * 0.008;
      angles.elevation = Math.min(TOP, Math.max(LOWEST, angles.elevation + (event.clientY - press.lastY) * 0.006));
      aim();
    }
    press.lastX = event.clientX;
    press.lastY = event.clientY;
  }
  function up(event) {
    if (!press || event.pointerId !== press.id) return;
    const { mode, square, mesh } = press;
    press = null;
    if (mode === "drag") {
      const to = squareAt(event, mesh);
      if (to && to !== square && onDrop.isLegal(square, to)) {
        // Leave the piece where it was dropped; the new position then only has to settle it.
        const victim = pieces.get(to);
        if (victim) discard(victim, true);
        pieces.delete(square);
        pieces.set(to, mesh);
        mesh.userData.square = to;
        mesh.position.set(squareX(to), 0, squareZ(to));
        onDrop(square, to);
      } else slide(mesh, square);
    } else if (!mode && square && event.type === "pointerup") onClick(square);
  }

  root.addEventListener("pointerdown", down);
  root.addEventListener("pointermove", move);
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
  root.addEventListener("contextmenu", (event) => event.preventDefault());
  const lost = () => setTimeout(onFail);
  renderer.domElement.addEventListener("webglcontextlost", lost);

  view.resetCamera = () => swing(sideAngle(state.orientation), HOME);
  view.topView = () => swing(sideAngle(state.orientation), TOP);
  /** A point on screen where the square, or the visible part of its piece, can be clicked. */
  view.squarePoint = (square) => {
    const box = renderer.domElement.getBoundingClientRect();
    const mesh = pieces.get(square);
    scene.updateMatrixWorld();
    const open = () => {
      for (const back of [0, 0.2, 0.35]) {
        const z = squareZ(square) - back * (Math.cos(angles.azimuth) < 0 ? -1 : 1);
        const spot = new Vector3(squareX(square), 0, z).project(camera);
        ray.setFromCamera(pointer.set(spot.x, spot.y), camera);
        if (!ray.intersectObjects(solid(), false).length) return spot;
      }
      return new Vector3(squareX(square), 0, squareZ(square)).project(camera);
    };
    const point = mesh ? visiblePoint(mesh, solid()) ?? new Vector3(squareX(square), 0.4, squareZ(square)).project(camera) : open();
    return { x: box.left + ((point.x + 1) / 2) * box.width, y: box.top + ((1 - point.y) / 2) * box.height };
  };
  view.destroy = () => {
    cancelAnimationFrame(frame);
    arrowMesh?.geometry.dispose();
    renderer.domElement.removeEventListener("webglcontextlost", lost);
    if (owns()) { view.release(); renderer.domElement.remove(); }
    root.remove();
  };
  return view;
}
