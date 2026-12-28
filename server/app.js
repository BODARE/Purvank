import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import QRCode from 'qrcode';
import { q, one, tx } from './db.js';
import * as A from './auth.js';
import * as E from './exam.js';
import { allot } from './scoring.js';
import { SUBJECTS, TEMPLATE, clean, fingerprint, parseCsv, readUpload, tableToObjects, toCsv } from './importer.js';

const { bad, Oops, need, needConsent, audit } = A;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = (p) => express.static(path.join(root, 'node_modules', p), { maxAge: '30d', immutable: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });

const str = (v, name, max = 200, min = 1) => { const s = String(v ?? '').trim(); if (s.length < min) throw bad(`Enter ${name}.`); if (s.length > max) throw bad(`${name[0].toUpperCase()}${name.slice(1)} is too long.`); return s; };
const opt = (v, max = 200) => { const s = String(v ?? '').trim().slice(0, max); return s || null; };
const id = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw new Oops(404, 'Not found.'); return n; };
const optId = (v) => (v === undefined || v === null || v === '' ? null : id(v));
const mobile = (v, who = 'a 10-digit mobile number') => { const s = String(v ?? '').replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, ''); if (!/^[6-9]\d{9}$/.test(s)) throw bad(`Enter ${who}.`); return s; };
const email = (v) => { const s = String(v ?? '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.length > 200) throw bad('Enter a valid email address.'); return s; };
const password = (v) => { const s = String(v ?? ''); if (s.length < 8) throw bad('Use a password of at least 8 characters.'); if (s.length > 200) throw bad('That password is too long.'); return s; };
const when = (v) => { if (!v) return null; const d = new Date(v); if (Number.isNaN(+d)) throw bad('Enter a valid date and time.'); return d; };
const num = (v, name, lo, hi) => { const n = Number(v); if (v === '' || v === null || v === undefined || !Number.isFinite(n) || n < lo || n > hi) throw bad(`${name} must be between ${lo} and ${hi}.`); return n; };
const age = (dob) => { const d = new Date(dob), n = new Date(); return n.getFullYear() - d.getFullYear() - (n < new Date(n.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0); };
const like = (s) => `%${String(s).slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`;
const csv = (res, name, rows) => res.set('Content-Type', 'text/csv; charset=utf-8').attachment(name).send(toCsv(rows));
const ist = (d) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '');
const dup = (e, map) => { if (e.code === '23505') for (const [k, m] of Object.entries(map)) if (String(e.constraint || e.message).includes(k)) throw new Oops(409, m); throw e; };

export function createApp() {
  const app = express();
  app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false); app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'], fontSrc: ["'self'"], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null } },
    referrerPolicy: { policy: 'same-origin' },
  }), compression());
  app.get('/healthz', async (_q, r) => { await q('SELECT 1'); r.json({ ok: true }); });
  app.use('/vendor/katex', mod('katex/dist')); app.use('/vendor/latin', mod('@fontsource-variable/anek-latin')); app.use('/vendor/deva', mod('@fontsource-variable/anek-devanagari'));
  app.use(express.static(path.join(root, 'public'), { index: false, maxAge: 0 }));

  const api = express.Router();
  const version = (process.env.RENDER_GIT_COMMIT || `local-${Date.now()}`).slice(0, 20); // tells open pages and apps that a new version is live
  api.use((req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'X-Version': version }); if (req.method !== 'GET' && req.get('X-Purvank') !== '1') throw new Oops(403, 'Request refused.'); next(); });
  // Limits are generous per address because a whole college lab shares one.
  const lim = (max, minutes, keyGenerator) => rateLimit({ windowMs: minutes * 60e3, limit: max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Wait a few minutes and try again.' }, ...(keyGenerator && { keyGenerator }) });
  api.use(lim(12000, 5), express.json({ limit: '3mb' }), cookieParser(), A.loadUser);
  const loginLimits = [lim(400, 15), lim(12, 15, (req) => `login:${String(req.body?.login || '').trim().toLowerCase().slice(0, 100)}`)];

  /* ---------- public ---------- */
  const me = (u) => (u ? {
    id: u.id, role: u.role, name: u.name, email: u.email, mobile: u.mobile, exam_id: u.exam_id, class_level: u.class_level, district: u.district, consent: u.consent, parent_name: u.parent_name,
    consent_token: u.consent !== 'ok' ? u.consent_token : null, share_college: u.share_college, college_id: u.college_id, must_change: u.must_change, totp_on: u.totp_on,
  } : null);
  api.get('/boot', async (req, res) => res.json({
    user: me(req.user), apk: 1 /* newest Android app shell: match versionCode and the PurvankApp/N user agent */, subjects: SUBJECTS, contact: process.env.CONTACT_EMAIL || null,
    exams: await q('SELECT id,code,name,sections,negative FROM exams WHERE active ORDER BY id'),
  }));
  api.get('/college/:slug', async (req, res) => { const c = await one('SELECT name,slug,city,tagline FROM colleges WHERE slug=$1 AND active', [req.params.slug]); if (!c) throw new Oops(404, 'College not found.'); res.json(c); });
  api.post('/enquiries', lim(10, 60), async (req, res) => {
    const b = req.body; await q('INSERT INTO enquiries(college,person,contact,message) VALUES($1,$2,$3,$4)', [str(b.college, 'your college name'), str(b.person, 'your name'), str(b.contact, 'a phone number or email'), opt(b.message, 1000)]); res.json({ ok: true });
  });

  api.post('/register', lim(400, 60), async (req, res) => {
    const b = req.body; const name = str(b.name, 'your full name', 100, 2); const mob = mobile(b.mobile); const pass = password(b.password);
    const dob = new Date(b.dob); if (Number.isNaN(+dob) || age(dob) < 13 || age(dob) > 80) throw bad('Enter your correct date of birth. You must be at least 13.');
    const exam = await one('SELECT id FROM exams WHERE id=$1 AND active', [id(b.exam_id)]); if (!exam) throw bad('Choose your exam.');
    if (b.agree !== true) throw bad('Read and accept the privacy notice to continue.');
    const minor = age(dob) < 18; let pn = null, pm = null;
    if (minor) { pn = str(b.parent_name, 'your parent or guardian’s name', 100, 2); pm = mobile(b.parent_mobile, 'your parent or guardian’s 10-digit mobile number'); if (pm === mob) throw bad('Your parent’s mobile number must be different from yours.'); }
    const college = b.college ? await one('SELECT id FROM colleges WHERE slug=$1 AND active', [String(b.college)]) : null;
    const share = b.share === true && !!college;
    let u; try {
      u = await one(`INSERT INTO users(role,name,mobile,pass,dob,class_level,exam_id,district,college_id,consent,parent_name,parent_mobile,consent_token,share_college,share_at)
        VALUES('student',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [name, mob, await A.hashPassword(pass), b.dob, opt(b.class_level, 30), exam.id, opt(b.district, 80), college?.id ?? null, minor ? 'pending' : 'ok', pn, pm, minor ? A.token(24) : null, share, share ? new Date() : null]);
    } catch (e) { dup(e, { mobile: 'This mobile number is already registered. Sign in instead.' }); }
    await A.startSession(req, res, u); res.json({ user: me(u) });
  });

  api.post('/login', ...loginLimits, async (req, res) => {
    const login = String(req.body.login || '').trim().toLowerCase(); const pass = String(req.body.password || '');
    const digits = login.replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
    const u = await one('SELECT * FROM users WHERE email=$1 OR mobile=$2', [login, digits]);
    if (!u) await A.burnTime(pass);
    if (!u || !(await A.checkPassword(pass, u.pass)) || !u.active) throw new Oops(401, 'The mobile number or email and password do not match.');
    if (u.totp_on) {
      if (!req.body.code) return res.json({ need_code: true });
      const step = A.checkTotp(u.totp_secret, req.body.code, u.totp_last); if (!step) throw new Oops(401, 'That code is not right. Use the newest code in your authenticator app.');
      await q('UPDATE users SET totp_last=$2 WHERE id=$1', [u.id, step]);
    }
    await A.startSession(req, res, u); if (u.role !== 'student') await audit(u, 'Signed in'); res.json({ user: me(u) });
  });
  api.post('/logout', async (req, res) => { await A.endSession(req, res); res.json({ ok: true }); });
  api.post('/password', lim(20, 15), async (req, res) => {
    if (!req.user) throw new Oops(401, 'Please sign in again.');
    // Someone using a temporary password has just signed in with it, so it is not asked for twice.
    if (!req.user.must_change && !(await A.checkPassword(String(req.body.current || ''), req.user.pass))) throw bad('Your current password is not right.');
    const next = password(req.body.next); if (await A.checkPassword(next, req.user.pass)) throw bad('Choose a password different from the one you have now.');
    await q('UPDATE users SET pass=$2,must_change=false WHERE id=$1', [req.user.id, await A.hashPassword(next)]); await q('DELETE FROM sessions WHERE user_id=$1 AND id<>$2', [req.user.id, req.sid]); res.json({ ok: true });
  });

  // Parent consent: reached by a private link.
  const child = async (t) => { const u = await one('SELECT * FROM users WHERE consent_token=$1', [String(t)]); if (!u) throw new Oops(404, 'This consent link is not valid.'); return u; };
  api.get('/consent/:t', async (req, res) => { const u = await child(req.params.t); const c = u.college_id && await one('SELECT name FROM colleges WHERE id=$1', [u.college_id]); res.json({ student: u.name, parent: u.parent_name, status: u.consent, share: u.share_college, college: c?.name || null }); });
  api.post('/consent/:t', lim(40, 15), async (req, res) => {
    const u = await child(req.params.t); const yes = req.body.agree === true;
    if (yes && String(req.body.name || '').trim().length < 2) throw bad('Type your full name to give consent.');
    if (yes && mobile(req.body.mobile, 'your 10-digit mobile number') !== u.parent_mobile) throw bad('This is not the parent mobile number given at registration.');
    await q(`UPDATE users SET consent=$2,consent_at=now(),parent_name=COALESCE($3,parent_name),share_college=share_college AND $4 WHERE id=$1`, [u.id, yes ? 'ok' : 'withdrawn', yes ? opt(req.body.name, 100) : null, yes && req.body.share === true]);
    await audit(u, yes ? 'Parent consent given' : 'Parent consent withdrawn', `student ${u.id}`); res.json({ status: yes ? 'ok' : 'withdrawn' });
  });

  /* ---------- student ---------- */
  const stu = [need('student'), needConsent];
  api.get('/student/home', ...stu, async (req, res) => {
    const u = req.user;
    const papers = await q(`SELECT p.id,p.title,p.kind,p.sections,p.negative,p.starts_at,p.ends_at,p.max_attempts,c.name college,
        (SELECT count(*)::int FROM paper_questions WHERE paper_id=p.id) questions FROM papers p LEFT JOIN colleges c ON c.id=p.college_id
      WHERE p.status='live' AND p.exam_id=$1 AND (p.college_id IS NULL OR p.college_id=$2) ORDER BY (p.kind='diagnostic') DESC, p.starts_at NULLS LAST, p.id DESC LIMIT 100`, [u.exam_id, u.college_id]);
    const attempts = await q(`SELECT a.id,a.paper_id,a.number,a.score,a.max,a.submitted_at,a.started_at,p.title FROM attempts a JOIN papers p ON p.id=a.paper_id WHERE a.user_id=$1 ORDER BY a.started_at DESC LIMIT 200`, [u.id]);
    res.json({ papers: papers.map((p) => ({ ...p, minutes: E.minutesOf(p) })), attempts });
  });
  api.patch('/student/profile', need('student'), async (req, res) => {
    const b = req.body; const share = b.share_college === true && !!req.user.college_id; const exam = await one('SELECT id FROM exams WHERE id=$1 AND active', [id(b.exam_id)]); if (!exam) throw bad('Choose your exam.');
    await q(`UPDATE users SET name=$2,district=$3,class_level=$4,exam_id=$5,share_at=CASE WHEN $6 AND NOT share_college THEN now() ELSE share_at END,share_college=$6 WHERE id=$1`, [req.user.id, str(b.name, 'your full name', 100, 2), opt(b.district, 80), opt(b.class_level, 30), exam.id, share]);
    res.json({ user: me(await one('SELECT * FROM users WHERE id=$1', [req.user.id])) });
  });
  api.get('/student/data', need('student'), async (req, res) => { const { pass, consent_token, totp_secret, totp_last, lead_note, lead_status, ...u } = req.user; res.attachment('my-purvank-data.json').json({ profile: u, attempts: await q('SELECT paper_id,number,roll,answers,started_at,submitted_at,score,max,report,exits FROM attempts WHERE user_id=$1', [u.id]) }); });
  api.delete('/student/account', need('student'), lim(10, 15), async (req, res) => { if (!(await A.checkPassword(String(req.body.password || ''), req.user.pass))) throw bad('Your password is not right.'); await q('DELETE FROM users WHERE id=$1', [req.user.id]); await audit(null, 'Student deleted own account', `student ${req.user.id}`); await A.endSession(req, res); res.json({ ok: true }); });
  api.get('/student/ticket/:id', ...stu, async (req, res) => { const p = await E.canSee(req.user, id(req.params.id)); res.json({ paper: { id: p.id, title: p.title, exam: p.exam, sections: p.sections, negative: p.negative, starts_at: p.starts_at, ends_at: p.ends_at, minutes: E.minutesOf(p) }, roll: E.rollNo(p, req.user), seat: E.seatNo(p, req.user), name: req.user.name }); });
  api.post('/student/papers/:id/start', ...stu, async (req, res) => res.json(await E.start(req.user, id(req.params.id))));
  api.get('/attempts/:id', ...stu, async (req, res) => res.json(await E.view(req.user, id(req.params.id))));
  api.put('/attempts/:id/answers', ...stu, async (req, res) => res.json(await E.save(req.user, id(req.params.id), req.body.items)));
  api.post('/attempts/:id/finish', ...stu, async (req, res) => res.json(await E.view(req.user, id(req.params.id), num(req.body.section, 'Section', 0, 50))));
  api.post('/attempts/:id/event', ...stu, async (req, res) => res.json(await E.logEvent(req.user, id(req.params.id), req.body.kind)));
  api.get('/reports/:id', need('student', 'admin'), async (req, res) => res.json(await E.report(id(req.params.id), req.user)));

  // Practice never serves a question that could still appear in a mock this student has not finished.
  const SAFE = `q.status='approved' AND NOT EXISTS (SELECT 1 FROM paper_questions pq JOIN papers p ON p.id=pq.paper_id WHERE pq.question_id=q.id AND p.status='live' AND (p.ends_at IS NULL OR p.ends_at>now()) AND (p.kind='mock' OR p.exam_id=(SELECT exam_id FROM users WHERE id=$1))
    AND (p.solutions='after_close' OR (SELECT count(*) FROM attempts a WHERE a.paper_id=p.id AND a.user_id=$1 AND a.submitted_at IS NOT NULL)=0))
    AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id=$1 AND a.submitted_at IS NULL)`;
  const examSubjects = (e) => [...new Set(e.sections.flatMap((s) => s.subjects.map((x) => x.subject)))];
  api.get('/practice', ...stu, async (req, res) => {
    const e = await one('SELECT sections FROM exams WHERE id=$1', [req.user.exam_id]); const subs = e ? examSubjects(e) : SUBJECTS;
    if (!req.query.chapter) return res.json({ chapters: await q(`SELECT q.subject,q.chapter,count(*)::int n FROM questions q WHERE ${SAFE} AND q.subject=ANY($2) GROUP BY 1,2 ORDER BY 1,2`, [req.user.id, subs]) });
    res.json({ questions: (await q(`SELECT q.id,q.subject,q.chapter,q.difficulty,q.body,q.options,q.image_id image FROM questions q WHERE ${SAFE} AND q.subject=$2 AND q.chapter=$3 ORDER BY random() LIMIT 10`, [req.user.id, String(req.query.subject), String(req.query.chapter)])) });
  });
  api.post('/practice/check', ...stu, async (req, res) => { const x = await one(`SELECT q.answer,q.explanation FROM questions q WHERE ${SAFE} AND q.id=$2`, [req.user.id, id(req.body.id)]); if (!x) throw new Oops(404, 'This question is not open for practice.'); res.json(x); });

  // Mock CAP. The category is used for this calculation only and is never stored.
  api.get('/cap', ...stu, async (req, res) => {
    const cats = (await q('SELECT DISTINCT category FROM cap_options ORDER BY 1')).map((x) => x.category); const cat = cats.includes(req.query.category) ? req.query.category : cats.includes('OPEN') ? 'OPEN' : cats[0];
    const best = await one(`SELECT max(round((100.0*(SELECT count(*) FROM attempts b WHERE b.paper_id=a.paper_id AND b.number=1 AND b.submitted_at IS NOT NULL AND b.score<=a.score)/(SELECT count(*) FROM attempts b WHERE b.paper_id=a.paper_id AND b.number=1 AND b.submitted_at IS NOT NULL))::numeric,2))::float p
      FROM attempts a JOIN papers x ON x.id=a.paper_id WHERE a.user_id=$1 AND a.number=1 AND a.submitted_at IS NOT NULL AND x.exam_id=$2 AND (SELECT count(*) FROM attempts b WHERE b.paper_id=a.paper_id AND b.number=1 AND b.submitted_at IS NOT NULL)>=30`, [req.user.id, req.user.exam_id]);
    res.json({ categories: cats, category: cat, percentile: best?.p ?? null, options: await q('SELECT id,college,branch,city,year,sample FROM cap_options WHERE category=$1 ORDER BY college,branch LIMIT 5000', [cat]) });
  });
  api.post('/cap/run', ...stu, async (req, res) => {
    const pct = num(req.body.percentile, 'Percentile', 0, 100); const ids = (Array.isArray(req.body.choices) ? req.body.choices : []).map(id); if (!ids.length) throw bad('Add at least one choice.'); if (ids.length > 300 || new Set(ids).size !== ids.length) throw bad('Check your list of choices.');
    const rows = new Map((await q('SELECT id,college,branch,city,category,cutoff,year,sample FROM cap_options WHERE id=ANY($1::int[])', [ids])).map((x) => [x.id, x])); if (rows.size !== ids.length || new Set([...rows.values()].map((x) => x.category)).size > 1) throw bad('Some choices have changed. Build the list again.');
    res.json(allot(pct, ids.map((i) => rows.get(i))));
  });

  /* ---------- college ---------- */
  const col = need('college');
  const LEADS = ['new', 'contacted', 'visited', 'admitted', 'not_interested'];
  const leads = (cid) => q(`SELECT u.id,u.name,u.mobile,u.class_level,u.district,e.name exam,u.lead_status,u.lead_note,u.share_at,
      (SELECT count(*)::int FROM attempts a WHERE a.user_id=u.id AND a.submitted_at IS NOT NULL) mocks,
      (SELECT round((100*max(a.score/NULLIF(a.max,0)))::numeric,1)::float FROM attempts a WHERE a.user_id=u.id AND a.submitted_at IS NOT NULL) best
    FROM users u LEFT JOIN exams e ON e.id=u.exam_id WHERE u.role='student' AND u.college_id=$1 AND u.share_college AND u.consent='ok' AND u.active ORDER BY u.share_at DESC LIMIT 5000`, [cid]);
  api.get('/college-panel', col, async (req, res) => {
    const c = await one('SELECT * FROM colleges WHERE id=$1', [req.user.college_id]);
    const link = `${req.protocol}://${req.get('host')}/c/${c.slug}`;
    const counts = await one(`SELECT count(*)::int registered, count(*) FILTER (WHERE EXISTS(SELECT 1 FROM attempts a WHERE a.user_id=u.id AND a.submitted_at IS NOT NULL))::int tested FROM users u WHERE role='student' AND college_id=$1`, [c.id]);
    const weak = await q(`SELECT ch->>'subject' subject, ch->>'chapter' chapter, round((100*sum((ch->>'right')::numeric)/sum((ch->>'total')::numeric)),0)::float accuracy, sum((ch->>'total')::int)::int answered
      FROM attempts a JOIN users u ON u.id=a.user_id, jsonb_array_elements(a.report->'chapters') ch WHERE u.college_id=$1 AND a.submitted_at IS NOT NULL GROUP BY 1,2 HAVING count(DISTINCT a.user_id)>=5 ORDER BY 3 LIMIT 8`, [c.id]);
    res.json({ college: { name: c.name, slug: c.slug, city: c.city, tagline: c.tagline }, link, qr: await QRCode.toDataURL(link, { margin: 1, width: 360 }), counts, leads: await leads(c.id), weak });
  });
  api.patch('/college-panel', col, async (req, res) => { await q('UPDATE colleges SET tagline=$2 WHERE id=$1', [req.user.college_id, opt(req.body.tagline, 160)]); res.json({ ok: true }); });
  api.patch('/college-panel/leads/:id', col, async (req, res) => {
    if (!LEADS.includes(req.body.status)) throw bad('Choose a status.');
    const [u] = await q(`UPDATE users SET lead_status=$3,lead_note=$4 WHERE id=$1 AND college_id=$2 AND role='student' AND share_college AND consent='ok' RETURNING id`, [id(req.params.id), req.user.college_id, req.body.status, opt(req.body.note, 500)]); if (!u) throw new Oops(404, 'Student not found.'); res.json({ ok: true });
  });
  api.get('/college-panel/leads.csv', col, async (req, res) => { const l = await leads(req.user.college_id); await audit(req.user, 'Downloaded consented students', `${l.length} rows`); csv(res, 'students.csv', [['Name', 'Mobile', 'Class', 'District', 'Exam', 'Mocks taken', 'Best score %', 'Status', 'Note', 'Agreed to share on'], ...l.map((x) => [x.name, x.mobile, x.class_level, x.district, x.exam, x.mocks, x.best, x.lead_status, x.lead_note, ist(x.share_at)])]); });

  /* ---------- staff: question bank ---------- */
  const staff = need('admin', 'teacher'); const adm = need('admin');
  api.post('/admin/import', staff, upload.single('file'), async (req, res) => {
    const d = { subject: opt(req.body.subject), class_level: opt(req.body.class_level), chapter: opt(req.body.chapter), difficulty: opt(req.body.difficulty) };
    const out = await readUpload(req.file, String(req.body.text || '').slice(0, 1e6), d);
    const known = new Set((await q('SELECT fingerprint FROM questions WHERE fingerprint=ANY($1)', [out.rows.map((r) => fingerprint(r.body, r.options))])).map((x) => x.fingerprint));
    res.json({ ...out, rows: out.rows.map((r) => ({ ...r, duplicate: known.has(fingerprint(r.body, r.options)) })), file: req.file?.originalname || 'Pasted text' });
  });
  const insertQ = (run, r, status, source, by) => run(`INSERT INTO questions(subject,class_level,chapter,difficulty,body,options,answer,explanation,image_id,status,source,fingerprint,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(fingerprint) DO NOTHING RETURNING id`,
    [r.subject, r.class_level, r.chapter || null, r.difficulty, r.body, JSON.stringify(r.options), r.answer, r.explanation || null, r.image_id, status, source, fingerprint(r.body, r.options), by]);
  api.post('/admin/questions/bulk', staff, async (req, res) => {
    const rows = (Array.isArray(req.body.rows) ? req.body.rows : []).slice(0, 500).map(clean); if (!rows.length) throw bad('Nothing to save.');
    const approve = req.body.approve === true && req.user.role === 'admin'; const out = { saved: 0, approved: 0, skipped: 0, ids: [] };
    await tx(async (t) => {
      for (const r of rows) {
        if (!r.subject || !r.body) { out.skipped++; continue; } const ok = approve && !r.issues.length;
        let [x] = await insertQ(t, r, ok ? 'approved' : 'draft', opt(req.body.source, 200), req.user.id);
        if (x) { out.saved++; if (ok) out.approved++; } else { out.skipped++; [x] = await t('SELECT id FROM questions WHERE fingerprint=$1', [fingerprint(r.body, r.options)]); }
        if (x) out.ids.push(x.id);
      }
    });
    await audit(req.user, 'Imported questions', `${out.saved} saved, ${out.approved} approved, from ${opt(req.body.source) || 'upload'}`); res.json(out);
  });
  api.get('/admin/questions', staff, async (req, res) => {
    const w = [], p = []; const add = (s, v) => { p.push(v); w.push(s.replaceAll('?', `$${p.length}`)); };
    if (req.query.subject) add('subject=?', String(req.query.subject)); if (['draft', 'approved'].includes(req.query.status)) add('status=?', req.query.status); if (req.query.difficulty) add('difficulty=?', String(req.query.difficulty)); if (req.query.search) add('(body ILIKE ? OR chapter ILIKE ?)', like(req.query.search));
    const where = w.length ? `WHERE ${w.join(' AND ')}` : ''; const page = Math.max(0, Math.min(1e5, Number(req.query.page) | 0));
    res.json({ total: (await one(`SELECT count(*)::int n FROM questions ${where}`, p)).n, rows: await q(`SELECT id,subject,class_level,chapter,difficulty,body,options,answer,explanation,image_id,status,source,(SELECT count(*)::int FROM paper_questions WHERE question_id=questions.id) used FROM questions ${where} ORDER BY id DESC LIMIT 25 OFFSET ${page * 25}`, p), summary: await q(`SELECT subject,count(*) FILTER (WHERE status='approved')::int approved,count(*) FILTER (WHERE status='draft')::int draft FROM questions GROUP BY 1 ORDER BY 1`) });
  });
  api.get('/admin/question/:id', staff, async (req, res) => { const x = await one('SELECT id,subject,class_level,chapter,difficulty,body,options,answer,explanation,image_id,status FROM questions WHERE id=$1', [id(req.params.id)]); if (!x) throw new Oops(404, 'Question not found.'); res.json(x); });
  const editable = (u, x) => { if (!x) throw new Oops(404, 'Question not found.'); if (u.role === 'teacher' && (x.status !== 'draft' || x.created_by !== u.id)) throw new Oops(403, 'Teachers can change only their own drafts. Ask the admin.'); };
  api.put('/admin/questions/:id', staff, async (req, res) => {
    const isNew = req.params.id === 'new'; const r = clean(req.body); if (!r.subject || !r.body) throw bad('Choose a subject and type the question.');
    const status = req.body.status === 'approved' && req.user.role === 'admin' ? 'approved' : 'draft'; if (status === 'approved' && r.issues.length) throw bad(`Before approving, fix: ${r.issues.join(', ')}.`);
    if (isNew) { const [x] = await insertQ(q, r, status, 'Typed in', req.user.id); if (!x) throw new Oops(409, 'This question is already in the bank.'); return res.json({ id: x.id }); }
    const x = await one('SELECT * FROM questions WHERE id=$1', [id(req.params.id)]); editable(req.user, x);
    const inLive = await one(`SELECT 1 FROM paper_questions pq JOIN attempts a ON a.paper_id=pq.paper_id WHERE pq.question_id=$1`, [x.id]);
    if (inLive && (r.options.length !== x.options.length || status === 'draft')) throw bad('Students have already seen this question. You can correct its text and answer, but not remove options or move it to draft.');
    if (status === 'draft' && await one(`SELECT 1 FROM paper_questions pq JOIN papers p ON p.id=pq.paper_id WHERE pq.question_id=$1 AND p.status='live'`, [x.id])) throw bad('This question is in a live exam, so it must stay approved.');
    try { await q(`UPDATE questions SET subject=$2,class_level=$3,chapter=$4,difficulty=$5,body=$6,options=$7,answer=$8,explanation=$9,image_id=$10,status=$11,fingerprint=$12 WHERE id=$1`, [x.id, r.subject, r.class_level, r.chapter || null, r.difficulty, r.body, JSON.stringify(r.options), r.answer, r.explanation || null, r.image_id, status, fingerprint(r.body, r.options)]); } catch (e) { dup(e, { fingerprint: 'Another question has the same text and options.' }); }
    if (r.answer !== x.answer) await audit(req.user, 'Changed an answer key', `question ${x.id}`);
    res.json({ id: x.id, rescore: inLive && r.answer !== x.answer ? (await q('SELECT DISTINCT paper_id FROM paper_questions WHERE question_id=$1', [x.id])).map((y) => y.paper_id) : [] });
  });
  api.post('/admin/questions/approve', adm, async (req, res) => { const ids = (req.body.ids || []).slice(0, 500).map(id); const r = await q(`UPDATE questions SET status='approved' WHERE id=ANY($1::int[]) AND status='draft' AND answer IS NOT NULL AND COALESCE(chapter,'')<>'' AND jsonb_array_length(options)>=2 AND NOT options @> '[""]' RETURNING id`, [ids]); await audit(req.user, 'Approved questions', `${r.length} questions`); res.json({ approved: r.length, left: ids.length - r.length }); });
  api.delete('/admin/questions/:id', staff, async (req, res) => { const x = await one('SELECT * FROM questions WHERE id=$1', [id(req.params.id)]); editable(req.user, x); if (await one('SELECT 1 FROM paper_questions WHERE question_id=$1', [x.id])) throw bad('This question is used in an exam. Remove it from the exam first.'); await q('DELETE FROM questions WHERE id=$1', [x.id]); await audit(req.user, 'Deleted a question', `question ${x.id}`); res.json({ ok: true }); });
  api.post('/admin/images', staff, upload.single('file'), async (req, res) => {
    const b = req.file?.buffer; if (!b) throw bad('Choose a picture.'); if (b.length > 600 * 1024) throw bad('Use a picture smaller than 600 KB.');
    const mime = b.subarray(0, 4).toString('hex') === '89504e47' ? 'image/png' : b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg' : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null; if (!mime) throw bad('Use a PNG, JPG or WebP picture.');
    res.json(await one('INSERT INTO images(mime,data) VALUES($1,$2) RETURNING id', [mime, b]));
  });
  api.get('/images/:id', need('student', 'admin', 'teacher'), async (req, res) => {
    const n = id(req.params.id); // a student can open a picture only once its question has been shown to them
    if (req.user.role === 'student' && !(await one(`SELECT 1 FROM questions q WHERE q.image_id=$2 AND ((${SAFE}) OR EXISTS(SELECT 1 FROM attempts a, jsonb_array_elements(a.layout) WITH ORDINALITY s(v,i), jsonb_array_elements(s.v) x WHERE a.user_id=$1 AND (x->>'q')::int=q.id AND (a.submitted_at IS NOT NULL OR s.i<=a.section+1)))`, [req.user.id, n]))) throw new Oops(404, 'Picture not found.');
    const x = await one('SELECT * FROM images WHERE id=$1', [n]); if (!x) throw new Oops(404, 'Picture not found.'); res.set({ 'Content-Type': x.mime, 'Cache-Control': 'private, max-age=3600' }).send(Buffer.from(x.data));
  });
  api.get('/admin/template.csv', staff, (_req, res) => csv(res, 'purvank-question-template.csv', [TEMPLATE, ['Physics', '12', 'Current Electricity', 'easy', 'A 6 V battery drives 2 A through a resistor. Its resistance is:', '2 Ω', '3 Ω', '6 Ω', '12 Ω', 'B', '$R = V/I = 6/2 = 3$ Ω'], ['Mathematics', '12', 'Matrices', 'medium', 'If $|A| = 3$ for a 2 × 2 matrix, then $|2A|$ is:', '6', '9', '12', '24', 'C', '$|2A| = 2^2|A| = 12$']]));
  api.get('/admin/questions.csv', adm, async (req, res) => { const l = await q('SELECT * FROM questions ORDER BY id'); await audit(req.user, 'Downloaded question bank', `${l.length} rows`); csv(res, 'purvank-questions.csv', [[...TEMPLATE, 'status'], ...l.map((x) => [x.subject, x.class_level, x.chapter, x.difficulty, x.body, x.options[0], x.options[1], x.options[2], x.options[3], x.answer === null ? '' : 'ABCD'[x.answer], x.explanation, x.status])]); });

  /* ---------- admin: exams ---------- */
  const listP = `SELECT p.*,e.name exam,c.name college,(SELECT count(*)::int FROM paper_questions WHERE paper_id=p.id) questions,(SELECT count(*)::int FROM attempts WHERE paper_id=p.id) attempts,(SELECT count(*)::int FROM attempts WHERE paper_id=p.id AND submitted_at IS NULL) running FROM papers p JOIN exams e ON e.id=p.exam_id LEFT JOIN colleges c ON c.id=p.college_id`;
  api.get('/admin/papers', adm, async (_q, res) => res.json({ papers: (await q(`${listP} ORDER BY p.id DESC LIMIT 500`)).map((p) => ({ ...p, minutes: E.minutesOf(p) })), colleges: await q('SELECT id,name FROM colleges ORDER BY name') }));
  const settings = (b) => {
    const s = { title: str(b.title, 'a title', 150), starts: when(b.starts_at), ends: when(b.ends_at), tries: num(b.max_attempts ?? 1, 'Attempts allowed', 1, 20), sol: b.solutions === 'after_close' ? 'after_close' : 'instant', college: optId(b.college_id), kind: b.kind === 'diagnostic' ? 'diagnostic' : 'mock', neg: num(b.negative ?? 0, 'Negative marking', 0, 1) };
    if (s.starts && s.ends && s.ends <= s.starts) throw bad('The closing time must be after the opening time.'); if (s.sol === 'after_close' && !s.ends) throw bad('To show solutions after the exam closes, set a closing time.'); return s;
  };
  /** Chooses questions for one subject: aims for the CET class mix and a fair difficulty spread, least-used questions first. */
  async function pick(subject, count, taken) {
    const pool = (await q(`SELECT q.id,q.class_level,q.difficulty FROM questions q WHERE q.status='approved' AND q.subject=$1 AND NOT q.id=ANY($2::int[]) ORDER BY (SELECT count(*) FROM paper_questions WHERE question_id=q.id), random()`, [subject, taken]));
    if (pool.length < count) return { short: `${subject}: ${pool.length} of ${count}` };
    const left = { easy: Math.round(count * 0.3), hard: Math.round(count * 0.2), 11: Math.round(count * 0.2) }; left.medium = count - left.easy - left.hard; left[12] = count - left[11]; const got = [];
    for (const x of pool) if (got.length < count && left[x.difficulty] > 0 && left[x.class_level || 12] > 0) { got.push(x.id); left[x.difficulty]--; left[x.class_level || 12]--; }
    for (const x of pool) if (got.length < count && !got.includes(x.id)) got.push(x.id);
    return { ids: got };
  }
  api.post('/admin/papers', adm, async (req, res) => {
    const b = req.body; const s = settings(b); const e = await one('SELECT * FROM exams WHERE id=$1', [id(b.exam_id)]); if (!e) throw bad('Choose an exam.');
    let sections; const rows = [];
    if (b.mode === 'questions') {
      const ids = [...new Set((b.question_ids || []).map(id))]; if (!ids.length || ids.length > 500) throw bad('Choose between 1 and 500 questions.');
      const qs = await q(`SELECT id,subject,status FROM questions WHERE id=ANY($1::int[])`, [ids]); const drafts = qs.filter((x) => x.status !== 'approved').length; if (drafts) throw bad(`${drafts} of these questions are still drafts. Fix and approve them first.`);
      const by = new Map(qs.map((x) => [x.id, x])); const marks = num(b.marks ?? 1, 'Marks per question', 0.25, 20); const subs = [...new Set(ids.map((i) => by.get(i)?.subject).filter(Boolean))];
      sections = [{ name: 'Full paper', minutes: num(b.minutes, 'Minutes', 1, 600), subjects: subs.map((x) => ({ subject: x, count: qs.filter((y) => y.subject === x).length, marks })) }];
      for (const sub of subs) for (const i of ids) if (by.get(i)?.subject === sub) rows.push([i, 0, marks]);
    } else {
      const scale = [1, 0.5, 0.2, 0.1].includes(Number(b.scale)) ? Number(b.scale) : 1; const short = [];
      sections = e.sections.map((x) => ({ ...x, minutes: Math.max(5, Math.round(x.minutes * scale)), subjects: x.subjects.map((y) => ({ ...y, count: Math.max(1, Math.round(y.count * scale)) })) }));
      for (const [i, sec] of sections.entries()) for (const x of sec.subjects) { const r = await pick(x.subject, x.count, rows.map((z) => z[0])); if (r.short) short.push(r.short); else rows.push(...r.ids.map((n) => [n, i, x.marks])); }
      if (short.length) throw bad(`Not enough approved questions yet. You have ${short.join('; ')}. Add more questions or choose a shorter paper.`);
    }
    const pid = await tx(async (t) => {
      const [p] = await t(`INSERT INTO papers(exam_id,title,kind,sections,negative,starts_at,ends_at,max_attempts,solutions,college_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [e.id, s.title, s.kind, JSON.stringify(sections), s.neg, s.starts, s.ends, s.tries, s.sol, s.college]);
      for (const [i, r] of rows.entries()) await t('INSERT INTO paper_questions VALUES($1,$2,$3,$4,$5)', [p.id, r[0], r[1], i, r[2]]); return p.id;
    });
    await audit(req.user, 'Created an exam', s.title); res.json({ id: pid });
  });
  const paper = async (n) => { const p = await one(`${listP} WHERE p.id=$1`, [id(n)]); if (!p) throw new Oops(404, 'Exam not found.'); return { ...p, minutes: E.minutesOf(p) }; };
  api.get('/admin/papers/:id', adm, async (req, res) => { const p = await paper(req.params.id); res.json({ paper: p, questions: await q(`SELECT q.id,q.subject,q.class_level,q.chapter,q.difficulty,q.body,q.options,q.answer,q.explanation,q.image_id,q.status,pq.section,pq.marks FROM paper_questions pq JOIN questions q ON q.id=pq.question_id WHERE pq.paper_id=$1 ORDER BY pq.section,pq.pos`, [p.id]), colleges: await q('SELECT id,name FROM colleges ORDER BY name') }); });
  api.patch('/admin/papers/:id', adm, async (req, res) => { const p = await paper(req.params.id); const s = settings({ negative: p.negative, kind: p.kind, ...req.body }); if (p.attempts && s.neg !== p.negative) throw bad('Marking cannot change after students have started.'); await q('UPDATE papers SET title=$2,starts_at=$3,ends_at=$4,max_attempts=$5,solutions=$6,college_id=$7,kind=$8,negative=$9 WHERE id=$1', [p.id, s.title, s.starts, s.ends, s.tries, s.sol, s.college, s.kind, s.neg]); await audit(req.user, 'Changed exam settings', p.title); res.json({ ok: true }); });
  api.post('/admin/papers/:id/status', adm, async (req, res) => {
    const p = await paper(req.params.id); const to = req.body.status; if (!['draft', 'live', 'closed'].includes(to)) throw bad('Unknown status.'); if (to === 'draft' && p.attempts) throw bad('Students have already started, so this exam can only be closed.');
    if (to === 'live') { if (!p.questions) throw bad('Add questions first.'); if (await one(`SELECT 1 FROM paper_questions pq JOIN questions q ON q.id=pq.question_id WHERE pq.paper_id=$1 AND q.status<>'approved'`, [p.id])) throw bad('Approve every question in this exam first.'); if (p.ends_at && new Date(p.ends_at) < new Date()) throw bad('The closing time has passed. Set a new one first.'); }
    await q('UPDATE papers SET status=$2 WHERE id=$1', [p.id, to]); await audit(req.user, `Exam set to ${to}`, p.title); res.json({ ok: true });
  });
  const unlocked = (p) => { if (p.attempts) throw bad('Students have already started this exam, so its questions are locked.'); };
  api.post('/admin/papers/:id/swap', adm, async (req, res) => { const p = await paper(req.params.id); unlocked(p); const x = await one('SELECT q.subject,pq.* FROM paper_questions pq JOIN questions q ON q.id=pq.question_id WHERE pq.paper_id=$1 AND pq.question_id=$2', [p.id, id(req.body.question_id)]); if (!x) throw new Oops(404, 'Question not found.'); const r = await pick(x.subject, 1, (await q('SELECT question_id FROM paper_questions WHERE paper_id=$1', [p.id])).map((y) => y.question_id)); if (r.short) throw bad(`No other approved ${x.subject} question is available.`); await q('UPDATE paper_questions SET question_id=$3 WHERE paper_id=$1 AND question_id=$2', [p.id, x.question_id, r.ids[0]]); res.json({ ok: true }); });
  api.delete('/admin/papers/:id/questions/:qid', adm, async (req, res) => { const p = await paper(req.params.id); unlocked(p); if (p.questions < 2) throw bad('An exam needs at least one question.'); await q('DELETE FROM paper_questions WHERE paper_id=$1 AND question_id=$2', [p.id, id(req.params.qid)]); res.json({ ok: true }); });
  api.post('/admin/papers/:id/rescore', adm, async (req, res) => { const n = await E.rescore(id(req.params.id)); await audit(req.user, 'Recalculated results', `exam ${req.params.id}, ${n} results`); res.json({ rescored: n }); });
  api.delete('/admin/papers/:id', adm, async (req, res) => { const p = await paper(req.params.id); if (p.attempts) throw bad('This exam has student attempts. Close it instead of deleting it.'); await q('DELETE FROM papers WHERE id=$1', [p.id]); await audit(req.user, 'Deleted an exam', p.title); res.json({ ok: true }); });
  const results = (pid) => q(`SELECT a.id,a.number,u.name,u.mobile,a.roll,a.score,a.max,a.correct,a.wrong,a.skipped,a.exits,a.auto,a.started_at,a.submitted_at,a.section,(SELECT count(*)::int FROM jsonb_each(a.answers) x WHERE x.value->>'a' IS NOT NULL) answered,
    CASE WHEN a.number=1 AND a.submitted_at IS NOT NULL THEN (SELECT count(*)::int+1 FROM attempts b WHERE b.paper_id=a.paper_id AND b.number=1 AND b.submitted_at IS NOT NULL AND b.score>a.score) END rank
    FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.paper_id=$1 ORDER BY (a.submitted_at IS NULL) DESC, a.score DESC NULLS LAST, a.id LIMIT 5000`, [pid]);
  api.get('/admin/papers/:id/results', adm, async (req, res) => { await E.sweep(); const p = await paper(req.params.id); res.json({ paper: p, results: await results(p.id) }); });
  api.get('/admin/papers/:id/results.csv', adm, async (req, res) => { const p = await paper(req.params.id); const l = await results(p.id); await audit(req.user, 'Downloaded results', p.title); csv(res, `results-${p.id}.csv`, [['Rank', 'Name', 'Mobile', 'Roll number', 'Attempt', 'Score', 'Out of', 'Correct', 'Wrong', 'Not answered', 'Left the exam screen', 'Submitted'], ...l.map((x) => [x.rank, x.name, x.mobile, x.roll, x.number, x.score, x.max, x.correct, x.wrong, x.skipped, x.exits, ist(x.submitted_at)])]); });

  /* ---------- admin: people ---------- */
  api.get('/admin/stats', staff, async (_q, res) => res.json({
    ...(await one(`SELECT (SELECT count(*)::int FROM users WHERE role='student') students,(SELECT count(*)::int FROM users WHERE role='student' AND created_at>now()-interval '7 days') new_week,(SELECT count(*)::int FROM users WHERE role='student' AND consent='pending') pending,
      (SELECT count(*)::int FROM attempts WHERE submitted_at IS NOT NULL) mocks,(SELECT count(*)::int FROM attempts WHERE submitted_at IS NULL) running,(SELECT count(*)::int FROM questions WHERE status='approved') approved,(SELECT count(*)::int FROM questions WHERE status='draft') drafts,(SELECT count(*)::int FROM papers WHERE status='live') live,(SELECT count(*)::int FROM colleges WHERE active) colleges,(SELECT count(*)::int FROM cap_options WHERE sample) sample_cap`)),
    days: await q(`SELECT to_char(d,'DD Mon') label,(SELECT count(*)::int FROM users WHERE role='student' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date=d::date) n FROM generate_series((now() AT TIME ZONE 'Asia/Kolkata')::date-13,(now() AT TIME ZONE 'Asia/Kolkata')::date,interval '1 day') d`),
  }));
  const stuWhere = (qs) => { const w = [`u.role='student'`], p = []; const add = (s, v) => { p.push(v); w.push(s.replaceAll('?', `$${p.length}`)); }; if (qs.search) add('(u.name ILIKE ? OR u.mobile ILIKE ? OR u.district ILIKE ?)', like(qs.search)); if (qs.exam_id) add('u.exam_id=?', id(qs.exam_id)); if (qs.college_id) add('u.college_id=?', id(qs.college_id)); if (['ok', 'pending', 'withdrawn'].includes(qs.consent)) add('u.consent=?', qs.consent); return [w.join(' AND '), p]; };
  const stuCols = `u.id,u.name,u.mobile,to_char(u.dob,'YYYY-MM-DD') dob,u.class_level,u.district,e.name exam,c.name college,u.consent,u.consent_at,u.parent_name,u.parent_mobile,u.share_college,u.active,u.created_at,u.last_login,(SELECT count(*)::int FROM attempts a WHERE a.user_id=u.id AND a.submitted_at IS NOT NULL) mocks,(SELECT round((100*max(a.score/NULLIF(a.max,0)))::numeric,1)::float FROM attempts a WHERE a.user_id=u.id AND a.submitted_at IS NOT NULL) best`;
  const stuFrom = 'FROM users u LEFT JOIN exams e ON e.id=u.exam_id LEFT JOIN colleges c ON c.id=u.college_id';
  api.get('/admin/students', adm, async (req, res) => { const [w, p] = stuWhere(req.query); const page = Math.max(0, Math.min(1e5, Number(req.query.page) | 0)); res.json({ total: (await one(`SELECT count(*)::int n FROM users u WHERE ${w}`, p)).n, rows: await q(`SELECT ${stuCols} ${stuFrom} WHERE ${w} ORDER BY u.id DESC LIMIT 25 OFFSET ${page * 25}`, p), colleges: await q('SELECT id,name FROM colleges ORDER BY name') }); });
  api.get('/admin/students.csv', adm, async (req, res) => { const [w, p] = stuWhere(req.query); const l = await q(`SELECT ${stuCols} ${stuFrom} WHERE ${w} ORDER BY u.id`, p); await audit(req.user, 'Downloaded student data', `${l.length} rows`); csv(res, 'purvank-students.csv', [['Name', 'Mobile', 'Date of birth', 'Class', 'District', 'Exam', 'Joined through', 'Consent', 'Consent date', 'Parent', 'Parent mobile', 'Shares with college', 'Mocks taken', 'Best score %', 'Registered'], ...l.map((x) => [x.name, x.mobile, x.dob, x.class_level, x.district, x.exam, x.college, x.consent, ist(x.consent_at), x.parent_name, x.parent_mobile, x.share_college ? 'yes' : 'no', x.mocks, x.best, ist(x.created_at)])]); });
  api.get('/admin/students/:id', adm, async (req, res) => { const u = await one(`SELECT ${stuCols} ${stuFrom} WHERE u.id=$1 AND u.role='student'`, [id(req.params.id)]); if (!u) throw new Oops(404, 'Student not found.'); await audit(req.user, 'Opened a student record', `student ${u.id}`); res.json({ student: u, attempts: await q('SELECT a.id,p.title,a.number,a.score,a.max,a.exits,a.submitted_at FROM attempts a JOIN papers p ON p.id=a.paper_id WHERE a.user_id=$1 ORDER BY a.id DESC', [u.id]) }); });
  api.delete('/admin/students/:id', adm, async (req, res) => { const [u] = await q(`DELETE FROM users WHERE id=$1 AND role='student' RETURNING id`, [id(req.params.id)]); if (!u) throw new Oops(404, 'Student not found.'); await audit(req.user, 'Deleted a student', `student ${u.id}`); res.json({ ok: true }); });
  api.post('/admin/users/:id/reset', adm, async (req, res) => { const n = id(req.params.id); if (n === req.user.id) throw bad('Change your own password in Settings.'); const p = A.tempPassword(); const [u] = await q('UPDATE users SET pass=$2,must_change=true,totp_on=false,totp_secret=NULL WHERE id=$1 RETURNING id,name', [n, await A.hashPassword(p)]); if (!u) throw new Oops(404, 'Account not found.'); await q('DELETE FROM sessions WHERE user_id=$1', [n]); await audit(req.user, 'Reset a password', `user ${n}`); res.json({ password: p, name: u.name }); });
  api.post('/admin/users/:id/active', adm, async (req, res) => { const n = id(req.params.id); if (n === req.user.id) throw bad('You cannot block your own account.'); await q('UPDATE users SET active=$2 WHERE id=$1', [n, req.body.active === true]); await q('DELETE FROM sessions WHERE user_id=$1', [n]); await audit(req.user, req.body.active === true ? 'Unblocked an account' : 'Blocked an account', `user ${n}`); res.json({ ok: true }); });

  api.get('/admin/colleges', adm, async (_q, res) => res.json({ colleges: await q(`SELECT c.*,(SELECT count(*)::int FROM users WHERE college_id=c.id AND role='student') students,(SELECT count(*)::int FROM users WHERE college_id=c.id AND role='student' AND share_college AND consent='ok') sharing,(SELECT json_agg(json_build_object('id',id,'name',name,'email',email,'active',active)) FROM users WHERE college_id=c.id AND role='college') logins FROM colleges c ORDER BY c.id DESC`), staff: await q(`SELECT id,name,email,role,active,totp_on,last_login FROM users WHERE role IN ('admin','teacher') ORDER BY id`), enquiries: await q('SELECT * FROM enquiries ORDER BY id DESC LIMIT 100') }));
  api.post('/admin/colleges', adm, async (req, res) => {
    const b = req.body; const name = str(b.name, 'the college name', 150, 2); const mail = email(b.email); const slug = str(b.slug || name, 'a link name', 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); if (!slug) throw bad('Type a link name in English letters.'); const p = A.tempPassword(); const h = await A.hashPassword(p);
    try { await tx(async (t) => { const [c] = await t('INSERT INTO colleges(name,slug,city,tagline) VALUES($1,$2,$3,$4) RETURNING id', [name, slug, opt(b.city, 80), opt(b.tagline, 160)]); await t(`INSERT INTO users(role,name,email,pass,college_id,must_change) VALUES('college',$1,$2,$3,$4,true)`, [str(b.person || name, 'a contact name', 100), mail, h, c.id]); }); } catch (e) { dup(e, { slug: 'That link name is taken. Choose another.', email: 'That email already has an account.' }); }
    await audit(req.user, 'Added a college', name); res.json({ email: mail, password: p, slug });
  });
  api.patch('/admin/colleges/:id', adm, async (req, res) => { const b = req.body; await q('UPDATE colleges SET name=$2,city=$3,active=$4 WHERE id=$1', [id(req.params.id), str(b.name, 'the college name', 150, 2), opt(b.city, 80), b.active !== false]); await audit(req.user, 'Changed a college', b.name); res.json({ ok: true }); });
  api.post('/admin/staff', adm, async (req, res) => { const role = req.body.role === 'admin' ? 'admin' : 'teacher'; const p = A.tempPassword(); const mail = email(req.body.email); try { await q('INSERT INTO users(role,name,email,pass,must_change) VALUES($1,$2,$3,$4,true)', [role, str(req.body.name, 'a name', 100, 2), mail, await A.hashPassword(p)]); } catch (e) { dup(e, { email: 'That email already has an account.' }); } await audit(req.user, `Added ${role}`, mail); res.json({ email: mail, password: p }); });

  api.get('/admin/cap', adm, async (_q, res) => res.json({ total: (await one('SELECT count(*)::int n FROM cap_options')).n, sample: (await one('SELECT count(*)::int n FROM cap_options WHERE sample')).n, rows: await q('SELECT * FROM cap_options ORDER BY college,branch,category LIMIT 300') }));
  api.get('/admin/cap.csv', adm, async (_q, res) => csv(res, 'purvank-cutoffs.csv', [['college', 'branch', 'city', 'category', 'cutoff', 'year'], ...(await q('SELECT * FROM cap_options ORDER BY college,branch,category')).map((x) => [x.college, x.branch, x.city, x.category, x.cutoff, x.year])]));
  api.post('/admin/cap', adm, upload.single('file'), async (req, res) => {
    if (!req.file) throw bad('Choose a CSV or Excel file.'); let rows; const xl = /\.xlsx$/i.test(req.file.originalname);
    try { rows = xl ? await (await import('read-excel-file/node')).readSheet(req.file.buffer) : parseCsv(req.file.buffer.toString('utf8')); } catch { throw bad('This file could not be read.'); }
    const l = tableToObjects(rows, ['college', 'branch', 'category', 'cutoff']).map((r, i) => { const c = Number(r.cutoff); if (!r.college || !r.branch || !r.category || r.cutoff === '' || !(c >= 0 && c <= 100)) throw bad(`Row ${i + 2}: fill college, branch and category, and give a cutoff percentile from 0 to 100.`); return [r.college.slice(0, 200), r.branch.slice(0, 200), opt(r.city, 80), r.category.toUpperCase().slice(0, 30), c, Number.isInteger(Number(r.year)) && r.year ? Number(r.year) : null]; });
    if (!l.length) throw bad('The file has no rows.'); if (l.length > 20000) throw bad('Upload at most 20,000 rows.');
    await tx(async (t) => { await t(req.body.replace === 'yes' ? 'DELETE FROM cap_options' : 'DELETE FROM cap_options WHERE sample'); for (const r of l) await t(`INSERT INTO cap_options(college,branch,city,category,cutoff,year) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(college,branch,category) DO UPDATE SET cutoff=EXCLUDED.cutoff,city=EXCLUDED.city,year=EXCLUDED.year,sample=false`, r); });
    await audit(req.user, 'Uploaded cutoffs', `${l.length} rows`); res.json({ saved: l.length });
  });
  api.get('/admin/audit', adm, async (_q, res) => res.json(await q('SELECT a.id,a.action,a.detail,a.at,u.name FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 300')));

  /* ---------- two-step login for staff and colleges ---------- */
  const any = need('admin', 'teacher', 'college');
  api.post('/2fa/setup', any, async (req, res) => { if (req.user.totp_on) throw bad('Two-step login is already on.'); const s = A.newSecret(); await q('UPDATE users SET totp_secret=$2 WHERE id=$1', [req.user.id, s]); res.json({ secret: s, qr: await QRCode.toDataURL(`otpauth://totp/Purvank:${encodeURIComponent(req.user.email)}?secret=${s}&issuer=Purvank`, { margin: 1, width: 280 }) }); });
  api.post('/2fa/confirm', any, lim(20, 15), async (req, res) => { const step = req.user.totp_secret && A.checkTotp(req.user.totp_secret, req.body.code); if (!step) throw bad('That code is not right. Check that your phone’s time is set automatically.'); await q('UPDATE users SET totp_on=true,totp_last=$2 WHERE id=$1', [req.user.id, step]); await audit(req.user, 'Turned on two-step login'); res.json({ ok: true }); });
  api.post('/2fa/off', any, lim(20, 15), async (req, res) => { if (!(await A.checkPassword(String(req.body.password || ''), req.user.pass))) throw bad('Your password is not right.'); await q('UPDATE users SET totp_on=false,totp_secret=NULL WHERE id=$1', [req.user.id]); await audit(req.user, 'Turned off two-step login'); res.json({ ok: true }); });

  api.use(() => { throw new Oops(404, 'Not found.'); });
  app.use('/api', api);
  app.get('/{*path}', (req, res) => { if (path.extname(req.path)) return res.status(404).send('Not found'); res.set('Cache-Control', 'no-cache').sendFile(path.join(root, 'public', 'index.html')); });
  app.use((err, _req, res, _next) => {
    if (err instanceof Oops) return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Use a file smaller than 8 MB.' });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'That request could not be read.' });
    console.error(err); res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });
  return app;
}
