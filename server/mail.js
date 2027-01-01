// Email codes, sent through Brevo's web API (Render's free plan blocks ordinary mail ports). Off until BREVO_API_KEY and MAIL_FROM are set.
import crypto from 'node:crypto';
import { q, one } from './db.js';
import { Oops, bad } from './auth.js';

export const mailReady = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM) || !!process.env.MAIL_TEST;
export const outbox = []; // used by the tests only
const hash = (id, purpose, code) => crypto.createHash('sha256').update(`${id}:${purpose}:${code}`).digest('hex');

async function send(to, subject, text, explain) {
  if (process.env.MAIL_TEST) { outbox.push({ to, subject, text }); return; }
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000), body: JSON.stringify({ sender: { name: 'Purvank', email: process.env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text }) });
  if (!r.ok) { const why = (await r.text()).slice(0, 200); console.error('email failed:', r.status, why); if (explain) throw bad(r.status === 401 ? 'Brevo did not accept the key. Copy the API key again into BREVO_API_KEY. If it is right, turn off the IP address restriction in Brevo’s security settings.' : `Brevo refused the email: ${why}`); throw new Oops(502, 'The email could not be sent. Try again in a few minutes.'); }
}
export async function sendCode(user, purpose, email) {
  if (!mailReady()) throw bad('Email is not set up on this site yet.');
  const code = String(crypto.randomInt(1e6)).padStart(6, '0');
  await q(`INSERT INTO codes(user_id,purpose,hash,tries,expires_at) VALUES($1,$2,$3,0,now()+interval '15 minutes') ON CONFLICT(user_id,purpose) DO UPDATE SET hash=EXCLUDED.hash,tries=0,expires_at=EXCLUDED.expires_at`, [user.id, purpose, hash(user.id, purpose, code)]);
  await send(email, purpose === 'reset' ? 'Your Purvank password code' : 'Confirm your email for Purvank', `Your code is ${code}\n\nIt works for 15 minutes. ${purpose === 'reset' ? 'If you did not ask to reset your password, ignore this email. Your password has not changed.' : 'If you did not ask for this, ignore this email.'}\n\nPurvank`);
}
export async function useCode(userId, purpose, code) {
  const [c] = await q('UPDATE codes SET tries=tries+1 WHERE user_id=$1 AND purpose=$2 AND expires_at>now() AND tries<5 RETURNING hash', [userId, purpose]);
  if (!c || c.hash !== hash(userId, purpose, String(code || '').trim())) throw bad('That code is not right or has expired. Ask for a new one.');
  await q('DELETE FROM codes WHERE user_id=$1 AND purpose=$2', [userId, purpose]);
}
/** How the registration code reaches the student. auto: by email once email is set up, and on the screen until then. screen: always on the screen. off: no code. */
export const otpMode = async () => (await one(`SELECT value FROM settings WHERE key='otp'`))?.value || 'auto';
export const putOtpMode = (m) => q(`INSERT INTO settings(key,value) VALUES('otp',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(m)]);
export const otpWay = async () => { const m = await otpMode(); return m === 'off' ? 'off' : m === 'auto' && mailReady() ? 'email' : 'screen'; };
/** Makes the registration code. Emails it, or returns it to be shown on the screen. */
export async function sendSignup(email, way) {
  const show = way === 'screen'; const [x] = await q(`INSERT INTO signups(email,hash,expires_at) VALUES($1,'',now()) ON CONFLICT(email) DO UPDATE SET sent_at=now() WHERE $2 OR signups.shown OR signups.sent_at<now()-interval '45 seconds' RETURNING email`, [email, show]);
  if (!x) throw new Oops(429, 'A code was sent less than a minute ago. Check your inbox and spam, or wait a minute.');
  const code = String(crypto.randomInt(1e6)).padStart(6, '0'); await q(`DELETE FROM signups WHERE expires_at<now()-interval '1 day' AND email<>$1`, [email]);
  await q(`UPDATE signups SET hash=$2,tries=0,shown=$3,expires_at=now()+interval '15 minutes' WHERE email=$1`, [email, hash(email, 'signup', code), show]); if (show) return code;
  try { await send(email, 'Your Purvank registration code', `Your code is ${code}\n\nIt works for 15 minutes. If you did not register on Purvank, ignore this email.\n\nPurvank`); } catch (e) { await q('DELETE FROM signups WHERE email=$1', [email]); throw e; }
}
/** Checks the code. True only when it went by email, because a code shown on the screen proves nothing about the address. */
export async function useSignup(email, code) {
  const [c] = await q('UPDATE signups SET tries=tries+1 WHERE email=$1 AND expires_at>now() AND tries<5 RETURNING hash,shown', [email]);
  if (!c || c.hash !== hash(email, 'signup', String(code || '').trim())) throw bad('That code is not right or has expired. Ask for a new one.');
  return !c.shown;
}
/** Lets the admin see at once whether the mail service works, and if not, why. */
export async function sendTest(to) {
  if (!mailReady()) throw bad('Email is not connected yet. Add BREVO_API_KEY and MAIL_FROM in Render, then deploy.');
  await send(to, 'Purvank test email', 'Email works. Students will now get their registration code by email.\n\nPurvank', true);
}
/** One inbox, one account: a+b@x.com is a@x.com, and Gmail also ignores dots. */
export const inbox = (email) => { const [name, host] = String(email).toLowerCase().split('@'); const g = /^(gmail|googlemail)\.com$/.test(host); const n = name.split('+')[0]; return `${g ? n.replaceAll('.', '') : n}@${g ? 'gmail.com' : host}`; };
const INBOX = `(CASE WHEN split_part(email,'@',2) IN ('gmail.com','googlemail.com') THEN replace(split_part(split_part(email,'@',1),'+',1),'.','')||'@gmail.com' ELSE split_part(split_part(email,'@',1),'+',1)||'@'||split_part(email,'@',2) END)`;
export const emailTaken = async (email, id = 0, run = q) => (await run(`SELECT 1 FROM users WHERE email IS NOT NULL AND ${INBOX}=$1 AND id<>$2`, [inbox(email), id]))[0];
