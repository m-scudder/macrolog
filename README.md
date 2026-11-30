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

### Using Claude

1. Create an API key at https://console.anthropic.com/settings/keys.
2. Copy `.env.example` to `.env.local` and set `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY=…`.
3. Restart `npm run dev`.

The default model is Claude Opus 5.5 at effort `medium`. A typical log costs a few US cents, and the estimate for each call is saved in the `llm_calls` table. `LLM_MODEL` and `LLM_EFFORT` (`low` / `medium` / `high`) change the model and effort; use the accuracy check to compare settings before switching.
- **Login:** a single local dev user. With the Supabase settings below it becomes email + one-time-code login; production refuses to run without them.

To try it on your phone on the same Wi-Fi, open the "Network" URL printed by `npm run dev`. Installing to the home screen needs HTTPS, which comes with the Vercel deploy.

## Deploying (Supabase + Vercel)

**Supabase** (project "Macrolog", region ap-south-1 / Mumbai):

- Schema: the migrations in `drizzle/` plus `supabase/rls.sql` are applied as Supabase migrations of the same names. For a new migration, run `npm run db:generate`, then apply the new SQL file to the project the same way.
- Auth: sign-ups are off, so you create each user under **Authentication → Users → Add user**. Sign-in is email + password, which works inside the installed iPhone app. "Email me a sign-in link" is the way in without a password (then set one in Settings); it needs **Authentication → URL Configuration** to have the Site URL set to the app's address and `https://<app>/auth/callback` under Redirect URLs.
- Email codes instead of links need `{{ .Token }}` in the **Magic Link** template, and Supabase only allows editing templates once custom SMTP is set up. The login page accepts a code if the email has one.

**Vercel** builds from GitHub. `vercel.json` pins functions to `bom1` (Mumbai), next to the database. Environment variables:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL (Settings → API) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` key (public by design; RLS protects the data) |
| `DATABASE_URL` | Transaction pooler URI from **Connect** (port 6543), with the database password |
| `ALLOWED_EMAILS` | Comma-separated emails allowed to sign in |
| `LLM_PROVIDER`, `ANTHROPIC_API_KEY` | Optional; without them logging uses the rough stand-in |

`NEXT_PUBLIC_*` values are built into the app, so redeploy after changing them.

## Scripts

| Command | What it does |
|---|---|
| `npm test` | Unit tests plus an end-to-end logging test on an in-memory database |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:generate` | New migration in `drizzle/` after editing `src/db/schema.ts` |
| `npm run icons` | Regenerate PNG icons from `public/icon.svg` |
| `npm run accuracy` | Compare the LLM's macros with your historical Food Log (see below) |
| `npm run history-cards` | Preview cards for your repeat meals from the old sheet; `-- --apply` creates them (see below) |
| `npm run seed:demo` | Fill a separate demo database (`.data/pglite-demo`) with a week of fake logs |
| `npm run start:demo` | Run the built app on port 3001 against that demo database (run `npm run build` first) |

The demo database never touches your real data in `.data/pglite`.

## Accuracy check

Runs every meal in your old ChatGPT Food Log through the same LLM pipeline the app uses and compares the macros. The sheet is only test data: the script never writes to the app's database.

1. In Google Sheets, open the **Food Log** tab, then **File → Download → Comma-separated values**.
2. Save it as `eval/food-log.csv`.
3. Run:

```bash
npm run accuracy
```

Options: `npm run accuracy -- other.csv --limit 20 --no-cache`.

- **What's skipped:** water-only rows, rows without ingredients, and rows missing calories or macros.
- **What's sent:** the "Ingredients / recipe" column plus the portion.
- **Results:** a report (`eval/reports/<date>-<provider>-<prompt version>.md`) with average error, bias and the share of meals within 10% and 20% of the sheet, per meal and per day. It also lists the biggest calorie differences, with their sheet rows. Next to it is a row-by-row `.csv`.
- **Cost:** LLM answers are cached in `eval/cache` by provider, model, prompt version and text, so a re-run only pays for what changed. Bump `PROMPT_VERSION` when you change the prompt.
- **Privacy:** everything in `eval/` stays out of git.

With the mock provider the numbers are meaningless; they only show the pipeline works. Run it again once a real provider is set up.

## Cards from your old sheet

`eval/history-cards.json` (git-ignored) lists the meals you repeated in the old sheet and when you usually ate them. The sheet decides only *which* meals; their macros come from Claude, as if you had typed them in the app.

1. With Claude set up in `.env.local`, preview them (about $0.25; answers are cached):

```bash
npm run history-cards
```

2. If the numbers look right, stop `npm run dev`, then create them:

```bash
npm run history-cards -- --apply
```

Running it again skips cards that already exist. Edit the JSON to add or remove meals.

## Layout

```
src/app/            pages (Home, onboarding) and server actions
src/components/     Dashboard, CardsRow, TodayLog, LogSheet, Toast
src/lib/            pure logic: nutrition maths, fingerprints, targets, repeat rules
src/lib/llm/        prompt, output schema, provider interface, mock provider
src/lib/eval/       Food Log CSV reader and accuracy metrics
scripts/accuracy.ts accuracy-check runner
src/server/         auth (Supabase or dev user), queries, meal saving + repeat detection
src/lib/supabase/   Supabase client and login settings
src/proxy.ts        refreshes the login session, sends signed-out visitors to /login
src/db/             Drizzle schema and client (PGlite locally, Postgres via DATABASE_URL)
drizzle/            SQL migrations
supabase/rls.sql    row-level security policies for Supabase
public/sw.js        service worker (app-shell caching only)
```
