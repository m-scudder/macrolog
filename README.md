# Macrolog

Food logging and macro tracking PWA. See [SPEC.md](SPEC.md) for what v1 does and why.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

No accounts or keys needed for local development:

- **Database:** PGlite (embedded Postgres) in `.data/pglite`, created and migrated on first request. Delete that folder to start fresh.
- **LLM:** `LLM_PROVIDER` defaults to `mock`, a canned stand-in that recognises common foods (milk tea, Milk Bikis, poha, paratha, curd, whey shake…). Its numbers are rough; don't track real intake with it.
- **Login:** a single local dev user. Supabase email-code login replaces it before deploying; production refuses to run without it.

To try it on your phone on the same Wi-Fi, open the "Network" URL printed by `npm run dev`. Installing to the home screen needs HTTPS, which comes with the Vercel deploy.

## Scripts

| Command | What it does |
|---|---|
| `npm test` | Unit tests plus an end-to-end logging test on an in-memory database |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:generate` | New migration in `drizzle/` after editing `src/db/schema.ts` |
| `npm run icons` | Regenerate PNG icons from `public/icon.svg` |
| `npm run seed:demo` | Fill a separate demo database (`.data/pglite-demo`) with a week of fake logs |
| `npm run start:demo` | Run the built app on port 3001 against that demo database (run `npm run build` first) |

The demo database never touches your real data in `.data/pglite`.

## Layout

```
src/app/            pages (Home, onboarding) and server actions
src/components/     Dashboard, CardsRow, TodayLog, LogSheet, Toast
src/lib/            pure logic: nutrition maths, fingerprints, targets, repeat rules
src/lib/llm/        prompt, output schema, provider interface, mock provider
src/server/         auth stub, queries, meal saving + repeat detection
src/db/             Drizzle schema and client (PGlite locally, Postgres via DATABASE_URL)
drizzle/            SQL migrations
supabase/rls.sql    row-level security policies for Supabase
public/sw.js        service worker (app-shell caching only)
```
