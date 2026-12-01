// Timetable: upload a PDF or image, or type it in. Imported rows always land in the
// editable table first so the student can check and fix them before saving.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, FileUp, ImageIcon, Plus, Save, Sparkles, Trash2, Upload } from 'lucide-react';
import { api, DAYS } from '../api';
import { Button, Card, Chip, Empty, ErrorNote } from './ui';

let nextKey = 1;
const withKey = (r, extra = {}) => ({ ...r, _key: nextKey++, ...extra });
const sortRows = (rows) =>
  [...rows].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || (a.start_time || '').localeCompare(b.start_time || ''));

function rowProblem(r) {
  if (!r.subject?.trim()) return 'Subject missing';
  if (!r.start_time || !r.end_time) return 'Time missing';
  if (r.end_time <= r.start_time) return 'End is before start';
  return null;
}

export default function TimetableTab({ onSaved }) {
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [importResult, setImportResult] = useState(null);
  const editorRef = useRef(null);

  const load = async () => {
    const data = await api.get('/timetable');
    setRows(sortRows(data).map((r) => withKey(r)));
    setDirty(false);
    setLoaded(true);
  };
  useEffect(() => { load().catch((e) => setError(e.message)); }, []);

  const update = (key, patch) => {
    setRows((rs) => rs.map((r) => (r._key === key ? { ...r, ...patch, _new: false } : r)));
    setDirty(true);
  };
  const remove = (key) => { setRows((rs) => rs.filter((r) => r._key !== key)); setDirty(true); };
  const addRow = (day = 'Monday') => {
    setRows((rs) => [...rs, withKey({ day, subject: '', start_time: '09:00', end_time: '10:00', room: '' }, { _new: true })]);
    setDirty(true);
  };

  const applyImport = (mode) => {
    const imported = importResult.rows.map((r) => withKey(r, { _new: true }));
    setRows((rs) => sortRows(mode === 'replace' ? imported : [...rs, ...imported]));
    setDirty(true);
    setImportResult(null);
    setMessage(`${imported.length} classes added to the table below. Check them, fix anything that's wrong, then press “Save timetable”.`);
    setTimeout(() => { editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, 50);
  };

  const save = async () => {
    const bad = rows.find(rowProblem);
    if (bad) return setError(`Fix the highlighted row (${bad.day} – ${bad.subject || 'no subject'}): ${rowProblem(bad)}.`);
    setSaving(true);
    setError('');
    try {
      const r = await api.post('/timetable/bulk', { rows: rows.map((r) => ({ day: r.day, subject: r.subject, start_time: r.start_time, end_time: r.end_time, room: r.room || '' })), mode: 'replace' });
      setMessage(`Saved ${r.saved} classes. Your dashboard and free-time slots now use this timetable.`);
      await load();
      onSaved?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <UploadCard onResult={(r) => { setImportResult(r); setMessage(''); }} />

      {importResult && (
        <Card title="Review what we found" icon={Sparkles}
          chip={`${importResult.rows.length} classes`} chipTone={importResult.rows.length ? 'green' : 'orange'}>
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
            Read using <b>{importResult.method === 'gemini' ? 'Gemini AI' : importResult.method === 'ocr' ? 'on-device OCR' : 'the PDF text'}</b>
            {importResult.layout && importResult.layout !== 'none' && importResult.layout !== 'ai' && <> · layout detected: {importResult.layout}</>}.
          </p>
          {importResult.warnings?.map((w) => (
            <p key={w} className="mb-2 rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-800 dark:bg-orange-500/10 dark:text-orange-300">{w}</p>
          ))}
          {importResult.rows.length > 0 && (
            <>
              <div className="mb-4 max-h-60 overflow-auto rounded-lg border border-slate-200 text-sm dark:border-slate-700">
                <table className="w-full">
                  <tbody>
                    {importResult.rows.map((r, i) => (
                      <tr key={i} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                        <td className="px-3 py-1.5 font-medium">{r.day}</td>
                        <td className="px-3 py-1.5 tabular-nums">{r.start_time}–{r.end_time}</td>
                        <td className="px-3 py-1.5">{r.subject}</td>
                        <td className="px-3 py-1.5 text-slate-500">{r.room}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => applyImport('replace')}>Use these (replace my timetable)</Button>
                {rows.length > 0 && <Button variant="secondary" onClick={() => applyImport('append')}>Add to my existing timetable</Button>}
                <Button variant="ghost" onClick={() => setImportResult(null)}>Discard</Button>
              </div>
            </>
          )}
        </Card>
      )}

      <div ref={editorRef}>
        <Card title="Weekly timetable" icon={CalendarDays} chip={`${rows.length} classes`}
          actions={<Button size="sm" variant="secondary" onClick={() => addRow()}><Plus size={14} /> Add class</Button>}>
          <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
            Type your classes in directly, or edit rows after an upload. New rows appear at the bottom and are sorted by day when saved. Nothing is saved until you press “Save timetable”.
          </p>
          {message && <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">{message}</p>}
          <ErrorNote>{error}</ErrorNote>
          {loaded && !rows.length ? (
            <Empty>No classes yet. Upload your timetable above or press “Add class”.</Empty>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="pb-2 pr-2">Day</th><th className="pb-2 pr-2">Start</th><th className="pb-2 pr-2">End</th>
                    <th className="pb-2 pr-2">Subject</th><th className="pb-2 pr-2">Room</th><th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const problem = rowProblem(r);
                    return (
                      <tr key={r._key} className={r._new ? 'bg-violet-50/60 dark:bg-violet-500/5' : ''}>
                        <td className="py-1 pr-2">
                          <select className="input input-sm" value={r.day} onChange={(e) => update(r._key, { day: e.target.value })}>
                            {DAYS.map((d) => <option key={d}>{d}</option>)}
                          </select>
                        </td>
                        <td className="py-1 pr-2"><input type="time" className="input input-sm" value={r.start_time} onChange={(e) => update(r._key, { start_time: e.target.value })} /></td>
                        <td className="py-1 pr-2"><input type="time" className={`input input-sm ${problem?.startsWith('End') ? 'border-rose-400' : ''}`} value={r.end_time} onChange={(e) => update(r._key, { end_time: e.target.value })} /></td>
                        <td className="py-1 pr-2"><input className={`input input-sm ${problem?.startsWith('Subject') ? 'border-rose-400' : ''}`} placeholder="e.g. Data Structures" value={r.subject} onChange={(e) => update(r._key, { subject: e.target.value })} /></td>
                        <td className="py-1 pr-2"><input className="input input-sm w-28" placeholder="Room" value={r.room || ''} onChange={(e) => update(r._key, { room: e.target.value })} /></td>
                        <td className="py-1 text-right"><Button size="sm" variant="danger" onClick={() => remove(r._key)} aria-label="Remove class"><Trash2 size={14} /></Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={save} loading={saving} disabled={!dirty}><Save size={16} /> Save timetable</Button>
            {dirty && <Chip tone="orange">Unsaved changes</Chip>}
            {dirty && <Button variant="ghost" size="sm" onClick={load}>Undo changes</Button>}
          </div>
        </Card>
      </div>
    </div>
  );
}

function UploadCard({ onResult }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);
  const preview = useMemo(() => (file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const pick = (f) => {
    setError('');
    if (!f) return;
    if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(f.type)) return setError('Please choose a PDF, PNG, JPG or WEBP file.');
    if (f.size > 8 * 1024 * 1024) return setError('File is larger than 8 MB.');
    setFile(f);
  };

  const read = async () => {
    setBusy(true);
    setError('');
    try {
      onResult(await api.upload('/timetable/import', file));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Upload your timetable" icon={Upload} chip="PDF or image" chipTone="violet">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
          drag ? 'border-violet-500 bg-violet-50 dark:bg-violet-500/10' : 'border-slate-300 hover:border-violet-400 dark:border-slate-700'}`}>
        <div className="flex gap-2 text-violet-600 dark:text-violet-300"><FileUp /><ImageIcon /></div>
        <p className="text-sm font-medium">{file ? file.name : 'Drop a file here or click to choose'}</p>
        <p className="text-xs text-slate-500">College timetable PDF, a screenshot, or a clear photo · max 8 MB</p>
        <input ref={inputRef} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden"
          onChange={(e) => pick(e.target.files[0])} />
      </div>
      {preview && <img src={preview} alt="Selected timetable" className="mt-4 max-h-56 rounded-lg border border-slate-200 object-contain dark:border-slate-700" />}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={read} disabled={!file} loading={busy}>{busy ? 'Reading timetable…' : 'Read timetable'}</Button>
        {busy && file?.type.startsWith('image/') && <span className="text-xs text-slate-500">Reading text from an image can take 10–30 seconds.</span>}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        Tip: grid timetables (days down the side, times across the top, or the other way round) and simple lists like
        “Monday 09:00-10:00 DSA Room 201” work best. Connect a Gemini key in Settings for messy photos and scanned PDFs.
      </p>
    </Card>
  );
}
