# Wisely server

Independent Node.js/Express + PostgreSQL backend for Wisely, replacing direct
frontend-to-Supabase calls. See `../.claude` plan history for the full context on why this
exists; short version: real, version-controlled business logic and auth instead of
Supabase dashboard-only RPCs and RLS-as-the-only-boundary, plus moving off Supabase's
free-tier Postgres (which was auto-pausing the site).

**Phase 1 scope** (this is a multi-phase migration - see the project plan): auth, and the
Products/Categories/Suppliers domain, fully ported end to end. Every other domain
(Team/CRM/Orders/Sales/Reports/Notifications/Branding/Expenses/Chatbot/Excel imports)
still runs on Supabase for now and is ported the same way in later work.

## Local setup

1. `npm install`
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL` (a local or Railway Postgres)
   and `JWT_SECRET` (any long random string).
3. `npm run prisma:deploy` - applies the schema in `prisma/migrations/`.
4. `npm run dev` - starts the API on `http://localhost:8080` (or `PORT` if set), restarting
   on file changes.

Check it's up: `curl http://localhost:8080/health` should return `{"ok":true}`.

## Migrating existing data from Supabase

1. In the Supabase dashboard: **Settings -> Database -> Connection string (URI)**. Copy it
   into `SUPABASE_DATABASE_URL` in `.env`.
2. Make sure `DATABASE_URL` (this backend's own database) already has the schema applied
   (`npm run prisma:deploy`).
3. `npm run migrate-from-supabase`

This copies every table's data, preserving UUIDs so foreign keys stay valid. **Passwords
cannot be migrated** - every migrated account gets `mustResetPassword: true` and needs to
go through `POST /api/auth/password-reset/request` once before they can log in. Safe to
re-run if it fails partway through (every insert upserts on the preserved primary key).

## Deploying to Railway

1. Push this repo to GitHub (already done) and create a new Railway project from it,
   pointing the service's root directory at `server/`.
2. Add a Postgres database in the same Railway project - Railway wires `DATABASE_URL`
   into the app service automatically.
3. Set the remaining environment variables on the service: `JWT_SECRET`, `JWT_EXPIRES_IN`,
   `CORS_ORIGINS` (your deployed frontend's origin, e.g. `https://www.wisely.id`).
4. Deploy. `railway.json` already tells Railway to run `npm run build` (generates the
   Prisma client and applies migrations) before `npm start`.
5. Once it's live, run the data migration once against the Railway database: set
   `DATABASE_URL` in your local `.env` to the Railway Postgres's connection string
   (from the Railway dashboard) and `SUPABASE_DATABASE_URL` to Supabase's, then
   `npm run migrate-from-supabase` from your own machine.
6. Update the frontend's `VITE_API_BASE_URL` to the Railway-deployed URL and redeploy it.

## API

- `POST /api/auth/signup` `{ email, password, name, countryCode?, phoneNumber?, imageUrl? }`
- `POST /api/auth/login` `{ email, password }`
- `GET /api/auth/me` (Bearer token) - current user + resolved business context
- `POST /api/auth/password-reset/request` `{ email }`
- `POST /api/auth/password-reset/confirm` `{ token, newPassword }`
- `GET/POST /api/categories`
- `GET/POST/PUT/DELETE /api/suppliers[/:id]`
- `GET /api/products`, `GET /api/products/search?q=`, `GET/POST/PUT/DELETE /api/products[/:id]`

Every route except `/api/auth/signup|login|password-reset/*` and `/health` requires
`Authorization: Bearer <token>` from a successful login.
