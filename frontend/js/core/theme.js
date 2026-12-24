const KEY = "academy-theme";

export function getTheme() {
  return document.documentElement.dataset.theme;
}

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* private mode */ }
}

export function initTheme() {
  let stored;
  try { stored = localStorage.getItem(KEY); } catch { /* private mode */ }
  setTheme(stored ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
}
