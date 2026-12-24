"""Users and their progress.

`item_id` and `lesson_id` are deliberately not foreign keys: content is re-seeded from JSON,
and editing or removing a lesson must never delete somebody's history.
"""
from sqlalchemy import func

from ..extensions import db


def _user_fk(**kwargs):
    return db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, **kwargs)


def _now():
    return db.Column(db.DateTime(timezone=True), nullable=False, server_default=func.now())


class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.Text)  # NULL while the visitor is a guest
    password_hash = db.Column(db.Text)
    level = db.Column(db.Text, nullable=False, server_default="beginner")
    daily_goal_minutes = db.Column(db.Integer, nullable=False, server_default="15")
    created_at = _now()


# Usernames are unique regardless of letter case (SQLite used COLLATE NOCASE).
db.Index("uq_users_username_lower", func.lower(User.username), unique=True)


class Attempt(db.Model):
    __tablename__ = "attempts"
    id = db.Column(db.Integer, primary_key=True)
    user_id = _user_fk()
    item_id = db.Column(db.Text, nullable=False)
    lesson_id = db.Column(db.Text)
    module = db.Column(db.Text, nullable=False)
    topic = db.Column(db.Text, nullable=False)
    correct = db.Column(db.Boolean, nullable=False)
    day = db.Column(db.Date, nullable=False)
    created_at = _now()

    __table_args__ = (db.Index(None, "user_id", "item_id"), db.Index(None, "user_id", "lesson_id"))


class QuizAttempt(db.Model):
    """An answer to a lesson's review question."""
    __tablename__ = "quiz_attempts"
    id = db.Column(db.Integer, primary_key=True)
    user_id = _user_fk()
    lesson_id = db.Column(db.Text, nullable=False)
    question = db.Column(db.Integer, nullable=False)
    choice = db.Column(db.Integer, nullable=False)
    correct = db.Column(db.Boolean, nullable=False)
    created_at = _now()

    __table_args__ = (db.Index(None, "user_id", "lesson_id"),)


class Completion(db.Model):
    __tablename__ = "completions"
    user_id = _user_fk(primary_key=True)
    lesson_id = db.Column(db.Text, primary_key=True)
    completed_at = _now()


class Recent(db.Model):
    __tablename__ = "recent"
    user_id = _user_fk(primary_key=True)
    lesson_id = db.Column(db.Text, primary_key=True)
    viewed_at = db.Column(db.DateTime(timezone=True), nullable=False)


class Activity(db.Model):
    __tablename__ = "activity"
    user_id = _user_fk(primary_key=True)
    day = db.Column(db.Date, primary_key=True)
    seconds = db.Column(db.Integer, nullable=False, server_default="0")


class Review(db.Model):
    """Spaced-repetition schedule (not the lesson quiz)."""
    __tablename__ = "reviews"
    user_id = _user_fk(primary_key=True)
    item_id = db.Column(db.Text, primary_key=True)
    box = db.Column(db.Integer, nullable=False)
    due = db.Column(db.Date, nullable=False)


class Bookmark(db.Model):
    __tablename__ = "bookmarks"
    user_id = _user_fk(primary_key=True)
    lesson_id = db.Column(db.Text, primary_key=True)


class Note(db.Model):
    __tablename__ = "notes"
    user_id = _user_fk(primary_key=True)
    lesson_id = db.Column(db.Text, primary_key=True)
    body = db.Column(db.Text, nullable=False)
