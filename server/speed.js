// Answer speed: how long each question took, every step of an attempt, and the live view for admins.
import { q, one } from './db.js';
import { Oops } from './auth.js';
import { mark, isAnswered, judge } from './scoring.js';
import { attemptQuestions, held, minutesOf, sweep } from './exam.js';

const DEFAULT = { show: false, steps: 'all' }; // show: students see their own speed. steps: whose every step is kept (all, adult, none)
export const getSpeed = async (run = q) => ({ ...DEFAULT, ...((await run(`SELECT value FROM settings WHERE key='speed'`))[0]?.value || {}) });
export const putSpeed = (v) => q(`INSERT INTO settings(key,value) VALUES('speed',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(v)]);
const adult = (dob) => { const d = new Date(dob); return !!dob && new Date(d.getFullYear() + 18, d.getMonth(), d.getDate()) <= new Date(); };
export const records = (user, s) => s.steps === 'all' || (s.steps === 'adult' && adult(user.dob));

const KINDS = ['o', 'a', 'x', 'm', 'u']; // opened, answered, cleared, marked for review, unmarked
/** Saves the steps a browser sent. `read` turns the student's shuffled answer into the stored one. */
export async function keep(t, a, log, read) {
  if (!Array.isArray(log) || !log.length) return;
  const known = new Set(a.layout.flat().map((x) => x.q)); const max = Date.now() - new Date(a.started_at).getTime() + 2000; const rows = [];
  for (const x of log.slice(0, 500)) { if (!Array.isArray(x) || !known.has(x[1]) || !KINDS.includes(x[2]) || !Number.isFinite(x[0])) continue; const v = x[2] === 'a' ? read(x[1], x[3]) : null; if (x[2] === 'a' && v === null) continue; rows.push([Math.round(Math.max(0, Math.min(max, x[0]))), x[1], x[2], v]); }
  if (!rows.length || (await t('SELECT count(*)::int n FROM track WHERE attempt_id=$1', [a.id]))[0].n > 6000) return;
  await t(`INSERT INTO track(attempt_id,ms,q,k,v) SELECT $1::int,(x->>0)::int,(x->>1)::int,x->>2,x->3 FROM jsonb_array_elements($2::jsonb) x ON CONFLICT DO NOTHING`, [a.id, JSON.stringify(rows)]);
}

const avg = (l) => (l.length ? Math.round(10 * l.reduce((n, x) => n + x, 0) / l.length) / 10 : null);
const timeLeft = (a, sections) => { const used = (Date.now() - new Date(a.section_started_at).getTime()) / 1000; return Math.max(0, Math.round(sections.slice(a.section).reduce((n, s) => n + s.minutes * 60, 0) - used)); };
const online = (a) => !!a.seen_at && Date.now() - new Date(a.seen_at).getTime() < 45e3;

/** One attempt in detail. Admins can open it while the student is still writing. */
export async function detail(id, viewer) {
  const a = await one(`SELECT a.*,p.title,p.sections,p.negative,p.solutions,p.declared_at,p.ends_at,u.name student FROM attempts a JOIN papers p ON p.id=a.paper_id JOIN users u ON u.id=a.user_id WHERE a.id=$1`, [id]);
  const student = viewer.role === 'student'; if (!a || (student && (a.user_id !== viewer.id || !a.submitted_at || held(a) || !(await getSpeed()).show))) throw new Oops(404, 'Speed record not found.');
  const qs = await attemptQuestions(q, a, a.paper_id); const byId = new Map(qs.map((x) => [x.id, x])); const rows = a.submitted_at ? a.report.rows.filter((r) => byId.has(r.id)) : mark(qs, a.answers, a.negative).report.rows; const no = new Map(rows.map((r, i) => [r.id, i + 1]));
  const steps = await q('SELECT ms,q,k,v FROM track WHERE attempt_id=$1 ORDER BY ms', [id]); const others = new Map((await q(`SELECT (r->>'id')::int id,round(avg((r->>'t')::numeric))::int t,count(*)::int n FROM attempts a, jsonb_array_elements(a.report->'rows') r WHERE a.paper_id=$1 AND a.id<>$2 AND a.submitted_at IS NOT NULL AND (r->>'t')::numeric>0 GROUP BY 1`, [a.paper_id, id])).map((x) => [x.id, x]));
  const list = rows.map((r, i) => {
    const x = byId.get(r.id); const mine = steps.filter((s) => s.q === r.id); const said = mine.filter((s) => s.k === 'a'); const o = others.get(r.id);
    const changes = said.slice(1).filter((s, k) => (x.qtype === 'multiple' ? said[k].v.some((y) => !s.v.includes(y)) : s.v !== said[k].v)).length; const was = said.length ? judge(x, said[0].v, 0) === 1 : null;
    return { n: i + 1, subject: x.subject, chapter: x.chapter, number: x.qtype === 'numeric', t: r.t, state: r.right ? 'r' : r.a !== null ? 'w' : a.answers[r.id]?.v ? 's' : 't', opened: mine.filter((s) => s.k === 'o').length, changes, first: said[0]?.ms ?? null, turned: changes && r.a !== null && was !== r.right ? (r.right ? 'better' : 'worse') : null, others: o && o.n >= (student ? 5 : 1) ? o.t : null };
  });
  const done = list.filter((x) => (x.state === 'r' || x.state === 'w') && x.t > 0); const of = (f) => avg(done.filter(f).map((x) => x.t)); const peers = await one('SELECT avg(speed)::float s,count(*)::int n FROM attempts WHERE paper_id=$1 AND id<>$2 AND speed IS NOT NULL', [a.paper_id, id]);
  const exits = await q(`SELECT kind,extract(epoch FROM at-$2::timestamptz)*1000 ms FROM events WHERE attempt_id=$1 ORDER BY id LIMIT 500`, [id, a.started_at]);
  const timeline = [...steps.map((s) => ({ ms: s.ms, n: no.get(s.q), k: s.k, v: s.v })), ...exits.map((e) => ({ ms: Math.round(Number(e.ms)), k: e.kind }))].sort((x, y) => x.ms - y.ms);
  return {
    id: a.id, user_id: student ? undefined : a.user_id, title: a.title, student: a.student, roll: a.roll, submitted_at: a.submitted_at, started_at: a.started_at, exits: a.exits, live: a.submitted_at ? null : { left: timeLeft(a, a.sections), online: online(a), seen_at: a.seen_at, now: no.get(a.cur) || null, section: a.sections[a.section].name },
    allowed: Math.round(minutesOf(a) * 60 / rows.length), pace: avg(done.map((x) => x.t)), right: of((x) => x.state === 'r'), wrong: of((x) => x.state === 'w'), others: peers.n >= (student ? 5 : 1) ? Math.round(peers.s * 10) / 10 : null, answered: list.filter((x) => 'rw'.includes(x.state)).length, total: list.length,
    quick: done.filter((x) => x.t < 10).length, quick_wrong: done.filter((x) => x.t < 10 && x.state === 'w').length, better: list.filter((x) => x.turned === 'better').length, worse: list.filter((x) => x.turned === 'worse').length, changed: list.filter((x) => x.changes).length,
    subjects: [...new Set(list.map((x) => x.subject))].map((s) => ({ subject: s, pace: of((x) => x.subject === s), total: list.filter((x) => x.subject === s).reduce((n, x) => n + x.t, 0) })), questions: list, steps: steps.length > 0, timeline,
  };
}

/** Everyone who is writing at this moment. */
export async function live() {
  await sweep(); const l = await q(`SELECT a.id,a.roll,a.layout,a.answers,a.section,a.section_started_at,a.started_at,a.exits,a.seen_at,a.cur,u.name,p.title,p.sections FROM attempts a JOIN users u ON u.id=a.user_id JOIN papers p ON p.id=a.paper_id WHERE a.submitted_at IS NULL ORDER BY a.started_at DESC LIMIT 500`);
  return l.map((a) => { const ids = a.layout.flat().map((x) => x.q); const done = ids.map((i) => a.answers[i]).filter(isAnswered); return { id: a.id, name: a.name, roll: a.roll, title: a.title, section: a.sections.length > 1 ? a.sections[a.section].name : null, now: ids.indexOf(a.cur) + 1 || null, on: a.cur ? a.answers[a.cur]?.t || 0 : null, total: ids.length, answered: done.length, pace: avg(done.map((r) => r.t).filter((t) => t > 0)), exits: a.exits, left: timeLeft(a, a.sections), online: online(a), seen_at: a.seen_at }; }).filter((a) => a.left > 0);
}

export const candidates = (examId) => q(`SELECT u.id,u.name,u.mobile,count(*)::int tests,round(avg(a.speed)::numeric,1)::float pace,(array_agg(a.speed ORDER BY a.submitted_at))[1]::float first,(array_agg(a.speed ORDER BY a.submitted_at DESC))[1]::float last,round(100.0*sum(a.correct)/NULLIF(sum(a.correct+a.wrong),0))::float accuracy,sum(a.correct+a.wrong)::int answered
  FROM attempts a JOIN users u ON u.id=a.user_id JOIN papers p ON p.id=a.paper_id WHERE p.exam_id=$1 AND a.submitted_at IS NOT NULL AND a.speed IS NOT NULL GROUP BY u.id ORDER BY 5,1 LIMIT 1000`, [examId]);
export async function overview(examId) {
  const exams = await q(`SELECT e.id,e.name,count(*)::int tests FROM attempts a JOIN papers p ON p.id=a.paper_id JOIN exams e ON e.id=p.exam_id WHERE a.speed IS NOT NULL GROUP BY e.id ORDER BY 3 DESC,1`); const settings = await getSpeed(); const exam = exams.find((e) => e.id === examId) || exams[0]; if (!exam) return { exams, settings, exam_id: null };
  const rows = await q(`SELECT x.id,x.subject,x.chapter,x.body,round(avg((r->>'t')::numeric))::int t,count(*)::int n,sum((r->>'t')::numeric)::float total,(sum((r->>'t')::numeric) FILTER (WHERE (r->>'right')::boolean))::float rt,(count(*) FILTER (WHERE (r->>'right')::boolean))::int rn FROM attempts a JOIN papers p ON p.id=a.paper_id, jsonb_array_elements(a.report->'rows') r JOIN questions x ON x.id=(r->>'id')::int WHERE p.exam_id=$1 AND a.submitted_at IS NOT NULL AND r->>'a' IS NOT NULL AND (r->>'t')::numeric>0 GROUP BY x.id`, [exam.id]);
  const sum = (l, k) => l.reduce((n, x) => n + (x[k] || 0), 0); const mean = (l) => ({ pace: sum(l, 'n') ? Math.round(sum(l, 'total') / sum(l, 'n')) : null, right: sum(l, 'rn') ? Math.round(sum(l, 'rt') / sum(l, 'rn')) : null, wrong: sum(l, 'n') > sum(l, 'rn') ? Math.round((sum(l, 'total') - sum(l, 'rt')) / (sum(l, 'n') - sum(l, 'rn'))) : null });
  const { sections } = await one('SELECT sections FROM exams WHERE id=$1', [exam.id]); const count = sections.reduce((n, s) => n + s.subjects.reduce((m, x) => m + x.count, 0), 0);
  return { exams, settings, exam_id: exam.id, allowed: Math.round(minutesOf({ sections }) * 60 / count), ...mean(rows), subjects: [...new Set(rows.map((x) => x.subject))].sort().map((s) => ({ subject: s, ...mean(rows.filter((x) => x.subject === s)) })), slow: rows.filter((x) => x.n >= 5).sort((x, y) => y.t - x.t).slice(0, 10).map(({ id, body, t, n }) => ({ id, body, t, n })), students: await candidates(exam.id) };
}
