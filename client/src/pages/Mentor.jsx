import { useEffect, useRef, useState } from 'react';
import { Bot, Send, User } from 'lucide-react';
import { api } from '../api';
import { Button, Chip, PageHeader } from '../components/ui';

const SUGGESTIONS = [
  'What do I have today?',
  'How many classes can I miss?',
  'What should I learn next?',
  'Explain dynamic programming',
  'Give me a DSA study order',
  'Any deadlines coming up?',
];

export default function Mentor() {
  const [messages, setMessages] = useState([
    { role: 'model', text: 'Hi! I’m your Edupilot mentor. I know your timetable, deadlines, attendance and roadmap. What would you like help with?' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState(null);
  const endRef = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = async (text) => {
    const msg = text.trim();
    if (!msg || busy) return;
    const history = messages.slice(1); // skip the greeting
    setMessages((m) => [...m, { role: 'user', text: msg }]);
    setInput('');
    setBusy(true);
    try {
      const r = await api.post('/mentor/chat', { message: msg, history });
      setMessages((m) => [...m, { role: 'model', text: r.reply }]);
      setSource(r.source);
    } catch (e) {
      setMessages((m) => [...m, { role: 'model', text: `Sorry, something went wrong: ${e.message}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col lg:h-[calc(100vh-4rem)]">
      <PageHeader title="AI Chat Mentor" subtitle="Ask about your schedule, attendance, roadmap or any DSA topic."
        actions={source && <Chip tone={source === 'gemini' ? 'violet' : 'slate'}>{source === 'gemini' ? 'Powered by Gemini' : 'Built-in mentor (no AI key)'}</Chip>} />
      <div className="flex-1 space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        {messages.map((m, i) => (
          <div key={i} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${m.role === 'user' ? 'bg-slate-200 dark:bg-slate-700' : 'gradient-accent text-white'}`}>
              {m.role === 'user' ? <User size={16} /> : <Bot size={16} />}
            </span>
            <p className={`max-w-[80%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm ${m.role === 'user' ? 'gradient-accent text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>{m.text}</p>
          </div>
        ))}
        {busy && <p className="pl-11 text-sm text-slate-400">Thinking…</p>}
        <div ref={endRef} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => send(s)} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-violet-400 hover:text-violet-700 dark:border-slate-700 dark:text-slate-300">{s}</button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="mt-3 flex gap-2">
        <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask your mentor…" maxLength={1000} />
        <Button type="submit" loading={busy} disabled={!input.trim()}><Send size={16} /></Button>
      </form>
    </div>
  );
}
