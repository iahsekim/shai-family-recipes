// Quick actions answered right away. Slow ones (imports, macro recalculation) are handed to api-background.
import type { Config } from '@netlify/functions';
import { json, makeDb, requireUser } from '../lib/db.mts';
import { askSearch, groupScreenshots, linkFood, suggestTags } from '../lib/actions.mts';
import { searchFoods } from '../lib/usda.mts';

export default async (req: Request) => {
  const token = await requireUser(req);
  if (!token) return json({ error: 'Not signed in' }, 401);
  try {
    const body = await req.json();
    const db = makeDb(token);
    switch (body.action) {
      case 'process-import':
      case 'recalc-macros': {
        if (body.action === 'recalc-macros') await db.from('recipes').update({ macro_status: 'processing' }).eq('id', body.recipe_id);
        const r = await fetch(new URL('/.netlify/functions/api-background', req.url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        });
        if (r.status !== 202 && !r.ok) return json({ error: 'Could not start the job' }, 502);
        return json({ ok: true }, 202);
      }
      case 'suggest-tags':
        return json(await suggestTags(db, body.recipe_id));
      case 'ask':
        return json(await askSearch(String(body.query ?? ''), body.people ?? []));
      case 'group-screenshots':
        return json({ groups: await groupScreenshots(body.images ?? []) });
      case 'usda-search':
        return json({ results: await searchFoods(String(body.query ?? ''), 12) });
      case 'usda-link':
        return json(await linkFood(db, body.grocery_item_id, Number(body.fdc_id)));
      default:
        return json({ error: 'Unknown action' }, 400);
    }
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
};

export const config: Config = { path: '/api', method: ['POST'] };
