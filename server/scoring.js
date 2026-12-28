// Marking and the Mark Leak Report. Pure functions, so they can be tested on their own.
export const LEAKS = ['unknown', 'slip', 'guess', 'time'];
const round = (n) => Math.round(n * 100) / 100;

/**
 * questions: [{id, subject, chapter, answer, marks}]  answers: {id: {a, c, t, v}}
 *   a = chosen option (null if none), c = sure | unsure | guess, t = seconds spent, v = opened
 */
export function mark(questions, answers, negative) {
  const leaks = Object.fromEntries(LEAKS.map((k) => [k, { marks: 0, count: 0 }]));
  const conf = Object.fromEntries(['sure', 'unsure', 'guess'].map((k) => [k, { total: 0, right: 0 }]));
  const chapters = new Map(); const subjects = new Map(); const rows = [];
  let score = 0, max = 0, correct = 0, wrong = 0, skipped = 0;
  for (const it of questions) {
    const r = answers[it.id] || {}; const answered = Number.isInteger(r.a); const right = answered && r.a === it.answer;
    const got = right ? it.marks : answered ? -it.marks * negative : 0;
    const lost = it.marks - got; let leak = null;
    max += it.marks; score += got;
    if (right) correct++; else if (answered) wrong++; else skipped++;
    if (answered && conf[r.c]) { conf[r.c].total++; if (right) conf[r.c].right++; }
    if (!right) {
      leak = answered ? (r.c === 'sure' ? 'slip' : r.c === 'guess' ? 'guess' : 'unknown') : r.v ? 'unknown' : 'time';
      leaks[leak].marks += lost; leaks[leak].count++;
    }
    const ck = `${it.subject}\u0000${it.chapter}`;
    const c = chapters.get(ck) || { subject: it.subject, chapter: it.chapter, max: 0, lost: 0, total: 0, right: 0 };
    c.max += it.marks; c.lost += lost; c.total++; c.right += right ? 1 : 0; chapters.set(ck, c);
    const s = subjects.get(it.subject) || { subject: it.subject, max: 0, score: 0, total: 0, right: 0, seconds: 0 };
    s.max += it.marks; s.score += got; s.total++; s.right += right ? 1 : 0; s.seconds += r.t || 0; subjects.set(it.subject, s);
    rows.push({ id: it.id, a: answered ? r.a : null, c: r.c || null, t: r.t || 0, right, leak });
  }
  for (const k of LEAKS) leaks[k].marks = round(leaks[k].marks);
  const tidy = (o) => ({ ...o, ...('lost' in o ? { lost: round(o.lost) } : { score: round(o.score) }) });
  return {
    score: round(score), max: round(max), correct, wrong, skipped,
    report: {
      leaks, conf, rows,
      chapters: [...chapters.values()].map(tidy).sort((a, b) => b.lost - a.lost || a.chapter.localeCompare(b.chapter)),
      subjects: [...subjects.values()].map(tidy),
      pace: questions.map((it) => answers[it.id]).filter((r) => r && Number.isInteger(r.a) && r.f >= 0).map((r) => r.f).sort((a, b) => a - b),
    },
  };
}

/** Practice seat allotment: the first choice, in the student's order, whose cutoff they meet. */
export function allot(percentile, choices) {
  const list = choices.map((c, i) => ({ ...c, rank: i + 1, gap: round(percentile - c.cutoff), open: percentile >= c.cutoff }));
  const seat = list.find((c) => c.open) || null;
  const better = seat ? list.slice(0, seat.rank - 1) : list;
  const wasted = seat ? list.slice(seat.rank).filter((c) => c.cutoff > seat.cutoff && c.open) : [];
  return { seat, list, nearest: better.length ? better.reduce((a, b) => (b.gap > a.gap ? b : a)) : null, outOfOrder: wasted };
}
