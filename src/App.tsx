import { useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
type Session = { access_token?: string } | null;
import { configured, supabase } from './lib/supabase';
import { AppProvider, useApp } from './lib/store';
import TabBar from './components/TabBar';
import { Spinner } from './components/ui';
import Login, { SetNewPassword } from './pages/Login';
import Recipes from './pages/Recipes';
import RecipeDetail from './pages/RecipeDetail';
import RecipeEditor from './pages/RecipeEditor';
import CookMode from './pages/CookMode';
import Add from './pages/Add';
import Inbox from './pages/Inbox';
import Plan from './pages/Plan';
import Lists from './pages/Lists';
import ListDetail from './pages/ListDetail';
import Family from './pages/Family';
import Settings from './pages/Settings';

function Shell() {
  const { loading } = useApp();
  const loc = useLocation();
  const hideTabs = /\/cook$/.test(loc.pathname);
  if (loading) return <div className="h-full grid place-items-center text-clay"><Spinner className="h-8 w-8" /></div>;
  return (
    <>
      <Routes>
        <Route path="/" element={<Recipes />} />
        <Route path="/r/:id" element={<RecipeDetail />} />
        <Route path="/r/:id/edit" element={<RecipeEditor />} />
        <Route path="/r/:id/cook" element={<CookMode />} />
        <Route path="/new" element={<RecipeEditor />} />
        <Route path="/add" element={<Add />} />
        <Route path="/inbox" element={<Inbox />} />
        <Route path="/plan" element={<Plan />} />
        <Route path="/lists" element={<Lists />} />
        <Route path="/lists/:id" element={<ListDetail />} />
        <Route path="/family" element={<Family />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Recipes />} />
      </Routes>
      {!hideTabs && <TabBar />}
    </>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  // true after opening a "reset password" email link, until a new password is saved
  const [recovering, setRecovering] = useState(() => window.location.hash.includes('type=recovery'));
  useEffect(() => {
    supabase.auth.getSession().then(({ data }: { data: { session: Session } }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event: string, s: Session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setSession(s);
    });
    return () => data?.subscription?.unsubscribe?.();
  }, []);

  if (!configured) {
    return (
      <div className="p-8 max-w-md mx-auto">
        <h1 className="font-serif text-2xl font-semibold mb-2">Almost there</h1>
        <p className="text-muted">Add <code>VITE_NEON_AUTH_URL</code>, <code>VITE_NEON_DATA_API_URL</code> and <code>VITE_PHOTO_BASE_URL</code> to your environment (see README).</p>
      </div>
    );
  }
  if (session === undefined) return <div className="h-full grid place-items-center text-clay"><Spinner className="h-8 w-8" /></div>;
  if (!session) return <Login />;
  if (recovering) return <SetNewPassword onDone={() => { setRecovering(false); window.history.replaceState(null, '', '/'); }} />;
  return <AppProvider><Shell /></AppProvider>;
}
