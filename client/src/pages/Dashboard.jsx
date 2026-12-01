import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarClock, Clock, FolderKanban, GraduationCap, Percent, Plus, Quote, Sparkles, Timer, X } from 'lucide-react';
import { api, dueLabel, to12h } from '../api';
import { useApp } from '../App';
import { Button, Card, Chip, Empty, ErrorNote, Field, PageHeader, ProgressBar, Spinner } from '../components/ui';

const QUOTES = [
  'Small steps every day add up to big results.',
  'Consistency beats intensity. Show up today.',
  'You don’t have to be great to start, but you have to start to be great.',
  'One problem a day keeps placement panic away.',
  'Focus on progress, not perfection.',
  'The best time to start was yesterday. The next best time is your next free slot.',
  'Learn it, build it, explain it — then you really know it.',
];

export default function Dashboard() {
  const { profile, setStreak } = useApp();
  const [data, setData] = useState(null);
  const [plan, setPlan] = useState(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => api.get('/dashboard').then((d) => { setData(d); setStreak(d.streak); }).catch((e) => setError(e.message)), [setStreak]);
  useEffect(() => { load(); }, [load]);

  const generatePlan = async () => {
    setPlanBusy(true);
    try { setPlan(await api.post('/mentor/plan')); } catch (e) { setError(e.message); } finally { setPlanBusy(false); }
  };

  if (!data) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const quote = QUOTES[new Date().getDate() % QUOTES.length];
  const firstName = profile.name.split(' ')[0];

  const mark = async (subject, present) => { await api.post('/attendance/mark', { subject, present }); load(); };
  const complete = async (t) => { await api.patch(`/tasks/${t.id}`, { completed: true }); load(); };

  return (
    <>
      <PageHeader
        title={`${greeting}, ${firstName}!`}
        subtitle={`${data.today}, ${new Date(data.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })} · ${data.roadmap.title} track · 🔥 ${data.streak}-day streak`}
        actions={<>
          <Button variant="secondary" onClick={() => setShowAdd(true)}><Plus size={16} /> Add Task</Button>
          <Button onClick={generatePlan} loading={planBusy}><Sparkles size={16} /> Generate My AI Plan</Button>
        </>}
      />
      <ErrorNote>{error}</ErrorNote>
      {showAdd && <AddTask onClose={() => setShowAdd(false)} onAdded={() => { setShowAdd(false); load(); }} />}

      {!data.hasTimetable && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-4 dark:border-violet-500/30 dark:bg-violet-500/10">
          <p className="text-sm">Add your class timetable so Edupilot can show today’s classes and find your free time.</p>
          <Link to="/setup?tab=timetable"><Button size="sm">Upload or enter timetable</Button></Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <MentorCard plan={plan} onGenerate={generatePlan} busy={planBusy} />

        <Card title="Today's Classes" icon={GraduationCap} chip={`${data.todaysClasses.length} sessions`} className="lg:col-span-2">
          {!data.todaysClasses.length ? <Empty>No classes on {data.today}. {data.hasTimetable ? 'Enjoy the free day!' : ''}</Empty> : (
            <ul className="space-y-2">
              {data.todaysClasses.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
                  <span className="w-36 text-sm font-semibold tabular-nums text-violet-700 dark:text-violet-300">{to12h(c.start_time)} – {to12h(c.end_time)}</span>
                  <span className="flex-1 font-medium">{c.subject}</span>
                  {c.room && <Chip>{c.room}</Chip>}
                  <span className="flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => mark(c.subject, true)} title="Mark present">✓ Present</Button>
                    <Button size="sm" variant="ghost" onClick={() => mark(c.subject, false)} title="Mark absent">Absent</Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Free Time Slots" icon={Clock} chip={`${data.freeSlots.length} windows`} chipTone="orange">
          {!data.freeSlots.length ? <Empty>No free windows today.</Empty> : (
            <div className="flex flex-wrap gap-2">
              {data.freeSlots.map((s) => (
                <span key={s.start} className="rounded-lg bg-orange-50 px-3 py-2 text-sm font-medium text-orange-700 dark:bg-orange-500/10 dark:text-orange-300">
                  {to12h(s.start)} – {to12h(s.end)}
                </span>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-slate-500">Between {to12h(data.student.day_start)} and {to12h(data.student.day_end)}. Change this in Setup.</p>
        </Card>

        <Card title="Upcoming Assignments" icon={BookOpen} chip={`${data.assignments.length} pending`} chipTone="violet">
          {!data.assignments.length ? <Empty>No pending assignments. 🎉</Empty> : (
            <ul className="space-y-2">
              {data.assignments.slice(0, 5).map((t) => (
                <li key={t.id} className="flex items-center gap-3">
                  <input type="checkbox" className="h-4 w-4 accent-violet-600" onChange={() => complete(t)} aria-label={`Complete ${t.title}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t.title}</p>
                    <p className="text-xs text-slate-500">{t.due_date ? `Due ${t.due_date}` : 'No due date'}</p>
                  </div>
                  <Chip tone={t.daysLeft !== null && t.daysLeft <= 1 ? 'red' : 'slate'}>{dueLabel(t.daysLeft)}</Chip>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Exam Countdown" icon={CalendarClock} chip={`${data.exams.length} upcoming`} chipTone="red">
          {!data.exams.length ? <Empty>No exams added yet. <Link className="text-violet-600 underline" to="/setup?tab=work">Add exam dates in Setup.</Link></Empty> : (
            <ul className="space-y-2">
              {data.exams.slice(0, 4).map((e) => (
                <li key={e.id} className="flex items-center justify-between rounded-xl bg-rose-50 px-3 py-2 dark:bg-rose-500/10">
                  <span className="text-sm font-medium">{e.title}</span>
                  <span className="text-sm font-bold text-rose-600 dark:text-rose-300">{e.daysLeft === 0 ? 'Today' : `${e.daysLeft} days`}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Attendance" icon={Percent} chip="safe limit 75%" chipTone="green">
          {!data.attendance.filter((a) => a.total).length ? <Empty>No attendance recorded yet. Mark classes Present/Absent above, or enter totals in Setup.</Empty> : (
            <ul className="space-y-3">
              {data.attendance.filter((a) => a.total).map((a) => (
                <li key={a.id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{a.subject}</span>
                    <span className="tabular-nums text-slate-500">{a.percent}% ({a.attended}/{a.total})</span>
                  </div>
                  <ProgressBar value={a.percent} tone={a.percent >= 75 ? 'green' : 'red'} />
                  <p className="mt-1 text-xs text-slate-500">{a.percent >= 75 ? `Can miss ${a.canMiss} more` : `Attend next ${a.mustAttend} to reach 75%`}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Project Deadlines" icon={FolderKanban} chip={`${data.projects.length} active`} chipTone="blue">
          {!data.projects.length ? <Empty>No project milestones tracked yet.</Empty> : (
            <ul className="space-y-2">
              {data.projects.map((p) => (
                <li key={p.id} className="flex items-center justify-between text-sm">
                  <span className="font-medium">{p.title}</span><Chip tone="blue">{dueLabel(p.daysLeft)}</Chip>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <StudyLogCard todayHours={data.todayHours} target={data.student.daily_target} onLogged={load} />

        <Card title="Motivation" icon={Quote}>
          <p className="text-lg font-medium italic leading-relaxed text-slate-700 dark:text-slate-200">“{quote}”</p>
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-slate-500"><span>{data.roadmap.title} roadmap</span><span>{data.roadmap.overall}%</span></div>
            <ProgressBar value={data.roadmap.overall} />
            {data.roadmap.next && <p className="mt-2 text-xs text-slate-500">Next: {data.roadmap.next.title}</p>}
          </div>
        </Card>
      </div>
    </>
  );
}

function MentorCard({ plan, onGenerate, busy }) {
  return (
    <section className="gradient-accent rounded-2xl p-5 text-white shadow-sm lg:col-span-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Sparkles size={18} /> AI Personal Mentor Plan</h2>
        {plan && <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs">{plan.source === 'gemini' ? 'Gemini + planner' : 'Built-in planner'}</span>}
      </div>
      {!plan ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-white/90">Get a plan for today’s free time based on your classes, deadlines, exams and career goal.</p>
          <button onClick={onGenerate} disabled={busy} className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-violet-700 hover:bg-white/90 disabled:opacity-70">
            {busy ? 'Planning…' : 'Generate My AI Plan'}
          </button>
        </div>
      ) : (
        <div>
          <p className="text-sm font-semibold">{plan.title}</p>
          {plan.aiNote && <p className="mt-2 whitespace-pre-line text-sm text-white/95">{plan.aiNote}</p>}
          <p className="mt-2 text-sm text-white/90">{plan.summary}</p>
          {plan.items.length > 0 && (
            <ol className="mt-3 grid gap-2 sm:grid-cols-2">
              {plan.items.map((i) => (
                <li key={i.start} className="rounded-xl bg-white/15 px-3 py-2 text-sm">
                  <span className="font-semibold tabular-nums">{to12h(i.start)} – {to12h(i.end)}</span>
                  <span className="block">{i.activity}</span>
                  <span className="text-xs text-white/75">{i.reason}</span>
                </li>
              ))}
            </ol>
          )}
          {plan.tips.length > 0 && <ul className="mt-3 list-inside list-disc text-sm text-white/90">{plan.tips.map((t) => <li key={t}>{t}</li>)}</ul>}
        </div>
      )}
    </section>
  );
}

function StudyLogCard({ todayHours, target, onLogged }) {
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  const log = async (hours) => {
    setError('');
    try { await api.post('/study-logs', { hours }); setCustom(''); onLogged(); } catch (e) { setError(e.message); }
  };
  const pct = Math.round((todayHours / target) * 100);
  return (
    <Card title="Today's Study" icon={Timer} chip={`${todayHours} / ${target} h`} chipTone={pct >= 100 ? 'green' : 'violet'}>
      <ProgressBar value={pct} tone={pct >= 100 ? 'green' : 'violet'} />
      <p className="mt-2 text-xs text-slate-500">{pct >= 100 ? 'Target reached — great work!' : `${Math.max(0, Math.round((target - todayHours) * 10) / 10)} h left to hit today’s target.`}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => log(0.5)}>+30 min</Button>
        <Button size="sm" variant="secondary" onClick={() => log(1)}>+1 hour</Button>
        <form onSubmit={(e) => { e.preventDefault(); log(Number(custom)); }} className="flex gap-1">
          <input type="number" step="0.25" min="0.25" className="input input-sm w-20" placeholder="hrs" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom hours" />
          <Button size="sm" variant="secondary" type="submit" disabled={!custom}>Log</Button>
        </form>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}

function AddTask({ onClose, onAdded }) {
  const [form, setForm] = useState({ title: '', type: 'assignment', due_date: '' });
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post('/tasks', { ...form, due_date: form.due_date || null }); onAdded(); } catch (err) { setError(err.message); }
  };
  return (
    <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Add Task</h2><button onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_160px_170px_auto] sm:items-end">
        <Field label="Title"><input autoFocus className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="What do you need to do?" /></Field>
        <Field label="Type">
          <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="assignment">Assignment</option><option value="exam">Exam</option><option value="project">Project</option><option value="todo">Other</option>
          </select>
        </Field>
        <Field label="Due date"><input type="date" className="input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></Field>
        <Button type="submit">Add</Button>
      </form>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
