import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.EDUPILOT_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

// Node's built-in SQLite (Node 22.13+): no native packages to compile.
const db = new DatabaseSync(process.env.EDUPILOT_DB || path.join(dataDir, 'edupilot.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

/** Run fn inside a transaction (node:sqlite has no .transaction() helper). */
export function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

db.exec(`
CREATE TABLE IF NOT EXISTS students (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  college         TEXT DEFAULT '',
  branch          TEXT DEFAULT '',
  year            TEXT DEFAULT '',
  career_goal     TEXT NOT NULL DEFAULT 'web-developer',
  daily_target    REAL NOT NULL DEFAULT 2,
  day_start       TEXT NOT NULL DEFAULT '08:00',
  day_end         TEXT NOT NULL DEFAULT '21:00',
  created_at      TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS timetable (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  day         TEXT NOT NULL,          -- Monday..Sunday
  subject     TEXT NOT NULL,
  start_time  TEXT NOT NULL,          -- HH:MM (24h)
  end_time    TEXT NOT NULL,
  room        TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS attendance (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject     TEXT NOT NULL,
  attended    INTEGER NOT NULL DEFAULT 0,
  total       INTEGER NOT NULL DEFAULT 0,
  UNIQUE (student_id, subject)
);

CREATE TABLE IF NOT EXISTS tasks (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id    INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  type          TEXT NOT NULL DEFAULT 'assignment',   -- assignment | exam | project | todo
  subject       TEXT DEFAULT '',
  due_date      TEXT,                                  -- YYYY-MM-DD
  completed     INTEGER NOT NULL DEFAULT 0,
  completed_at  TEXT
);

CREATE TABLE IF NOT EXISTS roadmap_progress (
  student_id    INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  track         TEXT NOT NULL,
  milestone_id  TEXT NOT NULL,
  mastery       INTEGER NOT NULL DEFAULT 0,
  completed     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, track, milestone_id)
);

CREATE TABLE IF NOT EXISTS study_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,           -- YYYY-MM-DD
  hours       REAL NOT NULL,
  UNIQUE (student_id, date)
);

CREATE TABLE IF NOT EXISTS settings (
  student_id        INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  reminders_on      INTEGER NOT NULL DEFAULT 1,
  weekly_digest_on  INTEGER NOT NULL DEFAULT 1,
  reminder_time     TEXT NOT NULL DEFAULT '19:00',
  theme             TEXT NOT NULL DEFAULT 'light',
  gemini_key        TEXT
);
`);

/**
 * Edupilot is a single-student app (no login yet – see "Future scope" in the report).
 * Every route works with the first student row.
 */
export function currentStudent() {
  return db.prepare('SELECT * FROM students ORDER BY id LIMIT 1').get() || null;
}

export function requireStudent(req, res, next) {
  const s = currentStudent();
  if (!s) return res.status(404).json({ error: 'No profile yet. Complete Student Setup first.' });
  req.student = s;
  next();
}

export default db;
