# Moving to PostgreSQL and deploying (GitHub + Render + Neon)

## Report

### What was verified, and what was not
Verified on a local PostgreSQL 16, with the app run by gunicorn in production mode:

- 16 automated tests pass on PostgreSQL and on SQLite.
- A database written by the **old** app was migrated: every row of all 8 tables read back identical,
  old passwords still log in, a second run is refused, and the source file's checksum did not change.
- In a browser: register, login, all 57 lessons open, a quiz answer is saved, progress is kept.
- After restarting the app and PostgreSQL and re-running the build steps, the data was still there.
- Database content is identical to the JSON files; 152 positions pass the move-legality check.

**Not verified:** your real `instance/academy.db` (it is on your computer), and anything on
Neon, GitHub or Render (they need your accounts). The migration is complete only when the steps
below succeed and you have logged in on the live site.

### Database
| Kind | Tables |
|---|---|
| Content (rebuilt from `data/`) | `lessons`, `variations`, `moves`, `exercises` (lesson exercises and puzzles), `solution_moves`, `review_questions` |
| Users and progress | `users`, `attempts`, `completions`, `recent`, `activity`, `reviews`, `bookmarks`, `notes` |
| New | `quiz_attempts` |

- Progress tables have a foreign key to `users`. They refer to lessons by text id **without** a foreign
  key, so editing or removing a lesson never deletes history.
- Usernames are unique regardless of letter case, as before.
- Quiz answers were never saved by the old app, so quiz history starts now. There are no user
  ratings in this app; puzzle difficulty ratings are kept.
- Learning content (Italian Game, Caro-Kann, plans, puzzles) is the set from the last update, now
  stored in the database. It was not rewritten again.

### Files
| Change | Files |
|---|---|
| New | `backend/extensions.py`, `backend/commands.py`, `backend/models/{content,user,upsert}.py`, `backend/services/content_repository.py`, `migrations/`, `tools/migrate_sqlite.py`, `tools/__init__.py`, `tests/fixtures/legacy_schema.sql`, `render.yaml`, `.python-version`, `DEPLOY.md` |
| Changed | `backend/{app,config}.py`, `backend/models/__init__.py`, `backend/routes/{common,auth_routes,progress_routes}.py`, `backend/services/{content_service,progress_service}.py`, `frontend/js/core/api.js`, `frontend/js/views/lesson.js` (save quiz answers), `tests/test_api.py`, `requirements.txt`, `.env.example`, `.gitignore`, `README.md` |
| Removed | `backend/models/database.py` (the old SQLite code) |

Page design and existing API routes are unchanged. Added: `POST /api/quiz-attempts`, `GET /healthz`.

## Steps (Windows PowerShell)

### 0. Before you start
- Guest progress is tied to a browser cookie, which will not work on the new web address.
  **If you have progress as a guest, register an account in your current (old) app first.**
- Unzip into a **new** folder. Copy your `instance\academy.db` into the new folder's `instance\`
  and keep the old folder as it is.
- If you edited any files yourself after the last version I sent, compare them before replacing.

### 1. Neon (database)
1. Sign up at https://neon.com and create a project. Region: **AWS Singapore**.
2. Click **Connect**, turn **Connection pooling** off, and copy the connection string.
   Treat it like a password.

### 2. Copy your data (from your computer, before Render)
```powershell
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
$env:DATABASE_URL = "paste-the-Neon-string-here"
.venv\Scripts\python -m flask --app backend.app db upgrade
.venv\Scripts\python -m flask --app backend.app seed-content
.venv\Scripts\python -m tools.migrate_sqlite instance\academy.db --dry-run
.venv\Scripts\python -m tools.migrate_sqlite instance\academy.db
Remove-Item Env:DATABASE_URL
```
The last migration command should print `rows verified` for each table and `Migration committed`.
If it prints `MIGRATION STOPPED`, nothing was changed; send me the message. Backups are written to
`instance\backups\`.

### 3. GitHub
1. Create an empty repository at https://github.com/new (private is fine).
2. In the project folder:
```powershell
git init
git add .
git status          # must NOT list instance/, .env or any .db file
git commit -m "Move to PostgreSQL, prepare for Render"
git branch -M main
git remote add origin https://github.com/YOUR_NAME/YOUR_REPO.git
git push -u origin main
```

### 4. Render (hosting)
1. Sign up at https://render.com with GitHub, then **New > Blueprint** and pick the repository.
   `render.yaml` sets the plan (free), region, build and start commands.
2. When asked, paste the Neon string as `DATABASE_URL`. `SECRET_KEY` is generated for you.
   `LICHESS_TOKEN` can stay empty.

If you use **New > Web Service** instead, copy the build and start commands from `render.yaml`
and add `APP_ENV=production`, `SECRET_KEY` (a long random string) and `DATABASE_URL`.

### 5. Check the live site
- Log in with your old username and password, and compare **My Progress** with the old app.
- Open an Italian Game lesson, solve a puzzle, answer a quiz question.
- In Render, **Manual Deploy > Deploy latest commit**, then confirm your progress is still there.

## Limits of free hosting
- Render: the site sleeps after 15 minutes without visitors and takes about a minute to wake.
  750 free hours a month. Local files are erased, which is why data lives in Neon.
- Neon: 1 GB storage and 100 compute-hours per project each month; the database sleeps after
  5 idle minutes.
- There is no password reset, and the login attempt limit resets when the app restarts.
- Check the current terms before relying on them: https://render.com/docs/free and
  https://neon.com/pricing
- Keep `frontend/vendor/stockfish/Copying.txt` (Stockfish is GPL-3.0).
