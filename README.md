# Nurture

**Live application:** [nurture-design-proj.vercel.app](https://nurture-design-proj.vercel.app/)

A family care coordination app for appointments, medications, tasks, expenses, documents, and document-based chat. Built with React, TypeScript, Express, and PostgreSQL.

## Requirements

- **Node.js 24** and npm (`nvm use` if you have nvm installed).
- **PostgreSQL 16+**, running locally, with the `citext` and `vector` (pgvector) extensions available. The database user must be able to create these extensions.
- An **OpenAI API key** for PDF indexing and chatbot answers. Other core features work without it.

## Install and run

Run these commands from the extracted project folder. They use a macOS/Linux shell; on Windows, copy the environment files manually if needed.

### 1. Install dependencies and create the database

```bash
npm run setup
createdb -h localhost -p 5432 -U YOUR_POSTGRES_USER nurture_local
cp nurture-api/.env.example nurture-api/.env
cp client/.env.example client/.env.local
```

Replace `YOUR_POSTGRES_USER` with your PostgreSQL username. Skip database creation if `nurture_local` already exists.

### 2. Configure the environment

Set these values in `nurture-api/.env`, replacing the database credentials:

```env
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/nurture_local
DATABASE_SSL=false
PORT=3000
CORS_ORIGINS=http://localhost:5173
APP_URL=http://localhost:5173
ENABLE_APPOINTMENTS_API=true
ENABLE_MEDICATIONS_API=true
ENABLE_TASKS_API=true
ENABLE_FINANCES_API=true
ENABLE_ASSISTANCE_API=true
OPENAI_API_KEY=
```

If your local database needs no password, use `postgresql://USER@localhost:5432/nurture_local`. Add your OpenAI key to enable PDF indexing and chat; keep it out of frontend files.

Set `client/.env.local` to:

```env
VITE_USE_MOCKS=false
VITE_API_URL=
```

The blank API URL uses Vite's proxy to the local backend on port 3000. Local email messages appear in the backend terminal; browser push notifications require additional [configuration](docs/medications.md).

### 3. Apply migrations and launch

```bash
npm run migrate:up --prefix nurture-api
npm run dev
```

Open **http://localhost:5173** (or the URL Vite prints). Register a new account, create a care circle, and add a recipient. Local data is separate from the deployed application.

Both services run in this terminal; press **Ctrl+C** to stop them. Check the database connection at **http://localhost:3000/health**. To test chat, upload a selectable-text PDF for a recipient and wait for processing to succeed. Images can be stored but are not indexed for chat.

## Optional UI demo

To explore without PostgreSQL or OpenAI, set `VITE_USE_MOCKS=true` in `client/.env.local` and run only:

```bash
npm run dev --prefix client
```

Log in with `demo@nurture.app` / `caregiver123`. This mode uses browser mock data, not the real backend or AI. Restart Vite after changing environment settings.

## Commands and troubleshooting

| Command | Purpose |
| --- | --- |
| `npm run build` | Typecheck and build the frontend |
| `npm test` | Run frontend tests |
| `npm run lint` | Lint the frontend |
| `npm run dev --prefix nurture-api` | Run only the backend |

- **ES module error on startup:** check `node -v`; use Node 24.
- **Database connection failure:** start PostgreSQL and check `DATABASE_URL` and its port.
- **Extension `vector` unavailable:** install pgvector for the PostgreSQL instance you are using, then rerun migrations.
- **API 404:** check the feature flags above and restart the backend.
- **API 500:** inspect the backend terminal. Ensure migrations have run against the configured database.
- **PDF processing/chat fails:** check the backend OpenAI key and provider access; retry processing after correcting it.

## Project layout

- `client/`: frontend, UI mocks, and frontend tests.
- `nurture-api/`: active backend, database migrations, and backend tests. See its [README](nurture-api/README.md) for test database setup.
- `docs/`: [API contract](docs/api-contract.md) and feature documentation.
- `server/`: original starter server; not used by the current application.

For submission, include source, migrations, documentation, `.env.example` files, and package lockfiles. Exclude `.env`, `.env.local`, `node_modules`, `.git`, build output, logs, and local database files. A ZIP does not automatically respect `.gitignore`.
