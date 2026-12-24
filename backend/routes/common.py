"""Shared request helpers: guest sessions, input validation."""
from datetime import date, datetime, timedelta, timezone

from flask import abort, current_app, request, session

from ..extensions import db
from ..models import User
from ..services import content_repository


def current_user() -> User:
    """Row for this visitor; a guest row is created on first use."""
    user = db.session.get(User, session["uid"]) if "uid" in session else None
    if user is None:
        user = User()
        db.session.add(user)
        db.session.commit()
        session.permanent = True
        session["uid"] = user.id
    return user


def json_body() -> dict:
    # Requiring JSON also blocks cross-site form posts.
    data = request.get_json(silent=True) if request.is_json else None
    if not isinstance(data, dict):
        abort(400, "Expected a JSON object.")
    return data


def valid_day(value) -> str:
    """The learner's local date; it may differ from UTC by one day."""
    try:
        day = date.fromisoformat(str(value))
    except ValueError:
        abort(400, "Invalid day.")
    if abs(day - datetime.now(timezone.utc).date()) > timedelta(days=1):
        abort(400, "Day is out of range.")
    return day.isoformat()


def content():
    """Read from the database once per process; redeploying picks up new content."""
    if "content" not in current_app.extensions:
        loaded = content_repository.load_content()
        if not loaded.lessons:
            abort(503, "No lesson content yet. Run: flask --app backend.app seed-content")
        current_app.extensions["content"] = loaded
    return current_app.extensions["content"]
