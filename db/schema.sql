-- Shai Family Recipes database (Neon, project shai-family-recipes-east).
-- Tables, types and triggers. Access: the Data API's 'authenticated' role (the family code login) can read and write everything; nobody else can.

-- Shai Family Recipes — initial schema
-- Run in the Supabase SQL editor (or `supabase db push`).


-- ---------- enums ----------
create type source_type   as enum ('url','text','image','manual');
create type recipe_status as enum ('draft','active','archived');
create type macro_status  as enum ('pending','processing','complete','needs_review','failed');
create type rating        as enum ('liked','meh','disliked','absent');
create type meal_type     as enum ('breakfast','lunch','dinner','snack','dessert','side');
create type store_type    as enum ('king_soopers','costco','sprouts','any');
create type grocery_section as enum ('produce','meat_seafood','dairy_eggs','bakery','pantry','canned_jarred','spices','frozen','snacks','beverages','other');
create type job_status    as enum ('queued','processing','needs_review','done','failed');

-- ---------- people ----------
create table people (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort_order int not null default 0,
  is_adult boolean not null default false,
  is_guest boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- grocery catalog (learns over time) ----------
create table grocery_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,                 -- shopping name, lowercase: "zucchini"
  aliases text[] not null default '{}',
  fdc_id int,
  fdc_description text,
  nutrients_per_100g jsonb,                  -- {calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g, sodium_mg}
  unit_grams jsonb not null default '{}',    -- {"cup": 124, "each": 196, "tbsp": 15, "clove": 3}
  section grocery_section not null default 'other',
  default_store store_type not null default 'any',
  is_pantry_staple boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- recipes ----------
create table recipes (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled recipe',
  description text,
  source_type source_type not null default 'manual',
  source_url text,
  source_name text,
  source_text text,
  servings numeric not null default 4,
  prep_min int,
  cook_min int,
  total_min int,
  steps jsonb not null default '[]',         -- [{text, section?}]
  notes text,
  tags text[] not null default '{}',         -- fixed vocabulary, see src vocab
  tag_notes jsonb not null default '{}',     -- {"low FODMAP": "Contains garlic + onion — swap garlic oil, scallion greens"}
  want_to_try boolean not null default false,
  hero_photo_path text,
  macros_per_serving jsonb,
  macros_total jsonb,
  macro_status macro_status not null default 'pending',
  macro_notes text,
  status recipe_status not null default 'draft',
  parent_recipe_id uuid references recipes(id) on delete set null,
  warnings text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_status_idx on recipes(status);
create index recipes_parent_idx on recipes(parent_recipe_id);

create table recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references recipes(id) on delete cascade,
  position int not null default 0,
  group_label text,
  raw_text text not null,
  quantity numeric,
  quantity_max numeric,
  unit text,
  item text,
  prep_note text,
  is_optional boolean not null default false,
  grocery_item_id uuid references grocery_items(id) on delete set null,
  grams numeric,
  grams_manual boolean not null default false,
  excluded_from_macros boolean not null default false,
  match_confidence numeric,
  match_note text
);
create index recipe_ingredients_recipe_idx on recipe_ingredients(recipe_id);
create index recipe_ingredients_grocery_idx on recipe_ingredients(grocery_item_id);

-- ---------- cook log ----------
create table cook_logs (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references recipes(id) on delete cascade,
  cooked_on date not null default current_date,
  servings_made numeric,
  note text,
  tweaks text,
  photo_path text,
  created_at timestamptz not null default now()
);
create index cook_logs_recipe_idx on cook_logs(recipe_id);

create table reactions (
  cook_log_id uuid not null references cook_logs(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  rating rating not null,
  primary key (cook_log_id, person_id)
);
create index reactions_person_idx on reactions(person_id);

-- ---------- meal plan ----------
create table meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  plan_date date not null,
  meal meal_type not null,
  recipe_id uuid not null references recipes(id) on delete cascade,
  servings numeric not null default 4,
  note text,
  created_at timestamptz not null default now()
);
create index meal_plan_date_idx on meal_plan_entries(plan_date);
create index meal_plan_recipe_idx on meal_plan_entries(recipe_id);

-- ---------- shopping lists ----------
create table shopping_lists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  date_from date,
  date_to date,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references shopping_lists(id) on delete cascade,
  grocery_item_id uuid references grocery_items(id) on delete set null,
  name text not null,
  display_qty text,
  section grocery_section not null default 'other',
  store store_type not null default 'any',
  is_pantry_staple boolean not null default false,
  checked boolean not null default false,
  checked_at timestamptz,
  is_manual boolean not null default false,
  source_recipes jsonb not null default '[]', -- [{recipe_id, title, text}]
  sort_order int not null default 0
);
create index shopping_list_items_list_idx on shopping_list_items(list_id);
create index shopping_list_items_grocery_idx on shopping_list_items(grocery_item_id);

-- ---------- import jobs ----------
create table import_jobs (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid,
  status job_status not null default 'queued',
  input_type source_type not null,
  input_paths text[] not null default '{}',
  input_text text,
  input_url text,
  recipe_id uuid references recipes(id) on delete set null,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index import_jobs_recipe_idx on import_jobs(recipe_id);

-- ---------- updated_at triggers ----------
create or replace function touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger recipes_touch before update on recipes for each row execute function touch_updated_at();
create trigger grocery_touch before update on grocery_items for each row execute function touch_updated_at();
create trigger jobs_touch    before update on import_jobs for each row execute function touch_updated_at();


-- ---------- access (Neon Data API) ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
do $$ declare t text; begin
  foreach t in array array['people','grocery_items','recipes','recipe_ingredients','cook_logs','reactions','meal_plan_entries','shopping_lists','shopping_list_items','import_jobs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "authenticated all" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
