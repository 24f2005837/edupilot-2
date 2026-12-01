// Derived values used across the dashboard, analytics and mentor.
// All of these are calculated from stored data when a page loads – nothing here is stored.

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
};

export const toHHMM = (mins) =>
  `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

export const to12h = (hhmm) => {
  const mins = toMinutes(hhmm);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
};

/** Local date as YYYY-MM-DD (avoids the UTC shift of toISOString). */
export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const dayName = (d = new Date()) => DAYS[(d.getDay() + 6) % 7];

export const daysUntil = (dateStr, from = new Date()) => {
  if (!dateStr) return null;
  const a = new Date(isoDate(from) + 'T00:00:00');
  const b = new Date(dateStr + 'T00:00:00');
  return Math.round((b - a) / 86400000);
};

/** e.g. 22 of 24 -> 92 */
export function attendancePercent(attended, total) {
  if (!total) return 0;
  return Math.round((attended / total) * 100);
}

/**
 * How many more classes can be missed while staying at or above `limit`%,
 * or how many must be attended in a row to get back to it.
 */
export function attendanceAdvice(attended, total, limit = 75) {
  const p = limit / 100;
  if (!total) return { canMiss: 0, mustAttend: 0 };
  if (attended / total >= p) {
    return { canMiss: Math.floor((attended - p * total) / p), mustAttend: 0 };
  }
  return { canMiss: 0, mustAttend: Math.ceil((p * total - attended) / (1 - p)) };
}

/**
 * Gaps between classes inside the student's day window.
 * window = { start: '08:00', end: '21:00' }, classes = [{ start_time, end_time }]
 * Gaps shorter than `minMinutes` are ignored.
 */
export function freeSlots(window, classes, minMinutes = 30) {
  const start = toMinutes(window.start);
  const end = toMinutes(window.end);
  const sorted = [...classes]
    .map((c) => ({ s: toMinutes(c.start_time), e: toMinutes(c.end_time) }))
    .sort((a, b) => a.s - b.s);
  const slots = [];
  let cursor = start;
  for (const c of sorted) {
    if (c.s > cursor) slots.push([cursor, Math.min(c.s, end)]);
    cursor = Math.max(cursor, c.e);
  }
  if (cursor < end) slots.push([cursor, end]);
  return slots
    .filter(([s, e]) => e - s >= minMinutes)
    .map(([s, e]) => ({ start: toHHMM(s), end: toHHMM(e), minutes: e - s }));
}

/** Last `n` days (oldest first) with hours filled in from the logs. */
export function lastNDays(logs, n = 7, today = new Date()) {
  const byDate = Object.fromEntries(logs.map((l) => [l.date, l.hours]));
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = isoDate(d);
    out.push({ date: key, label: d.toLocaleDateString('en-US', { weekday: 'short' }), hours: byDate[key] || 0 });
  }
  return out;
}

/** Consecutive days with any study logged, ending today (or yesterday if today isn't logged yet). */
export function streak(logs, today = new Date()) {
  const studied = new Set(logs.filter((l) => l.hours > 0).map((l) => l.date));
  const d = new Date(today);
  if (!studied.has(isoDate(d))) d.setDate(d.getDate() - 1);
  let count = 0;
  while (studied.has(isoDate(d))) {
    count++;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

/** Average of min(hours / target, 1) across the last 7 days, as a percentage. */
export function consistency(week, target) {
  if (!target) return 0;
  const sum = week.reduce((s, d) => s + Math.min(d.hours / target, 1), 0);
  return Math.round((sum / week.length) * 100);
}

export const round1 = (n) => Math.round(n * 10) / 10;
