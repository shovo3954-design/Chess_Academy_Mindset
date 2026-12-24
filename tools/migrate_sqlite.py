"""Copy users and progress from the old SQLite database into the new one (normally PostgreSQL).

    python -m tools.migrate_sqlite instance/academy.db --dry-run
    python -m tools.migrate_sqlite instance/academy.db

The target is DATABASE_URL. Run `flask --app backend.app db upgrade` and `seed-content` first.
The source file is only ever opened read-only; a backup is taken and the copy is made from that backup.
Everything happens in one transaction: it is committed only if every row reads back identical.
"""
import argparse
import os
import sqlite3
import sys
from datetime import date, datetime, timezone
from pathlib import Path

from sqlalchemy import func, insert, select, text

from backend.app import create_app
from backend.config import INSTANCE_DIR
from backend.extensions import db
from backend.models import Activity, Attempt, Bookmark, Completion, Lesson, Note, Recent, Review, User

# Order matters: users first, because everything else references them.
TABLES = (User, Attempt, Completion, Recent, Activity, Review, Bookmark, Note)


class MigrationError(Exception):
    pass


def timestamp(value: str) -> datetime:
    """SQLite stored UTC text, with or without an explicit offset."""
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def convert(column, value):
    if value is None:
        return None
    kind = column.type.python_type
    if kind is datetime:
        return timestamp(value)
    if kind is date:
        return date.fromisoformat(value)
    if kind is bool:
        if value not in (0, 1):
            raise MigrationError(f"{column}: expected 0 or 1, found {value!r}")
        return bool(value)
    if kind is str and "\x00" in value:
        raise MigrationError(f"{column}: contains a NUL character, which PostgreSQL cannot store")
    return value


def comparable(value):
    """SQLite drops time zones on read-back; treat naive datetimes as UTC."""
    if isinstance(value, datetime):
        return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)
    return value


def backup(source: Path, folder: Path) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"{source.stem}-{datetime.now():%Y%m%d-%H%M%S-%f}.db"
    original = sqlite3.connect(f"{source.resolve().as_uri()}?mode=ro", uri=True)
    copy = sqlite3.connect(target)
    try:
        original.backup(copy)
    finally:
        original.close()
        copy.close()
    return target


def read_source(path: Path) -> dict:
    connection = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    try:
        if connection.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise MigrationError("The SQLite file fails its integrity check.")
        if orphans := connection.execute("PRAGMA foreign_key_check").fetchall():
            raise MigrationError(f"{len(orphans)} row(s) point to a missing user; fix or report these first: "
                                 f"{sorted({(row[0], row[1]) for row in orphans})[:10]}")
        present = {r[0] for r in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if "users" not in present:
            raise MigrationError("No users table: this is not the chess academy database.")
        data = {}
        for model in TABLES:
            name = model.__tablename__
            if name not in present:
                raise MigrationError(f"Missing table: {name}")
            rows = [dict(r) for r in connection.execute(f"SELECT * FROM {name}")]
            columns = model.__table__.columns
            if rows and (unknown := set(rows[0]) - set(columns.keys())):
                raise MigrationError(f"{name} has columns this script would lose: {sorted(unknown)}")
            data[model] = [{k: convert(columns[k], v) for k, v in row.items()} for row in rows]
    finally:
        connection.close()
    names = [u["username"].lower() for u in data[User] if u["username"]]
    if clashes := sorted({n for n in names if names.count(n) > 1}):
        raise MigrationError(f"Usernames differing only in letter case: {clashes}")
    return data


def copy_rows(data: dict) -> None:
    """Insert and verify inside the caller's transaction."""
    occupied = [m.__tablename__ for m in TABLES if db.session.scalar(select(func.count()).select_from(m))]
    if occupied:
        raise MigrationError(f"The target already has user data in: {', '.join(occupied)}. Nothing was changed. "
                             "Migrate into an empty database, before anyone visits the new site.")
    for model in TABLES:
        if data[model]:
            db.session.execute(insert(model), data[model])

    for model in TABLES:
        keys = [c.name for c in model.__table__.primary_key]
        stored = {tuple(row[k] for k in keys): row
                  for row in db.session.execute(select(model.__table__)).mappings()}
        if len(stored) != len(data[model]):
            raise MigrationError(f"{model.__tablename__}: {len(data[model])} source rows, {len(stored)} stored")
        for row in data[model]:
            other = stored.get(tuple(row[k] for k in keys))
            if other is None or any(comparable(other[k]) != comparable(v) for k, v in row.items()):
                raise MigrationError(f"{model.__tablename__}: row {[row[k] for k in keys]} differs after copying")

    if db.engine.dialect.name == "postgresql":  # continue numbering after the copied ids
        for model in (User, Attempt):
            table = model.__tablename__
            db.session.execute(text(
                f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                f"COALESCE((SELECT MAX(id) FROM {table}), 0) + 1, false)"))


def content_warnings(data: dict) -> list[str]:
    """Rows are all kept; this only says which ones the current lessons will not display as before."""
    lessons = set(db.session.scalars(select(Lesson.id)))
    missing = sorted({r["lesson_id"] for m in (Completion, Recent, Bookmark, Note) for r in data[m]} - lessons)
    reworked = sum(1 for r in data[Attempt] if r["lesson_id"] in ("italian-game", "caro-kann"))
    warnings = []
    if missing:
        warnings.append(f"Progress refers to lessons that no longer exist: {', '.join(missing)}")
    if reworked:
        warnings.append(f"{reworked} attempt(s) belong to the Italian Game / Caro-Kann lessons. If they were made "
                        "before those lessons were rewritten, their line numbers may now mean different lines.")
    return warnings


def migrate(source: Path, dry_run: bool = False, backup_dir: Path = INSTANCE_DIR / "backups") -> dict:
    """Run inside an application context. Returns counts per table."""
    if not source.is_file():
        raise MigrationError(f"File not found: {source}")
    target = db.engine.url.database
    if db.engine.dialect.name == "sqlite" and target and Path(target).resolve() == source.resolve():
        raise MigrationError("Source and target are the same file.")
    if not db.session.scalar(select(func.count()).select_from(Lesson)):
        raise MigrationError("No lessons in the target. Run `seed-content` first.")
    copy = backup(source, backup_dir)
    data = read_source(copy)
    try:
        copy_rows(data)
        warnings = content_warnings(data)
        if dry_run:
            db.session.rollback()
        else:
            db.session.commit()
    except BaseException:
        db.session.rollback()
        raise
    return {"backup": copy, "warnings": warnings,
            "counts": {m.__tablename__: len(data[m]) for m in TABLES},
            "accounts": sum(1 for u in data[User] if u["username"])}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source", type=Path, help="old SQLite file, e.g. instance/academy.db")
    parser.add_argument("--dry-run", action="store_true", help="do everything, then roll back")
    args = parser.parse_args()
    if not os.environ.get("DATABASE_URL"):
        print("Set DATABASE_URL to the PostgreSQL (Neon) connection string first.")
        return 1
    with create_app().app_context():
        print("Target:", db.engine.url.render_as_string(hide_password=True))
        try:
            result = migrate(args.source, args.dry_run)
        except MigrationError as error:
            print("MIGRATION STOPPED:", error)
            return 1
    print("Backup:", result["backup"])
    for table, count in result["counts"].items():
        print(f"  {table:<12} {count:>7} rows verified")
    print(f"  registered accounts: {result['accounts']}")
    for warning in result["warnings"]:
        print("WARNING:", warning)
    print("Dry run: nothing was saved." if args.dry_run else "Migration committed. Keep the original file.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
