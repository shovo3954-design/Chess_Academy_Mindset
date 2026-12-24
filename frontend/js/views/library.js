/** Lesson lists for Openings, Middlegame and Endgame: search, level filter, class progress. */
import { api } from "../core/api.js";
import { h, pageHead, bar } from "../core/dom.js";

const INTRO = {
  openings: ["Openings", "Study the ideas, explore the variations, then play each line from memory."],
  middlegame: ["Middlegame", "Positional play, planning and tactical patterns, with a position to solve in each."],
  endgame: ["Endgame", "The essential positions and the techniques that convert or save them."],
};

const LEVELS = ["beginner", "intermediate", "advanced"];

function difficulty(level) {
  const rank = LEVELS.indexOf(level) + 1;
  return h("span", { class: "difficulty", role: "img", "aria-label": `Difficulty ${rank} of 3` },
    LEVELS.map((_, i) => h("i", { class: i < rank ? "on" : "" })));
}

export function lessonCard(lesson, completed, extra) {
  return h("a", { class: "card lesson-card", href: `#/lesson/${lesson.id}` },
    h("div", { class: "row" }, h("span", { class: "tag" }, lesson.level), completed.has(lesson.id) && h("span", { class: "tag done" }, "Completed"), extra && h("span", { class: "tag" }, extra), difficulty(lesson.level)),
    h("h3", {}, lesson.title), h("span", { class: "muted" }, lesson.summary));
}

export async function libraryView(module) {
  const [{ lessons }, progress] = await Promise.all([api.catalog(), api.progress()]);
  const completed = new Set(progress.completed);
  const mine = lessons.filter((l) => l.module === module);
  const results = h("div", {});
  const search = h("input", { type: "search", placeholder: "Search lessons", "aria-label": "Search lessons", oninput: render });
  const level = h("select", { "aria-label": "Level", onchange: render },
    ["all", "beginner", "intermediate", "advanced"].map((v) => h("option", { value: v }, v === "all" ? "All levels" : v)));
  const bookmarked = h("input", { type: "checkbox", onchange: render });

  function render() {
    const text = search.value.trim().toLowerCase();
    const shown = mine.filter((l) => (level.value === "all" || l.level === level.value)
      && (!bookmarked.checked || progress.bookmarks.includes(l.id))
      && `${l.title} ${l.summary} ${l.category}`.toLowerCase().includes(text));
    // The academy's focus openings come first.
    const focus = (c) => (/^(Italian|Caro-Kann)/.test(c) ? (c.startsWith("Italian") ? 0 : 1) : 2);
    const categories = [...new Set(mine.map((l) => l.category))].filter((c) => shown.some((l) => l.category === c))
      .sort((x, y) => focus(x) - focus(y));
    results.replaceChildren(...categories.map((category) => {
      const all = mine.filter((l) => l.category === category);
      const done = all.filter((l) => completed.has(l.id)).length;
      return h("section", {},
        h("div", { class: "section-title" }, h("h2", {}, category), h("span", { class: "muted" }, `${done} of ${all.length} completed`)),
        bar(done, all.length),
        h("div", { class: "grid", style: "margin-top:12px" }, shown.filter((l) => l.category === category).map((l) => lessonCard(l, completed))));
    }));
    if (!categories.length) results.append(h("p", { class: "muted" }, "No lessons match these filters."));
  }
  render();
  const [title, subtitle] = INTRO[module];
  return h("div", {}, pageHead(title, subtitle),
    h("div", { class: "row" }, search, level, h("label", { class: "row" }, bookmarked, "Bookmarked only")), results);
}
