import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Empty, Header } from '../components/ui';
import { supabase } from '../lib/supabase';
import { createList } from '../lib/listOps';
import type { ShoppingList } from '../lib/types';

export default function Lists() {
  const nav = useNavigate();
  const [lists, setLists] = useState<(ShoppingList & { shopping_list_items: { checked: boolean }[] })[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  useEffect(() => {
    supabase.from('shopping_lists').select('*, shopping_list_items(checked)').eq('archived', showArchived).order('created_at', { ascending: false })
      .then(({ data }: { data: unknown[] | null }) => setLists((data ?? []) as typeof lists));
  }, [showArchived]);

  async function newList() {
    const id = await createList(`List ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`);
    nav(`/lists/${id}`);
  }

  return (
    <div className="pb-tab">
      <Header title="Shopping lists" right={<button className="text-sm text-clay font-medium" onClick={newList}>+ New</button>} />
      <div className="px-4 py-4 space-y-2">
        {lists.length ? lists.map((l) => {
          const total = l.shopping_list_items.length, done = l.shopping_list_items.filter((i) => i.checked).length;
          return (
            <Link key={l.id} to={`/lists/${l.id}`} className="card flex items-center justify-between px-4 py-3">
              <div><div className="font-medium">{l.name}</div><div className="text-xs text-muted">{done}/{total} checked</div></div>
              <span className="text-muted">›</span>
            </Link>
          );
        }) : <Empty title={showArchived ? 'No archived lists' : 'No lists yet'}>Make one from the Plan tab, or add a recipe to a list from its page.</Empty>}
        <button className="btn-ghost w-full text-sm text-muted" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Show current lists' : 'Show archived lists'}</button>
      </div>
    </div>
  );
}
