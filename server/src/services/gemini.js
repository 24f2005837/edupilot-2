// Optional Google Gemini integration. Every caller has a non-AI fallback,
// so the app keeps working without a key or when the API is unreachable.
import db from '../db.js';

const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/** Key from Settings (stored server-side only), else from the environment. */
export function getGeminiKey(studentId) {
  const row = studentId ? db.prepare('SELECT gemini_key FROM settings WHERE student_id = ?').get(studentId) : null;
  return row?.gemini_key || process.env.GEMINI_API_KEY || null;
}

async function callGemini(key, body) {
  const res = await fetch(`${BASE}/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Gemini API error ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!out) throw new Error('Gemini returned an empty response');
  return out;
}

/** Plain text generation with an optional chat history [{role:'user'|'model', text}]. */
export function generateText(key, { system, prompt, history = [] }) {
  const contents = [
    ...history.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] })),
    { role: 'user', parts: [{ text: prompt }] },
  ];
  return callGemini(key, {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
  });
}

/** Read a timetable from an image or PDF and return rows as JSON. */
export async function extractTimetableWithGemini(key, buffer, mimeType) {
  const prompt = `You are reading a college class timetable. Extract every class session.
Return ONLY a JSON array, no prose. Each item:
{"day": "Monday".."Sunday", "subject": string, "start_time": "HH:MM" (24-hour), "end_time": "HH:MM" (24-hour), "room": string or ""}
Rules:
- Skip breaks, lunch, recess and empty cells.
- If a session spans multiple periods, return one item covering the full time.
- If times are like "9-10" in the afternoon context (e.g. 1-2, 2-3), convert to 24-hour (13:00-14:00).
- Expand abbreviated day names (MON -> Monday).`;
  const text = await callGemini(key, {
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data: buffer.toString('base64') } }, { text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json' },
  });
  const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const parsed = JSON.parse(cleaned);
  return Array.isArray(parsed) ? parsed : parsed.entries || parsed.timetable || [];
}

/** Quick check used by Settings → "Test key". */
export async function testKey(key) {
  await generateText(key, { prompt: 'Reply with the single word OK.' });
  return true;
}
