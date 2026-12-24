/**
 * The one WebGL scene shared by every 3D board: table, wooden board, lights and camera.
 * Browsers limit the number of WebGL contexts, so boards take turns using this one.
 */
import {
  ACESFilmicToneMapping, CircleGeometry, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, RingGeometry, RoomEnvironment, RoundedBoxGeometry, Scene, Vector3, WebGLRenderer,
} from "/vendor/three/three.bundle.min.js";
import { createMaterials, labelMaterial } from "./materials.js";

export const FILES = "abcdefgh";
export const squareX = (square) => FILES.indexOf(square[0]) - 3.5;
export const squareZ = (square) => 3.5 - (Number(square[1]) - 1);

const flat = (geometry) => geometry.rotateX(-Math.PI / 2);
let stage = null;
let supported = null;

/** After a graphics failure the flat board is used until the page is reloaded. */
export function disable3d() {
  supported = false;
}

export function supports3d() {
  if (supported === null) {
    const canvas = document.createElement("canvas");
    supported = Boolean(window.WebGLRenderingContext && canvas.getContext("webgl2"));
  }
  return supported;
}

function markKit() {
  const material = (color, opacity) => new MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false });
  return {
    last: [flat(new PlaneGeometry(1, 1)), material("#f2c84b", 0.42)],
    selected: [flat(new PlaneGeometry(1, 1)), material("#3fae72", 0.55)],
    check: [flat(new CircleGeometry(0.52, 40)), material("#e0392b", 0.75)],
    hint: [flat(new RingGeometry(0.4, 0.49, 40)), material("#3d9be9", 0.95)],
    quiet: [flat(new CircleGeometry(0.15, 24)), material("#12452c", 0.7)],
    capture: [flat(new RingGeometry(0.4, 0.49, 40)), material("#12452c", 0.75)],
  };
}

function build() {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "low-power" });
  const modest = (navigator.hardwareConcurrency ?? 4) <= 4;
  renderer.setPixelRatio(Math.min(devicePixelRatio, modest ? 1.5 : 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.domElement.className = "board-canvas";
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  const generator = new PMREMGenerator(renderer);
  scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.38;
  generator.dispose();

  const sun = new DirectionalLight("#fff1d8", 1.9);
  sun.position.set(-5, 11, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(modest ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 4, far: 24 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, new HemisphereLight("#dfe8ff", "#2a1d12", 0.35));

  const materials = createMaterials(anisotropy);
  const add = (geometry, material, y, receive = true) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.y = y;
    mesh.receiveShadow = receive;
    scene.add(mesh);
    return mesh;
  };
  add(flat(new PlaneGeometry(60, 60)), materials.table, -0.56);
  add(new RoundedBoxGeometry(9.2, 0.55, 9.2, 4, 0.12), materials.frame, -0.285).castShadow = true;
  add(new RoundedBoxGeometry(8.14, 0.04, 8.14, 2, 0.015), materials.inlay, -0.016);
  add(flat(new PlaneGeometry(8, 8)), materials.squares, 0.006);

  // Coordinates on all four sides, so they stay readable while the board is rotated.
  const labels = [];
  const plane = flat(new PlaneGeometry(0.34, 0.34));
  for (let i = 0; i < 8; i++) {
    const file = labelMaterial(FILES[i], anisotropy);
    const rank = labelMaterial(String(i + 1), anisotropy);
    for (const side of [-1, 1]) {
      const a = add(plane, file, 0.0, false);
      a.position.set(i - 3.5, -0.002, side * 4.33);
      const b = add(plane, rank, 0.0, false);
      b.position.set(side * 4.33, -0.002, 3.5 - i);
      labels.push(a, b);
    }
  }

  const camera = new PerspectiveCamera(30, 1, 1, 100);
  const probe = new Vector3();
  const extremes = [];
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) extremes.push([x * 4.6, 0, z * 4.6], [x * 4.6, -0.56, z * 4.6], [x * 3.8, 2.2, z * 3.6]);
  }

  /** Places the camera at the given angles, then backs off until the whole board is in frame. */
  function aim(azimuth, elevation, width, height) {
    camera.clearViewOffset();
    camera.aspect = width / height;
    let distance = 26;
    let top = 1;
    let bottom = -1;
    for (let pass = 0; pass < 4; pass++) {
      camera.position.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(distance);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      let widest = 0;
      top = -Infinity;
      bottom = Infinity;
      for (const point of extremes) {
        probe.set(...point).project(camera);
        widest = Math.max(widest, Math.abs(probe.x));
        top = Math.max(top, probe.y);
        bottom = Math.min(bottom, probe.y);
      }
      distance *= Math.max(widest, (top - bottom) / 2) / 0.98;
    }
    camera.setViewOffset(width, height, 0, (-(top + bottom) / 4) * height, width, height);
    camera.updateMatrixWorld();
  }

  return { renderer, scene, camera, materials, labels, marks: markKit(), aim, owner: null };
}

export function getStage() {
  return (stage ??= build());
}
