import { api } from "../core/api.js";
import { h, pageHead, bar, minutes } from "../core/dom.js";
import { stat, moduleMeters, timeChart } from "./dashboard.js";

export async function progressView() {
  const [progress, { lessons }] = await Promise.all([api.progress(), api.catalog()]);
  const title = (id) => lessons.find((l) => l.id === id.split(":")[0])?.title ?? "Tactics puzzle";
  const topics = [...progress.topics].sort((a, b) => a.accuracy - b.accuracy);
  const empty = (text) => h("p", { class: "muted" }, text);

  return h("div", {}, pageHead("My Progress", "Based only on the exercises you have attempted."),
    h("div", { class: "stats" }, stat("Attempts", progress.attempts), stat("Accuracy", progress.accuracy === null ? "—" : `${progress.accuracy}%`),
      stat("Day streak", progress.streak), stat("Training time", minutes(progress.totalSeconds)), stat("Lessons", progress.completed.length)),
    h("div", { class: "two" },
      h("section", { class: "card" }, h("h3", {}, "Course progress"), moduleMeters(progress.modules)),
      h("section", { class: "card" }, h("h3", {}, "Training time"), timeChart(progress.history))),
    h("div", { class: "two" },
      h("section", { class: "card" }, h("h3", {}, "Accuracy by topic"), topics.length ? topics.map((t) =>
        h("div", { class: "meter" }, h("div", { class: "row" }, h("span", {}, t.topic), h("span", { class: "muted" }, `${t.accuracy}% of ${t.attempts}`)), bar(t.accuracy, 100))) : empty("Solve some exercises to see this.")),
      h("section", { class: "card" }, h("h3", {}, "Weakest topics"),
        progress.weak.length ? h("ul", {}, progress.weak.map((t) => h("li", {}, `${t.topic} (${t.accuracy}%)`))) : empty("None yet. A topic appears here below 70% after three attempts."),
        h("h3", {}, "Recently incorrect"),
        progress.incorrect.length ? [h("ul", {}, progress.incorrect.slice(0, 8).map((id) => h("li", {}, title(id)))), h("a", { class: "btn", href: "#/practice" }, "Review them")] : empty("Nothing to fix."))),
    h("div", { class: "section-title" }, h("h2", {}, "Achievements")),
    h("div", { class: "grid" }, progress.achievements.map((a) => h("div", { class: `card badge ${a.earned ? "earned" : ""}` },
      h("h3", {}, a.title), h("p", {}, a.goal), bar(a.value, a.target), h("span", { class: "muted" }, a.earned ? "Earned" : `${a.value} / ${a.target}`)))));
}
