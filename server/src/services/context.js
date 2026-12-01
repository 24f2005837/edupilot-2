import db from '../db.js';
import { ROADMAPS } from '../data/roadmaps.js';
import {
  attendancePercent, attendanceAdvice, freeSlots, dayName, daysUntil, isoDate,
  lastNDays, streak, consistency, round1, toMinutes,
} from './calc.js';

export function roadmapFor(student) {
  const track = ROADMAPS[student.career_goal] ? student.career_goal : 'web-developer';
  const rm = ROADMAPS[track];
  const rows = db
    .prepare('SELECT milestone_id, mastery, completed FROM roadmap_progress WHERE student_id = ? AND track = ?')
    .all(student.id, track);
  const progress = Object.fromEntries(rows.map((r) => [r.milestone_id, r]));
  const milestones = rm.milestones.map((m) => ({
    ...m,
    mastery: progress[m.id]?.mastery ?? 0,
    completed: !!progress[m.id]?.completed,
  }));
  const overall = Math.round(milestones.reduce((s, m) => s + m.mastery, 0) / milestones.length);
  const done = milestones.filter((m) => m.completed).length;
  const next = milestones.find((m) => !m.completed) || null;
  return { track, title: rm.title, milestones, overall, done, total: milestones.length, next };
}

/** Everything the dashboard / analytics / mentor need, computed from stored data. */
export function buildContext(student, now = new Date()) {
  const today = dayName(now);
  const timetable = db
    .prepare('SELECT * FROM timetable WHERE student_id = ? ORDER BY start_time')
    .all(student.id);
  const todaysClasses = timetable.filter((c) => c.day === today);

  const slots = freeSlots({ start: student.day_start, end: student.day_end }, todaysClasses);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const upcomingSlots = slots
    .filter((s) => toMinutes(s.end) > nowMin)
    .map((s) => {
      const start = Math.max(toMinutes(s.start), nowMin);
      const startStr = `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`;
      return { ...s, start: startStr, minutes: toMinutes(s.end) - start };
    })
    .filter((s) => s.minutes >= 30);

  const tasks = db
    .prepare('SELECT * FROM tasks WHERE student_id = ? ORDER BY completed, due_date IS NULL, due_date')
    .all(student.id)
    .map((t) => ({ ...t, completed: !!t.completed, daysLeft: daysUntil(t.due_date, now) }));
  const pending = tasks.filter((t) => !t.completed);

  const attendance = db
    .prepare('SELECT * FROM attendance WHERE student_id = ? ORDER BY subject')
    .all(student.id)
    .map((a) => ({ ...a, percent: attendancePercent(a.attended, a.total), ...attendanceAdvice(a.attended, a.total) }));
  const avgAttendance = attendance.filter((a) => a.total).length
    ? Math.round(attendance.filter((a) => a.total).reduce((s, a) => s + a.percent, 0) / attendance.filter((a) => a.total).length)
    : null;

  const logs = db.prepare('SELECT date, hours FROM study_logs WHERE student_id = ? ORDER BY date').all(student.id);
  const week = lastNDays(logs, 7, now);
  const weekHours = round1(week.reduce((s, d) => s + d.hours, 0));
  const todayHours = week[week.length - 1].hours;

  const roadmap = roadmapFor(student);
  const cons = consistency(week, student.daily_target);

  // Readiness = 40% roadmap + 30% study consistency + 30% attendance (or consistency if no attendance yet).
  const readiness = Math.round(0.4 * roadmap.overall + 0.3 * cons + 0.3 * (avgAttendance ?? cons));

  const weekAgo = new Date(now);
  weekAgo.setDate(weekAgo.getDate() - 6);
  const tasksDoneThisWeek = tasks.filter((t) => t.completed && t.completed_at && t.completed_at.slice(0, 10) >= isoDate(weekAgo)).length;

  return {
    now,
    today,
    date: isoDate(now),
    student,
    timetable,
    todaysClasses,
    freeSlots: slots,
    upcomingSlots,
    tasks,
    assignments: pending.filter((t) => t.type === 'assignment' || t.type === 'todo'),
    exams: pending.filter((t) => t.type === 'exam' && (t.daysLeft === null || t.daysLeft >= 0)),
    projects: pending.filter((t) => t.type === 'project'),
    attendance,
    avgAttendance,
    lowAttendance: attendance.filter((a) => a.total && a.percent < 75),
    week,
    weekHours,
    todayHours,
    streak: streak(logs, now),
    consistency: cons,
    readiness,
    tasksDoneThisWeek,
    tasksDoneTotal: tasks.filter((t) => t.completed).length,
    roadmap,
  };
}
