import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import type { CookLog, GroceryItem, ImportJob, Person, Recipe } from './types';
import { buildStats, type RecipeStats } from './stats';

interface AppData {
  loading: boolean;
  recipes: Recipe[];          // active + draft, not archived
  people: Person[];
  logs: CookLog[];
  grocery: Map<string, GroceryItem>;
  stats: Map<string, RecipeStats>;
  jobs: ImportJob[];
  reload: () => Promise<void>;
  reloadRecipe: (id: string) => Promise<void>;
  reloadJobs: () => Promise<void>;
}

const Ctx = createContext<AppData | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [logs, setLogs] = useState<CookLog[]>([]);
  const [groceryRows, setGroceryRows] = useState<GroceryItem[]>([]);
  const [jobs, setJobs] = useState<ImportJob[]>([]);

  const reloadJobs = useCallback(async () => {
    const { data } = await supabase.from('import_jobs').select('*').neq('status', 'done').order('created_at', { ascending: false }).limit(200);
    setJobs((data ?? []) as ImportJob[]);
  }, []);

  const reload = useCallback(async () => {
    const [r, p, l, g] = await Promise.all([
      supabase.from('recipes').select('*, recipe_ingredients(*)').neq('status', 'archived').order('updated_at', { ascending: false }),
      supabase.from('people').select('*').order('sort_order'),
      supabase.from('cook_logs').select('*, reactions(*)').order('cooked_on', { ascending: false }),
      supabase.from('grocery_items').select('id, name, section, default_store, is_pantry_staple, fdc_id, fdc_description'),
    ]);
    const rs = ((r.data ?? []) as Recipe[]).map((x) => ({ ...x, recipe_ingredients: [...(x.recipe_ingredients ?? [])].sort((a, b) => a.position - b.position) }));
    setRecipes(rs);
    setPeople((p.data ?? []) as Person[]);
    setLogs((l.data ?? []) as CookLog[]);
    setGroceryRows((g.data ?? []) as GroceryItem[]);
    await reloadJobs();
    setLoading(false);
  }, [reloadJobs]);

  const reloadRecipe = useCallback(async (id: string) => {
    const [{ data }, l, g] = await Promise.all([
      supabase.from('recipes').select('*, recipe_ingredients(*)').eq('id', id).maybeSingle(),
      supabase.from('cook_logs').select('*, reactions(*)').eq('recipe_id', id),
      supabase.from('grocery_items').select('id, name, section, default_store, is_pantry_staple, fdc_id, fdc_description'),
    ]);
    setGroceryRows((g.data ?? []) as GroceryItem[]);
    setLogs((prev) => [...prev.filter((x) => x.recipe_id !== id), ...((l.data ?? []) as CookLog[])]);
    setRecipes((prev) => {
      if (!data || data.status === 'archived') return prev.filter((x) => x.id !== id);
      const rec = { ...(data as Recipe), recipe_ingredients: [...((data as Recipe).recipe_ingredients ?? [])].sort((a, b) => a.position - b.position) };
      const i = prev.findIndex((x) => x.id === id);
      if (i === -1) return [rec, ...prev];
      const next = [...prev]; next[i] = rec; return next;
    });
  }, []);

  useEffect(() => { reload(); }, [reload]);

  // live import progress
  useEffect(() => {
    const ch = supabase.channel('jobs').on('postgres_changes', { event: '*', schema: 'public', table: 'import_jobs' }, () => { reloadJobs(); }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [reloadJobs]);

  const stats = useMemo(() => buildStats(recipes, logs), [recipes, logs]);
  const grocery = useMemo(() => new Map(groceryRows.map((g) => [g.id, g])), [groceryRows]);

  return (
    <Ctx.Provider value={{ loading, recipes, people, logs, grocery, stats, jobs, reload, reloadRecipe, reloadJobs }}>
      {children}
    </Ctx.Provider>
  );
}

export function useApp(): AppData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}
