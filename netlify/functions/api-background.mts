// Long-running work (recipe imports take 20-60 seconds). Netlify runs this in the background, up to 15 minutes.
import { makeDb, requireUser } from '../lib/db.mts';
import { runImport } from '../lib/actions.mts';
import { computeMacros } from '../lib/macros.mts';

export default async (req: Request) => {
  const token = await requireUser(req);
  if (!token) return;
  const body = await req.json();
  const db = makeDb(token);
  if (body.action === 'process-import') await runImport(db, body.job_id);
  else if (body.action === 'recalc-macros') await computeMacros(db, body.recipe_id);
};
