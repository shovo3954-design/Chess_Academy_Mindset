from flask import Blueprint, abort, current_app, jsonify, request

from ..services import explorer_service
from .common import content

bp = Blueprint("content", __name__, url_prefix="/api")


@bp.get("/catalog")
def catalog():
    return jsonify(lessons=content().summaries(), puzzles=content().tactics_pool())


@bp.get("/lessons/<lesson_id>")
def lesson(lesson_id):
    found = content().lessons.get(lesson_id)
    if not found:
        abort(404, "Lesson not found.")
    return jsonify(found)


@bp.get("/explorer")
def explorer():
    import chess  # python-chess validates the position before it is forwarded

    try:
        board = chess.Board(request.args.get("fen", ""))
    except ValueError:
        abort(400, "Invalid FEN.")
    try:
        return jsonify(explorer_service.lookup(board.fen(), current_app.config["LICHESS_TOKEN"]))
    except explorer_service.ExplorerError as error:
        return jsonify(error=str(error)), error.status
