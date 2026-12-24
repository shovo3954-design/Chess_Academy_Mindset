/**
 * Staunton-style pieces built from turned profiles, so no model files are downloaded.
 * One square is 1 unit. Each geometry is created once and shared by all pieces of that type.
 */
import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Shape, SphereGeometry, TorusGeometry, Vector2, mergeGeometries,
} from "/vendor/three/three.bundle.min.js";

const SEGMENTS = 32;
const points = (list) => list.map(([r, y]) => new Vector2(r, y));
/** Each section is smooth; the joins between sections stay crisp. */
const turned = (...sections) => sections.map((section) => new LatheGeometry(points(section), SEGMENTS));
const ball = (radius, x, y, z) => new SphereGeometry(radius, 16, 12).translate(x, y, z);
const ring = (radius, tube, y) => new TorusGeometry(radius, tube, 10, SEGMENTS).rotateX(Math.PI / 2).translate(0, y, 0);

const base = (radius) => turned(
  [[0, 0], [radius, 0]],
  [[radius, 0], [radius + 0.012, 0.04], [radius, 0.085]],
  [[radius, 0.085], [radius - 0.06, 0.1]],
  [[radius - 0.06, 0.1], [radius - 0.035, 0.14], [radius - 0.075, 0.175]],
);

const stem = (from, fromY, to, toY) => turned(
  [[from, fromY], [from * 0.62 + to * 0.38, fromY + (toY - fromY) * 0.28], [to * 1.04, fromY + (toY - fromY) * 0.65], [to, toY]],
);

const collar = (radius, y) => turned(
  [[radius - 0.08, y - 0.03], [radius, y]],
  [[radius, y], [radius, y + 0.04]],
  [[radius, y + 0.04], [radius - 0.09, y + 0.07]],
);

function pawn() {
  return [...base(0.3), ...stem(0.225, 0.175, 0.095, 0.55), ...collar(0.19, 0.55), ball(0.17, 0, 0.76, 0)];
}

function rook() {
  const top = turned(
    [[0.17, 0.72], [0.28, 0.8]], [[0.28, 0.8], [0.28, 0.93]], [[0.28, 0.93], [0.19, 0.93]], [[0.19, 0.93], [0.19, 0.86]], [[0.19, 0.86], [0, 0.86]],
  );
  // Battlements: six raised arc segments around the rim.
  const merlons = Array.from({ length: 4 }, (_, i) => [
    new LatheGeometry(points([[0.17, 0.93], [0.17, 1.12], [0.3, 1.12], [0.3, 0.93]]), 8, (i * Math.PI) / 2, Math.PI / 3.2),
  ]).flat();
  return [...base(0.34), ...stem(0.265, 0.175, 0.175, 0.72), ...collar(0.25, 0.68), ...top, ...merlons];
}

function bishop() {
  const mitre = turned([[0.09, 0.94], [0.17, 1.03], [0.165, 1.14], [0.11, 1.26], [0.045, 1.33], [0, 1.35]]);
  const slit = new TorusGeometry(0.16, 0.03, 6, SEGMENTS).rotateX(Math.PI / 2).rotateZ(0.7).translate(0, 1.14, 0);
  return [...base(0.32), ...stem(0.245, 0.175, 0.085, 0.84), ...collar(0.2, 0.83), ...collar(0.14, 0.9), ...mitre, slit, ball(0.055, 0, 1.39, 0)];
}

function queen() {
  const crown = turned(
    [[0.1, 1.12], [0.16, 1.25], [0.25, 1.44]], [[0.25, 1.44], [0.18, 1.44]], [[0.18, 1.44], [0.11, 1.5], [0, 1.53]],
  );
  const pearls = Array.from({ length: 10 }, (_, i) => ball(0.042, Math.cos((i * Math.PI) / 5) * 0.228, 1.465, Math.sin((i * Math.PI) / 5) * 0.228));
  return [...base(0.37), ...stem(0.295, 0.175, 0.105, 1.02), ...collar(0.23, 1.0), ...collar(0.17, 1.08), ...crown, ...pearls, ball(0.07, 0, 1.58, 0)];
}

function king() {
  const crown = turned(
    [[0.11, 1.2], [0.17, 1.36], [0.23, 1.52]], [[0.23, 1.52], [0.23, 1.56]], [[0.23, 1.56], [0.1, 1.64], [0, 1.66]],
  );
  const cross = [new BoxGeometry(0.1, 0.42, 0.1).translate(0, 1.85, 0), new BoxGeometry(0.34, 0.1, 0.1).translate(0, 1.89, 0)];
  return [...base(0.38), ...stem(0.305, 0.175, 0.115, 1.1), ...collar(0.245, 1.08), ...collar(0.18, 1.16), ...crown, ...cross];
}

/** The knight's head is a bevelled side profile that faces +x. */
function knight() {
  const head = new Shape();
  head.moveTo(-0.22, 0);
  head.bezierCurveTo(-0.3, 0.28, -0.27, 0.62, -0.08, 0.8);
  head.lineTo(-0.075, 0.98); // ear
  head.lineTo(0.03, 0.84);
  head.bezierCurveTo(0.16, 0.8, 0.24, 0.68, 0.36, 0.52);
  head.bezierCurveTo(0.41, 0.45, 0.38, 0.36, 0.3, 0.35); // muzzle
  head.lineTo(0.2, 0.4);
  head.bezierCurveTo(0.12, 0.45, 0.06, 0.44, 0.03, 0.4); // jaw
  head.bezierCurveTo(0.08, 0.27, 0.22, 0.16, 0.22, 0);
  head.closePath();
  const skull = new ExtrudeGeometry(head, { depth: 0.14, bevelThickness: 0.075, bevelSize: 0.045, bevelSegments: 4, curveSegments: 16 })
    .translate(0, 0.2, -0.07);
  const eyes = [ball(0.032, 0.1, 0.88, 0.145), ball(0.032, 0.1, 0.88, -0.145)];
  const mane = Array.from({ length: 4 }, (_, i) =>
    new CylinderGeometry(0.035, 0.035, 0.27, 8).rotateX(Math.PI / 2).translate(-0.27 + i * 0.012 * i, 0.48 + i * 0.14, 0));
  return [...base(0.34), ...collar(0.27, 0.17), skull, ...eyes, ...mane, ring(0.235, 0.018, 0.245)];
}

const BUILDERS = { p: pawn, r: rook, n: knight, b: bishop, q: queen, k: king };
/** [width, height] of each type, chosen so the silhouettes are easy to tell apart. */
const PROPORTIONS = { p: [0.86, 0.8], r: [1.04, 0.95], n: [1.12, 1.18], b: [0.92, 1.04], q: [0.94, 0.98], k: [0.94, 0.98] };
const cache = new Map();

export function pieceGeometry(type) {
  if (!cache.has(type)) {
    const parts = BUILDERS[type]().map((g) => (g.index ? g.toNonIndexed() : g));
    const [width, height] = PROPORTIONS[type];
    cache.set(type, mergeGeometries(parts).scale(width, height, width));
  }
  return cache.get(type);
}
