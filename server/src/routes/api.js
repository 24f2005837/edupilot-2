import { Router } from 'express';
import db, { currentStudent, requireStudent } from '../db.js';
import { ROADMAPS, TRACK_OPTIONS } from '../data/roadmaps.js';
import { buildContext, roadmapFor } from '../services/context.js';
import { getGeminiKey, testKey } from '../services/gemini.js';
import { isoDate, round1 } from '../services/calc.js';

const router = Router();
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max = 100) => String(v ?? '').trim().slice(0, max);

// ---------------- profile ----------------
router.get('/meta', (_req, res) => res.json({ tracks: TRACK_OPTIONS }));

router.get('/profile', (_req, res) => {
  const s = currentStudent();
  if (!s) return res.json({ exists: false });
  const settings = db.prepare('SELECT * FROM settings WHERE student_id = ?').get(s.id);
  res.json({ exists: true, profile: s, theme: settings?.theme || 'light' });
});

function validateProfile(b) {
  const errors = {};
  if (!str(b.name)) errors.name = 'Name is required';
  if (b.career_goal && !ROADMAPS[b.career_goal]) errors.career_goal = 'Unknown career goal';
  const target = Number(b.daily_target);
  if (b.daily_target !== undefined && (!(target >= 0.5) || target > 12)) errors.daily_target = 'Daily target must be between 0.5 and 12 hours';
  if (b.day_start && !TIME_RE.test(b.day_start)) errors.day_start = 'Use HH:MM';
  if (b.day_end && !TIME_RE.test(b.day_end)) errors.day_end = 'Use HH:MM';
  if (b.day_start && b.day_end && b.day_start >= b.day_end) errors.day_end = 'Day end must be after day start';
  return errors;
}

router.put('/profile', (req, res) => {
  const b = req.body;
  const errors = validateProfile(b);
  if (Object.keys(errors).length) return res.status(400).json({ error: 'Please fix the highlighted fields', fields: errors });
  const existing = currentStudent();
  const v = {
    name: str(b.name, 60),
    college: str(b.college),
    branch: str(b.branch),
    year: str(b.year, 20),
    career_goal: b.career_goal || existing?.career_goal || 'web-developer',
    daily_target: b.daily_target !== undefined ? Number(b.daily_target) : existing?.daily_target ?? 2,
    day_start: b.day_start || existing?.day_start || '08:00',
    day_end: b.day_end || existing?.day_end || '21:00',
  };
  if (existing) {
    db.prepare(`UPDATE students SET name=@name, college=@college, branch=@branch, year=@year, career_goal=@career_goal,
      daily_target=@daily_target, day_start=@day_start, day_end=@day_end WHERE id=@id`).run({ ...v, id: existing.id });
  } else {
    const info = db.prepare(`INSERT INTO students (name, college, branch, year, career_goal, daily_target, day_start, day_end)
      VALUES (@name, @college, @branch, @year, @career_goal, @daily_target, @day_start, @day_end)`).run(v);
    db.prepare('INSERT INTO settings (student_id) VALUES (?)').run(info.lastInsertRowid);
  }
  res.json({ profile: currentStudent() });
});

// Everything below needs a profile.
router.use(requireStudent);

// ---------------- settings ----------------
router.get('/settings', (req, res) => {
  const s = db.prepare('SELECT * FROM settings WHERE student_id = ?').get(req.student.id);
  const { gemini_key, ...rest } = s;
  // The key itself never goes back to the browser.
  res.json({
    ...rest,
    reminders_on: !!rest.reminders_on,
    weekly_digest_on: !!rest.weekly_digest_on,
    ai: { connected: !!getGeminiKey(req.student.id), source: gemini_key ? 'settings' : process.env.GEMINI_API_KEY ? 'env' : null, hint: gemini_key ? `••••${gemini_key.slice(-4)}` : null },
  });
});

router.put('/settings', (req, res) => {
  const b = req.body;
  if (b.reminder_time && !TIME_RE.test(b.reminder_time)) return res.status(400).json({ error: 'Reminder time must be HH:MM' });
  if (b.theme && !['light', 'dark'].includes(b.theme)) return res.status(400).json({ error: 'Theme must be light or dark' });
  const cur = db.prepare('SELECT * FROM settings WHERE student_id = ?').get(req.student.id);
  db.prepare('UPDATE settings SET reminders_on=?, weekly_digest_on=?, reminder_time=?, theme=? WHERE student_id=?').run(
    b.reminders_on !== undefined ? (b.reminders_on ? 1 : 0) : cur.reminders_on,
    b.weekly_digest_on !== undefined ? (b.weekly_digest_on ? 1 : 0) : cur.weekly_digest_on,
    b.reminder_time || cur.reminder_time,
    b.theme || cur.theme,
    req.student.id,
  );
  res.json({ ok: true });
});

router.put('/settings/gemini-key', async (req, res) => {
  const key = str(req.body.key, 200);
  if (!key) {
    db.prepare('UPDATE settings SET gemini_key = NULL WHERE student_id = ?').run(req.student.id);
    return res.json({ connected: !!getGeminiKey(req.student.id) });
  }
  try {
    await testKey(key);
  } catch (err) {
    return res.status(400).json({ error: `Key check failed: ${err.message}` });
  }
  db.prepare('UPDATE settings SET gemini_key = ? WHERE student_id = ?').run(key, req.student.id);
  res.json({ connected: true });
});

// ---------------- tasks (assignments, exams, projects) ----------------
const TASK_TYPES = ['assignment', 'exam', 'project', 'todo'];

router.get('/tasks', (req, res) => {
  res.json(db.prepare('SELECT * FROM tasks WHERE student_id = ? ORDER BY completed, due_date IS NULL, due_date').all(req.student.id));
});

router.post('/tasks', (req, res) => {
  const b = req.body;
  if (!str(b.title)) return res.status(400).json({ error: 'Title is required' });
  if (b.type && !TASK_TYPES.includes(b.type)) return res.status(400).json({ error: 'Invalid type' });
  if (b.due_date && !DATE_RE.test(b.due_date)) return res.status(400).json({ error: 'Due date must be YYYY-MM-DD' });
  if (b.type === 'exam' && !b.due_date) return res.status(400).json({ error: 'Exams need a date' });
  const info = db
    .prepare('INSERT INTO tasks (student_id, title, type, subject, due_date) VALUES (?, ?, ?, ?, ?)')
    .run(req.student.id, str(b.title, 120), b.type || 'assignment', str(b.subject), b.due_date || null);
  res.status(201).json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/tasks/:id', (req, res) => {
  const t = db.prepare('SELECT * FROM tasks WHERE id = ? AND student_id = ?').get(req.params.id, req.student.id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  const completed = req.body.completed !== undefined ? (req.body.completed ? 1 : 0) : t.completed;
  db.prepare('UPDATE tasks SET completed = ?, completed_at = ? WHERE id = ?').run(
    completed, completed ? t.completed_at || new Date().toISOString() : null, t.id,
  );
  res.json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(t.id));
});

router.delete('/tasks/:id', (req, res) => {
  db.prepare('DELETE FROM tasks WHERE id = ? AND student_id = ?').run(req.params.id, req.student.id);
  res.status(204).end();
});

// ---------------- attendance ----------------
router.get('/attendance', (req, res) => {
  res.json(db.prepare('SELECT * FROM attendance WHERE student_id = ? ORDER BY subject').all(req.student.id));
});

router.put('/attendance', (req, res) => {
  const subject = str(req.body.subject, 80);
  const attended = Number(req.body.attended);
  const total = Number(req.body.total);
  if (!subject || !Number.isInteger(attended) || !Number.isInteger(total) || attended < 0 || total < attended)
    return res.status(400).json({ error: 'Attended and total must be whole numbers, with attended ≤ total.' });
  db.prepare(`INSERT INTO attendance (student_id, subject, attended, total) VALUES (?, ?, ?, ?)
    ON CONFLICT(student_id, subject) DO UPDATE SET attended = excluded.attended, total = excluded.total`)
    .run(req.student.id, subject, attended, total);
  res.json({ ok: true });
});

/** Quick mark from the dashboard: { subject, present: true|false } */
router.post('/attendance/mark', (req, res) => {
  const subject = str(req.body.subject, 80);
  const present = req.body.present ? 1 : 0;
  db.prepare(`INSERT INTO attendance (student_id, subject, attended, total) VALUES (?, ?, ?, 1)
    ON CONFLICT(student_id, subject) DO UPDATE SET attended = attended + ?, total = total + 1`)
    .run(req.student.id, subject, present, present);
  res.json(db.prepare('SELECT * FROM attendance WHERE student_id = ? AND subject = ?').get(req.student.id, subject));
});

router.delete('/attendance/:id', (req, res) => {
  db.prepare('DELETE FROM attendance WHERE id = ? AND student_id = ?').run(req.params.id, req.student.id);
  res.status(204).end();
});

// ---------------- study logs ----------------
/** Add hours for a day (adds to what is already logged). */
router.post('/study-logs', (req, res) => {
  const hours = Number(req.body.hours);
  const date = req.body.date || isoDate();
  if (!DATE_RE.test(date)) return res.status(400).json({ error: 'Date must be YYYY-MM-DD' });
  if (!(hours > 0) || hours > 16) return res.status(400).json({ error: 'Hours must be between 0 and 16' });
  db.prepare(`INSERT INTO study_logs (student_id, date, hours) VALUES (?, ?, ?)
    ON CONFLICT(student_id, date) DO UPDATE SET hours = MIN(16, hours + excluded.hours)`)
    .run(req.student.id, date, round1(hours));
  res.json(db.prepare('SELECT * FROM study_logs WHERE student_id = ? AND date = ?').get(req.student.id, date));
});

// ---------------- roadmap ----------------
router.get('/roadmap', (req, res) => res.json(roadmapFor(req.student)));

router.put('/roadmap/:milestoneId', (req, res) => {
  const rm = roadmapFor(req.student);
  const m = rm.milestones.find((x) => x.id === req.params.milestoneId);
  if (!m) return res.status(404).json({ error: 'Milestone not found' });
  let mastery = req.body.mastery !== undefined ? Math.round(Number(req.body.mastery)) : m.mastery;
  if (!(mastery >= 0 && mastery <= 100)) return res.status(400).json({ error: 'Mastery must be 0–100' });
  let completed = req.body.completed !== undefined ? !!req.body.completed : m.completed;
  if (req.body.completed === true) mastery = 100;
  if (mastery < 100 && req.body.mastery !== undefined) completed = false;
  db.prepare(`INSERT INTO roadmap_progress (student_id, track, milestone_id, mastery, completed) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(student_id, track, milestone_id) DO UPDATE SET mastery = excluded.mastery, completed = excluded.completed`)
    .run(req.student.id, rm.track, m.id, mastery, completed ? 1 : 0);
  res.json(roadmapFor(req.student));
});

// ---------------- dashboard & analytics ----------------
router.get('/dashboard', (req, res) => {
  const c = buildContext(req.student);
  res.json({
    today: c.today,
    date: c.date,
    student: c.student,
    todaysClasses: c.todaysClasses,
    freeSlots: c.freeSlots,
    assignments: c.assignments,
    exams: c.exams,
    projects: c.projects,
    attendance: c.attendance,
    todayHours: c.todayHours,
    streak: c.streak,
    roadmap: { title: c.roadmap.title, overall: c.roadmap.overall, next: c.roadmap.next },
    hasTimetable: c.timetable.length > 0,
  });
});

router.get('/analytics', (req, res) => {
  const c = buildContext(req.student);
  const hints = [];
  if (c.consistency < 70) hints.push(`Study at least ${c.student.daily_target} h on more days to raise consistency.`);
  if (c.roadmap.next) hints.push(`Raise mastery in “${c.roadmap.next.title}” to improve your readiness score.`);
  if (c.lowAttendance.length) hints.push(`Bring ${c.lowAttendance.map((a) => a.subject).join(', ')} above 75% attendance.`);
  res.json({
    week: c.week,
    weekHours: c.weekHours,
    target: c.student.daily_target,
    consistency: c.consistency,
    readiness: c.readiness,
    streak: c.streak,
    tasksDoneThisWeek: c.tasksDoneThisWeek,
    tasksDoneTotal: c.tasksDoneTotal,
    avgAttendance: c.avgAttendance,
    skills: c.roadmap.milestones.map((m) => ({ title: m.title, mastery: m.mastery })),
    roadmapOverall: c.roadmap.overall,
    hints,
  });
});

export default router;
