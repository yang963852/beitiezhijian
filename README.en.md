# Between Steles

Steles · Chronology · Calligraphers · Notes

A personal knowledge-sharing platform for calligraphy learners, researchers, and enthusiasts. _Between Steles_ collects representative material survivals from Chinese history — engraved steles, canonical model-calligraphy albums, traced copies, ink rubbings, bamboo and wood slips, and bronze inscriptions — collectively "steles and works" (碑帖). It helps users discover steles near them or along their travels and learn their historical background, transmission stories, and the people connected with them. The project values authenticity: it does not aim at academic research, but at discovery, understanding, and sharing.

## Repository Scope

This repository contains only the project itself, sufficient to run and reproduce it:

- front-end and back-end source, database migrations, tests, and synthetic test fixtures;
- design/API documentation, the deployment manual, and generic Nginx/systemd configuration.

It does **not** contain the real stele corpus, production database backups, server addresses or DNS records, credentials, or personal deployment/operations notes. The synthetic test data verifies code paths only; it is not real stele content.

To determine whether the project runs, read only "Quick Start", "Verification", and "Deploying to a Server"; the remaining documents are design and contributor documents, not runtime prerequisites. The project is in internal testing.

## Core Features

The first release is organized around four main sections:

- **Steles** centres the map on the chosen province or country. Filter objects by type or search for works. Only the nearby button requests location. The list still works without location permission or a map key.
- **Chronology** lets you scroll continuously from the pre-Qin period to the present. Swipe or drag the dynasty bar and select a period to jump to it. The list groups works by dynasty, retains original dates and lists uncertain dates separately. Drag the **Dynasty tree** to rotate it. Select a branch to explore its horizontal timeline, then open a work by title or date. Returning restores your position. Undated works sit beyond the dated axis.
- **Calligraphers** lists people by era. Switch to the star map (`/persons?view=stars`) to explore each dynasty and select a planet for attributed works and cited connections. Only sourced links between listed calligraphers appear. Drafts are labelled and distances carry no historical meaning. A link back to the person stays above the title when you follow their attributed works to physical objects.
- **Notes**: read the author's public articles with bilingual Markdown, title search, publication dates, and explicit missing-translation notices.
- **Works and details**: a separate work-search entry; works, objects, places, and people link to each other while preserving dates, sources, attributions, and collection evidence.
- **Bilingual UI and themes**: Chinese/English switching and light/dark themes persisted locally; filters are synchronized to the URL so links can be shared.

> Holding-institution information is an index for reference only and does not imply that a stele is on public display. Confirm visiting details through official channels.

## Architecture

Separated front end and back end:

- **Front end (`frontend/`)**: React 19 + TypeScript, Vite, Tailwind CSS, React Router, TanStack Query. Pages never access the database directly; they read data only through `/api`. Filter state lives in the URL.
- **Back end (`backend/`)**: Python 3.12+, FastAPI, Pydantic, SQLAlchemy, Alembic. Business logic, validation, and data aggregation run on the back end.
- **Database**: PostgreSQL 16+ is the single authoritative source of stele knowledge; schema changes must go through Alembic migrations.
- **Type contracts**: OpenAPI is the source of truth; `frontend/openapi.json` and `frontend/src/api/schema.ts` are generated and must not be edited by hand.

## Quick Start

### Prerequisites

- Node.js 26 (see `.nvmrc`), npm
- Python 3.12+, a project-local virtual environment
- PostgreSQL 16+ (local or an isolated test database)

### Back end

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env          # fill in DATABASE_URL; never commit real credentials
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- The application entry point is `app.main:app`, not `main:app`.
- Health check: `GET http://127.0.0.1:8000/api/health`
- API docs: `http://127.0.0.1:8000/api/docs`
- OpenAPI spec: `http://127.0.0.1:8000/openapi.json` (not `/api/openapi.json`)

### Front end

```bash
source ~/.nvm/nvm.sh && nvm use 26
cd frontend
npm ci
npm run dev
```

The dev server defaults to `http://127.0.0.1:5173` and proxies `/api` to `127.0.0.1:8000`.

The map is optional: set `VITE_TIANDITU_KEY=<your Tianditu browser key>` in `frontend/.env.local`. Without a key, the page shows a list fallback; stele browsing still works. Do not commit a real key.

## Verification

Front end (`frontend/`, Node 26):

```bash
npm run lint
npm run format:check
npm test
npm run build
```

Back end (`backend/`, project virtual environment):

```bash
python -m pytest -q -rs
```

> Backend `tests/test_api.py` needs a migrated, populated isolated database; on an empty database the whole module is skipped. **A skip is not a pass.** The repository does not include the real corpus. On an empty test database, run `python tests/fixtures/seed_synthetic.py` to load synthetic regression data (code-path verification only, not real stele content), then run the tests.

Contract generation (with the back end running):

```bash
cd frontend
npm run gen:api -- http://127.0.0.1:8000/openapi.json
```

After regeneration, run `npm run format:check` and `npm run build`. `backend/tests/test_openapi_snapshot.py` checks that the application spec and the committed snapshot have not drifted.

## Deploying to a Server (Internal Test)

Production is served by Nginx, which hosts the Vite `frontend/dist` build and reverse-proxies `/api` to Uvicorn on `127.0.0.1:8000`. FastAPI's `FRONTEND_DIST` mount does not provide SPA deep-link fallback and must not be used for production hosting.

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for the full runbook; ready-to-copy configurations are in `deploy/nginx/beitiezhijian.conf` and `deploy/systemd/beitiezhijian.service`. Exact Linux/Python 3.12 runtime versions are in [`backend/requirements-prod-lock.txt`](backend/requirements-prod-lock.txt). Migrations run under the database owner role while the API uses a `SELECT`-only role. Health checks must parse `database == "ok"` from `/api/health`; HTTP 200 alone does not mean the database is reachable.

## Environment Variables

| Variable            | Location                      | Required | Purpose                                                                                               |
| ------------------- | ----------------------------- | -------- | ----------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | `backend/.env` or environment | Yes      | PostgreSQL connection string, e.g. `postgresql+psycopg://user:pass@127.0.0.1:5432/beitiezhijian`      |
| `FRONTEND_DIST`     | Back end environment          | No       | Serve the built front end from FastAPI; production normally uses Nginx                                |
| `VITE_TIANDITU_KEY` | `frontend/.env.local`         | No       | Tianditu browser key; without it the map falls back to the list. Restrict it to your domain and quota |

Templates: `backend/.env.example` and `frontend/.env.example`; neither contains real credentials.

## Directory Layout

```text
frontend/
  src/api/          # typed client, query hooks, generated OpenAPI types
  src/components/   # shared display and state components
  src/features/     # map, 3D chronology, and other feature modules
  src/i18n/         # Chinese/English strings (zh.ts / en.ts)
  src/pages/        # four sections and detail pages
  tests/            # Vitest + Testing Library
backend/
  app/              # FastAPI app, models, schemas, settings
  migrations/       # Alembic migrations
  scripts/          # optional legacy knowledge importer
  tests/            # pytest and synthetic seed fixture
deploy/             # Nginx and systemd deployment configs
docs/               # designs, contributor docs, and deployment runbook
```

## Map and 3D Fallbacks

- No Tianditu key, script failure, timeout, or SDK error: the place list and retry notice remain; stele browsing is not blocked.
- Only the dynasty tree loads Three.js. If WebGL 2 is unavailable, the context is lost or the frame rate drops too low, the 2D list reappears. You can retry the dynasty tree manually.
- The 2D list is always the complete reading path; 3D is an enhancement.

## Known Limitations and Unverified Items

- The repository does not include the real stele corpus or a production database backup; real content, migration rollback, and production query plans are unverified.
- Real Tianditu keys, tiles, English labels, and quotas are unverified; real-GPU 30 FPS, mobile touch, and memory for the 3D view are unverified.
- Browser acceptance was performed only in headless Chromium on WSL; Firefox, Safari, and iOS/Android devices are unverified.
- The target 4-core / 4 GB / 3 Mbps server and real network were not measured; local measurements are budget references only.
- Search, filter, and pagination contracts were verified with synthetic data; real-corpus distributions and edge cases still need maintainer review.
- English interface copy and claim-kind translations have not been human-reviewed; historical fields remain in their source language and are not machine-translated.

Task lists, per-task evidence, local environment baselines, and acceptance screenshots are development records and are not published in this repository; only source, reproduction docs, and design/contributor docs are kept.

## Documentation Index

- `AGENTS.md` / `AGENTS.en.md`: agent and contributor guidance
- `docs/ENGINEERING.md` / `docs/ENGINEERING.en.md`: engineering principles
- `docs/DEPLOY.md`: internal-test server deployment runbook (Nginx, systemd, database roles, backup and rollback)
- `docs/CONTENT-RENDERING.md`: Markdown content rendering and mobile overflow notes
- `docs/DESIGN-T09`–`DESIGN-T19`: information architecture, contracts, and technical designs
- `docs/REFERENCE-zero-to-fullstack.md`: technical comparison with the *Zero to Fullstack* course and practices worth borrowing (external reference, Chinese)
- `前端工程方案.md`: front-end information architecture and design-language proposal (design document)

> Task lists, per-task evidence, local environment baselines, and acceptance screenshots are development records and are not published in this repository.

## License

- **Source code** (`frontend/`, `backend/`, `deploy/`, root configuration and scripts, project-owned static assets): MIT, see [LICENSE](LICENSE).
- **Documentation** (`README*`, `AGENTS*`, `docs/`, `前端工程方案.md`): CC BY-SA 4.0, see [LICENSE-DOCS](LICENSE-DOCS).
- Third-party dependencies, fonts, and external resources retain their own licenses. Preserve their notices when distributing the built site (for example, the license files shipped with Noto Serif SC and LXGW WenKai).
- The repository does not include the real stele corpus. A future data publication needs its own rights statement and license.

## Contributions and Feedback

The project is primarily maintained by an individual. If you find an error or want to contribute material, contact the maintainer through a GitHub Issue. Before submitting code, read `AGENTS.md`, use a feature branch, run the tests, and open a PR. Do not commit real secrets, production data, or unauthorized images.
