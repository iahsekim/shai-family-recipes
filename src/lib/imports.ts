import { api, supabase } from './supabase';
import type { ImportJob } from './types';

const MAX_PARALLEL = 3;
const kicked = new Set<string>();

/** Start queued import jobs, a few at a time. Safe to call repeatedly. */
export async function driveQueue(jobs: ImportJob[]) {
  const processing = jobs.filter((j) => j.status === 'processing').length;
  const queued = jobs.filter((j) => j.status === 'queued' && !kicked.has(j.id)).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const slots = Math.max(0, MAX_PARALLEL - processing);
  for (const j of queued.slice(0, slots)) {
    kicked.add(j.id);
    api('process-import', { job_id: j.id }).catch(() => kicked.delete(j.id));
  }
}

export async function retryJob(id: string) {
  kicked.delete(id);
  await supabase.from('import_jobs').update({ status: 'queued', error: null }).eq('id', id);
}

export async function createJobs(rows: Partial<ImportJob>[]) {
  const { error } = await supabase.from('import_jobs').insert(rows);
  if (error) throw new Error(error.message);
}
