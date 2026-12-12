import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Empty, Header, Photo } from '../components/ui';
import { useApp } from '../lib/store';
import { everyoneLiked, familyMembers, kidApproved } from '../lib/stats';
import { shortDate } from '../lib/dates';
import type { Recipe } from '../lib/types';

export default function Family() {
  const { recipes, people, stats } = useApp();
  const fam = familyMembers(people);
  const [who, setWho] = useState<string>('everyone');
  const active = recipes.filter((r) => r.status === 'active');

  const sections = useMemo(() => {
    if (who === 'everyone') {
      return [
        { title: 'Everyone ate it', items: active.filter((r) => everyoneLiked(stats.get(r.id), people)) },
        { title: 'Kid-approved', items: active.filter((r) => kidApproved(stats.get(r.id), people) && !everyoneLiked(stats.get(r.id), people)) },
      ];
    }
    const byRating = (rt: string) => active.filter((r) => stats.get(r.id)?.latest[who] === rt);
    return [
      { title: 'Liked', items: byRating('liked') },
      { title: 'Meh', items: byRating('meh') },
      { title: "Didn't eat", items: byRating('disliked') },
    ];
  }, [who, active, stats, people]);

  const cooked = active.filter((r) => stats.get(r.id)?.cookCount).length;

  return (
    <div className="pb-tab">
      <Header title="Family" />
      <div className="px-4 py-3 space-y-4">
        <div className="-mx-4 px-4 flex gap-2 overflow-x-auto">
          <button className={`chip ${who === 'everyone' ? 'chip-on' : ''}`} onClick={() => setWho('everyone')}>Everyone</button>
          {fam.map((p) => <button key={p.id} className={`chip ${who === p.id ? 'chip-on' : ''}`} onClick={() => setWho(p.id)}>{p.name}</button>)}
        </div>
        {!cooked ? <Empty title="No cooks logged yet">After dinner, open the recipe and tap <b>We cooked it</b> to record who liked it.</Empty> :
          sections.map((s) => (
            <section key={s.title}>
              <h2 className="label">{s.title} · {s.items.length}</h2>
              {s.items.length ? <ul className="card divide-y divide-line">{s.items.map((r) => <Row key={r.id} r={r} last={stats.get(r.id)?.lastCooked ?? null} count={stats.get(r.id)?.cookCount ?? 0} />)}</ul>
                : <p className="text-sm text-muted">None yet.</p>}
            </section>
          ))}
      </div>
    </div>
  );
}

function Row({ r, last, count }: { r: Recipe; last: string | null; count: number }) {
  return (
    <li>
      <Link to={`/r/${r.id}`} className="flex items-center gap-3 p-2 pr-4">
        <Photo path={r.hero_photo_path} className="h-12 w-12 rounded-lg shrink-0" />
        <div className="flex-1 min-w-0"><div className="font-medium truncate">{r.title}</div><div className="text-xs text-muted">{count}× · last {last ? shortDate(last) : '—'}</div></div>
      </Link>
    </li>
  );
}
