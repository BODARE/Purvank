// Email codes, sent through Brevo's web API (Render's free plan blocks ordinary mail ports). Off until BREVO_API_KEY and MAIL_FROM are set.
import crypto from 'node:crypto';
import { q, one } from './db.js';
import { Oops, bad } from './auth.js';

export const mailReady = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM) || !!process.env.MAIL_TEST;
export const outbox = []; // used by the tests only
const hash = (id, purpose, code) => crypto.createHash('sha256').update(`${id}:${purpose}:${code}`).digest('hex');

async function send(to, subject, text) {
  if (process.env.MAIL_TEST) { outbox.push({ to, subject, text }); return; }
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000), body: JSON.stringify({ sender: { name: 'Purvank', email: process.env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text }) });
  if (!r.ok) { console.error('email failed:', r.status, (await r.text()).slice(0, 200)); throw new Oops(502, 'The email could not be sent. Try again in a few minutes.'); }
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
export const emailTaken = (email, id) => one('SELECT 1 FROM users WHERE email=$1 AND id<>$2', [email, id]);
