/** Remembers whether this viewer wants the 3D or the flat board. */
const KEY = "academy-board";
let fallback = "3d"; // used when storage is unavailable

export function prefers3d() {
  try { return (localStorage.getItem(KEY) ?? fallback) === "3d"; } catch { return fallback === "3d"; }
}

export function setPrefers3d(on) {
  fallback = on ? "3d" : "2d";
  try { localStorage.setItem(KEY, fallback); } catch { /* private mode */ }
}
