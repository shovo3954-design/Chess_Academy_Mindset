"""Atomic insert-or-update that works on PostgreSQL (production) and SQLite (local fallback)."""
from sqlalchemy.dialects import postgresql, sqlite

from ..extensions import db


def upsert(model, values: dict, update=None) -> None:
    """Insert a row. On a primary-key clash run `update(statement)`, or do nothing when omitted."""
    dialect = postgresql if db.engine.dialect.name == "postgresql" else sqlite
    statement = dialect.insert(model).values(**values)
    keys = [column.name for column in model.__table__.primary_key]
    if update is None:
        statement = statement.on_conflict_do_nothing(index_elements=keys)
    else:
        statement = statement.on_conflict_do_update(index_elements=keys, set_=update(statement))
    db.session.execute(statement)
