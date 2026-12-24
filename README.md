# Chess Academy

Interactive chess training: openings, middlegame, endgames, tactics, practice modes,
progress tracking and an analysis board.

## Run it locally

Needs Python 3.10+.

```bash
cd chess-academy
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python -m backend.app
```

Open http://127.0.0.1:5000. Do not open `index.html` directly: the app needs the server.

With no `DATABASE_URL`, a local SQLite file (`instance/academy-dev.db`) is created, migrated and
seeded on every start. With `DATABASE_URL` set (PostgreSQL), run these yourself:

```bash
flask --app backend.app db upgrade     # schema
flask --app backend.app seed-content   # lessons and puzzles from data/
```

Settings come from environment variables (see `.env.example`; the file is not loaded automatically).
Deployment on Render + Neon: see [DEPLOY.md](DEPLOY.md).

### Opening explorer (optional)

Lichess requires a token. Create one at https://lichess.org/account/oauth/token, then set
`LICHESS_TOKEN` in your shell before starting the server. It stays on the server.
Everything else works without it.

## The board

Boards are drawn in 3D with Three.js. chess.js still decides every move; the 3D and flat views
only draw the position and report clicks (`core/board.js`).

- Click or drag a piece to move. Drag an empty part of the board to rotate it.
- **Reset view**, **Top view** and **2D board** sit under the board. The 2D choice is remembered.
- Without WebGL 2, or if the graphics context is lost, the flat board is used.
- Pieces and wood textures are generated in code (`core/board3d/`), so there are no model files.

## Changing the database schema

Edit `backend/models/`, run `flask --app backend.app db migrate -m "what changed"` against a PostgreSQL
database, read the generated file in `migrations/versions/`, then `db upgrade`.

## Tests

```bash
pip install pytest
python -m pytest tests                   # set TEST_DATABASE_URL to use a throwaway PostgreSQL database
node tests/verify_content.mjs            # legality of every move (Node 20+)
node tests/verify_content.mjs --engine   # plus a Stockfish check of every solution (several minutes)
```

## Layout

| Path | Contents |
|---|---|
| `backend/` | Flask app: `routes/`, `services/`, `models/` |
| `migrations/` | Database schema versions (Alembic) |
| `frontend/css`, `frontend/js` | Design system, `core/` components, `views/` pages |
| `frontend/vendor/` | Third-party libraries |
| `data/` | Lessons and puzzles as JSON |
| `tools/` | Puzzle generator and Node engine driver |
| `tests/` | API tests and content verification |

## Adding content

Add objects to any JSON file (or a new file) in `data/openings`, `data/middlegame` or
`data/endgame`, following an existing entry. Ids must be unique. Moves are SAN; a move may be
`"e4"` or `["e4", "explanation"]`. Restart the local server (or run
`seed-content`; on Render, push to GitHub), then run the content check.
More puzzles: `node tools/generate_puzzles.mjs 200` (overwrites `data/puzzles/generated.json`;
progress is keyed to puzzle ids, so do this before users have history).

## Content notes

- Lessons are original text written for this project. They have not been reviewed by a titled player.
- Puzzles come from games Stockfish played against itself with random mistakes. Their difficulty
  numbers are estimates based on theme and length, not measured ratings.

## Not built yet

Triangulation/zugzwang, knight, same-coloured bishop, queen and complex endgames; several strategy
topics (space, pawn structures, piece coordination, prophylaxis, positional sacrifices,
double attacks); training reminders; password reset. PGN import reads the main line only.
Position-editor setups drop castling rights.

## Third-party components

| Component | Version | Licence |
|---|---|---|
| chess.js | 1.4.0 | BSD-2-Clause |
| chessboard2 | 0.5.0 | ISC |
| Three.js (bundled subset, `vendor/three/`) | 0.188.0 | MIT |
| Stockfish.js (lite, single-threaded) | 19 | GPL-3.0 |
| Piece images (Wikipedia set by Colin M.L. Burnett, shipped with chessboard2) | – | CC BY-SA 3.0 |

Stockfish is GPL-3.0. If you distribute this app, keep `frontend/vendor/stockfish/Copying.txt`
and provide the engine source (https://github.com/nmrugg/stockfish.js).
