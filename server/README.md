# Wisely server

Independent Node.js/Express + PostgreSQL backend for Wisely, replacing direct
frontend-to-Supabase calls for the domains it covers. Real, version-controlled business
logic and its own JWT auth, instead of Supabase dashboard-only RPCs and RLS-as-the-only
-boundary.

**The database is still physically hosted on Supabase** - deliberately. Its tables live
in their own Postgres schema (`wisely_app`), separate from the original `public` schema
the not-yet-migrated parts of the app still query directly, so the two coexist in the
same Supabase project without colliding. This avoids standing up (and paying for, or
hitting the free-tier 30-day expiry of) a second Postgres instance, while a daily cron
job (see `render.yaml`) keeps the whole Supabase project active so it never pauses -
this backend doesn't depend on Supabase's Auth/RLS/dashboard-only-RPC layer at all
anymore, just its Postgres hosting.

**Phase 1 scope** (this is a multi-phase migration): auth, and the Products/Categories/
Suppliers domain, fully ported end to end. Every other domain (Team/CRM/Orders/Sales/
Reports/Notifications/Branding/Expenses/Chatbot/Excel imports) still runs on Supabase's
`public` schema via the frontend's direct Supabase calls, for now.

## Local setup

1. `npm install`
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL`/`SUPABASE_DATABASE_URL` (see
   the comments in `.env.example` - both point at the same Supabase project, different
   schema) and `JWT_SECRET` (any long random string).
3. `npm run prisma:deploy` - creates the `wisely_app` schema and applies the schema to it.
4. `npm run dev` - starts the API on `http://localhost:8080` (or `PORT` if set).

Check it's up: `curl http://localhost:8080/health` should return `{"ok":true}`.

## Migrating existing data from Supabase

1. Fill in both `DATABASE_URL` and `SUPABASE_DATABASE_URL` in `.env` (see above).
2. `npm run prisma:deploy` first, so the destination schema/tables exist.
3. `npm run migrate-from-supabase`

Copies every table's data from the `public` schema into `wisely_app`, preserving UUIDs
so foreign keys stay valid. **Passwords cannot be migrated** - every migrated account
gets `mustResetPassword: true` and needs `POST /api/auth/password-reset/request` once
before they can log in. Safe to re-run if it fails partway through (every insert upserts
on the preserved primary key).

## Deploying to Vercel

Deployed as its own Vercel Project, separate from the frontend's - a Vercel Project is
one build config/root directory/domain, so a monorepo with two deployable apps needs two
Projects pointed at the same GitHub repo, each with a different **Root Directory**.
Express runs here as a single Vercel Function (`src/index.js`'s `export default app` -
see `src/index.js`), not rewritten route-by-route.

1. Push to GitHub (already done).
2. In the Vercel dashboard: **Add New -> Project**, import this repo. When asked for the
   **Root Directory**, set it to `server`. Vercel auto-detects the Express app.
3. Add environment variables (Project Settings -> Environment Variables):
   `DATABASE_URL` (with `?schema=wisely_app`, same as local setup), `JWT_SECRET`,
   `JWT_EXPIRES_IN`, `CRON_SECRET` (any long random string), and `CORS_ORIGINS` (your
   deployed frontend's origin).
4. Deploy. The build step runs `npm run build` (`prisma generate` only - migrations are
   NOT run automatically on every deploy; see step 5).
5. Before the first deploy serves real traffic, apply the schema once from your own
   machine (with `.env` pointed at the same Supabase project): `npm run prisma:deploy`.
   Then run the data migration once: `npm run migrate-from-supabase`.
6. `vercel.json` already defines the daily Supabase keep-alive cron
   (`GET /api/cron/keep-alive`, once a day - the minimum interval Vercel's free Hobby
   plan allows) - no extra setup needed beyond the env vars above.
7. Update the frontend's `VITE_API_BASE_URL` to the deployed Vercel URL and redeploy it.

Vercel Functions on the free Hobby plan have execution/usage caps (1M invocations/month,
a 300s max duration) and every invocation can open a fresh Postgres connection - handled
here via `@prisma/adapter-pg` + `@vercel/functions`' `attachDatabasePool` (see
`src/lib/prisma.js`), Prisma's documented pattern for serverless connection pooling.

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
