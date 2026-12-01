// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attendancePercent, attendanceAdvice, freeSlots, consistency, streak } from '../src/services/calc.js';
import { parseList, findRanges, cleanRows, normalizeDay } from '../src/services/timetableParser.js';
import { extractFromFile } from '../src/services/extract.js';

const samples = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'samples');

test('attendance percentage matches the report (22/24 -> 92%)', () => {
  assert.equal(attendancePercent(22, 24), 92);
  assert.equal(attendancePercent(21, 24), 88);
  assert.equal(attendancePercent(20, 24), 83);
  assert.equal(attendancePercent(0, 0), 0);
});

test('attendance advice', () => {
  assert.deepEqual(attendanceAdvice(22, 24), { canMiss: 5, mustAttend: 0 });
  assert.deepEqual(attendanceAdvice(10, 20), { canMiss: 0, mustAttend: 20 });
});

test('free slots match the report (8–9, 10–11, 12–21)', () => {
  const slots = freeSlots({ start: '08:00', end: '21:00' }, [
    { start_time: '09:00', end_time: '10:00' },
    { start_time: '11:00', end_time: '12:00' },
  ]);
  assert.deepEqual(slots.map((s) => [s.start, s.end]), [['08:00', '09:00'], ['10:00', '11:00'], ['12:00', '21:00']]);
});

test('consistency and streak', () => {
  const week = [2, 2, 1, 0, 2, 2, 2].map((hours) => ({ hours }));
  assert.equal(consistency(week, 2), 79);
  const today = new Date('2026-12-01T10:00:00');
  const logs = [{ date: '2026-11-29', hours: 1 }, { date: '2026-11-30', hours: 2 }, { date: '2026-12-01', hours: 1 }];
  assert.equal(streak(logs, today), 3);
});

test('time range parsing handles common formats', () => {
  const r = (s) => findRanges(s).map((x) => `${x.start}-${x.end}`);
  assert.deepEqual(r('09:00-10:00'), ['09:00-10:00']);
  assert.deepEqual(r('9.00 to 10.00'), ['09:00-10:00']);
  assert.deepEqual(r('1:00-2:00'), ['13:00-14:00']);
  assert.deepEqual(r('10:00 AM - 11:00 AM'), ['10:00-11:00']);
  assert.deepEqual(r('11-12'), ['11:00-12:00']);
  assert.deepEqual(r('12:00-1:00'), ['12:00-13:00']);
});

test('day names, including OCR slips', () => {
  assert.equal(normalizeDay('MON'), 'Monday');
  assert.equal(normalizeDay('Thurs.'), 'Thursday');
  assert.equal(normalizeDay('Mondav'), 'Monday');
  assert.equal(normalizeDay('Monitoring'), null);
});

test('list layout', () => {
  const rows = parseList(['Monday', '09:00 - 10:00 Data Structures (Room 201)', 'TUE 2-4 Web Lab', 'Wed 9:00-10:00 Lunch']);
  assert.deepEqual(rows, [
    { day: 'Monday', subject: 'Data Structures', start_time: '09:00', end_time: '10:00', room: 'Room 201' },
    { day: 'Tuesday', subject: 'Web Lab', start_time: '14:00', end_time: '16:00', room: '' },
  ]);
});

test('cleanRows drops invalid rows', () => {
  const rows = cleanRows([
    { day: 'mon', subject: 'OS', start_time: '9:00', end_time: '10:00' },
    { day: 'Funday', subject: 'X', start_time: '09:00', end_time: '10:00' },
    { day: 'Tuesday', subject: 'Y', start_time: '11:00', end_time: '10:00' },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].start_time, '09:00');
});

test('grid PDF sample is read correctly', async () => {
  const r = await extractFromFile(fs.readFileSync(path.join(samples, 'timetable_grid.pdf')), 'application/pdf');
  assert.equal(r.rows.length, 25);
  assert.ok(r.rows.some((x) => x.day === 'Monday' && x.subject === 'Java Lab' && x.start_time === '13:00' && x.end_time === '15:00'));
  assert.ok(!r.rows.some((x) => /lunch/i.test(x.subject)));
});

test('list PDF sample is read correctly', async () => {
  const r = await extractFromFile(fs.readFileSync(path.join(samples, 'timetable_list.pdf')), 'application/pdf');
  assert.equal(r.rows.length, 5);
});

test('timetable photo is read with OCR', { timeout: 60000 }, async () => {
  const r = await extractFromFile(fs.readFileSync(path.join(samples, 'timetable_photo.png')), 'image/png');
  assert.ok(r.rows.length >= 18, `expected ~20 rows, got ${r.rows.length}`);
  assert.ok(r.rows.some((x) => x.day === 'Monday' && x.subject === 'DSA' && x.start_time === '09:00'));
});
