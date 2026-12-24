/** One lesson: learn (explore), practise (solve), review questions and personal notes. */
import { api } from "../core/api.js";
import { h, button, pageHead, list } from "../core/dom.js";
import { createExplorer } from "../core/explorer-board.js";
import { createCoach } from "../core/coach.js";
import { buildTree } from "../core/tree.js";
import { createTrainer } from "../core/trainer.js";
import { runSequence } from "../core/sequence.js";
import { openingExercise, lessonExercise } from "../core/exercises.js";

const block = (title, content) => content?.length && h("section", { class: "card" }, h("h3", {}, title), list(content));

function learnOpening(lesson) {
  const root = buildTree(lesson.lines);
  let coach;
  const explorer = createExplorer(root, { emptyNote: "Starting position. Press Next to walk through the main line, or make any move to explore.", onChange: (node) => coach?.update(node) });
  coach = createCoach(explorer);
  coach.update(explorer.current);
  const sanOf = (entry) => (Array.isArray(entry) ? entry[0] : entry);
  const select = (line) => {
    const last = line.moves.reduce((node, entry) => node.children.find((c) => c.san === sanOf(entry)), root);
    explorer.follow(last);
  };
  const element = h("div", { class: "stack" },
    h("div", { class: "trainer" }, explorer.boardColumn, h("div", { class: "stack" }, explorer.panel, coach.panel)),
    h("div", { class: "two" }, block("Strategic ideas", lesson.ideas), block("Plans for White", lesson.plans.white),
      block("Plans for Black", lesson.plans.black), block("Common mistakes", lesson.mistakes), block("Tactical patterns", lesson.tactics),
      lesson.history && h("section", { class: "card" }, h("h3", {}, "Background"), h("p", {}, lesson.history))));
  element.selectLine = (index) => select(lesson.lines[index]);
  return element;
}

function learnConcept(lesson) {
  const example = lesson.exercises[0];
  const moves = example.solution.map((san, i) => [san, i === example.solution.length - 1 ? example.why : ""]);
  const explorer = createExplorer(buildTree([{ moves }], example.fen), {
    orientation: example.fen.split(" ")[1] === "w" ? "white" : "black",
    emptyNote: "Example position. Think first, then press Next to see the key idea, or try your own moves.",
  });
  return h("div", { class: "stack" }, h("p", { class: "note" }, lesson.intro),
    h("div", { class: "trainer" }, explorer.boardColumn, h("div", { class: "stack" }, explorer.panel,
      block("Remember", lesson.ideas),
      h("a", { class: "btn", href: `#/analysis?fen=${encodeURIComponent(example.fen)}` }, "Play this position against Stockfish"))));
}

function review(lesson) {
  if (!lesson.review?.length) return null;
  return h("section", { class: "card stack" }, h("h2", {}, "Review questions"), lesson.review.map((item, question) => {
    const answer = h("p", { role: "status" });
    return h("div", {}, h("h3", {}, item.q), h("div", { class: "row" }, item.options.map((option, i) =>
      button(option, () => {
        answer.textContent = i === item.answer ? `Correct. ${item.why}` : "Not quite. Try again.";
        api.quizAttempt(lesson.id, question, i).catch((e) => console.warn(e.message));
      }))), answer);
  }));
}

export async function lessonView(id) {
  const lesson = await api.lesson(id);
  const state = await api.lessonState(id);
  api.setLessonState(id, { viewed: true }).catch(() => {});
  const isOpening = lesson.module === "openings";
  const stage = h("div", {});
  const tabs = h("div", { class: "row", role: "tablist" });

  let chosen = null; // null means all lines
  let current = "learn";
  const head = pageHead(lesson.title, lesson.summary);
  const picker = isOpening && h("select", { "aria-label": "Line", style: "max-width:320px", onchange: () => pick() },
    h("option", { value: "" }, "All lines"),
    lesson.lines.map((line, i) => h("option", { value: String(i) }, `${i + 1}. ${line.name.replace(/^\d+\.\s*/, "")}`)));

  function pick() {
    chosen = picker.value === "" ? null : Number(picker.value);
    head.querySelector("h1").textContent = chosen === null ? lesson.title : `${lesson.title} · Line ${picker.selectedOptions[0].textContent}`;
    if (current === "practice") show("practice");
    else if (chosen !== null) stage.firstChild.selectLine(chosen);
    else show("learn");
  }
  function show(mode) {
    current = mode;                                   // ← new
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", tab.dataset.mode === mode);
    
    stage.replaceChildren(mode === "learn" ? (isOpening ? learnOpening(lesson) : learnConcept(lesson)) : practice());
    if (mode === "learn" && chosen !== null) stage.firstChild.selectLine(chosen);   // ← new
  }

  function practice() {
    if (!isOpening) return runSequence(lesson.exercises.map((_, i) => lessonExercise(lesson, i)), createTrainer);
    const color = h("select", { "aria-label": "Play as", onchange: () => start() },
      h("option", { value: "w" }, "Play White"), h("option", { value: "b" }, "Play Black"));
    const host = h("div", {});
    const start = () => {
      const indexes = chosen === null ? lesson.lines.map((_, i) => i) : [chosen];
      host.replaceChildren(runSequence(indexes.map((i) => openingExercise(lesson, i, color.value)), createTrainer));
    };
    start();
    return h("div", { class: "stack" }, h("div", { class: "row" }, color), host);
  }

  tabs.append(button("Learn", () => show("learn"), { "data-mode": "learn" }), button("Practice", () => show("practice"), { "data-mode": "practice" }));

  const toggle = (key, on, off) => {
    stage.addEventListener("recorded", async () => {
      Object.assign(state, await api.lessonState(id));
      control.textContent = state[key] ? on : off;
    });
    const control = button(state[key] ? on : off, async () => {
      state[key] = !state[key];
      await api.setLessonState(id, { [key]: state[key] });
      control.textContent = state[key] ? on : off;
    });
    return control;
  };
  const note = h("textarea", { value: state.note, maxLength: 4000, "aria-label": "Your notes" });
  const saved = h("span", { class: "muted", role: "status" });

  show("learn");
  return h("div", { class: "stack" },
    h("a", { href: `#/${lesson.module}` }, `← ${lesson.category}`),
    head,                                                        // ← was pageHead(lesson.title, lesson.summary),
    h("div", { class: "row" }, tabs, toggle("completed", "✓ Completed", "Mark complete"), toggle("bookmarked", "★ Bookmarked", "☆ Bookmark"), picker),   // ← added picker
    stage,
    !isOpening && review(lesson),
    h("section", { class: "card stack" }, h("h3", {}, "Your notes"), note,
      h("div", { class: "row" }, button("Save note", async () => { await api.setLessonState(id, { note: note.value }); saved.textContent = "Saved."; }), saved)));
}
