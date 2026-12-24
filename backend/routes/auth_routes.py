"""Optional accounts. Registering keeps the guest's existing progress."""
import re
import time

from flask import Blueprint, abort, jsonify, request, session
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from ..extensions import db
from ..models import User
from ..services.content_service import LEVELS
from .common import current_user, json_body

bp = Blueprint("auth", __name__, url_prefix="/api")
_failures: dict[str, list[float]] = {}
MAX_FAILURES, WINDOW_SECONDS = 8, 300


def _public(user: User) -> dict:
    return {"username": user.username, "level": user.level, "dailyGoal": user.daily_goal_minutes}


def _find(username: str) -> User | None:
    return db.session.scalar(select(User).where(func.lower(User.username) == username.lower()))


def _credentials() -> tuple[str, str]:
    data = json_body()
    username, password = str(data.get("username", "")).strip(), str(data.get("password", ""))
    if not re.fullmatch(r"[A-Za-z0-9_]{3,24}", username):
        abort(400, "Username: 3-24 letters, numbers or underscores.")
    if not 8 <= len(password) <= 128:
        abort(400, "Password must be 8-128 characters.")
    return username, password


@bp.get("/me")
def me():
    return jsonify(_public(current_user()))


@bp.put("/me")
def update_me():
    data, user = json_body(), current_user()
    level = data.get("level", user.level)
    goal = data.get("dailyGoal", user.daily_goal_minutes)
    if level not in LEVELS or type(goal) is not int or not 1 <= goal <= 240:
        abort(400, "Invalid level or daily goal.")
    user.level, user.daily_goal_minutes = level, goal
    db.session.commit()
    return jsonify(_public(user))


@bp.post("/register")
def register():
    username, password = _credentials()
    user = current_user()
    if user.username:
        abort(400, "You are already signed in.")
    if _find(username):
        abort(409, "That username is taken.")
    user.username, user.password_hash = username, generate_password_hash(password)
    try:
        db.session.commit()
    except IntegrityError:  # somebody took the name between the check and the save
        db.session.rollback()
        abort(409, "That username is taken.")
    return jsonify(_public(user)), 201


@bp.post("/login")
def login():
    key, now = request.remote_addr or "?", time.time()
    recent = [t for t in _failures.get(key, []) if now - t < WINDOW_SECONDS]
    if len(recent) >= MAX_FAILURES:
        abort(429, "Too many attempts. Try again in a few minutes.")
    username, password = _credentials()
    user = _find(username)
    if not user or not check_password_hash(user.password_hash, password):
        _failures[key] = recent + [now]
        abort(401, "Wrong username or password.")
    session.clear()
    session.permanent = True
    session["uid"] = user.id
    return jsonify(_public(user))


@bp.post("/logout")
def logout():
    json_body()
    session.clear()
    return "", 204
