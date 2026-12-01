import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Percent, Plus, Trash2, User } from 'lucide-react';
import { api, dueLabel } from '../api';
import { useApp } from '../App';
import { Button, Card, Chip, Empty, ErrorNote, Field, PageHeader, ProgressBar } from '../components/ui';
import TimetableTab from '../components/TimetableTab';

const TABS = [
  { id: 'profile', label: 'Profile' },
  { id: 'timetable', label: 'Timetable' },
  { id: 'work', label: 'Assignments & Exams' },
  { id: 'attendance', label: 'Attendance' },
];

export default function Setup() {
  const { profile } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = profile ? params.get('tab') || 'profile' : 'profile';

  return (
    <>
      <PageHeader
        title={profile ? 'Student Setup' : 'Welcome to Edupilot 👋'}
        subtitle={profile ? 'Your details, timetable, deadlines and attendance feed the dashboard.' : 'Tell us a little about yourself to get started. You can change this later.'}
      />
      {profile && (
        <div className="mb-6 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setParams({ tab: t.id })}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${tab === t.id ? 'bg-white shadow-sm dark:bg-slate-800' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      {tab === 'profile' && <ProfileForm onCreated={() => setParams({ tab: 'timetable' })} />}
      {tab === 'timetable' && <TimetableTab />}
      {tab === 'work' && <WorkItems />}
      {tab === 'attendance' && <Attendance />}
    </>
  );
}

export function ProfileForm({ onCreated, compact }) {
  const { profile, refreshProfile } = useApp();
  const [tracks, setTracks] = useState([]);
  const [form, setForm] = useState({
    name: '', college: '', branch: '', year: '3rd Year', career_goal: 'web-developer', daily_target: 2, day_start: '08:00', day_end: '21:00',
    ...(profile || {}),
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => { api.get('/meta').then((m) => setTracks(m.tracks)); }, []);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setSaved(false); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setError('');
    const isNew = !profile;
    try {
      await api.put('/profile', { ...form, daily_target: Number(form.daily_target) });
      await refreshProfile();
      setSaved(true);
      if (isNew && onCreated) onCreated();
      else if (isNew) navigate('/');
    } catch (err) {
      setErrors(err.fields || {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={compact ? 'Profile & career track' : 'Your details'} icon={User}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name *" error={errors.name}><input className="input" value={form.name} onChange={set('name')} placeholder="e.g. Sai Manikanta" /></Field>
        <Field label="College"><input className="input" value={form.college} onChange={set('college')} placeholder="e.g. Andhra University College of Engineering" /></Field>
        <Field label="Branch"><input className="input" value={form.branch} onChange={set('branch')} placeholder="e.g. Information Technology" /></Field>
        <Field label="Year">
          <select className="input" value={form.year} onChange={set('year')}>
            {['1st Year', '2nd Year', '3rd Year', '4th Year', 'PG'].map((y) => <option key={y}>{y}</option>)}
          </select>
        </Field>
        <Field label="Career goal" error={errors.career_goal}>
          <select className="input" value={form.career_goal} onChange={set('career_goal')}>
            {tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </Field>
        <Field label={`Daily study target: ${form.daily_target} hrs/day (${Math.round(form.daily_target * 7 * 10) / 10} hrs/week)`} error={errors.daily_target}>
          <input type="range" min="0.5" max="8" step="0.5" className="w-full" value={form.daily_target} onChange={set('daily_target')} />
        </Field>
        <Field label="My day starts at" error={errors.day_start}><input type="time" className="input" value={form.day_start} onChange={set('day_start')} /></Field>
        <Field label="My study day ends at" error={errors.day_end}><input type="time" className="input" value={form.day_end} onChange={set('day_end')} /></Field>
        <p className="text-xs text-slate-500 sm:col-span-2">Free time slots are the gaps between your classes inside this start–end window.</p>
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" loading={busy}>{profile ? 'Save changes' : 'Continue → add my timetable'}</Button>
          {saved && <span className="flex items-center gap-1 text-sm text-emerald-600"><CheckCircle2 size={16} /> Saved</span>}
        </div>
        <div className="sm:col-span-2"><ErrorNote>{error}</ErrorNote></div>
      </form>
    </Card>
  );
}

const TYPE_TONE = { assignment: 'violet', exam: 'red', project: 'blue', todo: 'slate' };

function WorkItems() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ title: '', type: 'assignment', subject: '', due_date: '' });
  const [error, setError] = useState('');
  const load = () => api.get('/tasks').then(setItems);
  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/tasks', { ...form, due_date: form.due_date || null });
      setForm({ ...form, title: '', subject: '', due_date: '' });
      load();
    } catch (err) { setError(err.message); }
  };
  const toggle = async (t) => { await api.patch(`/tasks/${t.id}`, { completed: !t.completed }); load(); };
  const del = async (t) => { await api.del(`/tasks/${t.id}`); load(); };
  const daysLeft = (d) => (d ? Math.round((new Date(d + 'T00:00:00') - new Date(new Date().toDateString())) / 86400000) : null);

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <Card title="Add assignment, exam or project" icon={Plus}>
        <form onSubmit={add} className="space-y-3">
          <Field label="Type">
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="assignment">Assignment</option><option value="exam">Exam</option>
              <option value="project">Project milestone</option><option value="todo">Other task</option>
            </select>
          </Field>
          <Field label="Title *"><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Java Collections & OOP Assignment" /></Field>
          <Field label="Subject (optional)"><input className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
          <Field label={form.type === 'exam' ? 'Exam date *' : 'Due date'}><input type="date" className="input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></Field>
          <Button type="submit" className="w-full">Add</Button>
          <ErrorNote>{error}</ErrorNote>
        </form>
      </Card>
      <Card title="All work items" icon={ClipboardList} chip={`${items.filter((i) => !i.completed).length} pending`}>
        {!items.length ? <Empty>Nothing added yet.</Empty> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <input type="checkbox" checked={!!t.completed} onChange={() => toggle(t)} className="h-4 w-4 accent-violet-600" aria-label="Mark complete" />
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-medium ${t.completed ? 'text-slate-400 line-through' : ''}`}>{t.title}</p>
                  <p className="text-xs text-slate-500">{t.subject && `${t.subject} · `}{t.due_date ? `${t.due_date} (${dueLabel(daysLeft(t.due_date))})` : 'No date'}</p>
                </div>
                <Chip tone={TYPE_TONE[t.type]}>{t.type}</Chip>
                <Button size="sm" variant="danger" onClick={() => del(t)} aria-label="Delete"><Trash2 size={14} /></Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Attendance() {
  const [rows, setRows] = useState([]);
  const [newSubject, setNewSubject] = useState('');
  const [error, setError] = useState('');
  const [savedId, setSavedId] = useState(null);
  const load = () => api.get('/attendance').then(setRows);
  useEffect(() => { load(); }, []);

  const save = async (r) => {
    setError('');
    try {
      await api.put('/attendance', { subject: r.subject, attended: Number(r.attended), total: Number(r.total) });
      setSavedId(r.subject);
      setTimeout(() => setSavedId(null), 1500);
    } catch (e) { setError(`${r.subject}: ${e.message}`); }
  };
  const add = async (e) => {
    e.preventDefault();
    if (!newSubject.trim()) return;
    await api.put('/attendance', { subject: newSubject.trim(), attended: 0, total: 0 });
    setNewSubject('');
    load();
  };
  const edit = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  return (
    <Card title="Attendance" icon={Percent} chip="Planning aid · not official">
      <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        Subjects from your timetable are added automatically. Enter classes attended / held so far, then press Save on that row.
        You can also mark Present/Absent from the dashboard after each class.
      </p>
      {!rows.length ? <Empty>No subjects yet. Save your timetable first, or add a subject below.</Empty> : (
        <div className="space-y-3">
          <div className="hidden px-3 text-xs font-medium uppercase tracking-wide text-slate-500 sm:grid sm:grid-cols-[1fr_90px_90px_1fr_auto] sm:gap-3">
            <span>Subject</span><span>Attended</span><span>Held</span><span>Percentage (green ≥ 75%)</span><span className="w-24" />
          </div>
          {rows.map((r, i) => {
            const pct = Number(r.total) ? Math.round((Number(r.attended) / Number(r.total)) * 100) : 0;
            return (
              <div key={r.id ?? r.subject} className="grid items-center gap-3 rounded-xl border border-slate-100 p-3 sm:grid-cols-[1fr_90px_90px_1fr_auto] dark:border-slate-800">
                <span className="text-sm font-medium">{r.subject}</span>
                <input type="number" min="0" className="input input-sm" value={r.attended} onChange={(e) => edit(i, 'attended', e.target.value)} aria-label="Attended" />
                <input type="number" min="0" className="input input-sm" value={r.total} onChange={(e) => edit(i, 'total', e.target.value)} aria-label="Total" />
                <div className="flex items-center gap-2">
                  <ProgressBar value={pct} tone={!Number(r.total) ? 'violet' : pct >= 75 ? 'green' : 'red'} />
                  <span className="w-10 text-right text-xs tabular-nums">{Number(r.total) ? `${pct}%` : '–'}</span>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="secondary" onClick={() => save(r)}>{savedId === r.subject ? 'Saved ✓' : 'Save'}</Button>
                  <Button size="sm" variant="danger" onClick={async () => { await api.del(`/attendance/${r.id}`); load(); }} aria-label="Remove subject"><Trash2 size={14} /></Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      <form onSubmit={add} className="mt-4 flex gap-2">
        <input className="input max-w-xs" placeholder="Add a subject" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} />
        <Button type="submit" variant="secondary"><Plus size={14} /> Add</Button>
      </form>
    </Card>
  );
}
