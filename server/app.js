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
import writeXlsx from 'write-excel-file/node';
import { allot, judge } from './scoring.js';
import * as P from './plans.js';
import * as S from './speed.js';
import { mailReady, sendCode, useCode, emailTaken, sendSignup, useSignup, otpMode, putOtpMode, otpWay, sendTest } from './mail.js';
import * as G from './google.js';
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
const xlsx = async (res, name, rows, widths = []) => { // first row is the header; long digit strings such as mobiles stay as text
  const data = rows.map((r, i) => r.map((v) => (i === 0 ? { value: String(v), fontWeight: 'bold', backgroundColor: '#ECECFF' } : typeof v === 'number' && Number.isFinite(v) ? { value: v, type: Number } : { value: String(v ?? ''), type: String })));
  const out = await writeXlsx(data, { columns: rows[0].map((_, i) => ({ width: widths[i] || 16 })), stickyRowsCount: 1 }).toBuffer();
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(name).send(out);
};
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
  const limMe = (max, minutes) => lim(max, minutes, (req) => `user:${req.user?.id ?? 'none'}`); // per student, because a whole lab can share one address
  const loginLimits = [lim(400, 15), lim(12, 15, (req) => `login:${String(req.body?.login || '').trim().toLowerCase().slice(0, 100)}`)];

  /* ---------- public ---------- */
  const me = (u) => (u ? {
    id: u.id, role: u.role, name: u.name, email: u.email, mobile: u.mobile, exam_id: u.exam_id, class_level: u.class_level, district: u.district, consent: u.consent, parent_name: u.parent_name,
    consent_token: u.consent !== 'ok' ? u.consent_token : null, email_ok: u.email_ok, address: u.address, share_college: u.share_college, college_id: u.college_id, must_change: u.must_change, totp_on: u.totp_on, agreed: !!u.agreed_at || u.role !== 'student', stream: u.stream, google: !!u.google_sub, nopass: u.nopass,
  } : null);
  api.get('/app-qr', async (req, res) => res.type('svg').set('Cache-Control', 'public, max-age=3600').send(await QRCode.toString(`${req.protocol}://${req.get('host')}/app`, { type: 'svg', margin: 1 })));
  api.get('/boot', async (req, res) => {
    const plans = await P.getPlans();
    res.json({
      user: me(req.user), apk: 3 /* newest Android app shell: match versionCode and the PurvankApp/N user agent */, subjects: SUBJECTS, contact: process.env.CONTACT_EMAIL || null, mail: mailReady(), otp: req.user ? undefined : await otpWay(), google: G.googleReady(), institute: req.user?.college_id ? (await one('SELECT name FROM colleges WHERE id=$1', [req.user.college_id]))?.name : null,
      plans: { on: plans.on, exam: plans.exam, all: plans.all, daily: plans.daily }, unread: req.user?.role === 'student' ? (await one('SELECT count(*)::int n FROM notices WHERE user_id=$1 AND read_at IS NULL', [req.user.id])).n : 0,
      exams: (await q('SELECT id,code,name,category,sections,negative FROM exams WHERE active ORDER BY id')).map((e) => ({ ...e, minutes: E.minutesOf(e), questions: E.countOf(e), marks: E.marksOf(e) })),
    });
  });
  api.get('/college/:slug', async (req, res) => { const c = await one('SELECT name,slug,city,tagline FROM colleges WHERE slug=$1 AND active', [req.params.slug]); if (!c) throw new Oops(404, 'College not found.'); res.json(c); });
  api.post('/enquiries', lim(10, 60), async (req, res) => {
    const b = req.body; await q('INSERT INTO enquiries(college,person,contact,message) VALUES($1,$2,$3,$4)', [str(b.college, 'your college name'), str(b.person, 'your name'), str(b.contact, 'a phone number or email'), opt(b.message, 1000)]); res.json({ ok: true });
  });

  api.post('/register', lim(400, 60), async (req, res) => {
    const b = req.body; const name = str(b.name, 'your full name', 100, 2); const mob = mobile(b.mobile); const google = await G.pending(req); const pass = google && !b.password ? A.token(24) : password(b.password);
    const dob = new Date(b.dob); if (Number.isNaN(+dob) || age(dob) < 13 || age(dob) > 80) throw bad('Enter your correct date of birth. You must be at least 13.');
    const exam = await one('SELECT id FROM exams WHERE id=$1 AND active', [id(b.exam_id)]); if (!exam) throw bad('Choose your exam.');
    if (b.agree !== true) throw bad('Read and accept the privacy notice to continue.');
    const minor = age(dob) < 18; let pn = null, pm = null;
    if (minor) { pn = str(b.parent_name, 'your parent or guardian’s name', 100, 2); pm = mobile(b.parent_mobile, 'your parent or guardian’s 10-digit mobile number'); if (pm === mob) throw bad('Your parent’s mobile number must be different from yours.'); }
    const mail = google ? google.email : email(b.email);
    if (await one('SELECT 1 FROM users WHERE mobile=$1', [mob])) throw new Oops(409, 'This mobile number is already registered. One person can have one account, so please sign in instead.', { field: 'mobile' });
    if (await emailTaken(mail)) throw new Oops(409, 'This email already has an account. One person can have one account, so please sign in instead.', { field: 'email' });
    const way = google ? 'off' : await otpWay(); let proved = !!google;
    if (way !== 'off') { if (!b.code) { const shown = await sendSignup(mail, way); return res.json({ need_code: true, email: mail, ...(shown && { shown }) }); } proved = await useSignup(mail, b.code); }
    const college = b.college ? await one('SELECT id FROM colleges WHERE slug=$1 AND active', [String(b.college)]) : null;
    const share = b.share === true && !!college;
    let u; try {
      u = await one(`INSERT INTO users(role,name,mobile,pass,dob,class_level,exam_id,district,college_id,consent,parent_name,parent_mobile,consent_token,share_college,share_at,email,address,email_ok,agreed_at,stream,google_sub,nopass)
        VALUES('student',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,now(),$18,$19,$20) RETURNING *`,
      [name, mob, await A.hashPassword(pass), b.dob, opt(b.class_level, 30), exam.id, opt(b.district, 80), college?.id ?? null, minor ? 'pending' : 'ok', pn, pm, minor ? A.token(24) : null, share, share ? new Date() : null, mail, opt(b.address, 300), proved, opt(b.stream, 40), google?.sub ?? null, !!google && !b.password]);
    } catch (e) { dup(e, { email: 'That email already has an account. Sign in instead.', mobile: 'This mobile number is already registered. Sign in instead.' }); }
    if (google) await G.clear(res, google.id); await q('DELETE FROM signups WHERE email=$1', [mail]);
    await A.startSession(req, res, u); res.json({ user: me(u) });
  });
  // Google sign-in is for students. Staff and institutes keep their password and two-step login.
  api.get('/google', lim(300, 15), async (req, res) => { if (!G.googleReady()) return res.redirect('/login'); await G.begin(req, res); });
  api.get('/google/callback', lim(300, 15), async (req, res) => {
    const g = G.googleReady() ? await G.finish(req).catch((e) => { console.error('google sign-in:', e.message); return null; }) : null; if (!g) return res.redirect('/login?google=failed');
    const linked = await one('SELECT * FROM users WHERE google_sub=$1', [g.sub]);
    if (g.user_id) { // a signed-in student is connecting a Google account
      await G.clear(res, g.id); if (linked && linked.id !== g.user_id) return res.redirect('/profile?google=taken');
      await q('UPDATE users SET google_sub=$2,email_ok=email_ok OR email=$3 WHERE id=$1', [g.user_id, g.sub, g.email]); return res.redirect('/profile?google=connected');
    }
    if (linked) { await G.clear(res, g.id); if (!linked.active || linked.role !== 'student') return res.redirect('/login?google=failed'); await A.startSession(req, res, linked); return res.redirect('/home'); }
    const same = await one('SELECT * FROM users WHERE email=$1', [g.email]);
    if (same?.role === 'student' && same.active && same.email_ok && !same.google_sub) { await q('UPDATE users SET google_sub=$2 WHERE id=$1', [same.id, g.sub]); await G.clear(res, g.id); await A.startSession(req, res, same); return res.redirect('/home'); }
    if (same || await emailTaken(g.email)) { await G.clear(res, g.id); return res.redirect('/login?google=password'); } // an unproved email: its owner signs in once and connects Google in Profile
    await G.hold(g); res.redirect('/register?google=1');
  });
  api.get('/google/pending', async (req, res) => { const g = await G.pending(req); res.json(g ? { email: g.email, name: g.name } : {}); });
  api.delete('/google/pending', async (req, res) => { await G.clear(res, (await G.pending(req))?.id); res.json({ ok: true }); });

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
  // Email codes: confirm an address, or reset a forgotten password. The reset reply is the same whether or not an account exists.
  api.post('/email/send', limMe(8, 60), async (req, res) => { const u = req.user; if (!u) throw new Oops(401, 'Please sign in again.'); const to = email(req.body.email || u.email); if (await emailTaken(to, u.id)) throw new Oops(409, 'That email already has an account.'); if (to !== u.email) { if (u.role !== 'student') throw bad('Ask an admin to change this email.'); await q('UPDATE users SET email=$2,email_ok=false WHERE id=$1', [u.id, to]); } await sendCode(u, 'email', to); res.json({ ok: true, email: to }); });
  api.post('/email/confirm', limMe(30, 60), async (req, res) => { if (!req.user) throw new Oops(401, 'Please sign in again.'); await useCode(req.user.id, 'email', req.body.code); await q('UPDATE users SET email_ok=true WHERE id=$1', [req.user.id]); res.json({ ok: true }); });
  api.post('/forgot', lim(100, 60), lim(5, 60, (req) => `forgot:${String(req.body?.login || '').trim().toLowerCase().slice(0, 100)}`), async (req, res) => { if (!mailReady()) throw bad('Password reset by email is not set up yet. Contact the Purvank team.'); const l = String(req.body.login || '').trim().toLowerCase(); const u = l && await one('SELECT * FROM users WHERE active AND (email=$1 OR mobile=$2)', [l, l.replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '')]); if (u?.email && (u.email_ok || u.role !== 'student')) await sendCode(u, 'reset', u.email).catch((e) => console.error('reset email:', e.message)); res.json({ ok: true }); });
  api.post('/reset', lim(100, 60), lim(10, 60, (req) => `reset:${String(req.body?.login || '').trim().toLowerCase().slice(0, 100)}`), async (req, res) => { const l = String(req.body.login || '').trim().toLowerCase(); const next = password(req.body.next); const u = await one('SELECT id FROM users WHERE active AND (email=$1 OR mobile=$2)', [l, l.replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '')]); if (!u) throw bad('That code is not right or has expired. Ask for a new one.'); await useCode(u.id, 'reset', req.body.code); await q('UPDATE users SET pass=$2,must_change=false WHERE id=$1', [u.id, await A.hashPassword(next)]); await q('DELETE FROM sessions WHERE user_id=$1', [u.id]); await audit(u, 'Password reset by email code'); res.json({ ok: true }); });
  api.post('/logout', async (req, res) => { await A.endSession(req, res); res.json({ ok: true }); });
  api.post('/password', limMe(20, 15), async (req, res) => {
    if (!req.user) throw new Oops(401, 'Please sign in again.');
    // Someone using a temporary password has just signed in with it, so it is not asked for twice.
    if (!req.user.must_change && !req.user.nopass && !(await A.checkPassword(String(req.body.current || ''), req.user.pass))) throw bad('Your current password is not right.');
    const next = password(req.body.next); if (await A.checkPassword(next, req.user.pass)) throw bad('Choose a password different from the one you have now.');
    if (req.user.role === 'student' && !req.user.agreed_at) { // registered by the admin: the student accepts the notice and decides about sharing
      if (req.body.agree !== true) throw bad('Read and accept the privacy notice to continue.'); const share = req.body.share === true && !!req.user.college_id;
      await q('UPDATE users SET agreed_at=now(),share_college=$2,share_at=CASE WHEN $2 THEN now() END WHERE id=$1', [req.user.id, share]);
    }
    await q('UPDATE users SET pass=$2,must_change=false,nopass=false WHERE id=$1', [req.user.id, await A.hashPassword(next)]); await q('DELETE FROM sessions WHERE user_id=$1 AND id<>$2', [req.user.id, req.sid]); res.json({ ok: true });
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
  const visible = `p.status='live' AND (p.college_id IS NULL OR p.college_id=$2)`;
  api.get('/student/home', ...stu, async (req, res) => {
    const u = req.user; const examId = optId(req.query.exam) || u.exam_id; const acc = await P.access(u);
    const papers = await q(`SELECT p.id,p.exam_id,p.title,p.kind,p.sections,p.negative,p.starts_at,p.ends_at,p.max_attempts,p.random,p.access,c.name college,(SELECT count(*)::int FROM paper_questions WHERE paper_id=p.id) questions
      FROM papers p LEFT JOIN colleges c ON c.id=p.college_id WHERE ${visible} AND p.exam_id=$1 ORDER BY (p.kind='diagnostic') DESC, p.starts_at NULLS LAST, p.id DESC LIMIT 100`, [examId, u.college_id]);
    const attempts = (await q(`SELECT a.id,a.paper_id,a.number,a.score,a.max,a.correct,a.wrong,a.submitted_at,a.started_at,p.title,p.exam_id,e.name exam,p.solutions,p.declared_at,a.report->'rows' marks FROM attempts a JOIN papers p ON p.id=a.paper_id JOIN exams e ON e.id=p.exam_id WHERE a.user_id=$1 ORDER BY a.started_at DESC LIMIT 200`, [u.id]))
      .map(({ solutions, declared_at, marks, ...a }) => (E.held({ solutions, declared_at }) && a.submitted_at ? { ...a, score: null, max: null, correct: null, wrong: null, held: true } : { ...a, strip: marks ? marks.map((x) => (x.right ? 'r' : x.leak === 'time' ? 't' : x.a === null ? 's' : 'w')).join('') : '' }));
    const open = await q(`SELECT p.exam_id,count(*)::int n FROM papers p WHERE ${visible} AND (p.ends_at IS NULL OR p.ends_at>now()) AND $1::int IS NOT NULL GROUP BY 1`, [u.id, u.college_id]);
    res.json({ exam_id: examId, papers: papers.map((p) => ({ ...p, questions: p.random ? E.countOf(p) : p.questions, minutes: E.minutesOf(p), marks: E.marksOf(p), locked: p.access === 'pass' && !P.covers(acc, p.exam_id) })), attempts, open: Object.fromEntries(open.map((x) => [x.exam_id, x.n])) });
  });
  api.get('/student/performance', ...stu, async (req, res) => res.json(await E.performance(req.user, optId(req.query.exam) || req.user.exam_id)));
  api.get('/notices', ...stu, async (req, res) => { const l = await q('SELECT id,title,link,created_at,read_at FROM notices WHERE user_id=$1 ORDER BY id DESC LIMIT 50', [req.user.id]); await q('UPDATE notices SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [req.user.id]); res.json(l); });
  api.get('/plans', ...stu, async (req, res) => {
    const p = await P.getPlans(); const mine = await q(`SELECT p.id,p.plan,p.status,p.amount,p.ref,p.expires_at,p.created_at,e.name exam FROM passes p LEFT JOIN exams e ON e.id=p.exam_id WHERE p.user_id=$1 ORDER BY p.id DESC LIMIT 20`, [req.user.id]); const acc = await P.access(req.user, p);
    const qr = async (amount) => (p.upi ? QRCode.toDataURL(`upi://pay?pa=${encodeURIComponent(p.upi)}&pn=${encodeURIComponent(p.payee || 'Purvank')}&am=${amount}&cu=INR&tn=Purvank%20plan`, { margin: 1, width: 320 }) : null);
    res.json({ on: p.on, exam: p.exam, all: p.all, daily: p.daily, upi: p.upi, payee: p.payee, qr_exam: await qr(p.exam), qr_all: await qr(p.all), mine, access: acc });
  });
  api.post('/plans/request', ...stu, limMe(20, 60), async (req, res) => {
    const p = await P.getPlans(); if (!p.on || !p.upi) throw bad('Plans are not open for payment yet.'); const plan = req.body.plan === 'all' ? 'all' : 'exam'; const exam = plan === 'exam' ? await one('SELECT id FROM exams WHERE id=$1 AND active', [id(req.body.exam_id)]) : null; if (plan === 'exam' && !exam) throw bad('Choose your exam.');
    const ref = String(req.body.ref || '').replace(/\s/g, '').toUpperCase(); if (!/^[A-Z0-9]{8,35}$/.test(ref)) throw bad('Enter the UPI transaction ID from your payment app. It is usually 12 digits.');
    if ((await one(`SELECT count(*)::int n FROM passes WHERE user_id=$1 AND status='pending'`, [req.user.id])).n >= 3) throw bad('You already have payments waiting to be checked.');
    try { await q('INSERT INTO passes(user_id,plan,exam_id,amount,ref) VALUES($1,$2,$3,$4,$5)', [req.user.id, plan, exam?.id ?? null, plan === 'all' ? p.all : p.exam, ref]); } catch (e) { dup(e, { passes_ref: 'That transaction ID has already been used.' }); } res.json({ ok: true });
  });
  api.post('/student/email', need('student'), limMe(20, 60), async (req, res) => { if (req.user.email) throw bad('Your account already has an email.'); const to = email(req.body.email); if (await emailTaken(to, req.user.id)) throw new Oops(409, 'This email already has an account.'); const u = await one('UPDATE users SET email=$2 WHERE id=$1 RETURNING *', [req.user.id, to]); res.json({ user: me(u) }); });
  api.patch('/student/profile', need('student'), async (req, res) => {
    const b = req.body; const share = b.share_college === true && !!req.user.college_id; const exam = await one('SELECT id FROM exams WHERE id=$1 AND active', [id(b.exam_id)]); if (!exam) throw bad('Choose your exam.');
    await q(`UPDATE users SET name=$2,district=$3,class_level=$4,exam_id=$5,share_at=CASE WHEN $6 AND NOT share_college THEN now() ELSE share_at END,share_college=$6 WHERE id=$1`, [req.user.id, str(b.name, 'your full name', 100, 2), opt(b.district, 80), opt(b.class_level, 30), exam.id, share]);
    await q('UPDATE users SET address=$2 WHERE id=$1', [req.user.id, opt(b.address, 300)]);
    res.json({ user: me(await one('SELECT * FROM users WHERE id=$1', [req.user.id])) });
  });
  api.get('/student/data', need('student'), async (req, res) => { const { pass, consent_token, totp_secret, totp_last, lead_note, lead_status, ...u } = req.user; res.attachment('my-purvank-data.json').json({ profile: u, attempts: await q('SELECT paper_id,number,roll,answers,started_at,submitted_at,score,max,report,exits,speed,(SELECT json_agg(json_build_array(ms,q,k,v) ORDER BY ms) FROM track WHERE attempt_id=attempts.id) steps FROM attempts WHERE user_id=$1', [u.id]) }); });
  api.delete('/student/account', need('student'), limMe(10, 15), async (req, res) => { if (!req.user.nopass && !(await A.checkPassword(String(req.body.password || ''), req.user.pass))) throw bad('Your password is not right.'); await q('DELETE FROM users WHERE id=$1', [req.user.id]); await q('DELETE FROM settings WHERE key=$1', [`practice:${req.user.id}`]); await audit(null, 'Student deleted own account', `student ${req.user.id}`); await A.endSession(req, res); res.json({ ok: true }); });
  api.get('/student/ticket/:id', ...stu, async (req, res) => { const p = await E.canSee(req.user, id(req.params.id)); res.json({ paper: { id: p.id, title: p.title, exam: p.exam, sections: p.sections, negative: p.negative, calc: p.calc, questions: E.countOf(p), marks: E.marksOf(p), max_attempts: p.max_attempts, starts_at: p.starts_at, ends_at: p.ends_at, minutes: E.minutesOf(p) }, roll: E.rollNo(p, req.user), seat: E.seatNo(p, req.user), name: req.user.name }); });
  api.post('/student/papers/:id/start', ...stu, async (req, res) => res.json(await E.start(req.user, id(req.params.id))));
  api.get('/attempts/:id', ...stu, async (req, res) => res.json(await E.view(req.user, id(req.params.id))));
  api.put('/attempts/:id/answers', ...stu, async (req, res) => res.json(await E.save(req.user, id(req.params.id), req.body.items, req.body)));
  api.post('/attempts/:id/finish', ...stu, async (req, res) => res.json(await E.view(req.user, id(req.params.id), num(req.body.section, 'Section', 0, 50))));
  api.post('/attempts/:id/event', ...stu, async (req, res) => res.json(await E.logEvent(req.user, id(req.params.id), req.body.kind)));
  api.get('/attempts/:id/speed', need('student', 'admin'), async (req, res) => res.json(await S.detail(id(req.params.id), req.user)));
  api.get('/reports/:id', need('student', 'admin'), async (req, res) => res.json(await E.report(id(req.params.id), req.user)));

  // Practice never serves a question that could still appear in a mock this student has not finished.
  const SAFE = `q.status='approved' AND NOT EXISTS (SELECT 1 FROM paper_questions pq JOIN papers p ON p.id=pq.paper_id WHERE pq.question_id=q.id AND p.status='live' AND (p.ends_at IS NULL OR p.ends_at>now()) AND (p.kind='mock' OR p.exam_id=(SELECT exam_id FROM users WHERE id=$1))
    AND (p.solutions='after_close' OR (p.solutions='declared' AND p.declared_at IS NULL) OR (SELECT count(*) FROM attempts a WHERE a.paper_id=p.id AND a.user_id=$1 AND a.submitted_at IS NOT NULL)=0))
    AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id=$1 AND a.submitted_at IS NULL)`;
  const examSubjects = (e) => [...new Set(e.sections.flatMap((s) => s.subjects.map((x) => x.subject)))];
  const practiceLeft = async (u, examId) => { const p = await P.getPlans(); if (P.covers(await P.access(u, p), examId)) return null; return Math.max(0, p.daily - ((await one(`SELECT value FROM settings WHERE key=$1`, [`practice:${u.id}`]))?.value?.[new Date(Date.now() + 19800e3).toISOString().slice(0, 10)] || 0)); };
  api.get('/practice', ...stu, async (req, res) => {
    const examId = optId(req.query.exam) || req.user.exam_id; const e = await one('SELECT id,sections FROM exams WHERE id=$1', [examId]); if (!e) throw new Oops(404, 'Exam not found.'); const subs = examSubjects(e); const left = await practiceLeft(req.user, examId);
    const w = ['q.subject=ANY($2)', '(q.exam_id IS NULL OR q.exam_id=$3)'], p = [req.user.id, subs, examId]; const add = (t, v) => { p.push(v); w.push(t.replaceAll('?', `$${p.length}`)); };
    if (req.query.past === '1') w.push('q.year IS NOT NULL'); if (req.query.year) add('q.year=?', num(req.query.year, 'Year', 1980, 2100)); if (['easy', 'medium', 'hard'].includes(req.query.difficulty)) add('q.difficulty=?', req.query.difficulty); if (req.query.search) add('(q.body ILIKE ? OR q.chapter ILIKE ? OR q.topic ILIKE ?)', like(req.query.search));
    if (!req.query.go) return res.json({ left, chapters: await q(`SELECT q.subject,q.chapter,count(*)::int n,count(q.year)::int past FROM questions q WHERE ${SAFE} AND ${w.join(' AND ')} GROUP BY 1,2 ORDER BY 1,2`, p), years: (await q(`SELECT DISTINCT q.year FROM questions q WHERE ${SAFE} AND q.subject=ANY($2) AND (q.exam_id IS NULL OR q.exam_id=$3) AND q.year IS NOT NULL ORDER BY 1 DESC`, p.slice(0, 3))).map((x) => x.year) });
    if (left === 0) throw new Oops(402, 'You have used today’s free practice questions. Come back tomorrow, or choose a plan for unlimited practice.', { plans: true });
    if (req.query.subject) add('q.subject=?', String(req.query.subject)); if (req.query.chapter) add('q.chapter=?', String(req.query.chapter));
    res.json({ left, questions: await q(`SELECT q.id,q.subject,q.chapter,q.topic,q.year,q.difficulty,q.qtype AS type,q.body,q.options,q.image_id image FROM questions q WHERE ${SAFE} AND ${w.join(' AND ')} ORDER BY random() LIMIT ${Math.min(10, left ?? 10)}`, p) });
  });
  api.post('/practice/check', ...stu, async (req, res) => {
    const x = await one(`SELECT q.qtype,q.answer,q.key,q.explanation FROM questions q WHERE ${SAFE} AND q.id=$2`, [req.user.id, id(req.body.id)]); if (!x) throw new Oops(404, 'This question is not open for practice.');
    const examId = optId(req.body.exam) || req.user.exam_id; const left = await practiceLeft(req.user, examId); if (left === 0) throw new Oops(402, 'You have used today’s free practice questions.', { plans: true });
    if (left !== null) { const d = new Date(Date.now() + 19800e3).toISOString().slice(0, 10); await q(`INSERT INTO settings(key,value) VALUES($1,jsonb_build_object($2::text,1)) ON CONFLICT(key) DO UPDATE SET value=jsonb_build_object($2::text,COALESCE((settings.value->>$2)::int,0)+1)`, [`practice:${req.user.id}`, d]); }
    const a = x.qtype === 'multiple' ? (Array.isArray(req.body.a) ? req.body.a : []) : Number(req.body.a); res.json({ right: judge(x, a, 0) === 1, answer: x.answer, key: x.key, explanation: x.explanation });
  });

  // Mock CAP. The category is used for this calculation only and is never stored.
  api.get('/cap', ...stu, async (req, res) => {
    const cats = (await q('SELECT DISTINCT category FROM cap_options ORDER BY 1')).map((x) => x.category); const cat = cats.includes(req.query.category) ? req.query.category : cats.includes('OPEN') ? 'OPEN' : cats[0];
    const best = await one(`SELECT max(round((100.0*(SELECT count(*) FROM attempts b WHERE b.paper_id=a.paper_id AND b.number=1 AND b.submitted_at IS NOT NULL AND b.score<=a.score)/(SELECT count(*) FROM attempts b WHERE b.paper_id=a.paper_id AND b.number=1 AND b.submitted_at IS NOT NULL))::numeric,2))::float p
      FROM attempts a JOIN papers x ON x.id=a.paper_id WHERE a.user_id=$1 AND a.number=1 AND a.submitted_at IS NOT NULL AND x.exam_id=$2 AND (x.solutions<>'declared' OR x.declared_at IS NOT NULL) AND (SELECT count(*) FROM attempts b WHERE b.paper_id=a.paper_id AND b.number=1 AND b.submitted_at IS NOT NULL)>=30`, [req.user.id, req.user.exam_id]);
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
    res.json({ college: { name: c.name, slug: c.slug, city: c.city, tagline: c.tagline }, link, qr: await QRCode.toDataURL(link, { margin: 1, width: 360 }), counts, leads: await leads(c.id), weak, plan: { on: !!c.active && !!c.pass_until && new Date(c.pass_until) >= new Date(new Date().toDateString()), until: c.pass_until, seats: c.seats, used: (await one('SELECT count(*)::int n FROM users WHERE college_id=$1 AND seat', [c.id])).n } });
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
    const d = { subject: opt(req.body.subject), class_level: opt(req.body.class_level), chapter: opt(req.body.chapter), difficulty: opt(req.body.difficulty), exam_id: optId(req.body.exam_id), year: opt(req.body.year) };
    const out = await readUpload(req.file, String(req.body.text || '').slice(0, 1e6), d, await q('SELECT id,code,name FROM exams'));
    const known = new Set((await q('SELECT fingerprint FROM questions WHERE fingerprint=ANY($1)', [out.rows.map((r) => fingerprint(r.body, r.options))])).map((x) => x.fingerprint));
    res.json({ ...out, rows: out.rows.map((r) => ({ ...r, duplicate: known.has(fingerprint(r.body, r.options)) })), file: req.file?.originalname || 'Pasted text' });
  });
  const insertQ = (run, r, status, source, by) => run(`INSERT INTO questions(subject,class_level,chapter,difficulty,body,options,answer,explanation,image_id,status,source,fingerprint,created_by,qtype,key,topic,year,exam_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,(SELECT id FROM exams WHERE id=$18)) ON CONFLICT(fingerprint) DO NOTHING RETURNING id`,
    [r.subject, r.class_level, r.chapter || null, r.difficulty, r.body, JSON.stringify(r.options), r.answer, r.explanation || null, r.image_id, status, source, fingerprint(r.body, r.options), by, r.qtype, r.key === null ? null : JSON.stringify(r.key), r.topic || null, r.year, r.exam_id]);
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
    if (req.query.subject) add('subject=?', String(req.query.subject)); if (['draft', 'approved'].includes(req.query.status)) add('status=?', req.query.status); if (req.query.difficulty) add('difficulty=?', String(req.query.difficulty)); if (req.query.exam_id) add('exam_id=?', id(req.query.exam_id)); if (['single', 'multiple', 'numeric'].includes(req.query.type)) add('qtype=?', req.query.type); if (req.query.past === '1') w.push('year IS NOT NULL'); if (req.query.search) add('(body ILIKE ? OR chapter ILIKE ?)', like(req.query.search));
    const where = w.length ? `WHERE ${w.join(' AND ')}` : ''; const page = Math.max(0, Math.min(1e5, Number(req.query.page) | 0));
    res.json({ total: (await one(`SELECT count(*)::int n FROM questions ${where}`, p)).n, rows: await q(`SELECT id,subject,class_level,chapter,topic,year,exam_id,qtype,key,difficulty,body,options,answer,explanation,image_id,status,source,(SELECT count(*)::int FROM paper_questions WHERE question_id=questions.id) used FROM questions ${where} ORDER BY id DESC LIMIT 25 OFFSET ${page * 25}`, p), summary: await q(`SELECT subject,count(*) FILTER (WHERE status='approved')::int approved,count(*) FILTER (WHERE status='draft')::int draft FROM questions GROUP BY 1 ORDER BY 1`) });
  });
  api.get('/admin/question/:id', staff, async (req, res) => { const x = await one('SELECT id,subject,class_level,chapter,topic,year,exam_id,qtype,key,difficulty,body,options,answer,explanation,image_id,status FROM questions WHERE id=$1', [id(req.params.id)]); if (!x) throw new Oops(404, 'Question not found.'); res.json(x); });
  const editable = (u, x) => { if (!x) throw new Oops(404, 'Question not found.'); if (u.role === 'teacher' && (x.status !== 'draft' || x.created_by !== u.id)) throw new Oops(403, 'Teachers can change only their own drafts. Ask the admin.'); };
  api.put('/admin/questions/:id', staff, async (req, res) => {
    const isNew = req.params.id === 'new'; const r = clean(req.body); if (!r.subject || !r.body) throw bad('Choose a subject and type the question.');
    const status = req.body.status === 'approved' && req.user.role === 'admin' ? 'approved' : 'draft'; if (status === 'approved' && r.issues.length) throw bad(`Before approving, fix: ${r.issues.join(', ')}.`);
    if (isNew) { const [x] = await insertQ(q, r, status, 'Typed in', req.user.id); if (!x) throw new Oops(409, 'This question is already in the bank.'); return res.json({ id: x.id }); }
    const x = await one('SELECT * FROM questions WHERE id=$1', [id(req.params.id)]); editable(req.user, x);
    const SEEN = `a.layout @> jsonb_build_array(jsonb_build_array(jsonb_build_object('q',$1::int)))`; const inLive = await one(`SELECT 1 FROM attempts a WHERE ${SEEN} LIMIT 1`, [x.id]);
    if (inLive && (r.options.length !== x.options.length || r.qtype !== x.qtype || status === 'draft')) throw bad('Students have already seen this question. You can correct its text and answer, but not change its type, remove options or move it to draft.');
    if (status === 'draft' && await one(`SELECT 1 FROM paper_questions pq JOIN papers p ON p.id=pq.paper_id WHERE pq.question_id=$1 AND p.status='live'`, [x.id])) throw bad('This question is in a live exam, so it must stay approved.');
    try { await q(`UPDATE questions SET subject=$2,class_level=$3,chapter=$4,difficulty=$5,body=$6,options=$7,answer=$8,explanation=$9,image_id=$10,status=$11,fingerprint=$12,qtype=$13,key=$14,topic=$15,year=$16,exam_id=(SELECT id FROM exams WHERE id=$17) WHERE id=$1`, [x.id, r.subject, r.class_level, r.chapter || null, r.difficulty, r.body, JSON.stringify(r.options), r.answer, r.explanation || null, r.image_id, status, fingerprint(r.body, r.options), r.qtype, r.key === null ? null : JSON.stringify(r.key), r.topic || null, r.year, r.exam_id]); } catch (e) { dup(e, { fingerprint: 'Another question has the same text and options.' }); }
    const sorted = (k) => JSON.stringify(k && !Array.isArray(k) ? [k.v, k.tol] : k); const changed = r.answer !== x.answer || sorted(r.key) !== sorted(x.key); if (changed) await audit(req.user, 'Changed an answer key', `question ${x.id}`);
    res.json({ id: x.id, rescore: inLive && changed ? (await q(`SELECT DISTINCT paper_id FROM attempts a WHERE ${SEEN}`, [x.id])).map((y) => y.paper_id) : [] });
  });
  api.post('/admin/questions/approve', adm, async (req, res) => { const ids = (req.body.ids || []).slice(0, 500).map(id); const r = await q(`UPDATE questions SET status='approved' WHERE id=ANY($1::int[]) AND status='draft' AND (answer IS NOT NULL OR key IS NOT NULL) AND COALESCE(chapter,'')<>'' AND (qtype='numeric' OR jsonb_array_length(options)>=2) AND NOT options @> '[""]' RETURNING id`, [ids]); await audit(req.user, 'Approved questions', `${r.length} questions`); res.json({ approved: r.length, left: ids.length - r.length }); });
  api.delete('/admin/questions/:id', staff, async (req, res) => { const x = await one('SELECT * FROM questions WHERE id=$1', [id(req.params.id)]); editable(req.user, x); if (await one('SELECT 1 FROM paper_questions WHERE question_id=$1', [x.id])) throw bad('This question is used in an exam. Remove it from the exam first.'); if (await one(`SELECT 1 FROM attempts a WHERE a.layout @> jsonb_build_array(jsonb_build_array(jsonb_build_object('q',$1::int))) LIMIT 1`, [x.id])) throw bad('Students have already answered this question, so it must stay.'); await q('DELETE FROM questions WHERE id=$1', [x.id]); await audit(req.user, 'Deleted a question', `question ${x.id}`); res.json({ ok: true }); });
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
  api.get('/admin/template.csv', staff, (_req, res) => csv(res, 'purvank-question-template.csv', [TEMPLATE, ['Physics', '12', 'Current Electricity', 'easy', 'A 6 V battery drives 2 A through a resistor. Its resistance is:', '2 Ω', '3 Ω', '6 Ω', '12 Ω', 'B', '$R = V/I = 6/2 = 3$ Ω', 'single', 'MHT CET (PCM)', '', 'Ohm’s law'], ['Physics', '11', 'Kinematics', 'easy', 'A body starts from rest at 2 m/s². How far does it go in 5 s, in metres?', '', '', '', '', '25', '$s = \\frac12 a t^2 = 25$', 'numerical', '', '', ''], ['Mathematics', '12', 'Matrices', 'medium', 'If $|A| = 3$ for a 2 × 2 matrix, then $|2A|$ is:', '6', '9', '12', '24', 'C', '$|2A| = 2^2|A| = 12$', 'single', '', '', '']]));
  api.get('/admin/questions.csv', adm, async (req, res) => { const l = await q('SELECT q.*,e.code exam FROM questions q LEFT JOIN exams e ON e.id=q.exam_id ORDER BY q.id'); await audit(req.user, 'Downloaded question bank', `${l.length} rows`); csv(res, 'purvank-questions.csv', [[...TEMPLATE, 'status'], ...l.map((x) => [x.subject, x.class_level, x.chapter, x.difficulty, x.body, x.options[0], x.options[1], x.options[2], x.options[3], x.qtype === 'numeric' ? (x.key ? `${x.key.v}${x.key.tol ? ` ± ${x.key.tol}` : ''}` : '') : x.qtype === 'multiple' ? (x.key || []).map((i) => 'ABCD'[i]).join(', ') : x.answer === null ? '' : 'ABCD'[x.answer], x.explanation, x.qtype, x.exam, x.year, x.topic, x.status])]); });

  /* ---------- admin: exams ---------- */
  api.get('/admin/exam-types', adm, async (_q, res) => res.json((await q('SELECT e.*,(SELECT count(*)::int FROM papers WHERE exam_id=e.id) papers,(SELECT count(*)::int FROM users WHERE exam_id=e.id) students FROM exams e ORDER BY e.id')).map((e) => ({ ...e, minutes: E.minutesOf(e), questions: E.countOf(e), marks: E.marksOf(e) }))));
  api.put('/admin/exam-types/:id', adm, async (req, res) => {
    const b = req.body; const name = str(b.name, 'the exam name', 100, 2); const secs = Array.isArray(b.sections) ? b.sections : []; if (!secs.length || secs.length > 6) throw bad('Add between 1 and 6 sections.');
    const sections = secs.map((x) => { const l = Array.isArray(x.subjects) ? x.subjects : []; if (!l.length || l.length > 10) throw bad('Each section needs at least one subject.'); return { name: str(x.name, 'a name for each section', 60), minutes: Math.round(num(x.minutes, 'Minutes', 1, 600)), subjects: l.map((y) => { if (!SUBJECTS.includes(y.subject)) throw bad('Choose a subject on every line.'); const count = Math.round(num(y.count, 'Number of questions', 1, 200)); const numeric = Math.round(num(y.numeric || 0, 'Numerical questions', 0, count)); return { subject: y.subject, count, marks: num(y.marks, 'Marks', 0.25, 20), ...(numeric && { numeric }) }; }) }; });
    const v = [name, opt(b.category, 40) || 'Other', JSON.stringify(sections), num(b.negative ?? 0, 'Negative marking', 0, 1), opt(b.based_on, 200), b.active !== false]; let n;
    if (req.params.id === 'new') { const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || `EXAM-${Date.now()}`; try { n = (await one('INSERT INTO exams(name,category,sections,negative,based_on,active,code) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id', [...v, code])).id; } catch (e) { dup(e, { code: 'An exam with this name already exists.' }); } } else { n = id(req.params.id); if (!(await q('UPDATE exams SET name=$1,category=$2,sections=$3,negative=$4,based_on=$5,active=$6 WHERE id=$7 RETURNING id', [...v, n])).length) throw new Oops(404, 'Exam not found.'); }
    await audit(req.user, 'Saved an exam pattern', name); res.json({ id: n });
  });

  const listP = `SELECT p.*,e.name exam,c.name college,(SELECT count(*)::int FROM paper_questions WHERE paper_id=p.id) questions,(SELECT count(*)::int FROM attempts WHERE paper_id=p.id) attempts,(SELECT count(*)::int FROM attempts WHERE paper_id=p.id AND submitted_at IS NULL) running FROM papers p JOIN exams e ON e.id=p.exam_id LEFT JOIN colleges c ON c.id=p.college_id`;
  const full = (p) => ({ ...p, minutes: E.minutesOf(p), questions: p.random ? E.countOf(p) : p.questions, marks: E.marksOf(p) });
  api.get('/admin/papers', adm, async (_q, res) => res.json({ papers: (await q(`${listP} ORDER BY p.id DESC LIMIT 500`)).map(full), colleges: await q('SELECT id,name FROM colleges ORDER BY name') }));
  const settings = (b) => {
    const s = { title: str(b.title, 'a title', 150), starts: when(b.starts_at), ends: when(b.ends_at), tries: num(b.max_attempts ?? 1, 'Attempts allowed', 1, 20), sol: ['after_close', 'declared'].includes(b.solutions) ? b.solutions : 'instant', access: b.access === 'pass' ? 'pass' : 'free', college: optId(b.college_id), kind: b.kind === 'diagnostic' ? 'diagnostic' : 'mock', neg: num(b.negative ?? 0, 'Negative marking', 0, 1), calc: b.calc !== 'off' && b.calc !== false };
    if (s.starts && s.ends && s.ends <= s.starts) throw bad('The closing time must be after the opening time.'); if (s.sol === 'after_close' && !s.ends) throw bad('To show solutions after the exam closes, set a closing time.'); return s;
  };
  api.post('/admin/papers', adm, async (req, res) => {
    const b = req.body; const s = settings(b); const e = await one('SELECT * FROM exams WHERE id=$1', [id(b.exam_id)]); if (!e) throw bad('Choose an exam.');
    let sections; let rows = []; const random = b.mode === 'random';
    if (b.mode === 'questions') {
      const ids = [...new Set((b.question_ids || []).map(id))]; if (!ids.length || ids.length > 500) throw bad('Choose between 1 and 500 questions.');
      const qs = await q(`SELECT id,subject,status FROM questions WHERE id=ANY($1::int[])`, [ids]); const drafts = qs.filter((x) => x.status !== 'approved').length; if (drafts) throw bad(`${drafts} of these questions are still drafts. Fix and approve them first.`);
      const by = new Map(qs.map((x) => [x.id, x])); const marks = num(b.marks ?? 1, 'Marks per question', 0.25, 20); const subs = [...new Set(ids.map((i) => by.get(i)?.subject).filter(Boolean))];
      sections = [{ name: 'Full paper', minutes: num(b.minutes, 'Minutes', 1, 600), subjects: subs.map((x) => ({ subject: x, count: qs.filter((y) => y.subject === x).length, marks })) }];
      for (const sub of subs) for (const i of ids) if (by.get(i)?.subject === sub) rows.push([i, 0, marks]);
    } else {
      const scale = [1, 0.5, 0.2, 0.1].includes(Number(b.scale)) ? Number(b.scale) : 1; const short = [];
      sections = e.sections.map((x) => ({ ...x, minutes: Math.max(5, Math.round(x.minutes * scale)), subjects: x.subjects.map((y) => ({ ...y, count: Math.max(1, Math.round(y.count * scale)), ...(y.numeric && { numeric: Math.max(1, Math.round(y.numeric * scale)) }) })) }));
      if (e.code === 'CUET-UG' && SUBJECTS.includes(b.subject)) sections[0].subjects[0].subject = b.subject;
      const made = await E.build(q, sections, e.id); short.push(...made.short); rows = random ? [] : made.rows;
      if (short.length) throw bad(`Not enough approved questions yet. You have ${short.join('; ')}. Add more questions or choose a shorter paper.`);
    }
    const pid = await tx(async (t) => {
      const [p] = await t(`INSERT INTO papers(exam_id,title,kind,sections,negative,starts_at,ends_at,max_attempts,solutions,college_id,random,access,calc) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`, [e.id, s.title, s.kind, JSON.stringify(sections), s.neg, s.starts, s.ends, s.tries, s.sol, s.college, random, s.access, s.calc]);
      for (const [i, r] of rows.entries()) await t('INSERT INTO paper_questions VALUES($1,$2,$3,$4,$5)', [p.id, r[0], r[1], i, r[2]]); return p.id;
    });
    await audit(req.user, 'Created an exam', s.title); res.json({ id: pid });
  });
  const paper = async (n) => { const p = await one(`${listP} WHERE p.id=$1`, [id(n)]); if (!p) throw new Oops(404, 'Exam not found.'); return full(p); };
  api.get('/admin/papers/:id', adm, async (req, res) => { const p = await paper(req.params.id); res.json({ paper: p, questions: await q(`SELECT q.id,q.subject,q.class_level,q.chapter,q.year,q.qtype,q.key,q.difficulty,q.body,q.options,q.answer,q.explanation,q.image_id,q.status,pq.section,pq.marks FROM paper_questions pq JOIN questions q ON q.id=pq.question_id WHERE pq.paper_id=$1 ORDER BY pq.section,pq.pos`, [p.id]), colleges: await q('SELECT id,name FROM colleges ORDER BY name') }); });
  api.patch('/admin/papers/:id', adm, async (req, res) => { const p = await paper(req.params.id); const s = settings({ negative: p.negative, kind: p.kind, calc: p.calc, ...req.body }); if (p.attempts && s.neg !== p.negative) throw bad('Marking cannot change after students have started.'); await q('UPDATE papers SET title=$2,starts_at=$3,ends_at=$4,max_attempts=$5,solutions=$6,college_id=$7,kind=$8,negative=$9,access=$10,calc=$11 WHERE id=$1', [p.id, s.title, s.starts, s.ends, s.tries, s.sol, s.college, s.kind, s.neg, s.access, s.calc]); await audit(req.user, 'Changed exam settings', p.title); res.json({ ok: true }); });
  api.post('/admin/papers/:id/status', adm, async (req, res) => {
    const p = await paper(req.params.id); const to = req.body.status; if (!['draft', 'live', 'closed'].includes(to)) throw bad('Unknown status.'); if (to === 'draft' && p.attempts) throw bad('Students have already started, so this exam can only be closed.');
    if (to === 'live') { if (!p.questions) throw bad('Add questions first.'); if (p.random) { const { short } = await E.build(q, p.sections, p.exam_id); if (short.length) throw bad(`Not enough approved questions for a random paper. You have ${short.join('; ')}.`); } if (await one(`SELECT 1 FROM paper_questions pq JOIN questions q ON q.id=pq.question_id WHERE pq.paper_id=$1 AND q.status<>'approved'`, [p.id])) throw bad('Approve every question in this exam first.'); if (p.ends_at && new Date(p.ends_at) < new Date()) throw bad('The closing time has passed. Set a new one first.'); }
    await q('UPDATE papers SET status=$2 WHERE id=$1', [p.id, to]); await audit(req.user, `Exam set to ${to}`, p.title); res.json({ ok: true });
  });
  const unlocked = (p) => { if (p.attempts) throw bad('Students have already started this exam, so its questions are locked.'); };
  api.post('/admin/papers/:id/swap', adm, async (req, res) => { const p = await paper(req.params.id); unlocked(p); const x = await one('SELECT q.subject,pq.* FROM paper_questions pq JOIN questions q ON q.id=pq.question_id WHERE pq.paper_id=$1 AND pq.question_id=$2', [p.id, id(req.body.question_id)]); if (!x) throw new Oops(404, 'Question not found.'); const type = (await one('SELECT qtype FROM questions WHERE id=$1', [x.question_id])).qtype; const r = await E.pick(q, { subject: x.subject, count: 1, numeric: type === 'numeric' ? 1 : 0, examId: p.exam_id, taken: (await q('SELECT question_id FROM paper_questions WHERE paper_id=$1', [p.id])).map((y) => y.question_id) }); if (r.short) throw bad(`No other approved ${x.subject} question is available.`); await q('UPDATE paper_questions SET question_id=$3 WHERE paper_id=$1 AND question_id=$2', [p.id, x.question_id, r.ids[0]]); res.json({ ok: true }); });
  api.delete('/admin/papers/:id/questions/:qid', adm, async (req, res) => { const p = await paper(req.params.id); unlocked(p); if (p.questions < 2) throw bad('An exam needs at least one question.'); await q('DELETE FROM paper_questions WHERE paper_id=$1 AND question_id=$2', [p.id, id(req.params.qid)]); res.json({ ok: true }); });
  api.post('/admin/papers/:id/rescore', adm, async (req, res) => { const n = await E.rescore(id(req.params.id)); await audit(req.user, 'Recalculated results', `exam ${req.params.id}, ${n} results`); res.json({ rescored: n }); });
  api.post('/admin/papers/:id/declare', adm, async (req, res) => {
    const p = await paper(req.params.id); if (p.solutions !== 'declared') throw bad('This exam shows results by itself. Change “Show results” in its settings to hold them.'); if (p.declared_at) throw bad('These results are already declared.');
    if (p.status === 'live' && !(p.ends_at && new Date(p.ends_at) < new Date())) throw bad('Close the exam first, so that no one can start after seeing the solutions.'); await E.sweep(); if ((await one('SELECT count(*)::int n FROM attempts WHERE paper_id=$1 AND submitted_at IS NULL', [p.id])).n) throw bad('Some students are still writing. Wait until they finish.');
    await q('UPDATE papers SET declared_at=now() WHERE id=$1', [p.id]); const l = await q(`INSERT INTO notices(user_id,title,link) SELECT DISTINCT ON (user_id) user_id,$2,'/report/'||id FROM attempts WHERE paper_id=$1 AND submitted_at IS NOT NULL ORDER BY user_id,number DESC RETURNING id`, [p.id, `Your result for ${p.title} is out`]); await audit(req.user, 'Declared results', `${p.title}, ${l.length} students`); res.json({ notified: l.length });
  });
  api.delete('/admin/papers/:id', adm, async (req, res) => { const p = await paper(req.params.id); if (p.attempts) throw bad('This exam has student attempts. Close it instead of deleting it.'); await q('DELETE FROM papers WHERE id=$1', [p.id]); await audit(req.user, 'Deleted an exam', p.title); res.json({ ok: true }); });
  const results = (pid) => q(`SELECT a.id,a.number,u.name,u.mobile,a.roll,a.score,a.max,a.correct,a.wrong,a.skipped,a.exits,a.speed,a.auto,a.started_at,a.submitted_at,a.section,(SELECT count(*)::int FROM jsonb_each(a.answers) x WHERE x.value->>'a' IS NOT NULL) answered,
    CASE WHEN a.number=1 AND a.submitted_at IS NOT NULL THEN (SELECT count(*)::int+1 FROM attempts b WHERE b.paper_id=a.paper_id AND b.number=1 AND b.submitted_at IS NOT NULL AND b.score>a.score) END rank
    FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.paper_id=$1 ORDER BY (a.submitted_at IS NULL) DESC, a.score DESC NULLS LAST, a.id LIMIT 5000`, [pid]);
  api.get('/admin/papers/:id/results', adm, async (req, res) => { await E.sweep(); const p = await paper(req.params.id); res.json({ paper: p, results: await results(p.id) }); });
  api.get(['/admin/papers/:id/results.csv', '/admin/papers/:id/results.xlsx'], adm, async (req, res) => { const p = await paper(req.params.id); const l = await results(p.id); await audit(req.user, 'Downloaded results', p.title); const rows = [['Rank', 'Name', 'Mobile', 'Roll number', 'Attempt', 'Score', 'Out of', 'Correct', 'Wrong', 'Not answered', 'Average seconds per answer', 'Left the exam screen', 'Submitted'], ...l.filter((x) => x.submitted_at).map((x) => [x.rank, x.name, x.mobile, x.roll, x.number, x.score, x.max, x.correct, x.wrong, x.skipped, x.speed, x.exits, ist(x.submitted_at)])]; if (req.path.endsWith('.xlsx')) await xlsx(res, `purvank-results-${p.id}.xlsx`, rows, [8, 26, 14, 16]); else csv(res, `results-${p.id}.csv`, rows); });

  /* ---------- admin: people ---------- */
  api.get('/admin/stats', staff, async (_q, res) => res.json({
    ...(await one(`SELECT (SELECT count(*)::int FROM users WHERE role='student') students,(SELECT count(*)::int FROM users WHERE role='student' AND created_at>now()-interval '7 days') new_week,(SELECT count(*)::int FROM users WHERE role='student' AND consent='pending') pending,(SELECT count(*)::int FROM passes WHERE status='pending') payments,(SELECT count(*)::int FROM papers p WHERE p.solutions='declared' AND p.declared_at IS NULL AND EXISTS(SELECT 1 FROM attempts a WHERE a.paper_id=p.id AND a.submitted_at IS NOT NULL)) to_declare,(SELECT count(*)::int FROM attempts WHERE (started_at AT TIME ZONE 'Asia/Kolkata')::date=(now() AT TIME ZONE 'Asia/Kolkata')::date) today,
      (SELECT count(*)::int FROM attempts WHERE submitted_at IS NOT NULL) mocks,(SELECT count(*)::int FROM attempts WHERE submitted_at IS NULL) running,(SELECT count(*)::int FROM questions WHERE status='approved') approved,(SELECT count(*)::int FROM questions WHERE status='draft') drafts,(SELECT count(*)::int FROM papers WHERE status='live') live,(SELECT count(*)::int FROM colleges WHERE active) colleges,(SELECT count(*)::int FROM cap_options WHERE sample) sample_cap`)),
    days: await q(`SELECT to_char(d,'DD Mon') label,(SELECT count(*)::int FROM users WHERE role='student' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date=d::date) n,(SELECT count(*)::int FROM attempts WHERE submitted_at IS NOT NULL AND (submitted_at AT TIME ZONE 'Asia/Kolkata')::date=d::date) tests FROM generate_series((now() AT TIME ZONE 'Asia/Kolkata')::date-13,(now() AT TIME ZONE 'Asia/Kolkata')::date,interval '1 day') d`),
  }));
  const stuWhere = (qs) => { const w = [`u.role='student'`], p = []; const add = (s, v) => { p.push(v); w.push(s.replaceAll('?', `$${p.length}`)); }; if (qs.search) add('(u.name ILIKE ? OR u.mobile ILIKE ? OR u.district ILIKE ?)', like(qs.search)); if (qs.exam_id) add('u.exam_id=?', id(qs.exam_id)); if (qs.college_id) add('u.college_id=?', id(qs.college_id)); if (['ok', 'pending', 'withdrawn'].includes(qs.consent)) add('u.consent=?', qs.consent); return [w.join(' AND '), p]; };
  const stuCols = `u.id,u.name,u.mobile,u.email,u.email_ok,u.address,to_char(u.dob,'YYYY-MM-DD') dob,u.class_level,u.district,e.name exam,c.name college,u.consent,u.consent_at,u.parent_name,u.parent_mobile,u.share_college,u.active,u.created_at,u.last_login,EXISTS(SELECT 1 FROM users w WHERE w.role='student' AND w.id<>u.id AND w.dob=u.dob AND lower(trim(w.name))=lower(trim(u.name))) twin,(SELECT count(*)::int FROM attempts a WHERE a.user_id=u.id AND a.submitted_at IS NOT NULL) mocks,(SELECT round((100*max(a.score/NULLIF(a.max,0)))::numeric,1)::float FROM attempts a WHERE a.user_id=u.id AND a.submitted_at IS NOT NULL) best`;
  const stuFrom = 'FROM users u LEFT JOIN exams e ON e.id=u.exam_id LEFT JOIN colleges c ON c.id=u.college_id';
  api.get('/admin/students', adm, async (req, res) => { const [w, p] = stuWhere(req.query); const page = Math.max(0, Math.min(1e5, Number(req.query.page) | 0)); res.json({ total: (await one(`SELECT count(*)::int n FROM users u WHERE ${w}`, p)).n, rows: await q(`SELECT ${stuCols} ${stuFrom} WHERE ${w} ORDER BY u.id DESC LIMIT 25 OFFSET ${page * 25}`, p), colleges: await q('SELECT id,name FROM colleges ORDER BY name') }); });
  api.get(['/admin/students.csv', '/admin/students.xlsx'], adm, async (req, res) => { const [w, p] = stuWhere(req.query); const l = await q(`SELECT ${stuCols} ${stuFrom} WHERE ${w} ORDER BY u.id`, p); await audit(req.user, 'Downloaded student data', `${l.length} rows`); const rows = [['Name', 'Mobile', 'Email', 'Address', 'Date of birth', 'Class', 'District', 'Exam', 'Joined through', 'Consent', 'Consent date', 'Parent', 'Parent mobile', 'Shares with college', 'Mocks taken', 'Best score %', 'Registered'], ...l.map((x) => [x.name, x.mobile, x.email, x.address, x.dob, x.class_level, x.district, x.exam, x.college, x.consent, ist(x.consent_at), x.parent_name, x.parent_mobile, x.share_college ? 'yes' : 'no', x.mocks, x.best, ist(x.created_at)])]; if (req.path.endsWith('.xlsx')) await xlsx(res, 'purvank-students.xlsx', rows, [26, 14, 28, 30]); else csv(res, 'purvank-students.csv', rows); });
  api.get('/admin/students/:id', adm, async (req, res) => { const u = await one(`SELECT ${stuCols} ${stuFrom} WHERE u.id=$1 AND u.role='student'`, [id(req.params.id)]); if (!u) throw new Oops(404, 'Student not found.'); await audit(req.user, 'Opened a student record', `student ${u.id}`); res.json({ student: u, attempts: await q('SELECT a.id,p.title,a.number,a.score,a.max,a.exits,a.speed,a.submitted_at FROM attempts a JOIN papers p ON p.id=a.paper_id WHERE a.user_id=$1 ORDER BY a.id DESC', [u.id]) }); });
  api.delete('/admin/students/:id', adm, async (req, res) => { const [u] = await q(`DELETE FROM users WHERE id=$1 AND role='student' RETURNING id`, [id(req.params.id)]); if (!u) throw new Oops(404, 'Student not found.'); await audit(req.user, 'Deleted a student', `student ${u.id}`); res.json({ ok: true }); });
  api.post('/admin/users/:id/reset', adm, async (req, res) => { const n = id(req.params.id); if (n === req.user.id) throw bad('Change your own password in Settings.'); const p = A.tempPassword(); const [u] = await q('UPDATE users SET pass=$2,must_change=true,totp_on=false,totp_secret=NULL WHERE id=$1 RETURNING id,name', [n, await A.hashPassword(p)]); if (!u) throw new Oops(404, 'Account not found.'); await q('DELETE FROM sessions WHERE user_id=$1', [n]); await audit(req.user, 'Reset a password', `user ${n}`); res.json({ password: p, name: u.name }); });
  api.post('/admin/users/:id/active', adm, async (req, res) => { const n = id(req.params.id); if (n === req.user.id) throw bad('You cannot block your own account.'); await q('UPDATE users SET active=$2 WHERE id=$1', [n, req.body.active === true]); await q('DELETE FROM sessions WHERE user_id=$1', [n]); await audit(req.user, req.body.active === true ? 'Unblocked an account' : 'Blocked an account', `user ${n}`); res.json({ ok: true }); });

  api.get('/admin/reports', adm, async (_q, res) => res.json({
    exams: await q(`SELECT e.name,count(*)::int tests,count(DISTINCT a.user_id)::int students,round(avg(100*a.score/NULLIF(a.max,0))::numeric,1)::float average FROM attempts a JOIN papers p ON p.id=a.paper_id JOIN exams e ON e.id=p.exam_id WHERE a.submitted_at IS NOT NULL GROUP BY e.id ORDER BY 2 DESC`),
    subjects: await q(`SELECT s->>'subject' subject,round(100*sum((s->>'right')::numeric)/NULLIF(sum((s->>'total')::numeric),0))::float accuracy,sum((s->>'total')::int)::int answered FROM attempts a, jsonb_array_elements(a.report->'subjects') s WHERE a.submitted_at IS NOT NULL GROUP BY 1 ORDER BY 2`),
    chapters: await q(`SELECT c->>'subject' subject,c->>'chapter' chapter,round(100*sum((c->>'right')::numeric)/NULLIF(sum((c->>'total')::numeric),0))::float accuracy,sum((c->>'total')::int)::int answered FROM attempts a, jsonb_array_elements(a.report->'chapters') c WHERE a.submitted_at IS NOT NULL GROUP BY 1,2 HAVING sum((c->>'total')::int)>=5 ORDER BY 3,4 DESC LIMIT 15`),
    leaks: await q(`SELECT l.key kind,round(sum((l.value->>'marks')::numeric),1)::float marks FROM attempts a, jsonb_each(a.report->'leaks') l WHERE a.submitted_at IS NOT NULL GROUP BY 1`),
    questions: await q(`SELECT q.id,q.subject,q.chapter,q.body,count(*)::int seen,round(100.0*count(*) FILTER (WHERE (r->>'right')::boolean)/count(*))::float accuracy FROM attempts a, jsonb_array_elements(a.report->'rows') r JOIN questions q ON q.id=(r->>'id')::int WHERE a.submitted_at IS NOT NULL GROUP BY q.id HAVING count(*)>=5 ORDER BY 6,5 DESC LIMIT 10`),
  }));
  api.get('/admin/live', adm, async (_q, res) => res.json({ now: new Date(), rows: await S.live() }));
  api.get('/admin/speed', adm, async (req, res) => res.json(await S.overview(optId(req.query.exam))));
  api.put('/admin/speed', adm, async (req, res) => { if (!['all', 'adult', 'none'].includes(req.body.steps)) throw bad('Choose whose steps to record.'); const v = { show: req.body.show === true, steps: req.body.steps }; await S.putSpeed(v); await audit(req.user, 'Changed answer speed settings', `students see it: ${v.show ? 'yes' : 'no'}, steps: ${v.steps}`); res.json({ ok: true }); });
  api.get('/admin/speed.xlsx', adm, async (req, res) => { const l = await S.candidates(id(req.query.exam)); await audit(req.user, 'Downloaded answer speeds', `${l.length} rows`); await xlsx(res, 'purvank-answer-speed.xlsx', [['Name', 'Mobile', 'Mocks', 'Average seconds per answer', 'First mock, seconds', 'Latest mock, seconds', 'Questions answered', 'Accuracy %'], ...l.map((x) => [x.name, x.mobile, x.tests, x.pace, x.first, x.last, x.answered, x.accuracy])], [26, 14]); });
  api.get('/admin/otp', adm, async (_q, res) => res.json({ mode: await otpMode(), way: await otpWay(), mail: mailReady(), from: process.env.MAIL_FROM || null }));
  api.put('/admin/otp', adm, async (req, res) => { if (!['auto', 'screen', 'off'].includes(req.body.mode)) throw bad('Choose how students get the code.'); await putOtpMode(req.body.mode); await audit(req.user, 'Changed the registration code', req.body.mode); res.json({ ok: true, way: await otpWay() }); });
  api.post('/admin/otp/test', adm, limMe(10, 60), async (req, res) => { await sendTest(req.user.email); res.json({ to: req.user.email }); });
  api.get('/admin/plans', adm, async (_q, res) => res.json({ plans: await P.getPlans(), passes: await q(`SELECT p.*,u.name,u.mobile,e.name exam FROM passes p JOIN users u ON u.id=p.user_id LEFT JOIN exams e ON e.id=p.exam_id ORDER BY (p.status='pending') DESC,p.id DESC LIMIT 200`), totals: await one(`SELECT count(*) FILTER (WHERE status='active' AND expires_at>now())::int active,count(*) FILTER (WHERE status='pending')::int pending,COALESCE(sum(amount) FILTER (WHERE status='active'),0)::float received FROM passes`) }));
  api.put('/admin/plans', adm, async (req, res) => { const b = req.body; const upi = String(b.upi || '').trim(); if (upi && !/^[\w.-]{2,}@[A-Za-z][\w.-]+$/.test(upi)) throw bad('Enter a valid UPI ID, like name@bank.'); if (b.on === true && !upi) throw bad('Add your UPI ID before turning plans on.'); const v = { on: b.on === true, upi, payee: opt(b.payee, 80) || '', exam: num(b.exam, 'Exam Pass price', 1, 100000), all: num(b.all, 'All Exams price', 1, 100000), daily: Math.round(num(b.daily, 'Free practice questions a day', 0, 1000)) }; await P.putPlans(v); await audit(req.user, `Saved plans (${v.on ? 'on' : 'off'})`, `UPI ${upi || 'none'}, ${v.exam} and ${v.all}`); res.json({ ok: true }); });
  api.post('/admin/passes/:id', adm, async (req, res) => { const ok = req.body.ok === true; const [x] = await q(`UPDATE passes SET status=$2,expires_at=CASE WHEN $3 THEN now()+interval '1 year' END WHERE id=$1 AND status='pending' RETURNING *`, [id(req.params.id), ok ? 'active' : 'rejected', ok]); if (!x) throw new Oops(404, 'This payment was already handled.'); await q('INSERT INTO notices(user_id,title,link) VALUES($1,$2,$3)', [x.user_id, ok ? 'Your plan is active for one year' : 'We could not match your payment. Check the transaction ID and send it again', '/plans']); await audit(req.user, ok ? 'Approved a payment' : 'Rejected a payment', `${x.ref || 'no reference'}, ₹${x.amount}`); res.json({ ok: true }); });
  api.post('/admin/students/:id/pass', adm, async (req, res) => { const u = await one(`SELECT id FROM users WHERE id=$1 AND role='student'`, [id(req.params.id)]); if (!u) throw new Oops(404, 'Student not found.'); await q(`INSERT INTO passes(user_id,plan,status,expires_at) VALUES($1,'all','active',now()+interval '1 year')`, [u.id]); await q(`INSERT INTO notices(user_id,title,link) VALUES($1,'You have the All Exams plan for one year','/plans')`, [u.id]); await audit(req.user, 'Gave a free plan', `student ${u.id}`); res.json({ ok: true }); });
  api.get('/admin/colleges', adm, async (_q, res) => res.json({ colleges: await q(`SELECT c.*,to_char(c.pass_until,'YYYY-MM-DD') pass_until,(SELECT count(*)::int FROM users WHERE college_id=c.id AND role='student') students,(SELECT count(*)::int FROM users WHERE college_id=c.id AND seat) used,(SELECT count(*)::int FROM users WHERE college_id=c.id AND role='student' AND share_college AND consent='ok') sharing,(SELECT json_agg(json_build_object('id',id,'name',name,'email',email,'active',active)) FROM users WHERE college_id=c.id AND role='college') logins FROM colleges c ORDER BY c.id DESC`), staff: await q(`SELECT id,name,email,role,active,totp_on,last_login FROM users WHERE role IN ('admin','teacher') ORDER BY id`), enquiries: await q('SELECT * FROM enquiries ORDER BY id DESC LIMIT 100') }));
  api.post('/admin/colleges', adm, async (req, res) => {
    const b = req.body; const name = str(b.name, 'the college name', 150, 2); const mail = email(b.email); const slug = str(b.slug || name, 'a link name', 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); if (!slug) throw bad('Type a link name in English letters.'); const p = A.tempPassword(); const h = await A.hashPassword(p);
    try { await tx(async (t) => { const [c] = await t('INSERT INTO colleges(name,slug,city,tagline) VALUES($1,$2,$3,$4) RETURNING id', [name, slug, opt(b.city, 80), opt(b.tagline, 160)]); await t(`INSERT INTO users(role,name,email,pass,college_id,must_change) VALUES('college',$1,$2,$3,$4,true)`, [str(b.person || name, 'a contact name', 100), mail, h, c.id]); }); } catch (e) { dup(e, { slug: 'That link name is taken. Choose another.', email: 'That email already has an account.' }); }
    await audit(req.user, 'Added a college', name); res.json({ email: mail, password: p, slug });
  });
  /* Institutes: a subscription has a last day and a number of seats. The super admin registers the students. */
  const taken = async (run, c) => (await run('SELECT count(*)::int n FROM users WHERE college_id=$1 AND seat', [c]))[0].n;
  const STUDENT = ['name', 'mobile', 'email', 'dob', 'exam', 'class', 'parent_name', 'parent_mobile'];
  const isoDay = (v) => { const s = String(v ?? '').trim(); let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; m = s.match(/^\d{4}-\d{2}-\d{2}/); if (m) return m[0]; const d = new Date(s); return Number.isNaN(+d) ? '' : new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10); };
  const readStudent = (b, exams) => {
    const name = str(b.name, 'the full name', 100, 2); const mob = mobile(b.mobile); const mail = email(b.email); const dob = isoDay(b.dob); if (!dob || Number.isNaN(+new Date(dob)) || age(dob) < 13 || age(dob) > 80) throw bad('Enter a correct date of birth, like 25-08-2007. The student must be at least 13.');
    const want = String(b.exam_id || b.exam || '').trim().toLowerCase(); const key = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, ''); const ex = exams.find((e) => String(e.id) === want || e.code.toLowerCase() === want || key(e.name) === key(want)); if (!ex) throw bad(`Choose the exam. Write it as one of: ${exams.map((e) => e.name).join(', ')}.`);
    const minor = age(dob) < 18; const pn = minor ? str(b.parent_name, 'the parent’s name, because the student is under 18', 100, 2) : null; const pm = minor ? mobile(b.parent_mobile, 'the parent’s 10-digit mobile number, because the student is under 18') : null; if (minor && pm === mob) throw bad('The parent’s mobile number must be different from the student’s.');
    return { name, mob, mail, dob, exam: ex.id, cls: opt(b.class || b.class_level, 30), minor, pn, pm };
  };
  const enrol = async (cid, list) => tx(async (t) => { // all or none, and never more than the seats
    const [c] = await t('SELECT * FROM colleges WHERE id=$1 FOR UPDATE', [cid]); if (!c) throw new Oops(404, 'Institute not found.'); const used = await taken(t, cid); if (c.seats !== null && used + list.length > c.seats) throw bad(`Only ${Math.max(0, c.seats - used)} of ${c.seats} seats are free. Add seats to the subscription first.`); const made = [];
    for (const s of list) {
      const at = list.length > 1 ? `Row ${s.row} (${s.name}): ` : ''; if ((await t('SELECT 1 FROM users WHERE mobile=$1', [s.mob])).length) throw new Oops(409, `${at}this mobile number already has an account.`); if (await emailTaken(s.mail, 0, t)) throw new Oops(409, `${at}this email already has an account.`);
      const p = A.tempPassword(); const [u] = await t(`INSERT INTO users(role,name,mobile,email,pass,dob,class_level,exam_id,college_id,consent,parent_name,parent_mobile,consent_token,must_change,seat,enrolled) VALUES('student',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,true,true) RETURNING id`, [s.name, s.mob, s.mail, await A.hashPassword(p), s.dob, s.cls, s.exam, cid, s.minor ? 'pending' : 'ok', s.pn, s.pm, s.minor ? A.token(24) : null]); made.push({ id: u.id, name: s.name, mobile: s.mob, password: p, minor: s.minor });
    } return made;
  });
  api.get('/admin/institute-template.csv', adm, (_q, res) => csv(res, 'purvank-students-template.csv', [STUDENT, ['Asha Patil', '9876543210', 'asha@example.com', '25-08-2007', 'MHT CET (PCM)', 'Class 12', 'Sunita Patil', '9876500000']]));
  api.get('/admin/colleges/:id', adm, async (req, res) => { const cid = id(req.params.id); const c = await one(`SELECT c.*,to_char(c.pass_until,'YYYY-MM-DD') pass_until FROM colleges c WHERE id=$1`, [cid]); if (!c) throw new Oops(404, 'Institute not found.'); res.json({ college: c, used: await taken(q, cid), plans: (await P.getPlans()).on, students: await q(`SELECT u.id,u.name,u.mobile,u.seat,u.enrolled,u.consent,u.last_login,e.name exam,(SELECT count(*)::int FROM attempts a WHERE a.user_id=u.id AND a.submitted_at IS NOT NULL) mocks FROM users u LEFT JOIN exams e ON e.id=u.exam_id WHERE u.college_id=$1 AND u.role='student' ORDER BY u.id DESC LIMIT 1000`, [cid]) }); });
  api.post('/admin/colleges/:id/students', adm, async (req, res) => { const cid = id(req.params.id); const made = await enrol(cid, [readStudent(req.body, await q('SELECT id,code,name FROM exams WHERE active'))]); await audit(req.user, 'Registered a student for an institute', `institute ${cid}, student ${made[0].id}`); res.json({ made }); });
  api.post('/admin/colleges/:id/upload', adm, upload.single('file'), async (req, res) => {
    const cid = id(req.params.id); if (!req.file) throw bad('Choose an Excel or CSV file.'); let rows; try { rows = /\.xlsx$/i.test(req.file.originalname) ? await (await import('read-excel-file/node')).readSheet(req.file.buffer) : parseCsv(req.file.buffer.toString('utf8')); } catch { throw bad('This file could not be read.'); }
    rows = rows.map((r) => r.map((x) => (x instanceof Date ? x.toISOString().slice(0, 10) : x))); const exams = await q('SELECT id,code,name FROM exams WHERE active'); const l = tableToObjects(rows, ['name', 'mobile', 'email', 'dob', 'exam']).map((r, i) => ({ r, row: i + 2 })).filter((x) => Object.values(x.r).some(Boolean)); if (!l.length) throw bad('The file has no students.'); if (l.length > 500) throw bad('Upload at most 500 students at a time.');
    const list = l.map(({ r, row }) => { try { return { ...readStudent(r, exams), row }; } catch (e) { throw bad(`Row ${row}: ${e.message}`); } }); const made = await enrol(cid, list); await audit(req.user, 'Registered students for an institute', `institute ${cid}, ${made.length} students`); res.json({ made });
  });
  api.post('/admin/colleges/:id/seat', adm, async (req, res) => { const cid = id(req.params.id); const on = req.body.on === true; await tx(async (t) => { const [c] = await t('SELECT seats FROM colleges WHERE id=$1 FOR UPDATE', [cid]); if (!c) throw new Oops(404, 'Institute not found.'); if (on && c.seats !== null && await taken(t, cid) >= c.seats) throw bad('All seats are in use. Add seats, or take one back first.'); const [u] = await t(`UPDATE users SET seat=$3 WHERE id=$1 AND college_id=$2 AND role='student' RETURNING id`, [id(req.body.student), cid, on]); if (!u) throw new Oops(404, 'Student not found.'); }); res.json({ ok: true }); });
  api.patch('/admin/colleges/:id', adm, async (req, res) => { const b = req.body; const cid = id(req.params.id); const seats = b.seats === undefined || b.seats === null || b.seats === '' ? null : Math.round(num(b.seats, 'Seats', 1, 100000)); if (seats !== null && await taken(q, cid) > seats) throw bad('More seats than this are already in use. Take some back first.'); await q('UPDATE colleges SET name=$2,city=$3,active=$4,pass_until=$5,seats=$6 WHERE id=$1', [cid, str(b.name, 'the institute name', 150, 2), opt(b.city, 80), b.active !== false, b.pass_until ? when(b.pass_until) : null, seats]); await audit(req.user, 'Changed a college', b.name); res.json({ ok: true }); });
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
