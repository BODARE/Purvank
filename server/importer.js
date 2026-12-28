// Turns an uploaded question paper (Excel, CSV, Word, PDF or pasted text) into question rows for review.
import crypto from 'node:crypto';
import { bad } from './auth.js';

export const SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'English', 'Reasoning', 'General Knowledge', 'Computer Science', 'Logical Reasoning', 'Abstract Reasoning', 'Quantitative Aptitude', 'Verbal Ability', 'Computer Concepts'];
export const TEMPLATE = ['subject', 'class', 'chapter', 'difficulty', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'answer', 'explanation', 'type', 'exam', 'year', 'topic'];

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

const letters = (v, options) => { // "A, C" or "AC" for multiple answers
  const m = String(v ?? '').toUpperCase().match(/[A-D]/g); if (!m || !/^[\sA-D,;&()/.]*(AND[\sA-D,;&()/.]*)?$/i.test(String(v))) return null;
  const l = [...new Set(m.map((x) => 'ABCD'.indexOf(x)))].filter((i) => i < options.length).sort(); return l.length ? l : null;
};
const numberKey = (v) => { const m = String(v ?? '').trim().replace('−', '-').match(/^(-?\d+(?:\.\d+)?)\s*(?:(?:±|\+\/-|\+-)\s*(\d+(?:\.\d+)?))?$/); return m ? { v: Number(m[1]), tol: Number(m[2] || 0) } : null; };
/** Works out the question type and stores the key: an index, a list of indexes, or a number with a tolerance. */
export function readKey(type, answer, options) {
  const t = /^mult/i.test(type || '') ? 'multiple' : /^num|^int/i.test(type || '') ? 'numeric' : /^single/i.test(type || '') ? 'single' : '';
  if (t === 'numeric' || (!t && !options.some(Boolean) && numberKey(answer))) return { qtype: 'numeric', options: [], answer: null, key: numberKey(answer) };
  const l = t !== 'single' ? letters(answer, options) : null;
  if (t === 'multiple' || (l && l.length > 1)) return { qtype: 'multiple', options, answer: null, key: l };
  return { qtype: 'single', options, answer: letter(answer, options), key: null };
}

/** Cleans a row and lists what still needs attention. */
export function clean(r) {
  const want = String(r.subject ?? '').trim().toLowerCase(); const subject = SUBJECTS.find((s) => s.toLowerCase() === want) || (want.length > 3 && SUBJECTS.find((s) => s.toLowerCase().startsWith(want.slice(0, 5)))) || (want === 'maths' || want === 'math' ? 'Mathematics' : '');
  const qtype = ['single', 'multiple', 'numeric'].includes(r.qtype) ? r.qtype : 'single';
  const options = qtype === 'numeric' ? [] : (Array.isArray(r.options) ? r.options : []).map((o) => String(o ?? '').trim().slice(0, 1000)).slice(0, 4);
  const okIndex = (x) => Number.isInteger(x) && x >= 0 && x < options.length; let key = null;
  if (qtype === 'multiple' && Array.isArray(r.key)) { const l = [...new Set(r.key.filter(okIndex))].sort(); if (l.length) key = l; }
  if (qtype === 'numeric' && r.key && r.key.v !== null && r.key.v !== '' && Number.isFinite(Number(r.key.v))) key = { v: Number(r.key.v), tol: Math.abs(Number(r.key.tol)) || 0 };
  const year = Number(r.year);
  const out = {
    subject, class_level: level(r.class_level), chapter: String(r.chapter ?? '').trim().slice(0, 120), topic: String(r.topic ?? '').trim().slice(0, 120), difficulty: difficulty(r.difficulty), qtype,
    body: String(r.body ?? '').trim().slice(0, 5000), options, answer: qtype === 'single' && okIndex(r.answer) ? r.answer : null, key,
    explanation: String(r.explanation ?? '').trim().slice(0, 5000), image_id: Number.isInteger(r.image_id) ? r.image_id : null, exam_id: Number.isInteger(r.exam_id) ? r.exam_id : null, year: Number.isInteger(year) && year >= 1980 && year <= 2100 ? year : null,
  };
  const issues = [];
  if (!out.subject) issues.push('subject'); if (!out.body) issues.push('question text');
  if (qtype !== 'numeric') { if (options.length < 2 || options.some((o) => !o)) issues.push('options'); else if (new Set(options.map((o) => o.toLowerCase())).size < options.length) issues.push('two options are the same'); }
  if (qtype === 'single' ? out.answer === null : !key) issues.push('correct answer'); if (!out.chapter) issues.push('chapter');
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
    const ans = take(/\n\s*(?:correct\s*)?(?:answer|ans)\s*[:.-]*\s*([^\n]{1,40}?)[ \t]*(?=\n|$)/i); const yr = take(/\n\s*year\s*[:-]\s*(\d{4})/i); const topic = take(/\n\s*topic\s*[:-]\s*([^\n]+)/i);
    const chapter = take(/\n\s*chapter\s*[:-]\s*([^\n]+)/i);
    const diff = take(/\n\s*difficulty\s*[:-]\s*([^\n]+)/i);
    // Options in order: A) or (A) or A. , on their own lines or in one line.
    const marks = []; let from = 0;
    for (const L of ['A', 'B', 'C', 'D']) {
      const re = new RegExp(`(^|\\s)(?:\\(${L}\\)|${L}[).])\\s*`, L === 'A' ? 'g' : 'gi'); re.lastIndex = from;
      let x = re.exec(block); if (!x && L === 'A') { const r2 = /(^|\s)\(?a\)\s*/g; x = r2.exec(block); }
      if (!x) break; marks.push([x.index, x.index + x[0].length]); from = x.index + x[0].length;
    }
    const extra = { ...defaults, ...(chapter && { chapter }), ...(topic && { topic }), ...(yr && { year: yr }), ...(diff && { difficulty: diff }), explanation };
    if (marks.length < 2) { rows.push({ ...extra, body: block, ...readKey('', ans || key[no], []) }); return; }
    const options = marks.map(([, e], j) => block.slice(e, marks[j + 1]?.[0] ?? block.length).replace(/\s+/g, ' ').trim());
    rows.push({ ...extra, body: block.slice(0, marks[0][0]).trim(), ...readKey('', String(ans || key[no] || '').replace(/^option\s*/i, ''), options) });
  });
  return rows;
}

const fromTable = (rows, d, exams) => tableToObjects(rows, ['question', 'option_a', 'option_b', 'answer']).map((r) => {
  const options = [r.option_a, r.option_b, r.option_c, r.option_d].map((x) => x || ''); while (options.length > 2 && !options.at(-1)) options.pop(); const name = String(r.exam || '').toLowerCase().replace(/[^a-z]/g, '');
  const exam = name && exams.find((e) => [e.code, e.name].some((x) => x.toLowerCase().replace(/[^a-z]/g, '') === name));
  return { subject: r.subject || d.subject, class_level: r.class || d.class_level, chapter: r.chapter || d.chapter, topic: r.topic, difficulty: r.difficulty || d.difficulty, body: r.question, ...readKey(r.type, r.answer, options), explanation: r.explanation, exam_id: exam?.id ?? d.exam_id, year: r.year || d.year };
});

export async function readUpload(file, pasted, defaults, exams = []) {
  let rows; const notes = [];
  if (file) {
    const ext = file.originalname.toLowerCase().split('.').pop();
    try {
      if (ext === 'csv') rows = fromTable(parseCsv(file.buffer.toString('utf8')), defaults, exams);
      else if (ext === 'xlsx') { const { readSheet } = await import('read-excel-file/node'); rows = fromTable(await readSheet(file.buffer), defaults, exams); }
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
