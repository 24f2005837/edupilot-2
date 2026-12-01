import { useEffect, useState } from 'react';
import { Bell, KeyRound, Palette } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../App';
import { Button, Card, Chip, ErrorNote, Field, PageHeader, Spinner } from '../components/ui';
import { ProfileForm } from './Setup';

export default function Settings() {
  const { theme, setTheme } = useApp();
  const [s, setS] = useState(null);
  const [saved, setSaved] = useState(false);
  const load = () => api.get('/settings').then(setS);
  useEffect(() => { load(); }, []);
  if (!s) return <Spinner />;

  const update = async (patch) => {
    setS({ ...s, ...patch });
    await api.put('/settings', patch);
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Profile, study preferences, theme and the optional AI key." actions={saved && <Chip tone="green">Saved</Chip>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="lg:col-span-2"><ProfileForm compact /></div>

        <Card title="Notifications" icon={Bell}>
          <Toggle label="Smart study reminders" checked={s.reminders_on} onChange={(v) => update({ reminders_on: v })} />
          <Toggle label="Weekly progress digest" checked={s.weekly_digest_on} onChange={(v) => update({ weekly_digest_on: v })} />
          <Field label="Preferred evening reminder time" className="mt-3">
            <input type="time" className="input max-w-40" value={s.reminder_time} onChange={(e) => update({ reminder_time: e.target.value })} />
          </Field>
          <p className="mt-3 text-xs text-slate-500">Preferences are saved now; delivering reminders outside the app (email/push) is planned future work.</p>
        </Card>

        <Card title="Interface theme" icon={Palette}>
          <div className="flex gap-3">
            {['light', 'dark'].map((t) => (
              <button key={t} onClick={() => setTheme(t)}
                className={`flex-1 rounded-xl border-2 p-4 text-sm font-medium capitalize ${theme === t ? 'border-violet-500' : 'border-slate-200 dark:border-slate-700'}`}>
                <span className={`mb-2 block h-10 rounded-lg ${t === 'dark' ? 'bg-slate-800' : 'bg-slate-100'}`} />{t}
              </button>
            ))}
          </div>
        </Card>

        <GeminiCard ai={s.ai} onChange={load} />
      </div>
    </>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between py-2 text-sm">
      {label}
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 rounded-full transition ${checked ? 'gradient-accent' : 'bg-slate-300 dark:bg-slate-700'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-5.5' : 'left-0.5'}`} />
      </button>
    </label>
  );
}

function GeminiCard({ ai, onChange }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (value) => {
    setBusy(true);
    setError('');
    try { await api.put('/settings/gemini-key', { key: value }); setKey(''); onChange(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Card title="Gemini AI Integration" icon={KeyRound} className="lg:col-span-2"
      chip={ai.connected ? (ai.source === 'env' ? 'Connected (server .env)' : 'Custom Key Connected') : 'Not connected'} chipTone={ai.connected ? 'green' : 'slate'}>
      <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
        Optional. With a Google Gemini API key, Edupilot can read messy timetable photos and scanned PDFs, and the mentor gives richer answers.
        Without a key everything still works using the built-in OCR and mentor logic. Get a free key from Google AI Studio.
      </p>
      <form onSubmit={(e) => { e.preventDefault(); save(key); }} className="flex flex-wrap gap-2">
        <input type="password" className="input max-w-md" placeholder={ai.hint ? `Current key ${ai.hint} — paste a new one to replace` : 'Paste your Gemini API key'} value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
        <Button type="submit" loading={busy} disabled={!key.trim()}>Test & save</Button>
        {ai.source === 'settings' && <Button type="button" variant="danger" onClick={() => save('')}>Remove key</Button>}
      </form>
      <ErrorNote>{error}</ErrorNote>
      <p className="mt-3 text-xs text-slate-500">The key is stored on your Edupilot server only and is never sent back to the browser. Don’t share it with anyone.</p>
    </Card>
  );
}
