# Kapra Planner API: run guide

How to run the backend on your own computer: settings, database, demo data, starting it and testing it. You do not need any private keys or the shared online database.

Run every command from the **repository root**, not from `api/`.

## What you need

- Node.js 24 or newer, with npm 11
- PostgreSQL: Docker Desktop (runs PostgreSQL 17 for you) or your own PostgreSQL 17 or 18
- Internet access for the first install and the catalogue seed

## Quick start

```bash
npm ci                             # install the exact versions from package-lock.json
docker compose up -d               # local PostgreSQL (or see "Database" below)
cp api/.env.example api/.env       # then fill in the values from the next section
npm run migration:run -w api       # create the tables
npm run seed:admin -w api          # admin account
npm run seed:tailors -w api        # 18 demo tailor shops
npm run seed:catalogue -w api      # 12 brands and their products
npm run dev:api                    # start the API
```

Then open:

- API health check: http://localhost:3000/api/v1/health should show `"database":"up"`
- Swagger, the list of every route: http://localhost:3000/api/docs
- Postman collection with every route: [docs/postman](../docs/postman/README.md)

For the website, copy `web/.env.example` to `web/.env.local`, run `npm run dev:web` in a second terminal and open http://localhost:5173.

## Environment variables

The API reads `api/.env`. `src/config/env.validation.ts` checks every value at startup, and the API refuses to start if one is missing or invalid. The error names the variable.

Git ignores `api/.env`. Never commit it, and never put a real key in this file or in `.env.example`.

| Variable | Local value |
|---|---|
| `NODE_ENV` | `development` |
| `PORT` | `3000` |
| `DATABASE_URL` | `postgresql://kapra:kapra@localhost:5432/kapra` |
| `DATABASE_SSL` | `false` (the example file says `true`, which is for the hosted database) |
| `WEB_ORIGIN` | `http://localhost:5173`, the only website allowed to call the API from a browser |
| `JWT_ACCESS_SECRET` | Any text of 32 characters or more |
| `JOBS_SECRET` | Any text of 16 characters or more |
| `GROQ_API_KEYS`, `GEMINI_API_KEYS` | Keep `key1,key2` from the example file |
| `HF_TOKEN`, `STRIPE_SECRET_KEY` | `placeholder` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `placeholder` |
| `STRIPE_WEBHOOK_SECRET` | Leave empty |
| `NOMINATIM_USER_AGENT` | Keep the example value |
| `WEB_DIST` | Leave out. Only the production container uses it |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional. Leave empty and receipt emails are printed in the API log. Set both to send real emails through Resend (needs a verified domain) |
| `REDIS_URL` | Optional. `redis://localhost:6379` if Redis runs (`docker compose up -d` starts it). Leave empty to run without Redis |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Your own local admin login. The password needs 8 to 72 characters with a letter and a number |

To generate a random secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

With placeholder keys, sign-up, login, the shop, tailors and the wishlist all work. These parts need real keys:

| Feature | Needs |
|---|---|
| AI stylist's language model, AI product tags | `GROQ_API_KEYS`, `GEMINI_API_KEYS` |
| Photo try-on | `HF_TOKEN`, Cloudinary |
| Image uploads | Cloudinary |
| Payments | Stripe test key |

## Database

**With Docker:** `docker compose up -d` starts PostgreSQL 17 with the user, password and database all named `kapra`. `docker compose down` stops it, and `docker compose down -v` also deletes its data.

**With your own PostgreSQL:** connect as the `postgres` user and run this once:

```sql
CREATE ROLE kapra LOGIN PASSWORD 'kapra';
CREATE DATABASE kapra OWNER kapra;
```

Both use port 5432, so run only one of them at a time.

### Migrations

Migrations are numbered steps that build the tables. They live in `src/database/migrations`, and the `migrations` table records which ones have run, so running the command again is safe.

| Command | What it does |
|---|---|
| `npm run migration:run -w api` | Runs the migrations that have not run yet |
| `npm run migration:revert -w api` | Undoes the latest one |
| `npm run migration:generate -w api -- src/database/migrations/<Name>` | Writes a new one from entity changes |

### Seed data

| Command | What it adds | If you run it again |
|---|---|---|
| `npm run seed:admin -w api` | The admin from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Admins cannot sign up, so this is the only way to get one | Resets the password and signs the admin out everywhere |
| `npm run seed:tailors -w api` | 18 fictional shops with services and reviews | Skips shops that exist |
| `npm run seed:catalogue -w api` | 12 real brands and about 5,000 products from their public shop feeds. Takes a few minutes | Updates the products |
| `npm run job:reviews -w api` | Optional. Scores the reviews with a language model on your computer (downloads about 170 MB once), then ranks the tailors again | Scores only new reviews |

`seed:catalogue` prints `AI tagging batch failed: Groq answered 401` many times when the keys are placeholders. This is expected: the products are still saved with their rule-based tags. Success is the last line, `Synced 12 brands, … products saved.`

## Running

| Command | What it does |
|---|---|
| `npm run dev:api` | Starts the API and restarts it when you save a file |
| `npm run build -w api` | Compiles to `api/dist` |
| `npm run start:prod -w api` | Runs the compiled build |

Every route starts with `/api/v1`. To call a protected route in Swagger, log in with `POST /auth/login`, copy `accessToken` and paste it into **Authorize**.

## Testing

Tests use Vitest with mocked repositories, so they need no database, `.env` or keys. Each test file sits beside the code it tests and ends in `.spec.ts`.

| Command | What it does |
|---|---|
| `npm test -w api` | Runs all API tests once |
| `npm test -w api -- auth` | Runs only the files whose path contains `auth` |
| `npm run test:watch -w api` | Runs tests again when you save |
| `npm run test:cov -w api` | Adds a coverage report |

`test:e2e` is configured, but there are no end-to-end test files yet, so it fails with "No test files found".

Run the same checks as CI before you push:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Common problems

| Problem | Fix |
|---|---|
| `Invalid environment variables` | Fix the variables it lists in `api/.env` |
| `DATABASE_URL is not set` | Create `api/.env`, and run the command from the repository root with `-w api` |
| `The server does not support SSL connections` | Set `DATABASE_SSL=false` |
| `password authentication failed for user "kapra"` | Another PostgreSQL is answering on port 5432. Create the `kapra` user there, or stop it and use Docker |
| `ECONNREFUSED` on port 5432 | PostgreSQL is not running. Start it, or run `docker compose up -d` |
| `EADDRINUSE` on port 3000 | The API is already running in another terminal |
| CORS error in the browser | `WEB_ORIGIN` must match the website's address exactly |
