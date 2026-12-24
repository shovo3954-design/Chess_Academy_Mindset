"""Lesson and puzzle lookups. The JSON in data/ is the editing source; the database serves it."""
import json
from pathlib import Path

MODULES = ("openings", "middlegame", "endgame")
LEVELS = ("beginner", "intermediate", "advanced")
SUMMARY_FIELDS = ("id", "title", "level", "category", "summary", "module")


class ContentService:
    def __init__(self, lessons: list[dict], puzzles: list[dict]):
        self.lessons = {lesson["id"]: lesson for lesson in lessons}
        self.puzzles = puzzles
        self.puzzle_by_id = {p["id"]: p for p in puzzles}

    @classmethod
    def from_json(cls, data_dir: Path) -> "ContentService":
        lessons, puzzles, seen = [], [], set()
        for module in MODULES:
            for path in sorted((data_dir / module).glob("*.json")):
                for lesson in json.loads(path.read_text(encoding="utf-8")):
                    if lesson["id"] in seen:
                        raise ValueError(f"Duplicate lesson id: {lesson['id']}")
                    seen.add(lesson["id"])
                    lessons.append(lesson | {"module": module})
        for path in sorted((data_dir / "puzzles").glob("*.json")):
            puzzles.extend(json.loads(path.read_text(encoding="utf-8")))
        return cls(lessons, puzzles)

    def summaries(self) -> list[dict]:
        """Lesson cards, ordered from easier to harder."""
        ordered = sorted(self.lessons.values(), key=lambda l: LEVELS.index(l["level"]))
        return [{k: l[k] for k in SUMMARY_FIELDS} | {"items": self.item_ids(l)} for l in ordered]

    def tactics_pool(self) -> list[dict]:
        """Generated puzzles plus the tactical lesson exercises, so every theme can be drilled."""
        drills = [
            {"id": f"{l['id']}:{i}", "fen": ex["fen"], "solution": ex["solution"], "accept": ex.get("accept", []),
             "hint": ex["hint"], "why": ex["why"], "theme": l["title"], "level": l["level"],
             "rating": {"beginner": 700, "intermediate": 1200, "advanced": 1600}[l["level"]]}
            for l in self.lessons.values() if l["category"] == "Tactical Patterns"
            for i, ex in enumerate(l["exercises"])
        ]
        return drills + self.puzzles

    @staticmethod
    def item_ids(lesson: dict) -> list[str]:
        """Ids of the practisable items (opening lines or exercises) in a lesson."""
        key = "lines" if lesson["module"] == "openings" else "exercises"
        return [f"{lesson['id']}:{i}" for i in range(len(lesson.get(key, [])))]

    def resolve_item(self, item_id: str) -> dict | None:
        """Map an item id to module/topic/lesson; None when the id does not exist."""
        puzzle = self.puzzle_by_id.get(item_id)
        if puzzle:
            return {"module": "tactics", "topic": puzzle["theme"], "lesson_id": None, "items": 0}
        lesson_id, _, index = item_id.partition(":")
        lesson = self.lessons.get(lesson_id)
        if not lesson or item_id not in self.item_ids(lesson):
            return None
        return {"module": lesson["module"], "topic": lesson["category"], "lesson_id": lesson_id,
                "items": len(self.item_ids(lesson))}
