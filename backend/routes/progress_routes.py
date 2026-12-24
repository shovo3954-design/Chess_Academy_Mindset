from datetime import datetime, timezone

from flask import Blueprint, abort, jsonify, request
from sqlalchemy import delete

from ..extensions import db
from ..models import Bookmark, Completion, Note, QuizAttempt, Recent
from ..models.upsert import upsert
from ..services import progress_service
from .common import content, current_user, json_body, valid_day

bp = Blueprint("progress", __name__, url_prefix="/api")


def _lesson_or_404(lesson_id: str) -> str:
    if lesson_id not in content().lessons:
        abort(404, "Lesson not found.")
    return lesson_id


@bp.get("/progress")
def progress():
    today = valid_day(request.args.get("today"))
    return jsonify(progress_service.overview(current_user().id, today, content()))


@bp.post("/attempts")
def attempts():
    data = json_body()
    item_id = str(data.get("itemId", ""))
    meta = content().resolve_item(item_id)
    if not meta or not isinstance(data.get("correct"), bool):
        abort(400, "Unknown item or missing result.")
    progress_service.record_attempt(current_user().id, item_id, meta, data["correct"], valid_day(data.get("day")))
    return "", 204


@bp.post("/time")
def time_spent():
    data = json_body()
    seconds = data.get("seconds")
    if type(seconds) is not int or not 0 < seconds <= 300:
        abort(400, "seconds must be between 1 and 300.")
    progress_service.add_time(current_user().id, seconds, valid_day(data.get("day")))
    return "", 204


@bp.put("/lessons/<lesson_id>/state")
def lesson_state(lesson_id):
    """Update any of: viewed, completed, bookmarked, note."""
    _lesson_or_404(lesson_id)
    data = json_body()
    uid = current_user().id
    if data.get("viewed"):
        upsert(Recent, {"user_id": uid, "lesson_id": lesson_id, "viewed_at": datetime.now(timezone.utc)},
               lambda stmt: {"viewed_at": stmt.excluded.viewed_at})
    for key, model in (("completed", Completion), ("bookmarked", Bookmark)):
        if key in data:
            if data[key]:
                upsert(model, {"user_id": uid, "lesson_id": lesson_id})
            else:
                db.session.execute(delete(model).where(model.user_id == uid, model.lesson_id == lesson_id))
    if "note" in data:
        note = str(data["note"]).replace("\x00", "")[:4000]  # PostgreSQL rejects NUL characters
        upsert(Note, {"user_id": uid, "lesson_id": lesson_id, "body": note},
               lambda stmt: {"body": stmt.excluded.body})
    db.session.commit()
    return "", 204


@bp.get("/lessons/<lesson_id>/state")
def get_lesson_state(lesson_id):
    _lesson_or_404(lesson_id)
    key = (current_user().id, lesson_id)
    note = db.session.get(Note, key)
    return jsonify(completed=db.session.get(Completion, key) is not None,
                   bookmarked=db.session.get(Bookmark, key) is not None,
                   note=note.body if note else "")


@bp.post("/quiz-attempts")
def quiz_attempts():
    """Record an answer to a lesson's review question. The server decides whether it is right."""
    data = json_body()
    lesson = content().lessons.get(str(data.get("lessonId", "")))
    questions = lesson.get("review", []) if lesson else []
    question, choice = data.get("question"), data.get("choice")
    if type(question) is not int or not 0 <= question < len(questions) or type(choice) is not int \
            or not 0 <= choice < len(questions[question]["options"]):
        abort(400, "Unknown question or answer.")
    db.session.add(QuizAttempt(user_id=current_user().id, lesson_id=lesson["id"], question=question,
                               choice=choice, correct=choice == questions[question]["answer"]))
    db.session.commit()
    return "", 204
