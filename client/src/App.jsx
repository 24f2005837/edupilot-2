import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { BarChart3, Bot, GraduationCap, LayoutDashboard, Map, Menu, Moon, Settings as SettingsIcon, Sun, UserCog, X } from 'lucide-react';
import { api } from './api';
import { Spinner } from './components/ui';
import Dashboard from './pages/Dashboard';
import Roadmap from './pages/Roadmap';
import Analytics from './pages/Analytics';
import Mentor from './pages/Mentor';
import Setup from './pages/Setup';
import Settings from './pages/Settings';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

const NAV = [
  { to: '/', label: 'AI Dashboard', icon: LayoutDashboard },
  { to: '/roadmap', label: 'Career Roadmap', icon: Map },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/mentor', label: 'AI Chat Mentor', icon: Bot },
  { to: '/setup', label: 'Student Setup', icon: UserCog },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  try { localStorage.setItem('edupilot-theme', theme); } catch { /* storage unavailable */ }
}

export default function App() {
  const [profile, setProfile] = useState(undefined); // undefined = loading, null = none yet
  const [streak, setStreak] = useState(0);
  const [theme, setThemeState] = useState(() => {
    try { return localStorage.getItem('edupilot-theme') || 'light'; } catch { return 'light'; }
  });
  const [apiError, setApiError] = useState('');

  const refreshProfile = useCallback(async () => {
    try {
      const r = await api.get('/profile');
      setProfile(r.exists ? r.profile : null);
      if (r.exists && r.theme) setThemeState(r.theme);
      if (r.exists) api.get('/analytics').then((a) => setStreak(a.streak)).catch(() => {});
      setApiError('');
    } catch {
      setApiError('Cannot reach the Edupilot server. Start it with "npm run dev" in the project folder.');
      setProfile(null);
    }
  }, []);

  useEffect(() => { refreshProfile(); }, [refreshProfile]);
  useEffect(() => { applyTheme(theme); }, [theme]);

  const setTheme = (t) => {
    setThemeState(t);
    if (profile) api.put('/settings', { theme: t }).catch(() => {});
  };

  if (profile === undefined) return <Spinner />;

  return (
    <AppContext.Provider value={{ profile, refreshProfile, theme, setTheme, streak, setStreak }}>
      <BrowserRouter>
        <Shell apiError={apiError}>
          <Routes>
            {profile ? (
              <>
                <Route path="/" element={<Dashboard />} />
                <Route path="/roadmap" element={<Roadmap />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/mentor" element={<Mentor />} />
                <Route path="/setup" element={<Setup />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<Navigate to="/" />} />
              </>
            ) : (
              <>
                <Route path="/setup" element={<Setup />} />
                <Route path="*" element={<Navigate to="/setup" />} />
              </>
            )}
          </Routes>
        </Shell>
      </BrowserRouter>
    </AppContext.Provider>
  );
}

function Shell({ children, apiError }) {
  const { profile, theme, setTheme, streak } = useApp();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => { setOpen(false); }, [location.pathname]);

  const sidebar = (
    <nav className="flex h-full flex-col gap-1 p-4">
      <div className="mb-6 flex items-center gap-2 px-2">
        <span className="gradient-accent grid h-9 w-9 place-items-center rounded-xl text-white">
          <GraduationCap size={20} />
        </span>
        <div>
          <p className="font-bold leading-tight">Edupilot</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Academic & Career Mentor · Beta</p>
        </div>
      </div>
      {NAV.map(({ to, label, icon: Icon }) => {
        const disabled = !profile && to !== '/setup';
        return disabled ? (
          <span key={to} className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400 dark:text-slate-600">
            <Icon size={18} /> {label}
          </span>
        ) : (
          <NavLink key={to} to={to} end={to === '/'}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
              isActive ? 'gradient-accent text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
            <Icon size={18} /> {label}
          </NavLink>
        );
      })}
      <div className="mt-auto space-y-3">
        <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
          <span className="flex items-center gap-2">{theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />} {theme === 'dark' ? 'Dark' : 'Light'} mode</span>
          <span className="text-xs text-slate-400">switch</span>
        </button>
        {profile && (
          <div className="rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
            <p className="truncate text-sm font-semibold">{profile.name}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{profile.year} {profile.branch && `· ${profile.branch}`}</p>
            <p className="mt-1 text-xs font-medium text-orange-600 dark:text-orange-400">🔥 {streak}-day streak</p>
          </div>
        )}
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        {sidebar}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white dark:bg-slate-900">{sidebar}</aside>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden dark:border-slate-800 dark:bg-slate-900">
          <span className="font-bold">Edupilot</span>
          <button onClick={() => setOpen(!open)} aria-label="Open menu">{open ? <X /> : <Menu />}</button>
        </header>
        <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
          {apiError && <p className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{apiError}</p>}
          {children}
        </main>
      </div>
    </div>
  );
}
