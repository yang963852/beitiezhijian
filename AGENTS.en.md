# Between Steles · Contributor guide

[中文](AGENTS.md) · [Setup and tests](README.en.md) · [Code map](docs/ENGINEERING.md) · [Deployment](docs/DEPLOY.md)

## Before editing

1. Check the OS, `git status -sb` and branch. Use `dev/windows` on Windows and `dev/ubuntu` on Ubuntu. External contributors use feature branches. Preserve other contributors’ work and investigate conflicts before resolving them.
2. Run `git fetch origin` and sync with `origin/main` at the start and before pushing. Fast-forward when possible. Inspect divergent history before merging and never overwrite shared history with a force push.
3. In-scope changes and local tests can proceed directly. Discuss benefits, cost and verification before adding dependencies, refactoring across modules or changing performance characteristics. Get maintainer approval for these changes and design review for architecture or high-risk security work. Migrations, production access, merges and releases require maintainer authorization.

## Project rules

- Distinguish a work from its physical objects. Preserve stable IDs, original dates, attribution certainty, alternative accounts and sources. Mark unknown details explicitly. Check references and image rights. Keep synthetic fixtures in isolated tests.
- PostgreSQL stores the records. Use Alembic for schema changes. FastAPI validates and aggregates data. React reads through the API. Regenerate `frontend/openapi.json` and `frontend/src/api/schema.ts` as described in the [README](README.en.md). Never edit them manually. Preserve existing API consumers and shared links.
- Use TanStack Query for server data and URL parameters for filters. Reuse components and design tokens, update both locales and check narrow screens, keyboard navigation, empty states, retries and list fallbacks for maps and 3D.
- Keep changes focused and use existing tools. Explain constraints in Chinese comments. Keep dependencies local to the frontend or Python virtual environment. Keep secrets, real records, backups and private operational details out of Git and logs.

## Delivery

1. Add regression coverage. Follow the [README](README.en.md) for lint, formatting, tests, build and pytest. Verify migration changes on an isolated database. Seed and rerun if an empty database causes skips. Report passes, failures and skips separately. Exercise affected paths with the services running.
2. Review the diff, comments and docs. Commit each independent change with a short Chinese subject and detailed English body. Push the verified branch and open one PR to `main` describing changes, results and remaining gaps. Add follow-ups to that PR.
3. Wait for applicable CI and reviews. The maintainer or an explicitly authorized agent uses **Create a merge commit** and keeps the long-lived branches.
4. Follow [Actions](.github/workflows/ci.yml), match the live `revision.txt` to the merge SHA and check deep links and database health. Follow the [runbook](docs/DEPLOY.md) for backend releases, migrations and rollback. Report permission or deployment blockers promptly.
