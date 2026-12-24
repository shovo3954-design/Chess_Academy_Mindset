/** Runs exercises one after another, records each result, and summarises the set. */
import { api } from "./api.js";
import { h, button } from "./dom.js";

export function runSequence(exercises, createTrainer, { engineCheck = true } = {}) {
  const host = h("div", { class: "stack" });
  let index = 0;
  let clean = 0;

  function show() {
    
    if (index >= exercises.length) {
      host.replaceChildren(h("div", { class: "card" }, h("h2", {}, "Set complete"),
        h("p", {}, `${clean} of ${exercises.length} solved without help or mistakes.`),
        button("Practise again", () => { index = 0; clean = 0; show(); })));
      return;
    }
    const exercise = exercises[index];
    const next = button(index + 1 < exercises.length ? "Next exercise" : "Finish", () => { index++; show(); }, { class: "btn primary", "data-action": "continue", hidden: true });
    const trainer = createTrainer(exercise, {
      engineCheck: engineCheck && !exercise.playerColor,
      actions: [next, button("Skip", () => { index++; show(); })],
      onResult: (correct) => api.attempt(exercise.id, correct)
        .then(() => host.dispatchEvent(new CustomEvent("recorded", { bubbles: true })))
        .catch((e) => console.warn(e.message)),
      onDone: (perfect) => { if (perfect) clean++; next.hidden = false; },
    });
    host.replaceChildren(h("p", { class: "muted" }, `Exercise ${index + 1} of ${exercises.length}`), trainer.element);
  }
  show();
  return host;
}
