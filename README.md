# Shai Family Recipes

Private family recipe database, meal planner and shopping list. Mobile-first web app (installable to the Home Screen).

- **Frontend:** Vite + React + TypeScript + Tailwind, hosted on Netlify (`shaifamrecipes.netlify.app`)
- **Database + login:** Neon (Postgres, Data API, Managed Better Auth), project `shai-family-recipes-east` (US East 2)
- **Photos:** Neon Object Storage, public bucket `recipe-photos` (screenshots for imports live under `imports/`)
- **AI + macros:** Netlify functions (`netlify/functions/`) calling Claude and USDA FoodData Central. Imports run as a background function (up to 15 minutes).

The app talks to Neon through `@neon/neon-js/supabase`, a Supabase-compatible client, so data code reads like Supabase (`supabase.from(...)`).

## Settings (Netlify → Site configuration → Environment variables)

| Variable | Where it is used |
|---|---|
| `VITE_NEON_AUTH_URL`, `VITE_NEON_DATA_API_URL`, `VITE_PHOTO_BASE_URL` | browser (public) |
| `NEON_DATA_API_URL`, `NEON_S3_ENDPOINT` | functions |
| `NEON_S3_KEY_ID`, `NEON_S3_SECRET` | functions (secret) |
| `USDA_FDC_API_KEY` | functions (secret) |
| `ANTHROPIC_API_KEY` | optional; Netlify's AI Gateway supplies one |

Netlify builds from GitHub on every push to `main`.

### Local development
```bash
cp .env.example .env    # fill in the values
npm install
npm run dev             # or `netlify dev` to run the functions too
npm test
```

---

## How it works

**Importing.** Add → Link / Text / Screenshots. Every import becomes a job in the **Inbox**. A link is fetched on the server; most recipe sites include structured recipe data, which is read directly (plus the site's photo). Screenshots are resized on the phone, uploaded, and read by Claude together, in order. In batch mode, tap an image to start a new recipe there, or use **Auto-group**. Keep the Inbox open while a big batch runs; it starts three at a time.

**Review before saving.** Every import lands as a draft. The review screen shows Claude's warnings, each ingredient's USDA match and weight, and suggested tags with diet notes. Yellow rows are low-confidence matches: tap **Fix** to pick a different USDA food, enter grams, or exclude the line.

**Macros.** Claude only reads the ingredients and chooses a USDA match. The app does the arithmetic: grams (from USDA portion weights, e.g. "1 cup chopped zucchini = 124 g") × nutrients per 100 g, divided by servings. Matches and weights are saved in the grocery catalog, so the next recipe with the same ingredient is instant and consistent.

**Cook log.** "We cooked it" records the date, servings, notes, tweaks, a photo, and each person's reaction: 👍, 😐, 👎, or Away. The latest non-Away reaction per person drives the family dots, the Family tab, and the filters ("Everyone ate it", "Kid-approved", "Isla liked").

**Plan → shopping list.** Plan meals by day (breakfast, lunch, dinner, snack, dessert, side) with servings. **Shopping list** scales every recipe, merges duplicates across recipes, converts units (4 tbsp + ¼ cup → ½ cup), and groups items by store and aisle. Pantry staples are hidden behind a toggle. Tap any item to move it to Costco, King Soopers or Sprouts; it remembers for next time. Check-offs sync between both phones every few seconds.

**Search.** Text search covers titles, ingredients, notes and tags. There are quick chips, a full filter sheet, ✨ Ask ("gluten-free weeknight dinner the kids ate"), and 🎲 Pick for me.

## Project layout
```
supabase/migrations/0001_init.sql   schema, security rules, storage buckets, seed data
netlify/functions/                   api (quick actions), api-background (imports, macros), upload (photos)
netlify/lib/                         Claude + USDA clients, extraction, macro pipeline, units, vocabularies, data/storage access
src/pages/                           screens
src/lib/                             data store, filters, stats, shopping list logic
tests/                               unit tests (+ an in-memory mock used for UI screenshots)
```

## Costs (rough)
- Supabase and Netlify free tiers cover a family app.
- Claude: one screenshot or link import is a few cents; macros, tags and search are fractions of a cent.
- USDA API: free.
