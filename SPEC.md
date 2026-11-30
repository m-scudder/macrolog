# Macrolog — v1 spec

Food logging and macro tracking for one user (me), built so it can open to other users later.
Separate from Athevia, Hushly, PESCO and Accivelle.

## Principles
- No meal suggestions, coaching or other extras.
- Historical Google Sheet ("Daily Macros") is **test data only**: used to compare the app's LLM macros against past ChatGPT values. Never used for new calculations.
- Every table carries `user_id`; v1 has a single account with sign-ups disabled.

## Platform
- Mobile-first **PWA** (installable to home screen, standalone display, app-shell caching via Serwist).
- iOS: safe-area padding, Apple touch icon, one-time "Add to Home Screen" hint.
- No offline logging in v1 (LLM needs a connection; offline card-tap queue deferred).

## Login
- Supabase Auth, **email + password** (not magic link — iOS opens links in Safari, outside the installed app). A one-time email link signs in from the browser when there's no password yet; then set one in Settings. Email codes need custom SMTP to edit the template, so they're optional.
- Sign-ups disabled; long-lived session.
- Row-level security: each user reads/writes only their own rows.

## Nutrients tracked
Calories, protein, carbs, fat, **fibre**. (No water, sugar or micronutrients in v1.)

## Features
1. **Onboarding** — sex, age, height, current weight, target weight, goal (lose/maintain/gain), pace, activity level.
   Targets: Mifflin-St Jeor BMR × activity, adjusted for goal/pace. Protein 2 g/kg target weight, fat 25% of kcal, carbs the remainder, fibre ~14 g per 1,000 kcal. All editable.
2. **Text logging** — (+) button → free text → LLM returns **dishes → ingredients** with grams and per-100 g nutrients → app computes totals in code → breakdown shown with editable quantities → **Save**.
   LLM receives the user's existing ingredient vocabulary and must reuse those names. Structured JSON output (enforced by the API), validated again with Zod. (Current Claude models don't accept a temperature setting; consistency for repeat detection comes from the shared ingredient vocabulary and the gram rounding.)
3. **Repeat cards (dishes and whole meals)**
   - Fingerprint = hash of sorted (canonical ingredient name, grams rounded to nearest 5 g).
   - Computed per dish and per whole meal. After **3** identical logs it is **suggested** as a card (kind = `dish` or `meal`); nothing becomes a card until you tap **Add**. **Dismiss** means it is never suggested again (restorable in Settings).
   - **Save as card** on any logged entry (the whole meal or one dish) makes a card straight away, with no LLM call.
   - LLM suggests the card name; user can rename.
   - Tap → logs instantly from saved values, no LLM call → "Logged · Undo" toast (~6 s). Tapping several dish cards builds up a meal.
   - **Edit** → change quantities, remove ingredients, or add one (one small LLM call for the new ingredient only) → **Log for today** (default) or **Save as new version & log**. Old versions kept.
4. **Home** — dashboard (kcal, P, C, F, fibre vs targets) → cards ordered by closeness to their typical time of day → today's log (tap to edit/delete).
5. **History** — simple list of past days with totals. No weight logging in v1.
6. **Settings** — profile, targets, manage cards (rename/hide/delete), CSV export.
7. **Accuracy check (dev only)** — script runs each Food Log row's "Ingredients / recipe" text through the same pipeline and reports error per nutrient vs the sheet's values, tagged by prompt version and model.

## Data model
| Table | Key fields |
|---|---|
| users | id, email, timezone, created_at |
| profiles | user_id, sex, birth_date, height_cm, weight_kg, target_weight_kg, goal, pace, activity_level |
| targets | id, user_id, kcal, protein_g, carbs_g, fat_g, fibre_g, source (calculated/manual), effective_from |
| ingredients | id, user_id, canonical_name, kcal/P/C/F/fibre per 100 g, source (llm/manual) |
| log_entries | id, user_id, eaten_at, local_date, raw_text, source (llm/card/card_edited), saved_meal_version_id?, meal_fingerprint, totals, llm_call_id?, deleted_at |
| log_dishes | id, log_entry_id, name, dish_fingerprint, totals |
| log_items | id, log_dish_id, ingredient_id, display_name, quantity, unit, grams, kcal/P/C/F/fibre (snapshot) |
| saved_meals | id, user_id, kind (dish/meal), name, current_version_id, typical_minute_of_day, hidden, created_at |
| saved_meal_versions | id, saved_meal_id, version_no, fingerprint, totals, created_at |
| saved_meal_version_dishes / _items | version → dishes → items (grams, nutrients) |
| llm_calls | id, user_id, model, prompt_version, input, output_json, tokens, latency_ms, cost |

## Stack
- Next.js (App Router) + TypeScript + Tailwind, PWA via Serwist
- Supabase Postgres + Auth, Drizzle ORM, Zod
- Vercel hosting, GitHub repo
- LLM: **Claude Opus 5.5** (`claude-opus-5-5`, $4 / $20 per million input/output tokens) through the Anthropic TypeScript SDK, structured outputs, effort `medium`, server-side refusal fallback. `LLM_PROVIDER=mock` keeps canned responses for development.

## Test data notes (Google Sheet "Daily Macros", Food Log tab)
- ~130 rows, 19 Oct – 3 Nov and 23–26 Nov 2026.
- Use column "Ingredients / recipe" as input; compare Calories, Protein, Carbs, Fat, Fiber.
- No original typed text and no per-ingredient breakdown — results will be slightly optimistic.
- Exclude Hydration rows, blank rows and rows with time "Not specified".
- Frequent repeats are single dishes (milk tea, Milk Bikis, whey shake), which is why cards work at dish level too.

## Implementation notes (changes from the plan above)
- Service worker is a small hand-written `public/sw.js` instead of Serwist: only app-shell caching is needed.
- Saved card versions store their dishes and ingredients as one immutable JSON snapshot (`saved_meal_versions.dishes`) instead of two extra tables. Log entries stay relational.
- Grams rounding for fingerprints: nearest 5 g, but amounts under 20 g round to the nearest 1 g so spices and sugar don't collapse to 0.
- Local development uses PGlite (embedded Postgres); production uses Supabase Postgres through `DATABASE_URL`.
- Onboarding is one scrolling page rather than three steps.
- Undoing an entry doesn't remove a card that entry created.

## Built so far (30 Nov 2026)
Onboarding with live target calculation, Home (dashboard, cards, today's log), text logging with an editable breakdown, repeat detection for dishes and meals, one-tap card logging with Undo, deleting entries, PWA manifest, icons and service worker.

Card Edit sheet: change grams, remove ingredients, add one (single small LLM call), then **Log for today** (entry marked `card_edited`, card unchanged) or **Save as new version & log** (version N+1 becomes current; old versions and past entries untouched). An edit with no real change after rounding logs as a plain tap. Undo after a new version removes the entry but keeps the version.

History: past days (up to 90) with totals against the targets in force that day; tap a day for its dashboard and entries (entries can be deleted there too), and its + button logs food for that day.

Logging for an earlier day: the log sheet has a Day field, set to today by default (or to the History day it was opened from), going back up to 90 days and never ahead. A backdated entry gets the same clock time on the chosen day and counts toward repeat suggestions, but its guessed time doesn't shape a suggested card's usual time. Card taps still log for today.

Settings: current targets and profile summary, "Edit profile and targets" (pre-filled form; new targets apply from today, past days keep theirs), card management (rename, hide, show), CSV export of every logged ingredient, and the timezone in use.

Cards are hidden rather than deleted: a hidden card leaves Home and repeat detection never re-creates it. A true delete would bring the card straight back on the next identical log, because the earlier logs still count.

Suggested cards (30 Nov 2026, replacing automatic creation so the list holds only what you choose): each card has a status, `suggested`, `active` or `hidden`, which replaces the old hidden flag (migrations 0001 and 0002 carry existing data over). Home shows a Suggested row (three newest, "Show N more") with Add and Dismiss (Dismiss has Undo). The save message names what was suggested. Saving an entry that matches a suggestion or hidden card makes that card active instead of creating a duplicate.

Accuracy check (`npm run accuracy`): reads the Food Log tab as CSV, sends "Ingredients / recipe" plus "Portion" through the app's LLM pipeline (growing the ingredient vocabulary row by row, like the app), and reports average error, bias, and within-10% / within-20% shares for each nutrient, per meal and per day, plus the biggest calorie differences by sheet row. Answers are cached per provider, model, prompt version and text. Reports and data stay in the git-ignored `eval/` folder.

Claude provider: `LLM_PROVIDER=anthropic` plus `ANTHROPIC_API_KEY` in `.env.local`. Model and effort can be changed with `LLM_MODEL` / `LLM_EFFORT`. Each call's tokens and estimated cost are stored in `llm_calls`.

History cards (`npm run history-cards`): six repeat meals picked from the old sheet (usual milk tea, tea + 6 Milk Bikis, tea + 6 Parle-G, 2 parathas, SuperYou bar, plain curd 200 g) become cards with their usual times. The sheet chooses only which meals; macros come from the app's own Claude analysis, so the "test data only" rule still holds for every number. Preview first, then `--apply`; existing cards are skipped.

Login: Supabase email + password, or an emailed link (`/login`; set password and sign out in Settings), optional `ALLOWED_EMAILS` allowlist. Deploy: Vercel in `bom1`, Supabase in ap-south-1; see README.

## Open items
- Claude API key (user adds it to `.env.local`).
- Supabase project, Vercel account, GitHub repo (user to set up / approve).
