import { Link } from 'react-router-dom';
import type { Macros, Person, Rating, Recipe } from '../lib/types';
import type { RecipeStats } from '../lib/stats';
import { familyMembers, RATING_EMOJI } from '../lib/stats';
import { Photo } from './ui';

const DOT: Record<Rating | 'none', string> = { liked: 'bg-liked', meh: 'bg-meh', disliked: 'bg-disliked', absent: 'bg-absent', none: 'bg-absent/60' };

export function FamilyDots({ stats, people, size = 'sm' }: { stats?: RecipeStats; people: Person[]; size?: 'sm' | 'lg' }) {
  const fam = familyMembers(people);
  if (!stats?.cookCount) return null;
  if (size === 'lg') {
    return (
      <div className="flex flex-wrap gap-2">
        {fam.map((p) => {
          const r = stats.latest[p.id];
          return <span key={p.id} className="chip">{r ? RATING_EMOJI[r] : '·'} {p.name}</span>;
        })}
      </div>
    );
  }
  return (
    <div className="flex gap-1" title="Latest family reactions">
      {fam.map((p) => <span key={p.id} title={`${p.name}: ${stats.latest[p.id] ?? 'no rating'}`} className={`h-2.5 w-2.5 rounded-full ${DOT[stats.latest[p.id] ?? 'none']}`} />)}
    </div>
  );
}

export function RecipeCard({ r, stats, people }: { r: Recipe; stats?: RecipeStats; people: Person[] }) {
  return (
    <Link to={`/r/${r.id}`} className="card overflow-hidden flex flex-col active:scale-[.99] transition">
      <Photo path={r.hero_photo_path} className="aspect-[4/3] w-full" alt={r.title} />
      <div className="p-3 flex flex-col gap-1.5 flex-1">
        <h3 className="font-serif font-semibold leading-snug line-clamp-2">{r.title}</h3>
        <div className="mt-auto space-y-1.5 text-xs text-muted">
          <div className="truncate">
            {[r.total_min ? `${r.total_min} min` : null, r.macros_per_serving ? `${Math.round(r.macros_per_serving.protein_g)}g protein` : null].filter(Boolean).join(' · ') || ' '}
          </div>
          <FamilyDots stats={stats} people={people} />
        </div>
        {r.status === 'draft' && <span className="text-[11px] font-semibold uppercase tracking-wide text-clay">Draft · needs review</span>}
      </div>
    </Link>
  );
}

export function MacroGrid({ m, label }: { m: Macros | null; label?: string }) {
  if (!m) return <p className="text-sm text-muted">No macros yet.</p>;
  const cells: [string, string][] = [
    ['Calories', `${Math.round(m.calories)}`], ['Protein', `${round1(m.protein_g)}g`], ['Carbs', `${round1(m.carbs_g)}g`],
    ['Fat', `${round1(m.fat_g)}g`], ['Fiber', `${round1(m.fiber_g)}g`], ['Sugar', `${round1(m.sugar_g)}g`],
  ];
  return (
    <div>
      {label && <div className="text-xs text-muted mb-2">{label}</div>}
      <div className="grid grid-cols-3 gap-2">
        {cells.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-cream border border-line px-3 py-2">
            <div className="text-[11px] uppercase tracking-wide text-muted">{k}</div>
            <div className="font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <div className="text-xs text-muted mt-2">Sodium {Math.round(m.sodium_mg)} mg</div>
    </div>
  );
}

export function scaleMacros(m: Macros | null, f: number): Macros | null {
  if (!m) return null;
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, (v as number) * f])) as unknown as Macros;
}

function round1(n: number) { return Math.round(n * 10) / 10; }
