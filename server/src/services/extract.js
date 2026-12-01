// Gets positioned words out of an uploaded timetable file.
//   PDF   -> pdf.js text layer (works for PDFs exported from Word/Excel/college portals)
//   Image -> Tesseract OCR (runs locally, English data bundled via @tesseract.js-data/eng)
// Scanned PDFs have no text layer; for those we ask for a photo/screenshot or use Gemini.
import { createRequire } from 'node:module';
import path from 'node:path';
import { createWorker, PSM } from 'tesseract.js';
import { parseTokens } from './timetableParser.js';

const require = createRequire(import.meta.url);
const engData = require('@tesseract.js-data/eng');

/** Split a text item into words with an estimated x for each word (pdf.js gives one x per item). */
function splitItem(text, x, y, w, h) {
  const out = [];
  const total = text.length || 1;
  let idx = 0;
  for (const part of text.split(/(\s+)/)) {
    if (part.trim()) {
      out.push({ text: part, x: x + (idx / total) * w, y, w: (part.length / total) * w, h });
    }
    idx += part.length;
  }
  return out;
}

export async function pdfToPages(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    standardFontDataUrl: path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts') + path.sep,
    verbosity: 0,
  });
  const doc = await task.promise;
  const pages = [];
  for (let p = 1; p <= Math.min(doc.numPages, 5); p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const tokens = [];
    for (const it of content.items) {
      if (!it.str || !it.str.trim()) continue;
      const [, , , d, e, f] = it.transform;
      const h = Math.abs(it.height || d || 10);
      const yTop = viewport.height - f - h; // flip to top-down
      tokens.push(...splitItem(it.str, e, yTop, it.width || it.str.length * h * 0.5, h));
    }
    pages.push(tokens);
  }
  await task.destroy();
  return pages;
}

let workerPromise = null;
function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('eng', 1, { langPath: engData.langPath, gzip: engData.gzip, cacheMethod: 'none' });
  }
  return workerPromise;
}

async function ocrTokens(buffer, psm) {
  const worker = await getWorker();
  await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' });
  const { data } = await worker.recognize(buffer, { rotateAuto: true }, { blocks: true, text: true });
  const tokens = [];
  for (const b of data.blocks || [])
    for (const p of b.paragraphs)
      for (const l of p.lines)
        for (const w of l.words) {
          if (!w.text.trim() || w.confidence < 30) continue;
          const { x0, y0, x1, y1 } = w.bbox;
          tokens.push({ text: w.text, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        }
  return { tokens, confidence: Math.round(data.confidence || 0) };
}

/**
 * Fix common OCR slips in subject names ("0S" -> "OS") and make the spelling of each
 * subject consistent across the week (the most frequent spelling wins).
 */
function tidyOcrSubjects(rows) {
  const fixed = rows.map((r) => ({
    ...r,
    subject: r.subject.replace(/\b0(?=[A-Za-z])/g, 'O').replace(/(?<=[A-Za-z])0\b/g, 'O').replace(/[|_]+/g, ' ').trim(),
  }));
  const counts = {};
  for (const r of fixed) {
    const k = r.subject.toLowerCase();
    counts[k] ??= {};
    counts[k][r.subject] = (counts[k][r.subject] || 0) + 1;
  }
  return fixed.map((r) => {
    const variants = counts[r.subject.toLowerCase()];
    const best = Object.entries(variants).sort((a, b) => b[1] - a[1] || (b[0] === b[0].toUpperCase()) - (a[0] === a[0].toUpperCase()))[0][0];
    // Short all-letter names from OCR ("Os", "Cn") are almost always acronyms.
    return { ...r, subject: /^[A-Za-z]{2,3}$/.test(best) ? best.toUpperCase() : best };
  });
}

/** Returns { rows, layout, method, warnings[] } */
export async function extractFromFile(buffer, mimeType) {
  const warnings = [];
  if (mimeType === 'application/pdf') {
    const pages = await pdfToPages(buffer);
    const hasText = pages.some((t) => t.length > 5);
    if (!hasText) {
      return { rows: [], layout: 'none', method: 'pdf-text', scanned: true,
        warnings: ['This PDF has no readable text (it is probably a scan). Upload a photo/screenshot of it instead, or add a Gemini key in Settings.'] };
    }
    let best = { rows: [], layout: 'none' };
    let all = [];
    for (const tokens of pages) {
      const r = parseTokens(tokens);
      all = all.concat(r.rows);
      if (r.rows.length > best.rows.length) best = r;
    }
    return { rows: all, layout: best.layout, method: 'pdf-text', warnings };
  }

  // Image: a single uniform block suits most timetable grids; fall back to sparse text, then full auto layout.
  let best = { rows: [], layout: 'none', confidence: 0 };
  for (const psm of [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT, PSM.AUTO]) {
    const { tokens, confidence } = await ocrTokens(buffer, psm);
    const r = parseTokens(tokens);
    if (r.rows.length > best.rows.length) best = { ...r, confidence };
    if (best.rows.length >= 4) break;
  }
  if (best.confidence && best.confidence < 60) {
    warnings.push(`OCR confidence is low (${best.confidence}%). Check every row carefully, or use a clearer, straight-on photo.`);
  }
  return { rows: tidyOcrSubjects(best.rows), layout: best.layout, method: 'ocr', confidence: best.confidence, warnings };
}
