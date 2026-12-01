// Built-in mentor logic. Works with no API key. When a Gemini key is connected,
// the same context summary is sent to Gemini for a richer, conversational reply.
import { to12h, toMinutes, toHHMM } from './calc.js';

const DSA_NOTES = {
  array: 'Arrays: contiguous memory, O(1) index access, O(n) insert/delete in the middle. Key patterns: two pointers, sliding window, prefix sums, Kadane’s algorithm for max subarray.',
  string: 'Strings: treat like char arrays. Patterns: frequency counting with a hash map, two pointers for palindromes, sliding window for longest substring problems.',
  hash: 'Hashing: HashMap/HashSet give average O(1) lookup. Use them to count frequencies, detect duplicates and turn O(n²) pair searches into O(n) (e.g. Two Sum).',
  'linked list': 'Linked lists: nodes with next pointers. Learn reversal (iterative + recursive), fast/slow pointers (cycle detection, middle node) and merging two sorted lists.',
  stack: 'Stacks: LIFO. Used for balanced brackets, undo, expression evaluation and “next greater element” (monotonic stack).',
  queue: 'Queues: FIFO. Used in BFS and scheduling. A deque supports both ends — useful for sliding-window maximum.',
  recursion: 'Recursion: define a base case and a smaller sub-problem. Practise with factorial, power set, permutations, then backtracking (N-Queens, subsets).',
  'binary search': 'Binary search: O(log n) on sorted data. Template: lo, hi, mid; move one side each step. Also used on the “answer space” (e.g. minimum capacity to ship packages).',
  sort: 'Sorting: know merge sort (O(n log n), stable), quick sort (average O(n log n)), and when to use counting sort. Many problems become easy after sorting first.',
  tree: 'Trees: traversals (inorder, preorder, postorder, level-order). BST: left < root < right, so inorder gives sorted order. Practise height, diameter, LCA.',
  heap: 'Heaps / priority queues: O(log n) insert and remove-min/max. Use for top-K elements, merging K sorted lists and Dijkstra.',
  graph: 'Graphs: adjacency list representation. BFS for shortest path in unweighted graphs, DFS for connectivity/cycles, topological sort for dependencies, Dijkstra for weighted shortest paths.',
  'dynamic programming': 'Dynamic programming: overlapping sub-problems + optimal substructure. Start with recursion, add memoization, then convert to a table. Classics: climbing stairs, coin change, LIS, 0/1 knapsack, LCS.',
  dp: 'Dynamic programming: overlapping sub-problems + optimal substructure. Start with recursion, add memoization, then convert to a table. Classics: climbing stairs, coin change, LIS, 0/1 knapsack, LCS.',
  'big o': 'Big-O describes how time/space grows with input size. Common orders: O(1) < O(log n) < O(n) < O(n log n) < O(n²) < O(2ⁿ). Drop constants and lower-order terms.',
};

const DSA_ORDER = ['Arrays & Strings', 'Hashing', 'Two pointers & Sliding window', 'Linked Lists', 'Stacks & Queues', 'Recursion & Backtracking', 'Binary Search', 'Trees & BST', 'Heaps', 'Graphs', 'Dynamic Programming'];

const fmtSlot = (s) => `${to12h(s.start)}–${to12h(s.end)}`;
const fmtDue = (t) => (t.daysLeft === 0 ? 'today' : t.daysLeft === 1 ? 'tomorrow' : t.daysLeft < 0 ? `${-t.daysLeft} day(s) overdue` : `in ${t.daysLeft} days`);

/**
 * Daily plan: fill today's remaining free slots with the most important work first,
 * up to the student's daily study target.
 */
export function buildPlan(ctx) {
  const { student, upcomingSlots, assignments, exams, projects, roadmap, lowAttendance, todaysClasses, todayHours } = ctx;
  const targetMin = Math.max(0, Math.round((student.daily_target - todayHours) * 60));

  const queue = [];
  for (const t of assignments.filter((t) => t.daysLeft !== null && t.daysLeft <= 3))
    queue.push({ activity: `Finish “${t.title}”`, reason: `due ${fmtDue(t)}`, max: 90 });
  for (const e of exams.filter((e) => e.daysLeft !== null && e.daysLeft <= 7))
    queue.push({ activity: `Revise for ${e.title}`, reason: `exam ${fmtDue(e)}`, max: 60 });
  for (const t of assignments.filter((t) => t.daysLeft === null || t.daysLeft > 3).slice(0, 1))
    queue.push({ activity: `Start “${t.title}”`, reason: t.due_date ? `due ${fmtDue(t)}` : 'pending', max: 45 });
  for (const p of projects.slice(0, 1))
    queue.push({ activity: `Work on project: ${p.title}`, reason: p.due_date ? `deadline ${fmtDue(p)}` : 'active project', max: 60 });
  if (roadmap.next)
    queue.push({ activity: `${roadmap.title} roadmap – ${roadmap.next.title}`, reason: `${roadmap.next.mastery}% mastered so far`, max: 60 });
  queue.push({ activity: 'DSA practice – 2 problems', reason: 'daily consistency', max: 45 });

  const items = [];
  let remaining = targetMin;
  let qi = 0;
  for (const slot of upcomingSlots) {
    let cursor = toMinutes(slot.start);
    const end = toMinutes(slot.end);
    while (remaining >= 20 && qi < queue.length && end - cursor >= 20) {
      const q = queue[qi];
      const len = Math.min(q.max, end - cursor, remaining);
      items.push({ start: toHHMM(cursor), end: toHHMM(cursor + len), activity: q.activity, reason: q.reason });
      cursor += len + 10; // 10-minute break between blocks
      remaining -= len;
      qi++;
    }
    if (remaining < 20 || qi >= queue.length) break;
  }

  const tips = [];
  for (const a of lowAttendance)
    tips.push(`${a.subject} attendance is ${a.percent}% — attend the next ${a.mustAttend} class(es) in a row to get back to 75%.`);
  const urgentExam = exams.find((e) => e.daysLeft !== null && e.daysLeft <= 3);
  if (urgentExam) tips.push(`${urgentExam.title} is ${fmtDue(urgentExam)}. Prioritise revision over new topics.`);
  if (todayHours >= student.daily_target) tips.push(`You've already hit today's ${student.daily_target} h target. Anything extra is a bonus — rest is part of the plan.`);

  const classLine = todaysClasses.length
    ? `You have ${todaysClasses.length} class${todaysClasses.length > 1 ? 'es' : ''} today (${todaysClasses.map((c) => c.subject).join(', ')}).`
    : 'No classes today.';
  const slotLine = upcomingSlots.length
    ? `Free windows left: ${upcomingSlots.map(fmtSlot).join(', ')}.`
    : 'No free windows left today.';

  let summary = `${classLine} ${slotLine}`;
  if (!items.length && upcomingSlots.length && targetMin < 20) summary += ' Your study target for today is done.';
  else if (!items.length && !upcomingSlots.length) summary += ' Get some rest and pick up tomorrow.';
  else if (items.length) summary += ` Here's how to use them:`;

  return { title: 'Your Mentor’s Briefing for Today', summary, items, tips, source: 'built-in' };
}

/** Compact text description of the student's situation, used as Gemini context. */
export function contextSummary(ctx) {
  const { student, today, todaysClasses, upcomingSlots, assignments, exams, projects, attendance, roadmap, weekHours, streak, todayHours } = ctx;
  return [
    `Student: ${student.name}, ${student.year} ${student.branch}, ${student.college}.`,
    `Career goal: ${roadmap.title}. Roadmap ${roadmap.overall}% complete; next milestone: ${roadmap.next ? `${roadmap.next.title} (${roadmap.next.mastery}% mastery)` : 'all done'}.`,
    `Daily study target: ${student.daily_target} h. Studied today: ${todayHours} h. This week: ${weekHours} h. Streak: ${streak} days.`,
    `Today is ${today}, current time ${toHHMM(ctx.now.getHours() * 60 + ctx.now.getMinutes())}.`,
    `Today's classes: ${todaysClasses.map((c) => `${c.subject} ${c.start_time}-${c.end_time}`).join('; ') || 'none'}.`,
    `Remaining free slots today: ${upcomingSlots.map((s) => `${s.start}-${s.end}`).join(', ') || 'none'}.`,
    `Pending assignments: ${assignments.map((t) => `${t.title}${t.due_date ? ` (due ${t.due_date})` : ''}`).join('; ') || 'none'}.`,
    `Upcoming exams: ${exams.map((t) => `${t.title} (${t.due_date})`).join('; ') || 'none'}.`,
    `Projects: ${projects.map((t) => `${t.title}${t.due_date ? ` (due ${t.due_date})` : ''}`).join('; ') || 'none'}.`,
    `Attendance: ${attendance.map((a) => `${a.subject} ${a.percent}% (${a.attended}/${a.total})`).join('; ') || 'not tracked'}.`,
  ].join('\n');
}

export const MENTOR_SYSTEM = `You are Edupilot, a friendly academic and career mentor for an Indian engineering college student.
Be concise and practical (under 180 words unless asked for detail). Use the student's real data below; never invent classes, deadlines or numbers.
For DSA questions, explain clearly with a small example. Use plain text with short bullet points where helpful.`;

/** Rule-based chat used when no Gemini key is connected (or Gemini fails). */
export function chatReply(ctx, message) {
  const q = message.toLowerCase();
  const { todaysClasses, upcomingSlots, assignments, exams, attendance, roadmap, student } = ctx;

  if (/^(hi|hello|hey|namaste)\b/.test(q))
    return `Hi ${student.name.split(' ')[0]}! Ask me about today's schedule, free time, deadlines, attendance, your ${roadmap.title} roadmap, or any DSA topic (e.g. “explain binary search”).`;

  if (/attend|bunk|skip|miss/.test(q)) {
    const tracked = attendance.filter((a) => a.total > 0);
    if (!tracked.length) return 'You haven’t recorded attendance yet. Add it in Student Setup → Attendance (or mark Present/Absent on the dashboard) and I can tell you how many classes you can safely miss.';
    return tracked
      .map((a) => `• ${a.subject}: ${a.percent}% (${a.attended}/${a.total}) — ${a.percent >= 75 ? `you can miss ${a.canMiss} more and stay ≥ 75%` : `attend the next ${a.mustAttend} in a row to reach 75%`}`)
      .join('\n');
  }

  if (/free|slot|gap/.test(q))
    return upcomingSlots.length ? `Your remaining free windows today: ${upcomingSlots.map(fmtSlot).join(', ')}. Press “Generate My AI Plan” on the dashboard to fill them.` : 'No free windows left today based on your timetable.';

  if (/today|schedule|class|timetable/.test(q))
    return todaysClasses.length
      ? `Today (${ctx.today}):\n${todaysClasses.map((c) => `• ${to12h(c.start_time)}–${to12h(c.end_time)} ${c.subject}${c.room ? ` (${c.room})` : ''}`).join('\n')}`
      : `No classes on ${ctx.today} in your timetable.`;

  if (/deadline|assignment|due|pending|homework/.test(q))
    return assignments.length ? `Pending work:\n${assignments.map((t) => `• ${t.title}${t.due_date ? ` — due ${fmtDue(t)}` : ''}`).join('\n')}` : 'Nothing pending. Nice work!';

  if (/exam|test|mid|sem/.test(q) && !/explain|what is/.test(q))
    return exams.length ? `Upcoming exams:\n${exams.map((t) => `• ${t.title} — ${fmtDue(t)}`).join('\n')}` : 'No exams added yet. Add exam dates in Student Setup.';

  if (/roadmap|next|career|what should i (learn|study)/.test(q)) {
    const n = roadmap.next;
    return n
      ? `You're ${roadmap.overall}% through the ${roadmap.title} roadmap. Next up: ${n.title} (~${n.hours} h) — ${n.description} Focus on: ${n.tags.join(', ')}.`
      : `You've completed every milestone in the ${roadmap.title} roadmap! Build a portfolio project and start applying.`;
  }

  const topic = Object.keys(DSA_NOTES).sort((a, b) => b.length - a.length).find((k) => q.includes(k));
  if (topic) return DSA_NOTES[topic];

  if (/dsa|leetcode|placement|interview|practice/.test(q))
    return `A practical DSA order:\n${DSA_ORDER.map((t, i) => `${i + 1}. ${t}`).join('\n')}\nDo 2 problems a day in your free slots, revisit ones you got wrong after 3 days, and keep a short notes file of patterns.`;

  return 'I can help with: today’s classes, free slots, deadlines, exams, attendance (“how many classes can I miss?”), your career roadmap, and DSA topics like arrays, hashing, trees, graphs or dynamic programming. For open-ended questions, connect a Gemini key in Settings.';
}
