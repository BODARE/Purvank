// The secure mock: the server owns the clock, the paper and the marking. Browsers never receive the answer key during a test.
import crypto from 'node:crypto';
import { q, one, tx } from './db.js';
import { Oops, bad } from './auth.js';
import { mark, isAnswered } from './scoring.js';
import { access, covers, needPass } from './plans.js';
import { getSpeed, records, keep } from './speed.js';

const GRACE = 20; // seconds allowed for answers saved offline to arrive after a section ends
export const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const secs = (d) => (Date.now() - new Date(d).getTime()) / 1000;
export const minutesOf = (p) => p.sections.reduce((n, s) => n + s.minutes, 0);
export const countOf = (p) => p.sections.reduce((n, s) => n + s.subjects.reduce((m, x) => m + x.count, 0), 0);
export const marksOf = (p) => p.sections.reduce((n, s) => n + s.subjects.reduce((m, x) => m + x.count * x.marks, 0), 0);
export const rollNo = (paper, user) => `${String(new Date(paper.created_at).getFullYear()).slice(2)}${String(paper.id).padStart(3, '0')}${String(user.id).padStart(5, '0')}`;
export const seatNo = (paper, user) => { const h = crypto.createHash('sha256').update(`${paper.id}:${user.id}`).digest(); return `Lab ${'ABCDEF'[h[0] % 6]}, Seat ${1 + (h[1] % 60)}`; };
export const held = (p) => p.solutions === 'declared' && !p.declared_at;
export const solutionsOpen = (p) => p.solutions === 'instant' || (p.solutions === 'declared' ? !!p.declared_at : p.ends_at && new Date(p.ends_at) < new Date());

/** Chooses questions for one line of a blueprint: right exam, mixed difficulty, 20% class 11, least used or least recently seen first. */
export async function pick(run, { subject, count, numeric = 0, examId, taken = [], userId = null }) {
  const out = [];
  for (const [type, need] of [['numeric', numeric], [null, count - numeric]]) {
    if (!need) continue;
    const pool = await run(`SELECT q.id,q.class_level,q.difficulty FROM questions q WHERE q.status='approved' AND q.subject=$1 AND NOT q.id=ANY($2::int[]) AND (q.exam_id IS NULL OR q.exam_id=$3)
      AND ${type ? `q.qtype='numeric'` : `q.qtype<>'numeric'`} ORDER BY ${userId ? `(SELECT max(a.id) FROM attempts a WHERE a.user_id=${Number(userId)} AND a.layout @> jsonb_build_array(jsonb_build_array(jsonb_build_object('q',q.id)))) NULLS FIRST` : '(SELECT count(*) FROM paper_questions WHERE question_id=q.id)'}, random()`, [subject, [...taken, ...out], examId]);
    if (pool.length < need) return { short: `${subject}${type ? ' numerical' : ''}: ${pool.length} of ${need}` };
    const left = { easy: Math.round(need * 0.3), hard: Math.round(need * 0.2), 11: Math.round(need * 0.2) }; left.medium = need - left.easy - left.hard; left[12] = need - left[11]; const got = [];
    for (const x of pool) if (got.length < need && left[x.difficulty] > 0 && left[x.class_level || 12] > 0) { got.push(x.id); left[x.difficulty]--; left[x.class_level || 12]--; }
    for (const x of pool) if (got.length < need && !got.includes(x.id)) got.push(x.id);
    out.push(...got);
  }
  return { ids: out };
}
/** Fills a whole blueprint. Returns rows of [question, section, marks] and any shortages. */
export async function build(run, sections, examId, userId) {
  const rows = [], short = [];
  for (const [i, sec] of sections.entries()) for (const x of sec.subjects) { const r = await pick(run, { ...x, examId, userId, taken: rows.map((z) => z[0]) }); if (r.short) short.push(r.short); else rows.push(...r.ids.map((n) => [n, i, x.marks])); }
  return { rows, short };
}

const flat = (a) => a.layout.flat();
export async function attemptQuestions(run, a, paperId) {
  const items = flat(a); const by = new Map((await run('SELECT id,subject,chapter,qtype,answer,key FROM questions WHERE id=ANY($1::int[])', [items.map((x) => x.q)])).map((x) => [x.id, x]));
  const old = items.some((x) => x.m === undefined) ? new Map((await run('SELECT question_id,marks FROM paper_questions WHERE paper_id=$1', [paperId])).map((x) => [x.question_id, x.marks])) : null;
  return items.filter((x) => by.has(x.q)).map((x) => ({ ...by.get(x.q), marks: x.m ?? old.get(x.q) }));
}

export async function canSee(user, paperId) {
  const p = await one(`SELECT p.*, e.name exam FROM papers p JOIN exams e ON e.id=p.exam_id WHERE p.id=$1 AND p.status='live' AND (p.college_id IS NULL OR p.college_id=$2)`, [paperId, user.college_id]);
  if (!p) throw new Oops(404, 'This mock is not available.');
  if (p.access === 'pass' && !covers(await access(user), p.exam_id)) throw needPass();
  return p;
}

async function finalize(t, a, paper, auto) {
  const r = mark(await attemptQuestions(t, a, paper.id), a.answers, paper.negative);
  await t(`UPDATE attempts SET submitted_at=COALESCE(submitted_at,now()),auto=$2,score=$3,max=$4,correct=$5,wrong=$6,skipped=$7,report=$8,speed=$9 WHERE id=$1`,
    [a.id, auto, r.score, r.max, r.correct, r.wrong, r.skipped, JSON.stringify(r.report), r.speed]);
}

/** Moves an attempt forward in time: closes sections whose time is over and submits when the last one ends. */
async function settle(t, id, finishSection) {
  const [a] = await t('SELECT * FROM attempts WHERE id=$1 FOR UPDATE', [id]);
  if (!a) throw new Oops(404, 'Attempt not found.');
  const [paper] = await t('SELECT * FROM papers WHERE id=$1', [a.paper_id]);
  if (a.submitted_at) return { a, paper };
  let { section } = a; let start = new Date(a.section_started_at); let auto = false; let done = false;
  while (!done) {
    const len = paper.sections[section].minutes * 60;
    if (secs(start) < len + GRACE) break;
    start = new Date(start.getTime() + len * 1000); section++;
    if (section >= paper.sections.length) { done = true; auto = true; }
  }
  if (finishSection === section && !done) { section++; start = new Date(); done = section >= paper.sections.length; }
  if (done) await finalize(t, a, paper, auto);
  else if (section !== a.section) await t('UPDATE attempts SET section=$2,section_started_at=$3 WHERE id=$1', [id, section, start]);
  const [fresh] = await t('SELECT * FROM attempts WHERE id=$1', [id]);
  return { a: fresh, paper };
}

const own = async (user, id) => { if (!(await one('SELECT 1 FROM attempts WHERE id=$1 AND user_id=$2', [id, user.id]))) throw new Oops(404, 'Attempt not found.'); };

export async function start(user, paperId) {
  const paper = await canSee(user, paperId);
  const id = await tx(async (t) => {
    await t('SELECT id FROM users WHERE id=$1 FOR UPDATE', [user.id]); // one start at a time per student
    const mine = await t('SELECT id,submitted_at FROM attempts WHERE user_id=$1 AND paper_id=$2 ORDER BY number', [user.id, paper.id]);
    const open = mine.find((x) => !x.submitted_at); if (open) return open.id;
    if (paper.starts_at && new Date(paper.starts_at) > new Date()) throw bad('This mock has not started yet.');
    if (paper.ends_at && new Date(paper.ends_at) < new Date()) throw bad('This mock has closed.');
    if (mine.length >= paper.max_attempts) throw bad('You have used all attempts for this mock.');
    let rows;
    if (paper.random) { const r = await build(t, paper.sections, paper.exam_id, user.id); if (r.short.length) throw bad('This mock is being updated. Try again later.'); rows = r.rows; } else rows = (await t('SELECT question_id,section,marks FROM paper_questions WHERE paper_id=$1 ORDER BY section,pos', [paper.id])).map((x) => [x.question_id, x.section, x.marks]);
    const qs = new Map((await t('SELECT id,subject,options,qtype FROM questions WHERE id=ANY($1::int[])', [rows.map((r) => r[0])])).map((x) => [x.id, x]));
    const layout = paper.sections.map((_, s) => {
      const list = rows.filter((r) => r[1] === s).map((r) => ({ ...qs.get(r[0]), marks: r[2] })); const subjects = [...new Set(list.map((x) => x.subject))];
      return subjects.flatMap((sub) => { const l = shuffle(list.filter((x) => x.subject === sub)); return [...l.filter((x) => x.qtype !== 'numeric'), ...l.filter((x) => x.qtype === 'numeric')]; }).map((x) => {
        const idx = x.options.map((_o, i) => i); // options that refer to each other keep their order
        return { q: x.id, m: x.marks, o: x.options.some((o) => /\b(above|both|none of|all of|neither|only [a-d]|figure \d|[a-d] and [a-d])\b/i.test(o)) ? idx : shuffle(idx) };
      });
    });
    return (await t('INSERT INTO attempts(user_id,paper_id,number,roll,seat,layout) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [user.id, paper.id, mine.length + 1, rollNo(paper, user), seatNo(paper, user), JSON.stringify(layout)]))[0].id;
  });
  return { id };
}

export async function view(user, id, finishSection) {
  await own(user, id);
  const { a, paper } = await tx((t) => settle(t, id, finishSection));
  if (a.submitted_at) return { submitted: true, id: a.id };
  const layout = a.layout[a.section];
  const qs = new Map((await q('SELECT id,subject,body,options,image_id,qtype FROM questions WHERE id=ANY($1::int[])', [layout.map((x) => x.q)])).map((x) => [x.id, x]));
  const marks = new Map((await q('SELECT question_id,marks FROM paper_questions WHERE paper_id=$1', [paper.id])).map((x) => [x.question_id, x.marks]));
  const ghost = await one(`SELECT a.report->'pace' pace FROM attempts a JOIN papers p ON p.id=a.paper_id WHERE a.user_id=$1 AND a.submitted_at IS NOT NULL AND p.exam_id=$2 AND a.id<>$3 AND a.section=$4 ORDER BY (a.paper_id=$5) DESC, a.submitted_at DESC LIMIT 1`, [user.id, paper.exam_id, id, paper.sections.length - 1, paper.id]);
  await q('UPDATE attempts SET seen_at=now() WHERE id=$1', [id]);
  const before = paper.sections.slice(0, a.section).reduce((n, s) => n + s.minutes * 60, 0);
  return {
    id: a.id, title: paper.title, roll: a.roll, seat: a.seat, name: user.name, negative: paper.negative, calc: paper.calc,
    section: a.section, sections: paper.sections.map((s) => ({ name: s.name, minutes: s.minutes })),
    left: Math.max(0, Math.round(paper.sections[a.section].minutes * 60 - secs(a.section_started_at))), elapsedBase: before, since: new Date(a.section_started_at) - new Date(a.started_at), steps: records(user, await getSpeed()),
    ghost: ghost?.pace?.length ? ghost.pace : null, answeredBefore: a.layout.slice(0, a.section).flat().filter((x) => isAnswered(a.answers[x.q])).length,
    questions: layout.map(({ q: qid, o, m }) => {
      const x = qs.get(qid); const r = a.answers[qid] || {}; const back = !isAnswered(r) ? null : x.qtype === 'numeric' ? r.a : x.qtype === 'multiple' ? r.a.map((i) => o.indexOf(i)).sort() : o.indexOf(r.a);
      return { id: qid, subject: x.subject, type: x.qtype, body: x.body, image: x.image_id, options: o.map((i) => x.options[i]), marks: m ?? marks.get(qid), a: back, c: r.c || null, t: r.t || 0, v: !!r.v, m: !!r.m, f: r.f };
    }),
  };
}

export async function save(user, id, items, { now, log } = {}) {
  await own(user, id);
  if (!items || typeof items !== 'object' || Object.keys(items).length > 250) throw bad('Nothing to save.');
  return tx(async (t) => {
    const { a, paper } = await settle(t, id);
    if (a.submitted_at) return { submitted: true };
    const map = new Map(a.layout[a.section].map((x) => [String(x.q), x.o])); const answers = { ...a.answers };
    const types = new Map((await t('SELECT id,qtype FROM questions WHERE id=ANY($1::int[])', [[...map.keys()].map(Number)])).map((x) => [String(x.id), x.qtype]));
    const limit = minutesOf(paper) * 60; let stale = false; const ok = (o, x) => Number.isInteger(x) && x >= 0 && x < o.length;
    const read = (qid, v) => { // the student's shuffled choice, as stored
      const o = map.get(String(qid)); const type = types.get(String(qid)); if (!o) return null;
      if (type === 'numeric') { const s = String(v ?? '').trim(); return s !== '' && s.length < 20 && Number.isFinite(Number(s)) ? Number(s) : null; }
      if (type === 'multiple') { const l = Array.isArray(v) ? [...new Set(v.filter((x) => ok(o, x)).map((x) => o[x]))].sort() : []; return l.length ? l : null; }
      return ok(o, v) ? o[v] : null;
    };
    for (const [qid, r] of Object.entries(items)) {
      const o = map.get(qid); if (!o || !r) { stale = true; continue; } // belongs to a closed section
      const ans = read(qid, r.a);
      const num = (x) => Math.max(0, Math.min(limit, Math.round(Number(x) || 0)));
      answers[qid] = { a: ans, c: ans !== null && ['sure', 'unsure', 'guess'].includes(r.c) ? r.c : null, t: num(r.t), v: !!r.v, m: !!r.m, f: Number.isFinite(r.f) ? num(r.f) : undefined };
    }
    await t('UPDATE attempts SET answers=$2,seen_at=now(),cur=COALESCE($3,cur) WHERE id=$1', [id, JSON.stringify(answers), map.has(String(now)) ? Number(now) : null]);
    if (log?.length && records(user, await getSpeed(t))) await keep(t, a, log, read);
    return { saved: true, section: a.section, stale, left: Math.max(0, Math.round(paper.sections[a.section].minutes * 60 - secs(a.section_started_at))) };
  });
}

export async function logEvent(user, id, kind) {
  await own(user, id);
  if (!['left_tab', 'left_fullscreen', 'copy_blocked'].includes(kind)) throw bad('Unknown event.');
  const [a] = await q('UPDATE attempts SET exits=exits+1 WHERE id=$1 AND submitted_at IS NULL AND exits<500 RETURNING exits', [id]);
  if (a) await q('INSERT INTO events(attempt_id,kind) VALUES($1,$2)', [id, kind]);
  return { exits: a?.exits ?? 0 };
}

export async function report(id, viewer) {
  const a = await one(`SELECT a.*,extract(epoch FROM a.submitted_at-a.started_at)::int taken,p.title,p.kind,p.solutions,p.declared_at,p.ends_at,p.exam_id,p.negative,p.sections,p.access,e.name exam,u.name student FROM attempts a JOIN papers p ON p.id=a.paper_id JOIN exams e ON e.id=p.exam_id JOIN users u ON u.id=a.user_id WHERE a.id=$1`, [id]);
  if (!a || (viewer.role === 'student' && a.user_id !== viewer.id)) throw new Oops(404, 'Report not found.');
  if (!a.submitted_at) return { submitted: false };
  const student = viewer.role === 'student';
  if (student && held(a)) return { submitted: true, held: true, title: a.title, submitted_at: a.submitted_at };
  const r = await one(`SELECT count(*)::int n, count(*) FILTER (WHERE score>$2)::int above, count(*) FILTER (WHERE score<=$2)::int upto FROM attempts WHERE paper_id=$1 AND number=1 AND submitted_at IS NOT NULL`, [a.paper_id, a.score]);
  const open = !student || solutionsOpen(a); const full = !student || a.kind === 'diagnostic' || covers(await access(viewer), a.exam_id); let questions = null;
  if (open) {
    const qs = new Map((await q('SELECT id,subject,chapter,topic,year,body,options,qtype,answer,key,explanation,image_id FROM questions WHERE id=ANY($1::int[])', [a.report.rows.map((x) => x.id)])).map((x) => [x.id, x]));
    questions = a.report.rows.filter((x) => qs.has(x.id)).map((x) => ({ ...qs.get(x.id), ...x, image: qs.get(x.id).image_id }));
  }
  const history = await q(`SELECT a.id,p.title,a.score,a.max,a.submitted_at FROM attempts a JOIN papers p ON p.id=a.paper_id WHERE a.user_id=$1 AND p.exam_id=$2 AND a.submitted_at IS NOT NULL AND (p.solutions<>'declared' OR p.declared_at IS NOT NULL) ORDER BY a.submitted_at`, [a.user_id, a.exam_id]);
  const { rows, pace: _pace, chapters, ...rep } = a.report;
  return {
    submitted: true, id: a.id, paper_id: a.paper_id, exam_id: a.exam_id, title: a.title, exam: a.exam, student: a.student, roll: a.roll, number: a.number, auto: a.auto, exits: a.exits, submitted_at: a.submitted_at,
    taken: Math.min(a.taken, minutesOf(a) * 60), negative: a.negative, speed: !student || (await getSpeed()).show, score: a.score, max: a.max, correct: a.correct, wrong: a.wrong, skipped: a.skipped, ...rep, chapters: full ? chapters : null, locked: !full,
    strip: rows.map((x) => (x.right ? 'r' : x.leak === 'time' ? 't' : x.a === null ? 's' : 'w')).join(''), questions, solutions_at: open ? null : a.ends_at,
    rank: a.number === 1 ? r.above + 1 : null, of: r.n, percentile: a.number === 1 && r.n >= 30 ? Math.round((r.upto / r.n) * 10000) / 100 : null, history,
  };
}

/** Everything the student's Performance page needs for one exam. */
export async function performance(user, examId) {
  const l = await q(`SELECT a.id,p.title,a.score,a.max,a.correct,a.wrong,a.submitted_at,a.speed,a.report->'subjects' subjects,a.report->'chapters' chapters,a.report->'leaks' leaks FROM attempts a JOIN papers p ON p.id=a.paper_id
    WHERE a.user_id=$1 AND p.exam_id=$2 AND a.submitted_at IS NOT NULL AND (p.solutions<>'declared' OR p.declared_at IS NOT NULL) ORDER BY a.submitted_at DESC LIMIT 30`, [user.id, examId]);
  const add = (field, key) => { const m = new Map(); for (const a of l) for (const x of a[field] || []) { const k = key(x); const o = m.get(k) || { subject: x.subject, chapter: x.chapter, total: 0, right: 0, lost: 0 }; o.total += x.total; o.right += x.right; o.lost += x.lost || 0; m.set(k, o); } return [...m.values()].map((o) => ({ ...o, accuracy: Math.round(100 * o.right / o.total) })); };
  const leaks = {}; for (const a of l) for (const [k, v] of Object.entries(a.leaks || {})) leaks[k] = Math.round(((leaks[k] || 0) + v.marks) * 100) / 100;
  const full = covers(await access(user), examId); const { show } = await getSpeed(); if (!show) for (const a of l) delete a.speed;
  return { trend: l.map(({ subjects: _s, chapters: _c, leaks: _l, ...x }) => x).reverse(), subjects: add('subjects', (x) => x.subject), chapters: full ? add('chapters', (x) => `${x.subject}|${x.chapter}`).sort((a, b) => a.accuracy - b.accuracy || b.lost - a.lost) : null, leaks, locked: !full };
}

export async function rescore(paperId) {
  return tx(async (t) => {
    const [paper] = await t('SELECT * FROM papers WHERE id=$1', [paperId]); if (!paper) throw new Oops(404, 'Exam not found.');
    const list = await t('SELECT * FROM attempts WHERE paper_id=$1 AND submitted_at IS NOT NULL FOR UPDATE', [paperId]);
    for (const a of list) await finalize(t, a, paper, a.auto);
    return list.length;
  });
}

/** Submits attempts that students walked away from. */
export async function sweep() {
  for (const { id } of await q(`SELECT a.id FROM attempts a JOIN papers p ON p.id=a.paper_id WHERE a.submitted_at IS NULL
    AND a.started_at < now() - (SELECT sum((s->>'minutes')::numeric) + 1 FROM jsonb_array_elements(p.sections) s) * interval '1 minute' LIMIT 200`)) await tx((t) => settle(t, id)).catch((e) => console.error('sweep:', e.message));
}
