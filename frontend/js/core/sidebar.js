/** Hides or shows the desktop sidebar and remembers the choice. */
const KEY = "academy-sidebar";

export function initSidebar() {
  const button = document.querySelector(".sidebar-toggle");
  const show = (hidden) => {
    document.documentElement.classList.toggle("sidebar-hidden", hidden);
    const label = hidden ? "Show sidebar" : "Hide sidebar";
    button.textContent = hidden ? "»" : "«";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-expanded", String(!hidden));
  };
  let hidden = false;
  try { hidden = localStorage.getItem(KEY) === "hidden"; } catch { /* private mode */ }
  show(hidden);
  button.addEventListener("click", () => {
    hidden = !hidden;
    try { localStorage.setItem(KEY, hidden ? "hidden" : "shown"); } catch { /* private mode */ }
    show(hidden);
  });
}
