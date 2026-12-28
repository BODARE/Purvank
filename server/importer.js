// Turns an uploaded question paper (Excel, CSV, Word, PDF or pasted text) into question rows for review.
import crypto from 'node:crypto';
import { bad } from './auth.js';

export const SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'English', 'Reasoning', 'General Knowledge', 'Computer Science'];
export const TEMPLATE = ['subject', 'class', 'chapter', 'difficulty', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'answer', 'explanation'];

export const fingerprint = (body, options) => crypto.createHash('sha256').update([body, ...options].join('|').toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex');

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false; text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const guard = (s) => (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s); // stops spreadsheet formula injection
export const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map((c) => `"${guard(String(c ?? '')).replace(/"/g, '""')}"`).join(',')).join('\r\n');

export function tableToObjects(rows, required) {
  const head = (rows[0] || []).map((h) => String(h ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const missing = required.filter((r) => !head.includes(r));
  if (missing.length) throw bad(`These columns are missing: ${missing.join(', ')}. Download the template to see the layout.`);
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] == null ? '' : String(r[i]).trim()])));
}

const letter = (s, options) => {
  const v = String(s ?? '').trim(); if (!v) return null;
  const m = v.match(/^\(?([a-d1-4])\)?[.)]?$/i);
  if (m) { const i = 'abcd'.indexOf(m[1].toLowerCase()); return i >= 0 ? i : Number(m[1]) - 1; }
  const i = options.findIndex((o) => o.toLowerCase() === v.toLowerCase()); return i >= 0 ? i : null;
};
const level = (s) => { const m = String(s ?? '').match(/1[12]/); return m ? Number(m[0]) : null; };
const difficulty = (s) => ['easy', 'medium', 'hard'].find((d) => String(s ?? '').toLowerCase().startsWith(d)) || 'medium';

/** Cleans a row and lists what still needs attention. */
export function clean(r) {
  const subject = SUBJECTS.find((s) => s.toLowerCase() === String(r.subject ?? '').trim().toLowerCase()) || SUBJECTS.find((s) => r.subject && s.toLowerCase().startsWith(String(r.subject).trim().toLowerCase().slice(0, 4))) || '';
  const options = (Array.isArray(r.options) ? r.options : []).map((o) => String(o ?? '').trim().slice(0, 1000)).slice(0, 4);
  const out = {
    subject, class_level: level(r.class_level), chapter: String(r.chapter ?? '').trim().slice(0, 120), difficulty: difficulty(r.difficulty),
    body: String(r.body ?? '').trim().slice(0, 5000), options, answer: Number.isInteger(r.answer) && r.answer >= 0 && r.answer < options.length ? r.answer : null,
    explanation: String(r.explanation ?? '').trim().slice(0, 5000), image_id: Number.isInteger(r.image_id) ? r.image_id : null,
  };
  const issues = [];
  if (!out.subject) issues.push('subject'); if (!out.body) issues.push('question text');
  if (options.length < 2 || options.some((o) => !o)) issues.push('options');
  else if (new Set(options.map((o) => o.toLowerCase())).size < options.length) issues.push('two options are the same');
  if (out.answer === null) issues.push('correct answer'); if (!out.chapter) issues.push('chapter');
  return { ...out, issues };
}

export function parseText(raw, defaults = {}) {
  let text = raw.replace(/\r/g, '').replace(/\u00A0/g, ' ');
  const key = {}; // an answer key at the end: "Answer key: 1-B 2-C" or "1. B  2. C"
  const at = text.search(/\n\s*(answer\s*key|answers)\s*:?\s*\n?/i);
  if (at > 0) {
    for (const m of text.slice(at).matchAll(/(\d{1,3})\s*[-.):=]*\s*\(?([A-Da-d])\)?(?=[\s,;]|$)/g)) key[m[1]] = m[2];
    if (Object.keys(key).length) text = text.slice(0, at);
  }
  const starts = [...text.matchAll(/(?:^|\n)[ \t]*(?:Q(?:uestion)?\.?[ \t]*(\d{1,3})[ \t]*[.):-]*|(\d{1,3})[ \t]*[.)])[ \t]+(?=\S)/gi)];
  const rows = [];
  starts.forEach((m, i) => {
    const no = m[1] || m[2]; let block = text.slice(m.index + m[0].length, starts[i + 1]?.index ?? text.length).trim();
    const take = (re) => { const x = block.match(re); if (!x) return ''; block = block.replace(x[0], '\n'); return x[1].trim(); };
    const explanation = take(/\n\s*(?:explanation|solution|sol)\s*[:.-]\s*([\s\S]*)$/i);
    const ans = take(/\n\s*(?:correct\s*)?(?:answer|ans)\s*[:.-]*\s*\(?([A-Da-d1-4])\)?[ \t]*(?=\n|$)/i);
    const chapter = take(/\n\s*(?:chapter|topic)\s*[:-]\s*([^\n]+)/i);
    const diff = take(/\n\s*difficulty\s*[:-]\s*([^\n]+)/i);
    // Options in order: A) or (A) or A. , on their own lines or in one line.
    const marks = []; let from = 0;
    for (const L of ['A', 'B', 'C', 'D']) {
      const re = new RegExp(`(^|\\s)(?:\\(${L}\\)|${L}[).])\\s*`, L === 'A' ? 'g' : 'gi'); re.lastIndex = from;
      let x = re.exec(block); if (!x && L === 'A') { const r2 = /(^|\s)\(?a\)\s*/g; x = r2.exec(block); }
      if (!x) break; marks.push([x.index, x.index + x[0].length]); from = x.index + x[0].length;
    }
    if (marks.length < 2) { rows.push({ ...defaults, body: block, options: [], answer: null, explanation }); return; }
    const options = marks.map(([, e], j) => block.slice(e, marks[j + 1]?.[0] ?? block.length).replace(/\s+/g, ' ').trim());
    rows.push({ ...defaults, ...(chapter && { chapter }), ...(diff && { difficulty: diff }), body: block.slice(0, marks[0][0]).trim(), options, answer: letter(ans || key[no], options), explanation });
  });
  return rows;
}

const fromTable = (rows, d) => tableToObjects(rows, ['question', 'option_a', 'option_b', 'answer']).map((r) => {
  const options = [r.option_a, r.option_b, r.option_c, r.option_d]; while (options.length > 2 && !options.at(-1)) options.pop();
  return { subject: r.subject || d.subject, class_level: r.class || d.class_level, chapter: r.chapter || d.chapter, difficulty: r.difficulty || d.difficulty, body: r.question, options, answer: letter(r.answer, options.map(String)), explanation: r.explanation };
});

export async function readUpload(file, pasted, defaults) {
  let rows; const notes = [];
  if (file) {
    const ext = file.originalname.toLowerCase().split('.').pop();
    try {
      if (ext === 'csv') rows = fromTable(parseCsv(file.buffer.toString('utf8')), defaults);
      else if (ext === 'xlsx') { const { readSheet } = await import('read-excel-file/node'); rows = fromTable(await readSheet(file.buffer), defaults); }
      else if (ext === 'docx') {
        const mammoth = (await import('mammoth')).default; const { value } = await mammoth.extractRawText({ buffer: file.buffer });
        rows = parseText(value, defaults); notes.push('Word equations and pictures are not copied. Check maths questions, type formulas between $ signs, and add pictures after saving.');
      } else if (ext === 'pdf') {
        const { extractText, getDocumentProxy } = await import('unpdf'); const { text } = await extractText(await getDocumentProxy(new Uint8Array(file.buffer)), { mergePages: true });
        if (text.trim().length < 40) throw bad('This PDF is a scan (a picture of a page), so there is no text to read. Use a PDF exported from Word, or paste the questions.');
        rows = parseText(text, defaults); if (!rows.length) rows = parseText(text.replace(/\s(?=(?:Q\.?\s*)?\d{1,3}[.)]\s+[A-Z])/g, '\n'), defaults);
        notes.push('PDF formulas and pictures often come out broken. Check every question before approving.');
      } else if (ext === 'txt') rows = parseText(file.buffer.toString('utf8'), defaults);
      else throw bad('Upload an Excel (.xlsx), CSV, Word (.docx), PDF or text file.');
    } catch (e) { if (e.status) throw e; console.error('import failed:', e.message); throw bad('This file could not be read. Check that it opens normally and is not password protected.'); }
  } else rows = parseText(`\n${pasted || ''}`, defaults);
  if (!rows.length) throw bad('No questions were found. Number each question (1. 2. 3.) and mark options A) B) C) D).');
  if (rows.length > 500) throw bad('Upload at most 500 questions at a time.');
  return { rows: rows.map(clean), notes };
}
