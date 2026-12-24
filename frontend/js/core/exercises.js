/** Converts lesson and puzzle data into trainer exercises. */
const sanOf = (entry) => (Array.isArray(entry) ? entry[0] : entry);

export function openingExercise(lesson, index, color) {
  const line = lesson.lines[index];
  const solution = line.moves.map(sanOf);
  // A note written on a shared opening move in any line explains it in every line.
  const notes = solution.map((san, ply) => {
    const prefix = solution.slice(0, ply + 1).join();
    return lesson.lines.filter((l) => l.moves.slice(0, ply + 1).map(sanOf).join() === prefix)
      .map((l) => (Array.isArray(l.moves[ply]) ? l.moves[ply][1] : "")).find(Boolean);
  });
  return {
    id: `${lesson.id}:${index}`,
    prompt: `${line.name}: play your moves from memory`,
    solution, notes, playerColor: color,
    hint: lesson.ideas[0],
    why: `Line complete: ${line.name}.`,
    alternatives(ply, san) {
      const prefix = solution.slice(0, ply).join();
      return lesson.lines.find((l) => l !== line && l.moves.slice(0, ply).map(sanOf).join() === prefix && l.moves[ply] && sanOf(l.moves[ply]) === san)?.name;
    },
  };
}

export function lessonExercise(lesson, index) {
  return { id: `${lesson.id}:${index}`, ...lesson.exercises[index] };
}

/** Exercise for any practisable item id (opening line, lesson exercise or puzzle). */
export async function exerciseFor(api, itemId) {
  const { puzzles } = await api.catalog();
  const puzzle = puzzles.find((p) => p.id === itemId);
  if (puzzle) return puzzleExercise(puzzle);
  const [lessonId, index] = itemId.split(":");
  const lesson = await api.lesson(lessonId);
  return lesson.module === "openings" ? openingExercise(lesson, Number(index), "w") : lessonExercise(lesson, Number(index));
}

export function puzzleExercise(puzzle) {
  const side = puzzle.fen.split(" ")[1] === "w" ? "White" : "Black";
  return { prompt: `${side} to move: find the best continuation.`, ...puzzle };
}
