# nurture-api

The Nurture backend: an Express 5 + PostgreSQL API that handles accounts, sessions, care circles, and circle-level permissions. The client builds against [`docs/api-contract.md`](../docs/api-contract.md); this API implements auth, circles, members, recipients, and document management and vector ingestion.

## Requirements

- Node.js 24 LTS and npm
- PostgreSQL 16 or later, with `citext` and `vector` (pgvector) installed and permission to create these extensions

## Getting started

Follow the [root README](../README.md) for complete installation, database creation, and feature flags. Commands below run from `nurture-api/`.

From this folder:

```bash
npm install
```

Create `.env`:

```bash
DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/nurture
PORT=3000
# Enables document embeddings; backend-only secret:
OPENAI_API_KEY=
```

Create the tables, then start the server with auto-reload:

```bash
npm run migrate:up
npm run dev
```

Check that the API can reach the database:

```bash
curl http://localhost:3000/health
```

The client's Vite dev server proxies `/api` to port 3000. To use this API instead of the client's in-browser mock, set `VITE_USE_MOCKS=false` in `client/.env.local`.

Never commit `.env`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the server with nodemon |
| `npm run migrate:up` | Applies pending migrations |
| `npm run migrate:down` | Rolls back the latest migration |
| `npm test` | Runs the Vitest suite |

Schema changes live in `src/db/migrations`. Editing an already applied migration does not update the database. See [document setup and RAG handoff](../docs/documents.md) for the vector extension, OpenAI key, and processing details.

## Testing

The tests run against a separate database, which they rebuild from the migrations before every run and empty before every test. Create it once:

```bash
createdb nurture_test
```

Then add its URL to `.env`:

```text
TEST_DATABASE_URL=postgres://user:password@localhost:5432/nurture_test
```

The suite refuses to start if `TEST_DATABASE_URL` is missing, matches `DATABASE_URL`, or names a database without "test" in it, so it can't wipe your development data.

| File | Covers |
| --- | --- |
| `tests/auth.test.mjs` | Registration, login, rate limits, sessions, logout, and expiry |
| `tests/rbac.test.mjs` | Circle roles: outsiders get 404, members get 403 on owner actions, and staff admins get no circle access |
| `tests/profile-sharing.test.mjs` | Editing your own profile, who can see it, and recipient profiles |

## Project structure

```text
src/
  server.js          Starts the HTTP server and closes the database pool on shutdown
  app.js             Middleware, routers, 404 handler, error handler
  config/            Environment variables and the pg connection pool
  routes/            URL → middleware → controller
  middleware/        authenticate, requirePermission, requireAdmin, errorHandler
  controllers/       Validate input, call models, shape responses
  models/            Parameterized SQL queries; return database rows
  validators/        zod schemas for request bodies
  utils/             Tokens, permissions, response serializers, httpError
  db/migrations/     SQL migrations (node-pg-migrate)
```

Requests flow route → middleware → controller → model → Postgres. Errors passed to `next(err)` end up in `errorHandler`.

## Data model

| Table | Purpose |
| --- | --- |
| `users` | Accounts. `email` is unique and case-insensitive. Passwords are argon2 hashes. `is_admin` marks platform staff |
| `circles` | A group that shares care, such as "Alvarez family". Optional `budget` in whole cents |
| `circle_members` | Joins users to circles with a role: `owner` or `member` |
| `recipients` | People being cared for. Each belongs to exactly one circle |
| `care_relationships` | Optional per-user label for a recipient ("my grandparent"). Display only; never grants access |
| `refresh_tokens` | Login sessions: one row per device, storing only a SHA-256 hash of the token |
| `audit_log` | Reserved for access and change records; not written to yet |
| `care_documents`, `document_chunks`, `document_grants` | Original file bytes, PDF vectors, and sharing grants |
| `tasks`, `task_series`, `task_occurrence_exceptions` | Tasks and recurring schedules |

## Authentication

- **Register or log in** to receive a token, then send it on every request as `Authorization: Bearer <token>`.
- **Tokens** are 256 random bits. The database stores only their SHA-256 hash, so a database leak exposes no usable tokens.
- **Sessions** last 4 hours. Each login is a separate session, so one person can be logged in on several devices.
- **Logout** revokes only the current session and always returns 204, even for an already-invalid token.
- **`authenticate`** hashes the token, loads the user from an active session, and sets `req.user`. Missing, expired, or revoked tokens get `401 unauthorized`.
- **Rate limiting:** register, login, and reset submission share 10 requests per minute per IP. Login additionally limits failed attempts to 5 per account per 15 minutes. Forgot-password requests allow 3 per account per 10 minutes.
- **Password recovery:** configure `APP_URL` for reset links. Local email is printed to the terminal; production uses `MAIL_DRIVER=acs`, `ACS_CONNECTION_STRING`, and `MAIL_FROM`.

## Access control

### Circle roles

Access to a circle comes only from membership. The user who creates a circle is its owner.

| Permission | owner | member |
| --- | :---: | :---: |
| `circle:view` | ✓ | ✓ |
| `circle:edit` (rename, budget) | ✓ | |
| `circle:delete` | ✓ | |
| `members:view` | ✓ | ✓ |
| `members:manage` (add, remove) | ✓ | |
| `content:edit` (recipients and care data) | ✓ | ✓ |

The table lives in `src/utils/permissions.js`. `requirePermission(permission)` runs on every route with a `:circleId`:

1. Loads the caller's membership in that circle.
2. Not a member, or no such circle: **404 `not_found`**, so non-members can't tell the circle exists.
3. Role lacks the permission: **403 `forbidden`**.
4. Otherwise it sets `req.circleId` and `req.membership` and continues.

The owner can't be removed. Removing a member also deletes their relationship labels in that circle.

### Staff admins

`users.is_admin` marks Nurture staff. It's granted only directly in the database and is never returned by the API:

```sql
UPDATE users SET is_admin = true WHERE email = 'staff@example.com';
```

Admins can use `/api/admin/...` to manage accounts. **They have no access inside circles** unless they're ordinary members, and admin routes never return circle or care data. `requireAdmin` returns 404 to everyone else, so the admin routes look like they don't exist.

## Endpoints

All paths start with `/api`. Request and response bodies are JSON. Full request and response shapes are in the [API contract](../docs/api-contract.md).

| Method and path | Access | Purpose |
| --- | --- | --- |
| `POST /auth/register` | Public, rate limited | Create an account; returns `{ token, user, circles }` |
| `POST /auth/login` | Public, rate limited | Start a session; returns `{ token, user, circles }` |
| `GET /auth/me` | Signed in | Current user and their circles |
| `POST /auth/logout` | Anyone | End the current session |
| `POST /circles` | Signed in | Create a circle with its first recipient; caller becomes owner |
| `GET /circles/:circleId` | `circle:view` | Circle with recipients and members |
| `PATCH /circles/:circleId` | `circle:edit` | Rename, or set the budget |
| `GET /circles/:circleId/members` | `members:view` | List members |
| `POST /circles/:circleId/members` | `members:manage` | Add an existing user by email |
| `DELETE /circles/:circleId/members/:userId` | `members:manage` | Remove a member |
| `POST /circles/:circleId/recipients` | `content:edit` | Add a recipient |
| `PUT /circles/:circleId/recipients/:recipientId/relationship` | `circle:view` | Set or clear your own label for a recipient |
| `GET /admin/users` | Staff admin | List accounts (no circle data) |
| `POST /admin/users/:userId/sessions/revoke` | Staff admin | End all of a user's sessions |
| `GET /health` | Public | Database connectivity check |

See the [API contract](../docs/api-contract.md) for member endpoints and period/category budgets. The optional legacy `circles.budget` field is separate from those budget records.

### Errors

Every error uses the contract's shape, and the client shows `message` to the user directly:

```json
{ "error": { "code": "not_found", "message": "Circle not found." } }
```

Codes are lowercase: `validation_error`, `unauthorized`, `forbidden`, `not_found`, `invalid_credentials`, `email_taken`, `already_member`, `internal_error`. Responses for unexpected errors (500) never include internal details.

## Adding routes for care data

Appointments, medications, tasks, expenses, and documents belong to a circle or a recipient. To keep them private:

1. **Mount under the circle router** so `authenticate` and `requirePermission` apply:
   ```js
   router.get('/:circleId/recipients/:recipientId/appointments',
     requirePermission('circle:view'), appointments.list);
   ```
   Use `circle:view` for reads and `content:edit` for writes. Add a new permission to `permissions.js` if a role needs to be excluded.
2. **Scope every query to the checked circle.** Take IDs only from `req.circleId` and route parameters, never from the request body. Check that a `:recipientId` belongs to the circle with `Recipient.findInCircle(req.circleId, recipientId)` and return 404 if it doesn't.
3. **Never send raw rows.** Build responses from an allowlist of fields (see `src/utils/serializers.js`). This keeps columns like `is_admin`, `password_hash`, and internal IDs out of responses, including columns added later.
4. **Validate every body with zod** in `src/validators/`, and return `400 validation_error` with a message the user can act on.
5. **Use `$1`-style parameters** for every value in SQL. Never build SQL from request input.
6. **Don't log personal data** such as names, dates of birth, notes, or file contents.
7. **Wrap multi-step writes in a transaction** so a failure can't leave half-saved data.

## Security practices

- Passwords are hashed with argon2. Session tokens are stored only as SHA-256 hashes.
- `helmet` sets security headers on every response.
- All SQL uses parameterized queries.
- Non-members get 404, not 403, for anything inside a circle.
- Staff admins can't read circle data.
- Unexpected errors return a generic message; details go only to server logs.

These are designed with HIPAA's Security Rule safeguards in mind. Nurture hasn't been assessed for HIPAA compliance.

## Staged task API

The task API is staged behind `ENABLE_TASKS_API=true` (off by default). Apply
`1795824000000_create-tasks.sql` with the normal migrations before activation.
Set `VITE_USE_MOCKS=false` on the frontend as well; the backend flag alone does not switch its storage. Task endpoints use the shared authentication, database connection, and
error handler, with transactional membership/version checks. See [Tasks](../docs/tasks.md#staged-postgresql-backend).

`npm run test:tasks` runs task unit tests and, when `TASK_TEST_DATABASE_URL` points
to a separate local database named with `test`, PostgreSQL integration tests.
Install repository/client dependencies too for the frontend/server scheduler parity test.
Integration tests create/drop an isolated schema and reject the application's
`DATABASE_URL`. The task tables require PostgreSQL 15 or later, consistent with the
existing medication migration's column-specific `ON DELETE SET NULL` constraints.

## Known gaps

- `audit_log` exists but nothing writes to it yet.
- Production needs HTTPS, a database connection over TLS, a CORS policy, `trust proxy`, and a restricted database role for the app.
