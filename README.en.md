# Between Steles

[中文](README.md) · [Contributing](AGENTS.en.md) · [Architecture](docs/ENGINEERING.md) · [Writing content](docs/CONTENT-RENDERING.md) · [Deployment](docs/DEPLOY.md)

Explore Chinese calligraphy by collection, date or artist. A work can have several physical objects, each with its own location and history. The site also offers notes and a searchable catalogue at `/works`.

Chinese is the default language at unprefixed paths; the English edition lives under `/en` and can be switched from the header.

The repository includes code, migrations and synthetic test fixtures. A fresh database starts empty. Historical records, production backups, server addresses and credentials are kept separately.

## Run locally

Use [Node.js 26](.nvmrc), npm, Python 3.12+ and PostgreSQL 16+. Create a development database with a role that can create tables. Start each terminal at the repository root.

**Backend** — In Bash, prepare the environment once.

```sh
cd backend
python3 -m venv .venv
cp .env.example .env
```

Set `DATABASE_URL` in `backend/.env` to a URL such as `postgresql+psycopg://user:password@127.0.0.1:5432/beitiezhijian`. Exported variables take precedence. See [configuration options](backend/.env.example). Install dependencies and migrate on first use and after relevant changes.

```sh
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In PowerShell use `py -3 -m venv .venv`, `Copy-Item .env.example .env` and `.\.venv\Scripts\python.exe` in place of `.venv/bin/python`.

Both `status` and `database` should be `ok` at the [health endpoint](http://127.0.0.1:8000/api/health). See the [API docs](http://127.0.0.1:8000/api/docs) and [OpenAPI schema](http://127.0.0.1:8000/openapi.json).

**Frontend** — In another terminal, run the following commands. Use `npm.cmd` if PowerShell blocks npm scripts.

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open [the site](http://127.0.0.1:5173/). Vite proxies `/api` to port 8000. To enable the map, set `VITE_TIANDITU_KEY` in `frontend/.env.local` using the [example](frontend/.env.example) and restart Vite. Places remain available in list view without a key.

## Verify changes

- In another terminal under `backend`, set `DATABASE_URL` to a new, empty **test database**. Run the virtual environment's Python with `-m alembic upgrade head`, `-m alembic check`, `tests/fixtures/seed_synthetic.py` and `-m pytest -q -rs` in order. Seed once. Empty databases skip API tests. [CI](.github/workflows/ci.yml) requires zero skips. Start the API in that terminal to browse the fixtures.
- Under `frontend` run `npm run lint`, `npm run format:check`, `npm test` and `npm run build`.
- After API changes, restart the backend, run `npm run gen:api` under `frontend` and commit the generated schema and types. Check both suites again.

**Incremental corpus import (maintainers)** — Keep real packages outside the repository; see the [load_catalogue.py](backend/scripts/load_catalogue.py) docstring for the schema. The target database must already contain the migrations, legacy corpus and earlier increments. The script dry-runs inside a transaction and rolls back by default; `--database` must match the name in `DATABASE_URL`. Review the output before adding `--apply`. Back up production first under the [deployment guide](docs/DEPLOY.md) and obtain separate authorization.

Add new notes under `insert.notes` using the [Note model](backend/app/models.py). The `people_ids`, `works_ids` and `objects_ids` arrays may reference existing records or new ones in the same package. Use `entity_type: "note"` in `insert.source_refs` for citations. Notes default to private. See the [content guide](docs/CONTENT-RENDERING.md) for visibility and links.

```sh
cd backend
.venv/bin/python scripts/load_catalogue.py --catalogue /path/outside/repo/catalogue.json --database beitiezhijian
.venv/bin/python scripts/load_catalogue.py --catalogue /path/outside/repo/catalogue.json --database beitiezhijian --apply
```

Report issues [on GitHub](https://github.com/yang963852/beitiezhijian/issues). Include sources for historical corrections and permissions for images. Code is licensed under [MIT](LICENSE) and documentation under [CC BY-SA 4.0](LICENSE-DOCS). Retain third-party notices, including font licenses.
