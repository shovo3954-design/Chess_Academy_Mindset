/** Puzzle training by theme and difficulty, timed or untimed. */
import { api } from "../core/api.js";
import { h, button, pageHead, onLeave } from "../core/dom.js";
import { createTrainer } from "../core/trainer.js";
import { puzzleExercise } from "../core/exercises.js";

export async function tacticsView(params) {
  const [{ puzzles }, progress] = await Promise.all([api.catalog(), api.progress()]);
  const attempted = { ...progress.attempted };
  const options = (values, all) => [h("option", { value: "" }, all), ...values.map((v) => h("option", { value: v }, v))];
  const theme = h("select", { "aria-label": "Theme", onchange: () => nextPuzzle() }, options([...new Set(puzzles.map((p) => p.theme))].sort(), "All themes"));
  const level = h("select", { "aria-label": "Difficulty", onchange: () => nextPuzzle() }, options(["beginner", "intermediate", "advanced"], "All levels"));
  const timed = h("input", { type: "checkbox", onchange: () => nextPuzzle() });
  const host = h("div", { class: "stack" });
  const history = h("ul", { class: "list" });
  let timer;
  let current;
  onLeave(() => clearInterval(timer));

  function choose() {
    const pool = puzzles.filter((p) => (!theme.value || p.theme === theme.value) && (!level.value || p.level === level.value) && p !== current);
    const fresh = pool.filter((p) => !attempted[p.id]);
    const from = fresh.length ? fresh : pool;
    return from[Math.floor(Math.random() * from.length)] ?? current;
  }

  function nextPuzzle(specific) {
    clearInterval(timer);
    
    current = specific ?? choose();
    if (!current) return host.replaceChildren(h("p", { class: "muted" }, "No puzzle matches that theme and level."));
    const puzzle = current;
    const clock = h("strong", { role: "timer" });
    const next = button("Next puzzle", () => nextPuzzle(), { "data-action": "continue" });
    const started = Date.now();
    let solved = false;
    const log = (correct) => {
      attempted[puzzle.id] = correct ? 1 : 0;
      api.attempt(puzzle.id, correct).catch((e) => console.warn(e.message));
      history.prepend(h("li", {}, button(`${puzzle.theme} · ${puzzle.rating}`, () => nextPuzzle(puzzle), { class: "btn ghost" }),
        h("span", { class: "muted" }, correct ? "Solved" : "Missed")));
    };
    let reported = false;
    const report = (correct) => { if (!reported) { reported = true; log(correct); } };
    const trainer = createTrainer(puzzleExercise(puzzle), {
      actions: [next], onResult: report,
      onDone: () => { solved = true; clearInterval(timer); },
    });
    if (timed.checked) {
      const tick = () => {
        const left = 60 - Math.floor((Date.now() - started) / 1000);
        clock.textContent = `${Math.max(0, left)} s`;
        if (left <= 0 && !solved) { clearInterval(timer); report(false); clock.textContent = "Time is up (you can still finish the puzzle)."; }
      };
      tick();
      timer = setInterval(tick, 250);
    }
    host.replaceChildren(h("div", { class: "row" }, h("span", { class: "tag" }, puzzle.level), h("span", { class: "tag" }, `Estimated difficulty ${puzzle.rating}`), clock), trainer.element);
  }

  nextPuzzle(puzzles.find((p) => p.id === params.get("id")));
  return h("div", { class: "stack" }, pageHead("Tactics", `${puzzles.length} puzzles. Every solution was checked with Stockfish.`),
    h("div", { class: "row" }, theme, level, h("label", { class: "row" }, timed, "Timed (60 s)")), host,
    h("section", { class: "card" }, h("h3", {}, "This session"), history));
}
