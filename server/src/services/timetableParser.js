// Turns positioned words (from a PDF's text layer or from OCR) into timetable rows.
//
// Supported layouts:
//   1. Grid, days as rows:     |      | 9:00-10:00 | 10:00-11:00 | ...
//                              | MON  | DSA        | DBMS        | ...
//   2. Grid, days as columns:  |            | Monday | Tuesday | ...
//                              | 9:00-10:00 | DSA    | OS      | ...
//   3. List:                   Monday 09:00-10:00 Data Structures Room 201
//                              (or a "Monday" heading followed by "09:00 - 10:00 DSA" lines)
//
// The result is always shown to the student for review before saving, because no
// parser (or OCR engine) gets every timetable right.

import { DAYS, toHHMM } from './calc.js';

const DAY_RE = /^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|rsday|urday)?\.?$/i;
const SKIP_RE = /^(break|lunch|recess|free|short break|tea break|lunch break|-+|—+|x|nil|na|n\/a)$/i;
const TIME = String.raw`(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?`;
const RANGE_RE = new RegExp(String.raw`${TIME}\s*(?:-|–|—|to)\s*${TIME}`, 'gi');
const SINGLE_TIME_RE = /\b(\d{1,2})[:.](\d{2})\s*(am|pm)?\b/gi;
const ROOM_RE = /\b((?:room|rm|lab|lh|hall|cr|block)\s*[-:#.]?\s*[a-z]?\d+[a-z]?|[a-z]-?\d{3})\b/i;

function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

export function normalizeDay(token, fuzzy = true) {
  const t = String(token).trim();
  const m = t.match(DAY_RE);
  if (m) {
    const key = m[1].slice(0, 3).toLowerCase();
    return DAYS.find((d) => d.toLowerCase().startsWith(key)) || null;
  }
  // Tolerate small OCR slips such as "Mondav" or "Tuesdav" (full day names only).
  if (!fuzzy) return null;
  const w = t.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length < 6 || w.length > 10) return null;
  return DAYS.find((d) => editDistance(w, d.toLowerCase()) <= 1) || null;
}

/** Convert hour/min/ampm to minutes. Without am/pm, 1–7 o'clock is treated as afternoon (13–19h). */
function toMins(h, m, ampm) {
  let hour = Number(h);
  const min = Number(m || 0);
  if (hour > 23 || min > 59) return null;
  const ap = ampm ? ampm.replace(/\./g, '').toLowerCase() : null;
  if (ap === 'pm' && hour < 12) hour += 12;
  else if (ap === 'am' && hour === 12) hour = 0;
  else if (!ap && hour >= 1 && hour <= 7) hour += 12;
  return hour * 60 + min;
}

function rangeFromMatch(m) {
  // When only the end has am/pm ("9-10 am"), apply it to the start too.
  const startAp = m[3] || (m[6] && Number(m[1]) <= Number(m[4]) ? m[6] : null);
  let s = toMins(m[1], m[2], startAp);
  let e = toMins(m[4], m[5], m[6]);
  if (s == null || e == null) return null;
  if (e <= s && e + 12 * 60 > s && e < 12 * 60) e += 12 * 60;
  if (e <= s || e - s > 6 * 60) return null;
  return { start: toHHMM(s), end: toHHMM(e) };
}

export function findRanges(text) {
  const out = [];
  for (const m of String(text).matchAll(RANGE_RE)) {
    // Avoid treating dates ("12-03") or room numbers as times: require a ':'/'.' or am/pm somewhere,
    // or small whole hours (e.g. "9-10").
    const raw = m[0];
    const looksLikeTime = /[:.]|am|pm/i.test(raw) || (Number(m[1]) <= 12 && Number(m[4]) <= 12);
    if (!looksLikeTime) continue;
    const r = rangeFromMatch(m);
    if (r) out.push({ ...r, index: m.index, length: raw.length });
  }
  return out;
}

function splitSubjectRoom(text) {
  let t = text.replace(/\s+/g, ' ').trim();
  let room = '';
  const paren = t.match(/\(([^)]*)\)\s*$/);
  if (paren && /\d/.test(paren[1])) {
    room = paren[1].trim();
    t = t.slice(0, paren.index).trim();
  } else {
    const r = t.match(ROOM_RE);
    if (r && t.length > r[0].length) {
      room = r[0].trim();
      t = (t.slice(0, r.index) + t.slice(r.index + r[0].length)).trim();
    }
  }
  t = t.replace(/^[-–—:,|]+|[-–—:,|]+$/g, '').trim();
  return { subject: t, room };
}

// ---------- token helpers ----------

/** Group tokens into lines by vertical position. Tokens: {text, x, y, w, h} with y growing downward. */
export function groupLines(tokens) {
  const sorted = tokens.filter((t) => t.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const heights = sorted.map((t) => t.h).filter(Boolean).sort((a, b) => a - b);
  const tol = Math.max(3, (heights[Math.floor(heights.length / 2)] || 10) * 0.55);
  const lines = [];
  for (const t of sorted) {
    const cy = t.y + t.h / 2;
    const line = lines.find((l) => Math.abs(l.cy - cy) <= tol);
    if (line) {
      line.tokens.push(t);
      line.cy = (line.cy * (line.tokens.length - 1) + cy) / line.tokens.length;
    } else lines.push({ cy, tokens: [t] });
  }
  for (const l of lines) {
    l.tokens.sort((a, b) => a.x - b.x);
    // Build the line string and remember where each token starts, so regex matches map back to x.
    let s = '';
    l.offsets = [];
    for (const t of l.tokens) {
      if (s) s += ' ';
      l.offsets.push(s.length);
      s += t.text;
    }
    l.text = s;
  }
  return lines.sort((a, b) => a.cy - b.cy);
}

function xAtIndex(line, idx, end = false) {
  let k = 0;
  for (let i = 0; i < line.offsets.length; i++) if (line.offsets[i] <= idx) k = i;
  const t = line.tokens[k];
  return end ? t.x + t.w : t.x;
}

/** Ranges found on a line, each with the horizontal centre of the text that matched. */
function rangesWithX(line) {
  return findRanges(line.text).map((r) => {
    const x0 = xAtIndex(line, r.index);
    const x1 = xAtIndex(line, r.index + r.length - 1, true);
    return { ...r, cx: (x0 + x1) / 2 };
  });
}

function singleTimesWithX(line) {
  if (findRanges(line.text).length) return [];
  const out = [];
  for (const m of line.text.matchAll(SINGLE_TIME_RE)) {
    const mins = toMins(m[1], m[2], m[3]);
    if (mins == null) continue;
    const x0 = xAtIndex(line, m.index);
    const x1 = xAtIndex(line, m.index + m[0].length - 1, true);
    out.push({ mins, cx: (x0 + x1) / 2 });
  }
  return out;
}

/** Column boundaries from column centres: each column owns the space up to the midpoint with its neighbours. */
function columnsFromCenters(cols) {
  return cols.map((c, i) => {
    const prev = cols[i - 1];
    const next = cols[i + 1];
    const half = next ? (next.cx - c.cx) / 2 : prev ? (c.cx - prev.cx) / 2 : 50;
    const halfPrev = prev ? (c.cx - prev.cx) / 2 : half;
    return { ...c, left: c.cx - halfPrev, right: c.cx + half };
  });
}

function mergeAdjacent(rows) {
  const out = [];
  const sorted = [...rows].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start_time.localeCompare(b.start_time));
  for (const r of sorted) {
    const prev = out[out.length - 1];
    if (prev && prev.day === r.day && prev.subject.toLowerCase() === r.subject.toLowerCase() && prev.end_time === r.start_time && (prev.room || '') === (r.room || '')) {
      prev.end_time = r.end_time;
    } else out.push({ ...r });
  }
  return out;
}

function cellText(tokens) {
  return groupLines(tokens).map((l) => l.text).join(' ').trim();
}

// ---------- layout 1: days as rows ----------
function parseDaysAsRows(lines) {
  const dayLines = lines
    .map((l, i) => ({ i, day: normalizeDay(l.tokens[0].text) }))
    .filter((d) => d.day);
  if (dayLines.length < 2) return null;

  // Header = the line above the first day row with the most time columns.
  const firstDayIdx = dayLines[0].i;
  let header = null;
  for (let i = 0; i < firstDayIdx; i++) {
    const ranges = rangesWithX(lines[i]);
    if (ranges.length >= 2 && (!header || ranges.length > header.length)) header = ranges;
  }
  if (!header) {
    for (let i = 0; i < firstDayIdx; i++) {
      const singles = singleTimesWithX(lines[i]);
      if (singles.length >= 3) {
        header = singles.map((s, k) => {
          const end = singles[k + 1] ? singles[k + 1].mins : s.mins + 60;
          return { start: toHHMM(s.mins), end: toHHMM(end), cx: s.cx };
        });
        break;
      }
    }
  }
  if (!header) return null;

  const cols = columnsFromCenters(header.sort((a, b) => a.cx - b.cx));
  const rows = [];
  for (let k = 0; k < dayLines.length; k++) {
    const { i, day } = dayLines[k];
    const endLine = k + 1 < dayLines.length ? dayLines[k + 1].i : lines.length;
    const dayLabel = lines[i].tokens[0];
    const bandTokens = lines.slice(i, endLine).flatMap((l) => l.tokens).filter((t) => t !== dayLabel);
    for (const col of cols) {
      const inCol = bandTokens.filter((t) => {
        const cx = t.x + t.w / 2;
        return cx >= col.left && cx < col.right;
      });
      if (!inCol.length) continue;
      const text = cellText(inCol);
      if (!text || SKIP_RE.test(text) || findRanges(text).length) continue;
      const { subject, room } = splitSubjectRoom(text);
      if (!subject || SKIP_RE.test(subject)) continue;
      rows.push({ day, subject, start_time: col.start, end_time: col.end, room });
    }
  }
  return rows.length ? mergeAdjacent(rows) : null;
}

// ---------- layout 2: days as columns ----------
function parseDaysAsColumns(lines) {
  const headerIdx = lines.findIndex((l) => l.tokens.filter((t) => normalizeDay(t.text)).length >= 3);
  if (headerIdx < 0) return null;
  const dayCols = columnsFromCenters(
    lines[headerIdx].tokens
      .filter((t) => normalizeDay(t.text))
      .map((t) => ({ day: normalizeDay(t.text), cx: t.x + t.w / 2 }))
      .sort((a, b) => a.cx - b.cx),
  );
  const timeRows = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const first = rangesWithX(lines[i])[0];
    if (first && first.cx < dayCols[0].left) timeRows.push({ i, ...first });
  }
  if (timeRows.length < 2) return null;

  const rows = [];
  for (let k = 0; k < timeRows.length; k++) {
    const tr = timeRows[k];
    const endLine = k + 1 < timeRows.length ? timeRows[k + 1].i : lines.length;
    const band = lines.slice(tr.i, endLine).flatMap((l) => l.tokens).filter((t) => t.x + t.w / 2 >= dayCols[0].left);
    for (const col of dayCols) {
      const inCol = band.filter((t) => {
        const cx = t.x + t.w / 2;
        return cx >= col.left && cx < col.right;
      });
      const text = cellText(inCol);
      if (!text || SKIP_RE.test(text)) continue;
      const { subject, room } = splitSubjectRoom(text);
      if (!subject || SKIP_RE.test(subject)) continue;
      rows.push({ day: col.day, subject, start_time: tr.start, end_time: tr.end, room });
    }
  }
  return rows.length ? mergeAdjacent(rows) : null;
}

// ---------- layout 3: list ----------
export function parseList(textLines) {
  const rows = [];
  let currentDay = null;
  for (const raw of textLines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const words = line.split(' ');
    const lead = normalizeDay(words[0].replace(/[:,]$/, ''));
    const ranges = findRanges(line);
    if (lead && !ranges.length && words.length <= 2) {
      currentDay = lead; // a "Monday" heading
      continue;
    }
    const day = lead || currentDay;
    if (!day || !ranges.length) continue;
    // Several sessions on one line: "MON 9-10 DSA 10-11 DBMS"
    for (let k = 0; k < ranges.length; k++) {
      const r = ranges[k];
      const after = line.slice(r.index + r.length, ranges[k + 1]?.index ?? line.length);
      let text = after;
      if (!/[a-z]/i.test(after) && k === 0) text = line.slice(0, r.index); // "Data Structures 09:00-10:00"
      const tw = text.trim().split(' ');
      if (tw[0] && normalizeDay(tw[0].replace(/[:,]$/, ''))) text = tw.slice(1).join(' ');
      const { subject, room } = splitSubjectRoom(text.replace(/^[\s:|,-]+/, ''));
      if (!subject || SKIP_RE.test(subject)) continue;
      rows.push({ day, subject, start_time: r.start, end_time: r.end, room });
    }
  }
  return rows.length ? mergeAdjacent(rows) : null;
}

/**
 * Main entry. tokens = [{text, x, y, w, h}] for ONE page (y grows downward).
 * Returns { rows, layout }.
 */
export function parseTokens(tokens) {
  const lines = groupLines(tokens);
  const attempts = [
    ['grid (days as rows)', () => parseDaysAsRows(lines)],
    ['grid (days as columns)', () => parseDaysAsColumns(lines)],
    ['list', () => parseList(lines.map((l) => l.text))],
  ];
  let best = { rows: [], layout: 'none' };
  for (const [layout, fn] of attempts) {
    const rows = fn() || [];
    if (rows.length > best.rows.length) best = { rows, layout };
  }
  return best;
}

/** Validate/clean rows coming from any source (parser, Gemini or the manual form). */
export function cleanRows(rows) {
  const out = [];
  for (const r of rows || []) {
    const day = normalizeDay(r.day, false) || DAYS.find((d) => d.toLowerCase() === String(r.day).toLowerCase());
    const subject = String(r.subject || '').trim();
    const tm = /^([01]?\d|2[0-3]):([0-5]\d)$/;
    const start = String(r.start_time || '').trim();
    const end = String(r.end_time || '').trim();
    if (!day || !subject || !tm.test(start) || !tm.test(end)) continue;
    const pad = (t) => t.padStart(5, '0');
    if (pad(end) <= pad(start)) continue;
    out.push({ day, subject: subject.slice(0, 80), start_time: pad(start), end_time: pad(end), room: String(r.room || '').trim().slice(0, 30) });
  }
  return out;
}
