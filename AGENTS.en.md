# Between Steles and Works — Agent Guide

## 1. Project Positioning and Goals

*Between Steles and Works* is an open digital knowledge platform for calligraphy learners, researchers, and enthusiasts, organized around the steles and works of the Chinese dynasties — works, physical artifacts, people, places, documents, and the historical relations among them.

The project's core asset is the long-accumulated, well-sourced knowledge of steles and works — not any particular technical framework. The project upholds long-termism and incremental construction, pursuing accuracy, simplicity, reliability, elegance, and sustainable maintenance, and never expands its features blindly.

The goal is to help users discover real stele survivals and learn about them — not to build a mere technical showcase. Agents should keep this positioning in view at all times: technical choices serve the needs of knowledge presentation, and feature work is prioritized for the user's learning and discovery.

## 2. Core Engineering Principles

- **Simplicity (KISS):** prefer simple, direct solutions; avoid needless complexity.
- **Restraint (YAGNI):** build nothing without a current, explicit requirement; refuse over-engineering.
- **Reuse (DRY):** never maintain the same business rule or data logic twice; make use of existing modules.
- **Modularity:** keep each module's responsibilities clear — high cohesion, low coupling.
- **Abstraction and encapsulation:** encapsulate volatile details; avoid abstraction layers that add nothing.
- **Data-driven:** pages and components should be generated from data; hard-coded content is to be avoided.
- **Single source of truth:** every fact has exactly one authoritative source; avoid duplicate entry and conflicting data.
- **Contracts first:** define the data model and interface contracts before implementation, so front end and back end align.
- **Engineering discipline:** automate and script repetitive operations for reproducibility and efficiency.
- **Isolation:** isolate the dev environment, the runtime environment, dependencies, and fault domains to limit blast radius.
- **Verifiability:** rely on automated tests and actual run results to confirm correctness — never on subjective judgment.
- **Incremental evolution:** deliver in small continuous steps, always keeping the project rollback-ready.
- **Cost awareness:** weigh development, comprehension, operating, and maintenance costs; never adopt new technology for its own sake.
- **Security:** design for security from the outset, not as an afterthought.
- **Code generation vs. maintenance cost:** low generation cost does not mean low maintenance cost. Agents must not add files, abstractions, or dependencies merely to display volume of work.

## 3. System Architecture and Technical Constraints

- **Front end (frontend/):** the user interface and interaction, built with React + TypeScript. The front end obtains data only through the back-end API — it never touches the database or implements business logic. Server state is managed with TanStack Query; filters are synced through URL parameters so views are shareable.
- **Back end (backend/):** business logic, data validation, and the API service, built with Python + FastAPI, Pydantic, and SQLAlchemy. All data processing happens on the back end to guarantee consistency.
- **Database (PostgreSQL):** the single authoritative source of stele knowledge. PostgreSQL stores all entities and relations; any structural change must be applied as an Alembic migration. Never modify the production database structure directly.
- **Type contracts:** interface contracts are defined in OpenAPI; front-end types are auto-generated to stay consistent. Manually editing auto-generated type files is prohibited.
- **State management:** TanStack Query manages server-state on the front end; avoid redundant client-side caching logic.
- **Filters and URLs:** every list filter is reflected in URL search params so the current view's link preserves its query state.
- **Internationalization:** centralize zh/en copy; front-end components load the corresponding language resources dynamically.
- **Maps and geography:** if third-party map services are used, call them through an abstraction adapter layer; business code must never depend on a specific map SDK directly.
- **Build and deployment:** Vite for front-end dev and build; Uvicorn/Gunicorn or similar for back-end deployment. In production, follow the project's configuration; never swap core frameworks unilaterally.
- **Constraint:** no existing framework or infrastructure component may be replaced without the maintainer's approval.

## 4. Domain Knowledge and Data Governance

- **Works vs. artifacts:** strictly distinguish a work (a calligrapher's stele or model-calligraphy piece) from its physical carriers (the stele, the rubbing, the slip, and so on). One work may exist in many artifact versions.
- **Dates and dating:** preserve the original dating and any possible date ranges. Where a date is uncertain or disputed, record the estimated range and its source.
- **Attribution:** distinguish confirmed authorship, legendary attribution, and unknown authors. Record an author only where the historical evidence is sufficient; never speculate without a source.
- **Sources:** significant historical information and data should carry references — colophons, gazetteers, scholarly works. Record sources wherever possible for traceability.
- **Scholarly disputes:** where accounts of a work's transmission or attribution differ, record them side by side; the Agent must not issue final verdicts. State objectively, without taking sides.
- **Geography:** make the relationships clear among the original find spot, the places of transmission through the ages, and the current holding institution; record the location corresponding to each point in time.
- **Entity IDs:** every stele, person, and place in the database has a stable unique ID. Renaming or re-describing an entity never changes its database ID.
- **Images:** mind copyright and licensing for all stele images; use only legally publishable images and note their source.
- **Missing data:** unknown or unestablished facts (an unidentified calligrapher, an undated work) must be marked explicitly as "unknown" or "under study" — never filled with fabricated content.
- **Data changes:** when updating a record, check and update related information and cited sources as well. Every change needs a definite basis; record the reason when necessary.

> Note: the Agent may help organize stele information, but must never fabricate historical facts, invent personal relationships, or settle disputed conclusions at will. All new content must rest on reliable sources.

## 5. Product and Interface Design Principles

- **Style:** simple and elegant with a scholar's air. Avoid over-antiquated decoration (textured rubbings backgrounds, elaborate borders); express traditional aesthetic sensibility through type, leading, and layout.
- **Design elements:** use a unified design-token system and component library; avoid frequent new colors, fonts, or effects; keep the visual language consistent.
- **Modern responsiveness:** follow modern web interaction patterns; adapt fluidly to mobile and desktop; keep layouts clear and operations smooth.
- **Accessibility:** follow accessibility principles — sufficient contrast, adjustable type, obvious interaction cues — so all user groups can use the site well.
- **Content first:** content is the core of the page; visual elements and animation are only a supporting cast, never the lead.
- **State cues:** unify the presentation of loading, empty, and error states — loading animations, empty-list hints, error messages — so the system's status is always clear to the user.

## 6. Development Environment and Engineering Tools

- **Operating systems:** develop under Windows (PowerShell) or WSL Ubuntu (Bash). Separate local dev directories (e.g. dev/windows, dev/wsl) are recommended.
- **Versions:** the .nvmrc pins the Node.js version; Python 3.12+ and PostgreSQL 16+ are recommended. Install dependencies from the project's dependency files; never change the global environment by hand.
- **Configuration:** .env.example documents every environment variable. Dev, test, and production configurations are mutually isolated — separate database instances or credentials, for example.
- **Isolation:** front-end dependencies affect only the front end; the back end lives in a virtualenv or container and never touches the host system. This keeps the project reproducible across environments.
- **Tools:** Git for version control; a TypeScript-capable editor for the front end, a Python-capable editor or IDE for the back end, with formatters and lint plugins installed.
- **Server environment:** production is a cloud server (4-core CPU, 4 GB RAM). Mind the hardware and bandwidth limits: no needless complex infrastructure (Kubernetes, distributed services, and so on), and careful handling of high-resolution stele image storage and bandwidth costs.
- **Environment detection:** before running commands, identify the current environment (Windows vs Linux) and act accordingly. Never assume the same operating system everywhere.

## 7. Code Writing and Maintenance Standards

- **Naming:** all variables, functions, components, and modules should describe business meaning clearly; avoid cryptic abbreviations or pinyin.
- **Module responsibilities:** keep each function or component single-purpose; avoid enormous blocks of mixed responsibility.
- **Type safety:** front-end TypeScript checking should minimize any; back-end Pydantic models should cover every field thoroughly.
- **Comments** explain why complex logic, key design decisions, and non-obvious business constraints exist. Record edge cases, compatibility requirements, or ordering that callers need to know. Update or remove stale comments when changing the logic. Prefer Chinese or bilingual Chinese–English and omit line-by-line restatements.
- **Dependencies:** reuse existing code and common libraries first; justify every new dependency with its reason and necessity, and avoid packages unsuited to the project's scale.
- **Error handling:** back-end code must never swallow exceptions — log them and return meaningful errors to the front end. The front end should present friendly messages on request failures and network errors.
- **Minimal change:** keep each task's diffs inside the module they concern; unrelated edits do not belong in the same change. Keep every PR focused for easy review.
- **Refactor notes:** before refactoring or redesigning, explain the necessity, the impact scope, and the test plan so the maintainer understands the rationale.
- **Compatibility:** weigh interface or data-structure changes carefully; any breaking change needs strong justification and prompt updates to documentation and contracts.
- **Generated files:** regenerate auto-generated code or type files (interface models, and so on) from their source; never hand-edit generated artifacts.
- **No patchwork:** address root causes, never stack special cases and patchwork logic. Prefer spending time refactoring over letting business code accumulate temporary solutions that become technical debt.

## 8. Agent Workflow and Collaboration

**Permission tiers:** Agents have three permission tiers:

- **Autonomous:** within the task scope, agents may read code, modify business logic and test cases, write code, and run local tests.
- **Propose first:** cross-module refactors, performance work, interface changes, or new dependencies require a design proposal accepted by the maintainer before execution.
- **Approval required:** core architecture changes, database migrations, and production deploys must be approved in advance by the maintainer.

Routine tasks can proceed directly through analysis and implementation, followed by the verification and delivery steps below. On completion, the Agent should state what changed, why, and how it was verified.

**Design and verification:** for architectural or security-sensitive changes, write a design note first and have it confirmed by the maintainer or reviewer before coding; then confirm correctness through automated tests or working examples.

### Working environments and long-lived branches

| Environment | Branch | How we work |
| --- | --- | --- |
| Windows | `dev/windows` | The maintainer delegates implementation in this environment to Agents, who commit their work on this branch. |
| WSL | `dev/wsl` | The maintainer writes code directly here and may also delegate work to Agents. Agents check the worktree first and preserve work in progress by the maintainer and other collaborators. |

Both long-lived branches synchronize through the stable `main` branch on GitHub. Fetch the latest `origin/main` and sync it into the branch for the current environment before starting a task and before pushing. External contributors can open PRs from their own feature branches.

### From commit to release

1. **Commit each meaningful change.** As each change that can be explained independently is completed, commit it separately on the appropriate development branch. Use a short Chinese title and a detailed English body. Check that the relevant code has the comments it needs before committing.
2. **Open one PR after local verification.** Run the applicable tests and practical checks in Section 9. When the task is ready, push the development branch and gather the task's commits in one PR targeting `main`. Describe the changes and how they were verified. Put follow-up fixes in the same PR.
3. **Merge after review.** Wait for applicable CI checks and review to pass. The maintainer merges the PR or explicitly authorizes an Agent to do so. Use GitHub's **Create a merge commit** to preserve the individual commits and keep the long-lived development branches.
4. **Release and verify after merging.** The existing GitHub Actions workflow deploys the frontend from `main`. The Agent follows the run and verifies the version actually served. An authorized Agent performs and verifies manual operations, including backend releases and database migrations, using the [deployment runbook](docs/DEPLOY.md).

**Permission boundaries:** when an Agent hits a permission limit, say so promptly; higher permissions require the maintainer's authorization. Where a requirement or proposal has obvious flaws, the Agent is obligated to point them out and suggest alternatives rather than comply blindly.

> Note: the Agent is not only an execution tool but an engineer's mind. When facing unreasonable requirements or designs, speak up and discuss with the maintainer before acting.

## 9. Testing and Acceptance

- **Front-end tests:** run npm run dev in frontend/ to start the dev server. After finishing edits, run npm run lint for code style, npm test for unit tests, and confirm npm run build produces a successful build.
- **Back-end tests:** run pytest -q in backend/ for back-end tests. With database-migration changes, run alembic upgrade head in the test environment to confirm the migrations apply cleanly.
- **Automatic checks:** before committing, use the project's existing ESLint, Prettier, and TypeScript checks to verify style conformance and type safety.
- **Acceptance criteria:** a feature is done only when the code runs *and* the tests pass, *and* the endpoints behave, *and* there are no obvious defects, *and* the documentation is updated. The general flow: "requirement → automated tests → manual verification → documentation → PR review passed."
- **Skipped tests:** back-end cases may be skipped for lack of database data. The Agent must distinguish passed, failed, and skipped — a skip is never a pass. On a skip, supply the necessary data or adjust the test so the coverage actually validates the behavior.

## 10. Security, Deployment, and Operations

- **Credentials:** no key or secret ever enters the repository; protect them with environment variables or a dedicated secret service.
- **Database security:** production databases are never exposed to the internet — access via the internal network or a secure channel, with least-privilege accounts.
- **Network and encryption:** production exposes only necessary ports (80/443, for example) with HTTPS/TLS mandatory. Configure firewalls and security groups properly.
- **External services:** third-party calls (a map API, for example) need sane timeouts, retries, and error handling, with a fallback plan (a plain list view, for example) when the service fails.
- **Map keys:** browser-side map API keys must be bound to the access domain and quota-limited to prevent abuse and overage charges.
- **Logging and monitoring:** keep the logs production needs for troubleshooting, but never log user-sensitive data. Simple monitoring tools (profiling, error alerts) can raise reliability.
- **Performance:** optimize based on measured data, never speculatively. Don't load too many high-resolution images at once; prefer lazy loading and suitable image compression.
- **Release and rollback:** versioned releases with historical versions retained for fast rollback. Production code is validated in the test environment first.
- **Backups:** back up critical data (the PostgreSQL database, for example) regularly and verify restorability. Match the backup strategy to usage and growth.
- **Operations access:** production configuration and deployment are limited to the maintainer and authorized operators. Unauthorized Agents never log into or modify production servers.

## 11. Documentation Index

- **README.en.md / README.md:** the project manual (English / Chinese) — introduction, features, architecture, tech stack, how to run.
- **AGENTS.en.md / AGENTS.md:** the agent action guide (English / Chinese) — positioning, engineering principles, workflow, permission boundaries.
- **docs/ENGINEERING.en.md / docs/ENGINEERING.md:** the engineering-principles reference (English / Chinese) — the full text of *Software Engineering Core Ideas*, for project decisions.
- **docs/DEPLOY.md:** internal-test server deployment runbook — Nginx, systemd, read-only database role, backup/restore, and rollback (Chinese).

> These documents follow the single-source-of-truth principle: interface definitions, configuration files, and test code are authoritative; prose is guidance only. Rules that can be checked automatically should be enforced by tools — ESLint, TypeScript, OpenAPI — not by words.
