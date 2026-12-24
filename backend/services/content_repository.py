"""Moves lesson content between data/*.json and the database."""
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from ..config import DATA_DIR
from ..extensions import db
from ..models import Exercise, Lesson, Move, ReviewQuestion, SolutionMove, Variation
from .content_service import MODULES, ContentService

LESSON_COLUMNS = ("id", "title", "level", "category", "summary")
EXERCISE_TEXT = ("prompt", "hint", "why", "theme", "level", "rating")
CHILD_KEYS = ("lines", "exercises", "review")


def _exercise(data: dict, exercise_id: str, position: int) -> Exercise:
    allowed = {"id", "fen", "solution", "accept", *EXERCISE_TEXT}
    if unknown := set(data) - allowed:
        raise ValueError(f"{exercise_id}: unsupported fields {sorted(unknown)}")
    solutions = [data["solution"], *data.get("accept", [])]
    return Exercise(
        id=exercise_id, position=position, fen=data["fen"], **{k: data.get(k) for k in EXERCISE_TEXT},
        moves=[SolutionMove(line=n, ply=ply, san=san) for n, line in enumerate(solutions)
               for ply, san in enumerate(line)])


def _lesson(data: dict, position: int) -> Lesson:
    lesson = Lesson(module=data["module"], position=position, **{k: data[k] for k in LESSON_COLUMNS},
                    details={k: v for k, v in data.items() if k not in (*LESSON_COLUMNS, *CHILD_KEYS, "module")})
    for i, line in enumerate(data.get("lines", [])):
        moves = [m if isinstance(m, list) else [m, None] for m in line["moves"]]
        lesson.variations.append(Variation(position=i, name=line["name"], moves=[
            Move(ply=ply, san=san, note=note) for ply, (san, note) in enumerate(moves)]))
    lesson.exercises = [_exercise(e, f"{data['id']}:{i}", i) for i, e in enumerate(data.get("exercises", []))]
    lesson.review = [ReviewQuestion(position=i, question=q["q"], options=q["options"], answer=q["answer"],
                                    why=q["why"]) for i, q in enumerate(data.get("review", []))]
    return lesson


def seed_content(data_dir: Path = DATA_DIR) -> dict:
    """Replace all content rows with the JSON files, in one transaction. User data is not touched."""
    source = ContentService.from_json(data_dir)  # raises on duplicate lesson ids before anything changes
    if not source.lessons:
        raise ValueError(f"No lessons found in {data_dir}")
    for model in (SolutionMove, Exercise, Move, Variation, ReviewQuestion, Lesson):
        db.session.execute(delete(model))
    db.session.add_all(_lesson(data, i) for i, data in enumerate(source.lessons.values()))
    db.session.flush()
    db.session.add_all(_exercise(p, p["id"], i) for i, p in enumerate(source.puzzles))
    db.session.commit()
    return {"lessons": len(source.lessons), "puzzles": len(source.puzzles)}


def _exercise_dict(row: Exercise) -> dict:
    lines: dict[int, list[str]] = {}
    for move in row.moves:
        lines.setdefault(move.line, []).append(move.san)
    data = {"fen": row.fen, "solution": lines.pop(0, [])}
    if lines:
        data["accept"] = list(lines.values())
    data.update({k: getattr(row, k) for k in EXERCISE_TEXT if getattr(row, k) is not None})
    return data


def _lesson_dict(row: Lesson) -> dict:
    data = {k: getattr(row, k) for k in LESSON_COLUMNS} | row.details | {"module": row.module}
    if row.module == "openings":
        data["lines"] = [{"name": v.name, "moves": [m.san if m.note is None else [m.san, m.note] for m in v.moves]}
                         for v in row.variations]
    else:
        data["exercises"] = [_exercise_dict(e) for e in row.exercises]
        data["review"] = [{"q": q.question, "options": q.options, "answer": q.answer, "why": q.why}
                          for q in row.review]
    return data


def load_content() -> ContentService:
    lessons = db.session.scalars(select(Lesson).options(
        selectinload(Lesson.variations).selectinload(Variation.moves),
        selectinload(Lesson.exercises).selectinload(Exercise.moves),
        selectinload(Lesson.review)).order_by(Lesson.position)).all()
    lessons.sort(key=lambda l: MODULES.index(l.module))
    puzzles = db.session.scalars(select(Exercise).where(Exercise.lesson_id.is_(None))
                                 .options(selectinload(Exercise.moves)).order_by(Exercise.position)).all()
    return ContentService([_lesson_dict(l) for l in lessons], [{"id": p.id} | _exercise_dict(p) for p in puzzles])
