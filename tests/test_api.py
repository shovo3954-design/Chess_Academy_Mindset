"""API tests. Run with: python -m pytest tests"""
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import pytest
from flask_migrate import downgrade, upgrade
from sqlalchemy import func, select
from werkzeug.security import generate_password_hash

from backend.app import create_app
from backend.config import DATA_DIR, engine_options, load_config, normalise_url
from backend.extensions import db
from backend.models import Attempt, Exercise, Lesson, QuizAttempt, User
from backend.services.content_repository import load_content, seed_content
from backend.services.content_service import ContentService
from tools.migrate_sqlite import MigrationError, migrate

TODAY = datetime.now(timezone.utc).date().isoformat()


# Set TEST_DATABASE_URL to run the suite on PostgreSQL. Its tables are DROPPED after every test.
TEST_URL = os.environ.get("TEST_DATABASE_URL", "")


@pytest.fixture
def app(tmp_path):
    url = normalise_url(TEST_URL) or f"sqlite:///{(tmp_path / 'test.db').as_posix()}"
    app = create_app({"SQLALCHEMY_DATABASE_URI": url, "SQLALCHEMY_ENGINE_OPTIONS": engine_options(url),
                      "TESTING": True, "LICHESS_TOKEN": "", "SECRET_KEY": "test"})
    with app.app_context():
        upgrade()
        seed_content()
    yield app
    with app.app_context():
        downgrade(revision="base")
        db.engine.dispose()


@pytest.fixture
def client(app):
    return app.test_client()


def attempt(client, item, correct):
    return client.post("/api/attempts", json={"itemId": item, "correct": correct, "day": TODAY})


def progress(client):
    return client.get(f"/api/progress?today={TODAY}").get_json()


def test_catalog_and_lessons(client):
    catalog = client.get("/api/catalog").get_json()
    assert len(catalog["lessons"]) >= 30 and len(catalog["puzzles"]) >= 40
    for lesson in catalog["lessons"]:
        assert client.get(f"/api/lessons/{lesson['id']}").status_code == 200
    assert client.get("/api/lessons/nope").status_code == 404


def test_new_user_has_no_statistics(client):
    stats = progress(client)
    assert stats["attempts"] == 0 and stats["accuracy"] is None and stats["streak"] == 0


def test_attempts_update_statistics_and_complete_lessons(client):
    assert attempt(client, "back-rank:0", True).status_code == 204
    assert "back-rank" not in progress(client)["completed"]
    attempt(client, "back-rank:1", True)
    attempt(client, "forks:0", False)
    stats = progress(client)
    assert "back-rank" in stats["completed"]
    assert stats["accuracy"] == 67 and stats["streak"] == 1
    assert "forks:0" in stats["incorrect"] and "forks:0" in stats["due"] and "back-rank:0" not in stats["due"]


def test_input_validation(client):
    assert attempt(client, "bogus:9", True).status_code == 400
    assert client.post("/api/attempts", data="x").status_code == 400
    assert client.post("/api/time", json={"seconds": 99999, "day": TODAY}).status_code == 400
    assert client.post("/api/time", json={"seconds": 10, "day": "1999-01-01"}).status_code == 400
    assert client.put("/api/me", json={"level": "wizard"}).status_code == 400


def test_bookmarks_and_notes(client):
    client.put("/api/lessons/lucena/state", json={"bookmarked": True, "note": "'; DROP TABLE notes;--"})
    state = client.get("/api/lessons/lucena/state").get_json()
    assert state["bookmarked"] and state["note"].startswith("';")


def test_accounts_keep_guest_progress(app, client):
    attempt(client, "forks:0", True)
    credentials = {"username": "tester", "password": "correct horse"}
    assert client.post("/api/register", json=credentials).status_code == 201
    client.post("/api/logout", json={})
    assert progress(client)["attempts"] == 0
    other = app.test_client()
    assert other.post("/api/login", json=credentials | {"password": "wrong password"}).status_code == 401
    assert other.post("/api/login", json=credentials).status_code == 200
    assert progress(other)["attempts"] == 1


def test_explorer_without_token_and_bad_fen(client):
    assert client.get("/api/explorer?fen=junk").status_code == 400
    start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    response = client.get("/api/explorer", query_string={"fen": start})
    assert response.status_code == 503 and "LICHESS_TOKEN" in response.get_json()["error"]


def test_static_files(client):
    assert client.get("/").status_code == 200
    assert client.get("/js/app.js").mimetype == "text/javascript"
    assert client.get("/vendor/stockfish/stockfish-19-lite-single.wasm").mimetype == "application/wasm"
    assert client.get("/../backend/config.py").status_code == 404
    assert client.get("/%2e%2e/backend/config.py").status_code == 404


def test_database_content_matches_json(app):
    with app.app_context():
        stored, source = load_content(), ContentService.from_json(DATA_DIR)
    assert list(stored.lessons) == list(source.lessons)
    assert stored.lessons == source.lessons
    assert stored.puzzles == source.puzzles


def test_reseeding_keeps_user_data(app, client):
    attempt(client, "forks:0", True)
    with app.app_context():
        before = db.session.scalar(select(func.count()).select_from(Lesson))
        seed_content()
        assert db.session.scalar(select(func.count()).select_from(Lesson)) == before
        assert db.session.scalar(select(func.count()).select_from(Attempt)) == 1
        assert db.session.get(Exercise, "forks:0") is not None


def test_time_completion_and_recent(client):
    for _ in range(2):
        assert client.post("/api/time", json={"seconds": 100, "day": TODAY}).status_code == 204
    for _ in range(2):
        client.put("/api/lessons/lucena/state", json={"viewed": True, "completed": True, "note": "a\u0000b"})
    stats = progress(client)
    assert stats["todaySeconds"] == 200 and stats["recent"] == ["lucena"] and stats["completed"] == ["lucena"]
    assert client.get("/api/lessons/lucena/state").get_json()["note"] == "ab"
    client.put("/api/lessons/lucena/state", json={"completed": False})
    assert progress(client)["completed"] == []


def test_quiz_attempts(app, client):
    answer = app.test_client().get("/api/lessons/lucena").get_json()["review"][0]["answer"]
    body = {"lessonId": "lucena", "question": 0, "choice": answer, "correct": False}
    assert client.post("/api/quiz-attempts", json=body).status_code == 204
    for bad in ({"question": 99}, {"choice": -1}, {"lessonId": "nope"}, {"question": True}):
        assert client.post("/api/quiz-attempts", json=body | bad).status_code == 400
    with app.app_context():
        row = db.session.scalars(select(QuizAttempt)).one()
        assert row.correct is True  # decided by the server, not the request


def test_usernames_ignore_case(app, client):
    assert client.post("/api/register", json={"username": "Tester", "password": "password1"}).status_code == 201
    other = app.test_client()
    assert other.post("/api/register", json={"username": "TESTER", "password": "password1"}).status_code == 409
    assert other.post("/api/login", json={"username": "tester", "password": "password1"}).status_code == 200


# A database exactly as the previous SQLite version of the app wrote it.
def old_database(path):
    with sqlite3.connect(path) as old:
        old.executescript((Path(__file__).parent / "fixtures" / "legacy_schema.sql").read_text())
        old.execute("INSERT INTO users (id, username, password_hash) VALUES (7, 'Old_User', ?)",
                    (generate_password_hash("old password"),))
        old.execute("INSERT INTO users (id) VALUES (9)")
        old.execute("INSERT INTO attempts (user_id,item_id,lesson_id,module,topic,correct,day) "
                    "VALUES (7,'back-rank:0','back-rank','middlegame','Tactical Patterns',1,?)", (TODAY,))
        old.execute("INSERT INTO recent VALUES (7,'lucena','2026-12-01T10:00:00.123456+00:00')")
        old.execute("INSERT INTO activity VALUES (7,?,90)", (TODAY,))
        old.execute("INSERT INTO reviews VALUES (7,'back-rank:0',1,?)", (TODAY,))
        old.execute("INSERT INTO notes VALUES (7,'lucena','মনে রাখো')")
        old.execute("INSERT INTO bookmarks VALUES (7,'lucena')")
        old.execute("INSERT INTO completions (user_id,lesson_id) VALUES (7,'removed-lesson')")
    old.close()


def test_migration_from_sqlite(app, client, tmp_path):
    source = tmp_path / "academy.db"
    old_database(source)
    original = source.read_bytes()
    with app.app_context():
        assert migrate(source, dry_run=True, backup_dir=tmp_path / "b")["counts"]["users"] == 2
        assert db.session.scalar(select(func.count()).select_from(User)) == 0
        result = migrate(source, backup_dir=tmp_path / "b")
        assert result["accounts"] == 1 and result["backup"].is_file()
        assert "removed-lesson" in result["warnings"][0]
        with pytest.raises(MigrationError, match="already has user data"):
            migrate(source, backup_dir=tmp_path / "b")
    assert source.read_bytes() == original
    assert client.post("/api/login", json={"username": "old_user", "password": "old password"}).status_code == 200
    stats = progress(client)
    assert stats["attempts"] == 1 and stats["todaySeconds"] == 90 and stats["bookmarks"] == ["lucena"]
    # New rows must not collide with the copied ids.
    assert attempt(client, "back-rank:1", True).status_code == 204
    assert app.test_client().get("/api/me").status_code == 200


def test_migration_stops_on_orphan_rows(app, tmp_path):
    source = tmp_path / "academy.db"
    old_database(source)
    with sqlite3.connect(source) as old:
        old.execute("INSERT INTO bookmarks VALUES (999,'lucena')")
    old.close()
    with app.app_context():
        with pytest.raises(MigrationError, match="missing user"):
            migrate(source, backup_dir=tmp_path / "b")
        assert db.session.scalar(select(func.count()).select_from(User)) == 0


def test_production_requires_configuration(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError, match="DATABASE_URL, SECRET_KEY"):
        load_config()
    monkeypatch.setenv("DATABASE_URL", "postgres://u:p@host/db?sslmode=require")
    monkeypatch.setenv("SECRET_KEY", "x")
    config = load_config()
    assert config["SQLALCHEMY_DATABASE_URI"].startswith("postgresql+psycopg://")
    assert config["SESSION_COOKIE_SECURE"]
