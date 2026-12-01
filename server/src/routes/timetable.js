import { Router } from 'express';
import multer from 'multer';
import db, { requireStudent, transaction } from '../db.js';
import { DAYS } from '../services/calc.js';
import { cleanRows } from '../services/timetableParser.js';
import { extractFromFile } from '../services/extract.js';
import { extractTimetableWithGemini, getGeminiKey } from '../services/gemini.js';

const router = Router();
const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    ALLOWED.includes(file.mimetype) ? cb(null, true) : cb(new Error('Upload a PDF, PNG, JPG or WEBP file.')),
});

const sortRows = (rows) =>
  rows.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start_time.localeCompare(b.start_time));

router.use(requireStudent);

router.get('/', (req, res) => {
  res.json(sortRows(db.prepare('SELECT * FROM timetable WHERE student_id = ?').all(req.student.id)));
});

/** Add one class (manual entry). */
router.post('/', (req, res) => {
  const [row] = cleanRows([req.body]);
  if (!row) return res.status(400).json({ error: 'Day, subject and a valid start/end time (end after start) are required.' });
  const info = db
    .prepare('INSERT INTO timetable (student_id, day, subject, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?)')
    .run(req.student.id, row.day, row.subject, row.start_time, row.end_time, row.room);
  ensureAttendanceRows(req.student.id);
  res.status(201).json({ id: info.lastInsertRowid, ...row });
});

router.put('/:id', (req, res) => {
  const [row] = cleanRows([req.body]);
  if (!row) return res.status(400).json({ error: 'Invalid class details.' });
  const r = db
    .prepare('UPDATE timetable SET day=?, subject=?, start_time=?, end_time=?, room=? WHERE id=? AND student_id=?')
    .run(row.day, row.subject, row.start_time, row.end_time, row.room, req.params.id, req.student.id);
  if (!r.changes) return res.status(404).json({ error: 'Class not found' });
  ensureAttendanceRows(req.student.id);
  res.json({ id: Number(req.params.id), ...row });
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM timetable WHERE id=? AND student_id=?').run(req.params.id, req.student.id);
  res.status(204).end();
});

/**
 * Step 1 of import: read the file and return the rows found. Nothing is saved here –
 * the student reviews/edits the rows on screen, then calls POST /bulk.
 */
router.post('/import', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });
  const key = getGeminiKey(req.student.id);
  const useAi = key && req.query.ai !== '0';
  try {
    if (useAi) {
      try {
        const raw = await extractTimetableWithGemini(key, req.file.buffer, req.file.mimetype);
        const rows = sortRows(cleanRows(raw));
        if (rows.length) return res.json({ rows, method: 'gemini', layout: 'ai', warnings: [] });
      } catch (err) {
        console.warn('[import] Gemini failed, falling back to local reader:', err.message);
      }
    }
    const result = await extractFromFile(req.file.buffer, req.file.mimetype);
    const rows = sortRows(cleanRows(result.rows));
    if (!rows.length && !result.scanned) {
      result.warnings.push('No classes could be read from this file. Try a clearer image, or add the classes manually below.');
    }
    if (useAi) result.warnings.unshift('Gemini could not read this file, so the built-in reader was used.');
    res.json({ ...result, rows });
  } catch (err) {
    console.error('[import]', err);
    res.status(422).json({ error: `Could not read the file: ${err.message}` });
  }
});

/** Step 2 of import: save the reviewed rows (replace the whole timetable, or append). */
router.post('/bulk', (req, res) => {
  const rows = cleanRows(req.body.rows);
  const mode = req.body.mode === 'append' ? 'append' : 'replace';
  const invalid = (req.body.rows?.length || 0) - rows.length;
  if (invalid > 0) return res.status(400).json({ error: `${invalid} row(s) are incomplete or have an end time before the start time. Fix them before saving.` });
  if (!rows.length && mode === 'append') return res.status(400).json({ error: 'No rows to add.' });
  transaction(() => {
    if (mode === 'replace') db.prepare('DELETE FROM timetable WHERE student_id = ?').run(req.student.id);
    const ins = db.prepare('INSERT INTO timetable (student_id, day, subject, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?)');
    for (const r of rows) ins.run(req.student.id, r.day, r.subject, r.start_time, r.end_time, r.room);
  });
  ensureAttendanceRows(req.student.id);
  res.json({ saved: rows.length, mode });
});

/** Every subject in the timetable gets an attendance row so it can be tracked. */
function ensureAttendanceRows(studentId) {
  const subjects = db.prepare('SELECT DISTINCT subject FROM timetable WHERE student_id = ?').all(studentId);
  const ins = db.prepare('INSERT OR IGNORE INTO attendance (student_id, subject, attended, total) VALUES (?, ?, 0, 0)');
  for (const { subject } of subjects) ins.run(studentId, subject);
}

router.use((err, _req, res, _next) => res.status(400).json({ error: err.message }));

export default router;
