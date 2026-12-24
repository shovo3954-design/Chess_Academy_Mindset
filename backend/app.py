"""Application factory. Run with: python -m backend.app"""
from flask import Flask, jsonify, send_from_directory
from flask_migrate import upgrade
from sqlalchemy.exc import SQLAlchemyError
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix

from . import models  # noqa: F401  (registers the tables for migrations)
from .commands import register_commands
from .config import FRONTEND_DIR, MIGRATIONS_DIR, load_config
from .extensions import db, migrate
from .routes import auth_routes, content_routes, progress_routes
from .services.content_repository import seed_content

# 'wasm-unsafe-eval' lets the Stockfish WebAssembly engine compile.
CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data:; worker-src 'self'; object-src 'none'; frame-ancestors 'none'")


def create_app(overrides: dict | None = None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config.update(load_config(overrides))
    db.init_app(app)
    migrate.init_app(app, db, directory=str(MIGRATIONS_DIR))
    register_commands(app)
    if app.config["PRODUCTION"]:
        # Render sits behind one proxy; without this every visitor shares one IP for login limits.
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
    for module in (content_routes, progress_routes, auth_routes):
        app.register_blueprint(module.bp)

    @app.get("/")
    def index():
        return send_from_directory(FRONTEND_DIR, "index.html")

    @app.get("/<path:filename>")
    def static_files(filename):
        mimetype = "text/javascript" if filename.endswith((".js", ".mjs")) else (
            "application/wasm" if filename.endswith(".wasm") else None)
        return send_from_directory(FRONTEND_DIR, filename, mimetype=mimetype)

    @app.get("/healthz")
    def health():
        # Deliberately no database query: health checks would keep Neon awake all month.
        return jsonify(status="ok")

    @app.errorhandler(SQLAlchemyError)
    def database_error(error):
        db.session.rollback()
        app.logger.exception("Database error", exc_info=error)
        return jsonify(error="The database is unavailable. Please try again in a moment."), 503

    @app.errorhandler(HTTPException)
    def http_error(error):
        return jsonify(error=error.description), error.code

    @app.after_request
    def security_headers(response):
        response.headers["Content-Security-Policy"] = CSP
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        return response

    return app


def main() -> None:
    """Local development server."""
    app = create_app()
    # The local SQLite fallback keeps itself up to date. A real DATABASE_URL is never changed implicitly.
    if app.config["SQLALCHEMY_DATABASE_URI"].startswith("sqlite"):
        with app.app_context():
            upgrade()
            seed_content()
    app.run(host="127.0.0.1", port=5000)


if __name__ == "__main__":
    main()
