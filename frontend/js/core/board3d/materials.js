/** Procedural wood textures and the physical materials used by the 3D board. */
import {
  CanvasTexture, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace,
} from "/vendor/three/three.bundle.min.js";

/** Deterministic noise so the grain looks the same on every visit. */
function random(seed) {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
}

function grain(context, x, y, size, base, streak, next) {
  context.save();
  context.beginPath();
  context.rect(x, y, size, size);
  context.clip();
  context.fillStyle = base;
  context.fillRect(x, y, size, size);
  context.strokeStyle = streak;
  for (let i = 0; i < size / 3; i++) {
    context.globalAlpha = 0.05 + next() * 0.16;
    context.lineWidth = 0.5 + next() * 2.5;
    const start = x + next() * size;
    context.beginPath();
    context.moveTo(start, y);
    context.bezierCurveTo(start + (next() - 0.5) * 18, y + size / 3, start + (next() - 0.5) * 18, y + (2 * size) / 3, start + (next() - 0.5) * 12, y + size);
    context.stroke();
  }
  context.restore();
}

function canvasTexture(width, height, draw, anisotropy) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

export function createMaterials(anisotropy) {
  const squares = canvasTexture(1024, 1024, (context) => {
    const next = random(11);
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        const light = (row + column) % 2 === 0;
        grain(context, column * 128, row * 128, 128, light ? "#bf9763" : "#5c351d", light ? "#86602f" : "#22100a", next);
      }
    }
  }, anisotropy);
  const wood = (base, streak, seed) => {
    const texture = canvasTexture(512, 512, (context) => grain(context, 0, 0, 512, base, streak, random(seed)), anisotropy);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    return texture;
  };
  const table = wood("#241a14", "#0b0705", 5);
  table.repeat.set(4, 4);
  const piece = (options) => new MeshPhysicalMaterial({ clearcoat: 0.7, clearcoatRoughness: 0.22, ...options });

  const materials = {
    squares: new MeshPhysicalMaterial({ map: squares, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
    frame: new MeshPhysicalMaterial({ map: wood("#4a2c19", "#160b05", 23), roughness: 0.38, clearcoat: 0.55 }),
    inlay: new MeshStandardMaterial({ color: "#d6ad59", metalness: 0.7, roughness: 0.35 }),
    table: new MeshStandardMaterial({ map: table, roughness: 0.75 }),
    w: piece({ color: "#ded0ae", roughness: 0.42, clearcoat: 0.45 }),
    b: piece({ color: "#231e1c", roughness: 0.26, metalness: 0.45, clearcoat: 0.9 }),
  };
  // See-through copies for a piece that would otherwise hide another one.
  for (const side of ["w", "b"]) {
    materials[`${side}Ghost`] = materials[side].clone();
    Object.assign(materials[`${side}Ghost`], { transparent: true, opacity: 0.38, depthWrite: false });
  }
  return materials;
}

/** Coordinate letter or number printed on the frame. */
export function labelMaterial(text, anisotropy) {
  const map = canvasTexture(64, 64, (context) => {
    context.fillStyle = "#e7cf96";
    context.font = "600 44px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 32, 34);
  }, anisotropy);
  return new MeshBasicMaterial({ map, transparent: true });
}
