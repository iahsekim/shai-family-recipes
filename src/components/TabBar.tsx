import { NavLink } from 'react-router-dom';
import { useApp } from '../lib/store';

const I = {
  book: <path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2V5zM4 19a2 2 0 012-2h13" />,
  cal: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  list: <path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />,
  fam: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 20c0-2 .8-3.6 2-4.5 2.5 0 4 2 4 4.5" /></>,
};

function Tab({ to, label, icon, end }: { to: string; label: string; icon: JSX.Element; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => `flex flex-col items-center gap-0.5 text-[11px] font-medium ${isActive ? 'text-clay' : 'text-muted'}`}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
      {label}
    </NavLink>
  );
}

export default function TabBar() {
  const { jobs } = useApp();
  const waiting = jobs.filter((j) => j.status === 'needs_review').length;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-cream/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5 items-center h-16 max-w-xl mx-auto">
        <Tab to="/" label="Recipes" icon={I.book} end />
        <Tab to="/plan" label="Plan" icon={I.cal} />
        <NavLink to="/add" className="relative mx-auto -mt-6 grid h-14 w-14 place-items-center rounded-full bg-clay text-white shadow-lg shadow-clay/30" aria-label="Add recipe">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          {waiting > 0 && <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-olive text-[11px] grid place-items-center">{waiting}</span>}
        </NavLink>
        <Tab to="/lists" label="List" icon={I.list} />
        <Tab to="/family" label="Family" icon={I.fam} />
      </div>
    </nav>
  );
}
