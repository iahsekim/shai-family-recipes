import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/store';
import { driveQueue, retryJob } from '../lib/imports';
import { supabase } from '../lib/supabase';
import { Empty, Header, Photo, Spinner } from '../components/ui';
import type { ImportJob } from '../lib/types';

const STUCK_MS = 5 * 60 * 1000;

export default function Inbox() {
  const { jobs, recipes, reloadJobs, reloadRecipe } = useApp();

  // keep the queue moving while this screen is open
  useEffect(() => {
    driveQueue(jobs);
    const t = setInterval(() => { reloadJobs(); }, 5000);
    return () => clearInterval(t);
  }, [jobs, reloadJobs]);

  // load drafts as they finish; Keep imports carry the dish photo in input_paths (recipe-photos bucket)
  useEffect(() => {
    for (const j of jobs) {
      if (j.status !== 'needs_review' || !j.recipe_id) continue;
      const r = recipes.find((x) => x.id === j.recipe_id);
      if (!r) { reloadRecipe(j.recipe_id); continue; }
      if (j.input_type === 'text' && j.input_paths?.[0] && !r.hero_photo_path) {
        supabase.from('recipes').update({ hero_photo_path: j.input_paths[0] }).eq('id', r.id).then(() => reloadRecipe(r.id));
      }
    }
  }, [jobs, recipes, reloadRecipe]);

  const queued = jobs.filter((j) => j.status === 'queued' || j.status === 'processing');
  const review = jobs.filter((j) => j.status === 'needs_review');
  const failed = jobs.filter((j) => j.status === 'failed');
  const orphanDrafts = recipes.filter((r) => r.status === 'draft' && !jobs.some((j) => j.recipe_id === r.id));

  async function dismiss(j: ImportJob) {
    await supabase.from('import_jobs').update({ status: 'done' }).eq('id', j.id);
    reloadJobs();
  }

  return (
    <div className="pb-tab">
      <Header title="Import inbox" back="/add" />
      <div className="px-4 py-4 space-y-6">
        {!queued.length && !review.length && !failed.length && !orphanDrafts.length && (
          <Empty title="All caught up">Imported recipes show up here for a quick review before they're saved.</Empty>
        )}

        {queued.length > 0 && (
          <section>
            <h2 className="label">Working on it · {queued.length}</h2>
            <ul className="space-y-2">
              {queued.map((j) => {
                const stuck = j.status === 'processing' && Date.now() - new Date(j.updated_at).getTime() > STUCK_MS;
                return (
                  <li key={j.id} className="card px-4 py-3 flex items-center gap-3">
                    {stuck ? <span>⚠︎</span> : <Spinner className="text-clay" />}
                    <span className="flex-1 text-sm truncate">{describe(j)}</span>
                    <span className="text-xs text-muted">{stuck ? <button className="text-clay font-medium" onClick={() => retryJob(j.id).then(reloadJobs)}>Retry</button> : j.status === 'queued' ? 'Waiting' : 'Reading…'}</span>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted mt-2">Keep this screen open while a big batch runs. Each recipe takes about 20–60 seconds.</p>
          </section>
        )}

        {(review.length > 0 || orphanDrafts.length > 0) && (
          <section>
            <h2 className="label">Ready to review · {review.length + orphanDrafts.length}</h2>
            <ul className="space-y-2">
              {[...review.map((j) => recipes.find((r) => r.id === j.recipe_id)), ...orphanDrafts].filter(Boolean).map((r) => (
                <li key={r!.id}>
                  <Link to={`/r/${r!.id}/edit`} className="card flex items-center gap-3 p-2 pr-4">
                    <Photo path={r!.hero_photo_path} className="h-14 w-14 rounded-lg shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{r!.title}</div>
                      <div className="text-xs text-muted">{r!.recipe_ingredients?.length ?? 0} ingredients · {r!.macro_status === 'needs_review' ? 'check macros' : r!.macro_status === 'processing' ? 'macros calculating' : 'macros ready'}</div>
                    </div>
                    <span className="text-clay text-sm font-medium">Review</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {failed.length > 0 && (
          <section>
            <h2 className="label">Couldn't import · {failed.length}</h2>
            <ul className="space-y-2">
              {failed.map((j) => (
                <li key={j.id} className="card p-4 space-y-2">
                  <div className="text-sm font-medium truncate">{describe(j)}</div>
                  <p className="text-sm text-disliked">{j.error}</p>
                  <div className="flex gap-2">
                    <button className="btn-secondary btn-sm" onClick={() => retryJob(j.id).then(reloadJobs)}>Retry</button>
                    {j.input_type === 'url' && <Link className="btn-secondary btn-sm" to="/add?tab=text">Paste text instead</Link>}
                    <button className="btn-ghost btn-sm text-muted" onClick={() => dismiss(j)}>Dismiss</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function describe(j: ImportJob) {
  if (j.input_type === 'url') return j.input_url ?? 'Link';
  if (j.input_type === 'image') return `${j.input_paths.length} screenshot${j.input_paths.length > 1 ? 's' : ''}`;
  return (j.input_text ?? '').slice(0, 60) || 'Pasted text';
}
