import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, Clock, Map } from 'lucide-react';
import { api } from '../api';
import { Button, Card, Chip, PageHeader, ProgressBar, Spinner } from '../components/ui';

export default function Roadmap() {
  const [rm, setRm] = useState(null);
  const timers = useRef({});
  useEffect(() => { api.get('/roadmap').then(setRm); }, []);

  const save = (id, body) => api.put(`/roadmap/${id}`, body).then(setRm);

  // Update the slider instantly; save after the student stops dragging.
  const setMastery = (id, mastery) => {
    setRm((r) => {
      const milestones = r.milestones.map((m) => (m.id === id ? { ...m, mastery, completed: mastery === 100 ? m.completed : false } : m));
      return { ...r, milestones, overall: Math.round(milestones.reduce((s, m) => s + m.mastery, 0) / milestones.length) };
    });
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => save(id, { mastery }), 400);
  };

  if (!rm) return <Spinner />;

  return (
    <>
      <PageHeader title={`${rm.title} Roadmap`} subtitle={<>Ordered milestones for your career goal. Change your goal in <Link className="text-violet-600 underline" to="/settings">Settings</Link>.</>} />
      <Card className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">Overall completion</p>
            <p className="text-3xl font-bold">{rm.overall}%</p>
          </div>
          <Chip tone="green">{rm.done} of {rm.total} milestones complete</Chip>
        </div>
        <div className="mt-4"><ProgressBar value={rm.overall} /></div>
        <p className="mt-2 text-xs text-slate-500">Overall = average mastery across all milestones.</p>
      </Card>

      <ol className="relative space-y-4 border-l-2 border-slate-200 pl-6 dark:border-slate-800">
        {rm.milestones.map((m, i) => (
          <li key={m.id} className="relative">
            <span className={`absolute -left-[35px] top-5 grid h-6 w-6 place-items-center rounded-full ${m.completed ? 'bg-emerald-500 text-white' : 'bg-white text-slate-400 ring-2 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700'}`}>
              {m.completed ? <CheckCircle2 size={16} /> : <Circle size={10} />}
            </span>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-400">Milestone {i + 1}</p>
                  <h3 className="text-lg font-semibold">{m.title}</h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{m.description}</p>
                </div>
                <Chip tone="slate"><Clock size={12} className="mr-1 inline" />~{m.hours} hrs</Chip>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">{m.tags.map((t) => <Chip key={t} tone="violet">{t}</Chip>)}</div>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <label className="flex flex-1 items-center gap-3 text-sm">
                  <span className="w-20 text-slate-500">Mastery</span>
                  <input type="range" min="0" max="100" step="5" value={m.mastery} onChange={(e) => setMastery(m.id, Number(e.target.value))} className="flex-1" aria-label={`${m.title} mastery`} />
                  <span className="w-12 text-right font-semibold tabular-nums">{m.mastery}%</span>
                </label>
                {m.completed ? (
                  <Button size="sm" variant="secondary" onClick={() => save(m.id, { completed: false })}>Completed ✓ (undo)</Button>
                ) : (
                  <Button size="sm" onClick={() => save(m.id, { completed: true })}>Mark Complete</Button>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ol>
      <p className="mt-6 flex items-center gap-2 text-xs text-slate-500"><Map size={14} /> Hours are rough estimates for a student studying alongside college.</p>
    </>
  );
}
