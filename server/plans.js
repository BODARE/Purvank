// Plans: Free, Exam Pass and All Exams. Off until the admin turns them on, so everything is free by default.
import { q, one } from './db.js';
import { Oops } from './auth.js';

const DEFAULT = { on: false, upi: '', payee: '', exam: 499, all: 999, daily: 20 };
export const getPlans = async () => ({ ...DEFAULT, ...((await one(`SELECT value FROM settings WHERE key='plans'`))?.value || {}) });
export const putPlans = (v) => q(`INSERT INTO settings(key,value) VALUES('plans',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(v)]);

/** What this student has paid for: all exams, or a list of exam ids. */
export async function access(user, plans) {
  const p = plans || await getPlans(); if (!p.on) return { all: true, exams: [], free: false };
  // An institute's subscription covers its students until its last day: all of them, or only those given a seat when seats are limited.
  if (user.college_id && await one('SELECT 1 FROM colleges WHERE id=$1 AND active AND pass_until>=CURRENT_DATE AND (seats IS NULL OR $2)', [user.college_id, user.seat === true])) return { all: true, exams: [], free: false, college: true };
  const rows = await q(`SELECT plan,exam_id,expires_at FROM passes WHERE user_id=$1 AND status='active' AND expires_at>now()`, [user.id]);
  return { all: rows.some((r) => r.plan === 'all'), exams: rows.filter((r) => r.plan === 'exam').map((r) => r.exam_id), free: !rows.length };
}
export const covers = (a, examId) => a.all || a.exams.includes(examId);
export const needPass = () => new Oops(402, 'This is part of a paid plan. Choose a plan to open it.', { plans: true });
