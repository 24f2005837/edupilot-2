import { Router } from 'express';
import { requireStudent } from '../db.js';
import { buildContext } from '../services/context.js';
import { buildPlan, chatReply, contextSummary, MENTOR_SYSTEM } from '../services/mentor.js';
import { generateText, getGeminiKey } from '../services/gemini.js';

const router = Router();
router.use(requireStudent);

/** "Generate My AI Plan" – built-in plan always; Gemini adds a short written briefing when available. */
router.post('/plan', async (req, res) => {
  const ctx = buildContext(req.student);
  const plan = buildPlan(ctx);
  const key = getGeminiKey(req.student.id);
  if (key) {
    try {
      const planText = plan.items.map((i) => `${i.start}-${i.end}: ${i.activity} (${i.reason})`).join('\n') || 'no blocks scheduled';
      plan.aiNote = await generateText(key, {
        system: MENTOR_SYSTEM,
        prompt: `${contextSummary(ctx)}\n\nDraft schedule for the rest of today:\n${planText}\n\nWrite a short, motivating 3–4 sentence briefing for the student about today. Mention the single most important thing to do first. Do not repeat the full schedule.`,
      });
      plan.source = 'gemini';
    } catch (err) {
      console.warn('[plan] Gemini failed:', err.message);
    }
  }
  res.json(plan);
});

router.post('/chat', async (req, res) => {
  const message = String(req.body.message || '').trim().slice(0, 1000);
  if (!message) return res.status(400).json({ error: 'Message is empty' });
  const history = Array.isArray(req.body.history) ? req.body.history.slice(-10) : [];
  const ctx = buildContext(req.student);
  const key = getGeminiKey(req.student.id);
  if (key) {
    try {
      const reply = await generateText(key, {
        system: `${MENTOR_SYSTEM}\n\nStudent data:\n${contextSummary(ctx)}`,
        prompt: message,
        history: history.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', text: String(m.text).slice(0, 2000) })),
      });
      return res.json({ reply, source: 'gemini' });
    } catch (err) {
      console.warn('[chat] Gemini failed, using built-in mentor:', err.message);
    }
  }
  res.json({ reply: chatReply(ctx, message), source: 'built-in' });
});

export default router;
