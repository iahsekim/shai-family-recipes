# Shai Family Recipes

Private family recipe database, meal planner and shopping list. Mobile-first web app (installable to the Home Screen).

- **Frontend:** Vite + React + TypeScript + Tailwind, hosted on Netlify (`shaifamrecipes.netlify.app`)
- **Database, login, photos, live sync:** Supabase
- **AI + macros:** one Supabase Edge Function (`api`) calling Claude and USDA FoodData Central

> Why Edge Functions instead of Netlify Functions: Netlify's free plan stops functions after 10 seconds and only Pro has background functions. Recipe imports take 20–60 seconds. Supabase Edge Functions allow 150 seconds on the free tier.

---

## Setup (about 20 minutes)

### 1. Supabase
1. Create a project at supabase.com.
2. **SQL Editor → New query** → paste all of `supabase/migrations/0001_init.sql` → Run.
3. **Authentication → Users → Add user**: your shared email and password (tick "Auto confirm").
4. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up".
5. **Project Settings → API**: copy the Project URL and the `anon` key.

### 2. API keys
- **Anthropic:** console.anthropic.com → API Keys.
- **USDA FoodData Central:** free key at https://fdc.nal.usda.gov/api-key-signup (arrives by email).

### 3. Deploy the Edge Function
```bash
npm i -g supabase            # or: brew install supabase/tap/supabase
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set ANTHROPIC_API_KEY=sk-ant-... USDA_FDC_API_KEY=...
supabase functions deploy api
```
`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically.

Optional model overrides: `supabase secrets set CLAUDE_MODEL_SMART=... CLAUDE_MODEL_FAST=...`
(defaults: `claude-sonnet-5-5` for reading recipes, `claude-haiku-5-5` for ingredient matching, tags and search).

### 4. Netlify
1. Push this folder to a GitHub repo.
2. Netlify → **Add new site → Import from Git** → pick the repo. The build settings come from `netlify.toml`.
3. **Site configuration → Environment variables:**
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon key
4. **Site configuration → Site details → Change site name** → `shaifamrecipes`.
5. Deploy. Open `https://shaifamrecipes.netlify.app` on each phone → Share → **Add to Home Screen**.

### Local development
```bash
cp .env.example .env    # fill in the two VITE_ values
npm install
npm run dev
npm test                # unit tests for quantity parsing, unit math, shopping list merging
```

---

## How it works

**Importing.** Add → Link / Text / Screenshots. Every import becomes a job in the **Inbox**. A link is fetched on the server; most recipe sites include structured recipe data, which is read directly (plus the site's photo). Screenshots are resized on the phone, uploaded, and read by Claude together, in order. In batch mode, tap an image to start a new recipe there, or use **Auto-group**. Keep the Inbox open while a big batch runs; it starts three at a time.

**Review before saving.** Every import lands as a draft. The review screen shows Claude's warnings, each ingredient's USDA match and weight, and suggested tags with diet notes. Yellow rows are low-confidence matches: tap **Fix** to pick a different USDA food, enter grams, or exclude the line.

**Macros.** Claude only reads the ingredients and chooses a USDA match. The app does the arithmetic: grams (from USDA portion weights, e.g. "1 cup chopped zucchini = 124 g") × nutrients per 100 g, divided by servings. Matches and weights are saved in the grocery catalog, so the next recipe with the same ingredient is instant and consistent.

**Cook log.** "We cooked it" records the date, servings, notes, tweaks, a photo, and each person's reaction: 👍, 😐, 👎, or Away. The latest non-Away reaction per person drives the family dots, the Family tab, and the filters ("Everyone ate it", "Kid-approved", "Isla liked").

**Plan → shopping list.** Plan meals by day (breakfast, lunch, dinner, snack, dessert, side) with servings. **Shopping list** scales every recipe, merges duplicates across recipes, converts units (4 tbsp + ¼ cup → ½ cup), and groups items by store and aisle. Pantry staples are hidden behind a toggle. Tap any item to move it to Costco, King Soopers or Sprouts; it remembers for next time. Check-offs sync live between both phones.

**Search.** Text search covers titles, ingredients, notes and tags. There are quick chips, a full filter sheet, ✨ Ask ("gluten-free weeknight dinner the kids ate"), and 🎲 Pick for me.

## Project layout
```
supabase/migrations/0001_init.sql   schema, security rules, storage buckets, seed data
supabase/functions/api/index.ts      import / macros / tags / ask / screenshot grouping / USDA search
supabase/functions/_shared/          Claude + USDA clients, extraction, macro pipeline, units, vocabularies
src/pages/                           screens
src/lib/                             data store, filters, stats, shopping list logic
tests/                               unit tests (+ an in-memory mock used for UI screenshots)
```

## Costs (rough)
- Supabase and Netlify free tiers cover a family app.
- Claude: one screenshot or link import is a few cents; macros, tags and search are fractions of a cent.
- USDA API: free.
