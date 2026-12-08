# Between Steles and Works

Field stele visits · Chronology · Notes

This project is a personal knowledge-sharing platform for calligraphy learners, researchers, and enthusiasts. *Between Steles and Works* collects representative material survivals of the Chinese dynasties — engraved steles, canonical model-calligraphy albums, traced copies, ink rubbings, bamboo and wood slips, and bronze inscriptions — collectively "steles and works" (碑帖). It helps users discover steles and works near them or along their travels, and learn their historical backgrounds, transmission stories, and the people connected with them. The project holds authenticity sacred: it does not aim at academic research, but at discovery, understanding, and sharing.

## Core Features

- **Stele and work lookup:** an index of core facts — name, date, calligrapher, script style, category, current location, and holding institution.
- **History and transmission:** brief accounts of each work's creation background, its era, its calligraphic significance, and the stories of its passage through time.
- **Chronological browsing:** works grouped by dynasty or date, browsed in temporal order.
- **Calligrapher profiles:** biographical sketches and artistic achievements of the major calligraphers (still being completed).
- **Linked exploration:** works interlinked through place, date, and calligrapher tags, enabling multidimensional discovery.
- **Personal notes:** the author's calligraphy-study notes, accounts of stele-visiting expeditions, and reading reflections (updated continuously).

> Note: the holding-institution information provided here is an index for reference only and does not imply that the steles are necessarily on public display. Users should confirm visiting details through official channels; this site does not serve as a real-time travel guide.

## Architecture and Tech Stack

This project uses a separated front-end/back-end architecture: the front end is React + TypeScript with Tailwind CSS and Vite for the interface; the back end is Python + FastAPI serving the API, operating the PostgreSQL database through Pydantic/SQLAlchemy. The front end and back end follow the OpenAPI specification, and the front end stays consistent with the back end through auto-generated types. PostgreSQL is currently the single authoritative source of the stele data.

- **Front end (frontend/):** renders the interface and handles interaction. It never touches the database directly and obtains data only through the API. Server-state management uses TanStack Query; list filters and other conditions are synced through URL parameters.
- **Back end (backend/):** implements business logic and data endpoints, validating and handling client requests. All core data computation and validation happens on the back end.
- **Database:** PostgreSQL stores the steles and related knowledge; structural changes are managed through Alembic migrations.
- **Type contracts:** all interface contracts and data models are generated through OpenAPI; manually editing auto-generated type definitions is prohibited.

## Development and Deployment

- **Development environment:** Node.js (version per .nvmrc), a Python 3.12+ virtual environment, and PostgreSQL 16+ are recommended. Front-end dependencies are managed with npm; back-end dependencies with poetry or pip.
- **Running the front end:** enter frontend/, run npm install to install dependencies, then npm run dev to start the dev server.
- **Running the back end:** enter backend/, create and activate a Python virtual environment, install dependencies, then run uvicorn main:app --reload (adjusted to the actual back-end entry point) to start the service.
- **Deployment:** production is intended for a cloud server (currently a 4-core CPU, 4 GB RAM, 3 Mbps bandwidth Linux server), with NGINX as the reverse proxy and HTTPS enabled.

## Directory Layout

- **frontend/:** front-end application source.
- **backend/:** back-end service source and database migration files.
- **docs/:** project documentation (including this file and the engineering-principles reference).
- **Other configuration:** .nvmrc, .env.example, and other environment and version configuration files.

## Current Status and Roadmap

The project is under continuous construction. The current priorities: completing the foundational stele database while keeping the content credible and accurate; implementing multidimensional linked browsing; and progressively completing the calligrapher and chronology modules. Future plans: gradually adding personal notes and further features as needs arise. The maintainer will keep the project documentation and code up to date; suggestions and material contributions are welcome through Issues.

## Contributions and Feedback

This project is maintained by an individual and does not offer a public editing platform. If you find an error or would like to help, contact the maintainer through a GitHub Issue. Contact: please open an Issue on the project's home page.
