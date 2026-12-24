import { api, today } from "../core/api.js";
import { h, pageHead, bar, minutes } from "../core/dom.js";
import { lessonCard } from "./library.js";

export const stat = (label, value) => h("div", { class: "card stat" }, h("span", { class: "muted" }, label), h("strong", {}, value));

export function moduleMeters(modules) {
  return Object.entries({ openings: "Openings", middlegame: "Middlegame", endgame: "Endgame" }).map(([key, label]) =>
    h("div", { class: "meter" }, h("div", { class: "row" }, h("span", {}, label), h("span", { class: "muted" }, `${modules[key].done} / ${modules[key].total}`)), bar(modules[key].done, modules[key].total)));
}

export function timeChart(history) {
  const max = Math.max(60, ...history.map((d) => d.seconds));
  return h("div", {}, h("div", { class: "chart", role: "img", "aria-label": "Training time over the last 14 days" },
    history.map((d) => h("div", { style: `height:${(100 * d.seconds) / max}%`, title: `${d.day}: ${minutes(d.seconds)}` }))),
    h("div", { class: "chart-labels" }, h("span", {}, history[0].day.slice(5)), h("span", {}, "Today")));
}

export async function dashboardView() {
  const [me, progress, { lessons, puzzles }] = await Promise.all([api.me(), api.progress(), api.catalog()]);
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const completed = new Set(progress.completed);
  const goal = me.dailyGoal * 60;
  // Same puzzle for everyone on a given day.
  const daily = puzzles[Math.floor(Date.parse(today()) / 86400000) % puzzles.length];
  const cards = (items) => h("div", { class: "grid" }, items.map((r) => lessonCard(byId.get(r.id), completed, r.reason)));

  return h("div", {}, pageHead(`Welcome${me.username ? `, ${me.username}` : ""}`, `Your level: ${me.level}. Change it in Settings.`),
    h("div", { class: "stats" },
      stat("Day streak", progress.streak), stat("Training time", minutes(progress.totalSeconds)),
      stat("Lessons completed", progress.completed.length), stat("Accuracy", progress.accuracy === null ? "—" : `${progress.accuracy}%`)),
    h("div", { class: "two" },
      h("section", { class: "card" }, h("h3", {}, "Today's goal"), h("p", {}, `${Math.floor(progress.todaySeconds / 60)} of ${me.dailyGoal} minutes`), bar(progress.todaySeconds, goal),
        h("h3", { style: "margin-top:18px" }, "Last 14 days"), timeChart(progress.history)),
      h("section", { class: "card" }, h("h3", {}, "Course progress"), moduleMeters(progress.modules),
        h("h3", {}, "Daily puzzle"), h("p", { class: "muted" }, `${daily.theme} · ${daily.level}`),
        h("a", { class: "btn primary", href: `#/tactics?id=${encodeURIComponent(daily.id)}` }, "Solve today's puzzle"))),
    h("div", { class: "section-title" }, h("h2", {}, "Recommended next")), cards(progress.recommended),
    progress.recent.length ? [h("div", { class: "section-title" }, h("h2", {}, "Recently practised")), cards(progress.recent.map((id) => ({ id })))] : null);
}
