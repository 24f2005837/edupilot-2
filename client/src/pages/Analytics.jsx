import { useEffect, useState } from 'react';
import { BarChart3, CheckSquare, Clock, Flame, Lightbulb, Target } from 'lucide-react';
import { api } from '../api';
import { Card, PageHeader, ProgressBar, Ring, Spinner } from '../components/ui';

function Stat({ icon: Icon, label, value, sub }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2 text-sm text-slate-500"><Icon size={16} /> {label}</div>
      <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export default function Analytics() {
  const [a, setA] = useState(null);
  useEffect(() => { api.get('/analytics').then(setA); }, []);
  if (!a) return <Spinner />;

  const max = Math.max(a.target, ...a.week.map((d) => d.hours), 1);

  return (
    <>
      <PageHeader title="Analytics" subtitle="Your last 7 days. Log study time from the dashboard to fill this in." />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon={Clock} label="Study this week" value={`${a.weekHours} h`} sub={`target ${Math.round(a.target * 7 * 10) / 10} h (${a.target} h/day)`} />
        <Stat icon={CheckSquare} label="Tasks completed" value={a.tasksDoneThisWeek} sub={`${a.tasksDoneTotal} all time`} />
        <Stat icon={Target} label="Avg attendance" value={a.avgAttendance === null ? '–' : `${a.avgAttendance}%`} sub="across tracked subjects" />
        <Stat icon={Flame} label="Learning streak" value={`${a.streak} ${a.streak === 1 ? 'day' : 'days'}`} sub="days in a row with study logged" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Weekly study hours" icon={BarChart3} className="lg:col-span-2">
          <div className="relative flex h-56 items-end gap-3 border-b border-slate-200 pb-1 dark:border-slate-700">
            <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-orange-400" style={{ bottom: `${(a.target / max) * 100}%` }}>
              <span className="absolute -top-5 right-0 text-[11px] text-orange-500">target {a.target} h</span>
            </div>
            {a.week.map((d) => (
              <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-xs tabular-nums text-slate-500">{d.hours || ''}</span>
                <div className="gradient-accent w-full max-w-12 rounded-t-md transition-all" style={{ height: `${(d.hours / max) * 100}%`, minHeight: d.hours ? 4 : 0 }} title={`${d.date}: ${d.hours} h`} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3">{a.week.map((d) => <span key={d.date} className="flex-1 text-center text-xs text-slate-500">{d.label}</span>)}</div>
        </Card>

        <Card title="Scores">
          <div className="flex justify-around">
            <Ring value={a.readiness} label="Readiness /100" />
            <Ring value={a.consistency} label="Consistency %" />
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Consistency = how close you got to your daily target on each of the last 7 days.
            Readiness = 40% roadmap + 30% consistency + 30% attendance.
          </p>
          {a.hints.length > 0 && (
            <ul className="mt-3 space-y-1">
              {a.hints.map((h) => <li key={h} className="flex gap-2 text-xs text-slate-600 dark:text-slate-300"><Lightbulb size={14} className="shrink-0 text-amber-500" /> {h}</li>)}
            </ul>
          )}
        </Card>

        <Card title="Skill progress" className="lg:col-span-3" chip={`${a.roadmapOverall}% overall`} chipTone="violet">
          <div className="grid gap-4 sm:grid-cols-2">
            {a.skills.map((s) => (
              <div key={s.title}>
                <div className="mb-1 flex justify-between text-sm"><span>{s.title}</span><span className="tabular-nums text-slate-500">{s.mastery}%</span></div>
                <ProgressBar value={s.mastery} tone={s.mastery === 100 ? 'green' : 'violet'} />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
