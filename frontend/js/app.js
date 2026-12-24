/** Hash router and application start. */
import { h, runCleanups } from "./core/dom.js";
import { api } from "./core/api.js";
import { initTheme } from "./core/theme.js";
import { initSidebar } from "./core/sidebar.js";
import { trackTime } from "./core/time.js";
import { stopEngine } from "./core/engine.js";
import { dashboardView } from "./views/dashboard.js";
import { libraryView } from "./views/library.js";
import { lessonView } from "./views/lesson.js";
import { tacticsView } from "./views/tactics.js";
import { practiceView } from "./views/practice.js";
import { analysisView } from "./views/analysis.js";
import { progressView } from "./views/progress.js";
import { settingsView } from "./views/settings.js";

const routes = {
  dashboard: dashboardView,
  openings: () => libraryView("openings"),
  middlegame: () => libraryView("middlegame"),
  endgame: () => libraryView("endgame"),
  lesson: (_params, id) => lessonView(id),
  tactics: tacticsView,
  practice: practiceView,
  analysis: analysisView,
  progress: progressView,
  settings: settingsView,
};

const main = document.getElementById("main");
const nav = document.getElementById("nav");
const toggle = document.querySelector(".menu-toggle");
let navigation = 0;

async function render() {
  const run = ++navigation;
  const [path, query] = location.hash.replace(/^#\//, "").split("?");
  const [name = "dashboard", id] = path.split("/");
  const view = routes[name] ?? routes.dashboard;
  runCleanups();
  stopEngine();
  nav.classList.remove("open");
  toggle.setAttribute("aria-expanded", "false");
  const section = name === "analysis" ? "practice" : routes[name] ? name : "dashboard";
  for (const link of nav.querySelectorAll("[data-nav]")) link.toggleAttribute("aria-current", false);
  nav.querySelector(`[data-nav="${section}"]`)?.setAttribute("aria-current", "page");
  main.replaceChildren(h("p", { class: "muted" }, "Loading…"));
  try {
    const content = await view(new URLSearchParams(query), id);
    if (run !== navigation) return;
    main.replaceChildren(content);
    // A lesson highlights the section it belongs to.
    if (name === "lesson") nav.querySelector(`[data-nav="${(await api.lesson(id)).module}"]`)?.setAttribute("aria-current", "page");
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  } catch (error) {
    if (run === navigation) main.replaceChildren(h("div", { class: "card" }, h("h2", {}, "Something went wrong"), h("p", {}, error.message)));
  }
}

toggle.addEventListener("click", () => toggle.setAttribute("aria-expanded", nav.classList.toggle("open")));
addEventListener("hashchange", render);
initTheme();
initSidebar();
trackTime();
render();
