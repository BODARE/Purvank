// Postgres in production (DATABASE_URL). Without it, an embedded Postgres (PGlite) is used for local work and tests.
let impl;

export async function connect() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: pg } = await import('pg');
    const external = new URL(url).hostname.includes('.');
    const pool = new pg.Pool({
      connectionString: url, max: Number(process.env.DB_POOL || 8),
      ...(external && !/sslmode=/.test(url) ? { ssl: true } : {}),
    });
    pool.on('error', (e) => console.error('database connection error:', e.message));
    impl = {
      query: (s, p) => pool.query(s, p),
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const r = await fn((s, p) => c.query(s, p));
          await c.query('COMMIT');
          return r;
        } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
      },
      close: () => pool.end(),
    };
  } else {
    if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is required in production');
    const { PGlite } = await import('@electric-sql/pglite');
    const lite = new PGlite(process.env.PGLITE_DIR || undefined);
    impl = {
      query: (s, p) => lite.query(s, p),
      tx: (fn) => lite.transaction((t) => fn((s, p) => t.query(s, p))),
      close: () => lite.close(),
    };
  }
  for (const stmt of SCHEMA.split(';')) if (stmt.trim()) await impl.query(stmt);
}

export const q = async (s, p) => (await impl.query(s, p)).rows;
export const one = async (s, p) => (await impl.query(s, p)).rows[0];
export const tx = (fn) => impl.tx(async (run) => fn(async (s, p) => (await run(s, p)).rows));
export const close = () => impl.close();

const SCHEMA = `
CREATE TABLE IF NOT EXISTS colleges(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, city TEXT, tagline TEXT,
  active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS exams(
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, sections JSONB NOT NULL,
  negative REAL NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE, mobile TEXT UNIQUE,
  pass TEXT NOT NULL, dob DATE, class_level TEXT, exam_id INT REFERENCES exams(id) ON DELETE SET NULL, district TEXT,
  college_id INT REFERENCES colleges(id) ON DELETE SET NULL,
  consent TEXT NOT NULL DEFAULT 'ok', parent_name TEXT, parent_mobile TEXT, consent_token TEXT UNIQUE, consent_at TIMESTAMPTZ,
  share_college BOOLEAN NOT NULL DEFAULT false, share_at TIMESTAMPTZ, lead_status TEXT NOT NULL DEFAULT 'new', lead_note TEXT,
  totp_secret TEXT, totp_on BOOLEAN NOT NULL DEFAULT false, totp_last BIGINT NOT NULL DEFAULT 0,
  must_change BOOLEAN NOT NULL DEFAULT false, active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_login TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ua TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS images(id SERIAL PRIMARY KEY, mime TEXT NOT NULL, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS questions(
  id SERIAL PRIMARY KEY, subject TEXT NOT NULL, class_level INT, chapter TEXT, difficulty TEXT NOT NULL DEFAULT 'medium',
  body TEXT NOT NULL, options JSONB NOT NULL, answer INT, explanation TEXT, image_id INT REFERENCES images(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft', source TEXT, fingerprint TEXT UNIQUE NOT NULL,
  created_by INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS questions_pick ON questions(status, subject, chapter);
CREATE TABLE IF NOT EXISTS papers(
  id SERIAL PRIMARY KEY, exam_id INT NOT NULL REFERENCES exams(id), title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'mock',
  sections JSONB NOT NULL, negative REAL NOT NULL DEFAULT 0, starts_at TIMESTAMPTZ, ends_at TIMESTAMPTZ,
  max_attempts INT NOT NULL DEFAULT 1, solutions TEXT NOT NULL DEFAULT 'instant', status TEXT NOT NULL DEFAULT 'draft',
  college_id INT REFERENCES colleges(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS paper_questions(
  paper_id INT NOT NULL REFERENCES papers(id) ON DELETE CASCADE, question_id INT NOT NULL REFERENCES questions(id),
  section INT NOT NULL, pos INT NOT NULL, marks REAL NOT NULL, PRIMARY KEY(paper_id, question_id));
CREATE INDEX IF NOT EXISTS pq_question ON paper_questions(question_id);
CREATE TABLE IF NOT EXISTS attempts(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, paper_id INT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  number INT NOT NULL, roll TEXT NOT NULL, seat TEXT NOT NULL, layout JSONB NOT NULL, answers JSONB NOT NULL DEFAULT '{}',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(), section INT NOT NULL DEFAULT 0, section_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ, auto BOOLEAN NOT NULL DEFAULT false, score REAL, max REAL, correct INT, wrong INT, skipped INT,
  report JSONB, exits INT NOT NULL DEFAULT 0, UNIQUE(user_id, paper_id, number));
CREATE INDEX IF NOT EXISTS attempts_paper ON attempts(paper_id, number, score);
CREATE TABLE IF NOT EXISTS events(
  id SERIAL PRIMARY KEY, attempt_id INT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE, kind TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS cap_options(
  id SERIAL PRIMARY KEY, college TEXT NOT NULL, branch TEXT NOT NULL, city TEXT, category TEXT NOT NULL, cutoff REAL NOT NULL,
  year INT, sample BOOLEAN NOT NULL DEFAULT false, UNIQUE(college, branch, category));
CREATE TABLE IF NOT EXISTS enquiries(
  id SERIAL PRIMARY KEY, college TEXT NOT NULL, person TEXT NOT NULL, contact TEXT NOT NULL, message TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS audit(
  id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE SET NULL, action TEXT NOT NULL, detail TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_ok BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE colleges ADD COLUMN IF NOT EXISTS pass_until DATE;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'State CET';
ALTER TABLE exams ADD COLUMN IF NOT EXISTS based_on TEXT;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS qtype TEXT NOT NULL DEFAULT 'single';
ALTER TABLE questions ADD COLUMN IF NOT EXISTS key JSONB;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS topic TEXT;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS year INT;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS exam_id INT REFERENCES exams(id) ON DELETE SET NULL;
ALTER TABLE papers ADD COLUMN IF NOT EXISTS random BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE papers ADD COLUMN IF NOT EXISTS access TEXT NOT NULL DEFAULT 'free';
ALTER TABLE papers ADD COLUMN IF NOT EXISTS declared_at TIMESTAMPTZ;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS speed REAL;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS cur INT;
UPDATE attempts a SET speed=(SELECT avg((r->>'t')::numeric) FROM jsonb_array_elements(a.report->'rows') r WHERE r->>'a' IS NOT NULL AND (r->>'t')::numeric>0) WHERE speed IS NULL AND submitted_at IS NOT NULL AND report IS NOT NULL;
CREATE TABLE IF NOT EXISTS track(
  attempt_id INT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE, ms INT NOT NULL, q INT NOT NULL, k TEXT NOT NULL, v JSONB, PRIMARY KEY(attempt_id, ms, q, k));
CREATE INDEX IF NOT EXISTS users_dob ON users(dob) WHERE role='student';
ALTER TABLE colleges ADD COLUMN IF NOT EXISTS seats INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS seat BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS enrolled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS agreed_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS stream TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS nopass BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google_sub) WHERE google_sub IS NOT NULL;
UPDATE users SET agreed_at=created_at WHERE agreed_at IS NULL AND role='student' AND NOT enrolled;
ALTER TABLE papers ADD COLUMN IF NOT EXISTS calc BOOLEAN NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS signups(email TEXT PRIMARY KEY, hash TEXT NOT NULL, tries INT NOT NULL DEFAULT 0, sent_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL);
ALTER TABLE signups ADD COLUMN IF NOT EXISTS shown BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS google_logins(id TEXT PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE CASCADE, verifier TEXT NOT NULL, nonce TEXT NOT NULL, sub TEXT, email TEXT, name TEXT, expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS passes(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, plan TEXT NOT NULL,
  exam_id INT REFERENCES exams(id) ON DELETE CASCADE, amount REAL NOT NULL DEFAULT 0, ref TEXT, status TEXT NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS passes_ref ON passes(ref) WHERE ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS passes_user ON passes(user_id, status);
CREATE TABLE IF NOT EXISTS notices(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, link TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), read_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS notices_user ON notices(user_id, id);
CREATE TABLE IF NOT EXISTS codes(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, purpose TEXT NOT NULL, hash TEXT NOT NULL,
  tries INT NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL, PRIMARY KEY(user_id, purpose))
`;
