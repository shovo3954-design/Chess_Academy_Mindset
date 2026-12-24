"""Lesson content. Seeded from data/*.json; never holds anything about a particular user."""
from sqlalchemy.dialects.postgresql import JSONB

from ..extensions import db

Json = db.JSON().with_variant(JSONB(), "postgresql")


class Lesson(db.Model):
    """An opening, middlegame or endgame lesson (see `module`)."""
    __tablename__ = "lessons"
    id = db.Column(db.Text, primary_key=True)
    module = db.Column(db.Text, nullable=False, index=True)
    position = db.Column(db.Integer, nullable=False)
    title = db.Column(db.Text, nullable=False)
    level = db.Column(db.Text, nullable=False)
    category = db.Column(db.Text, nullable=False)
    summary = db.Column(db.Text, nullable=False)
    # Descriptive text that is only ever read as a whole: ideas, plans, mistakes, history...
    details = db.Column(Json, nullable=False)

    variations = db.relationship("Variation", order_by="Variation.position", cascade="all, delete-orphan")
    exercises = db.relationship("Exercise", order_by="Exercise.position", cascade="all, delete-orphan")
    review = db.relationship("ReviewQuestion", order_by="ReviewQuestion.position", cascade="all, delete-orphan")

    __table_args__ = (
        db.CheckConstraint("module IN ('openings','middlegame','endgame')", name="module"),
        db.CheckConstraint("level IN ('beginner','intermediate','advanced')", name="level"),
    )


class Variation(db.Model):
    """One line of an opening lesson."""
    __tablename__ = "variations"
    id = db.Column(db.Integer, primary_key=True)
    lesson_id = db.Column(db.Text, db.ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    position = db.Column(db.Integer, nullable=False)
    name = db.Column(db.Text, nullable=False)

    moves = db.relationship("Move", order_by="Move.ply", cascade="all, delete-orphan")

    __table_args__ = (db.UniqueConstraint("lesson_id", "position"),)


class Move(db.Model):
    __tablename__ = "moves"
    variation_id = db.Column(db.Integer, db.ForeignKey("variations.id", ondelete="CASCADE"), primary_key=True)
    ply = db.Column(db.Integer, primary_key=True)
    san = db.Column(db.Text, nullable=False)
    note = db.Column(db.Text)


class Exercise(db.Model):
    """A position to solve: a lesson exercise (lesson_id set) or a tactics puzzle (lesson_id NULL)."""
    __tablename__ = "exercises"
    id = db.Column(db.Text, primary_key=True)
    lesson_id = db.Column(db.Text, db.ForeignKey("lessons.id", ondelete="CASCADE"))
    position = db.Column(db.Integer, nullable=False)
    fen = db.Column(db.Text, nullable=False)
    prompt = db.Column(db.Text)
    hint = db.Column(db.Text)
    why = db.Column(db.Text)
    theme = db.Column(db.Text)
    level = db.Column(db.Text)
    rating = db.Column(db.Integer)

    moves = db.relationship("SolutionMove", order_by="[SolutionMove.line, SolutionMove.ply]",
                            cascade="all, delete-orphan")

    __table_args__ = (db.Index(None, "lesson_id", "position"), db.Index(None, "theme"))


class SolutionMove(db.Model):
    """Line 0 is the main solution; lines 1+ are other accepted answers."""
    __tablename__ = "solution_moves"
    exercise_id = db.Column(db.Text, db.ForeignKey("exercises.id", ondelete="CASCADE"), primary_key=True)
    line = db.Column(db.Integer, primary_key=True)
    ply = db.Column(db.Integer, primary_key=True)
    san = db.Column(db.Text, nullable=False)


class ReviewQuestion(db.Model):
    """Multiple-choice quiz question at the end of a lesson."""
    __tablename__ = "review_questions"
    lesson_id = db.Column(db.Text, db.ForeignKey("lessons.id", ondelete="CASCADE"), primary_key=True)
    position = db.Column(db.Integer, primary_key=True)
    question = db.Column(db.Text, nullable=False)
    options = db.Column(Json, nullable=False)
    answer = db.Column(db.Integer, nullable=False)
    why = db.Column(db.Text, nullable=False)
