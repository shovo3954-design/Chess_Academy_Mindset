/** Practice hub: spaced review, mistakes, timed challenge and free exploration. */
import { api } from "../core/api.js";
import { h, button, pageHead, onLeave } from "../core/dom.js";
import { createTrainer } from "../core/trainer.js";
import { runSequence } from "../core/sequence.js";
import { exerciseFor, puzzleExercise } from "../core/exercises.js";

const DURATION = 180;

export async function practiceView() {
  const [progress, { puzzles }] = await Promise.all([api.progress(), api.catalog()]);
  const stage = h("div", { class: "stack" });
  let timer;
  onLeave(() => clearInterval(timer));
  const reset = () => { clearInterval(timer);  };

  async function review(ids) {
    reset();
    stage.replaceChildren(h("p", { class: "muted" }, "Loading…"));
    const exercises = await Promise.all(ids.slice(0, 20).map((id) => exerciseFor(api, id)));
    stage.replaceChildren(runSequence(exercises, createTrainer));
  }

  function challenge() {
    reset();
    const order = [...puzzles].sort(() => Math.random() - 0.5).sort((a, b) => Math.floor(a.rating / 500) - Math.floor(b.rating / 500));
    let index = 0, score = 0, strikes = 0, left = DURATION;
    const status = h("h2", { role: "timer" });
    const host = h("div", {});
    const update = () => { status.textContent = `Time ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} · Score ${score} · Strikes ${strikes}/3`; };
    const end = () => {
      clearInterval(timer);
      
      host.replaceChildren(h("div", { class: "card" }, h("h2", {}, "Challenge over"), h("p", {}, `You solved ${score} puzzle(s).`), button("Play again", challenge)));
    };
    function next() {
      
      const puzzle = order[index++ % order.length];
      let failed = false;
      host.replaceChildren(createTrainer(puzzleExercise(puzzle), {
        onResult: (correct) => {
          api.attempt(puzzle.id, correct).catch((e) => console.warn(e.message));
          if (!correct) { failed = true; strikes++; update(); setTimeout(() => host.isConnected && left > 0 && (strikes >= 3 ? end() : next()), 900); }
        },
        onDone: () => { if (!failed) { score++; update(); setTimeout(() => host.isConnected && left > 0 && next(), 700); } },
      }).element);
    }
    stage.replaceChildren(status, host);
    update();
    next();
    timer = setInterval(() => { left--; update(); if (left <= 0) end(); }, 1000);
  }

  const card = (title, text, action) => h("section", { class: "card stack" }, h("h3", {}, title), h("p", { class: "muted" }, text), action);
  const start = (ids, empty) => button(ids.length ? `Start (${Math.min(ids.length, 20)})` : empty, () => review(ids), { disabled: !ids.length });

  return h("div", {}, pageHead("Practice", "Revisit what is due, fix mistakes, or test yourself against the clock."),
    h("div", { class: "grid" },
      card("Spaced review", "Items return after 1, 3, 7, 16 and 35 days as you keep getting them right.", start(progress.due, "Nothing due")),
      card("Past mistakes", "Exercises whose latest attempt was wrong.", start(progress.incorrect, "No mistakes to review")),
      card("Challenge", "Three minutes, three strikes. Harder puzzles as you go.", button("Start challenge", challenge, { "data-action": "challenge" })),
      card("Free exploration", "Set up any position, import PGN, and analyse with Stockfish.", h("a", { class: "btn", href: "#/analysis" }, "Open analysis board"))),
    h("div", { style: "margin-top:24px" }, stage));
}
