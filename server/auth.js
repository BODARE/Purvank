import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { q, one } from './db.js';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'pv_session';
const HOURS = { student: 24 * 14, college: 24 * 3, teacher: 12, admin: 12 };

export class Oops extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
export const bad = (m, extra) => new Oops(400, m, extra);

export async function hashPassword(p) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('base64')}.${(await scrypt(p, salt, 64)).toString('base64')}`;
}
export async function checkPassword(p, stored) {
  const [salt, key] = stored.split('.').map((x) => Buffer.from(x, 'base64'));
  return crypto.timingSafeEqual(key, await scrypt(p, salt, 64));
}
const DUMMY = await hashPassword('timing-equaliser');
export const burnTime = (p) => checkPassword(p, DUMMY);
export const token = (n = 32) => crypto.randomBytes(n).toString('base64url');
export const tempPassword = () => Array.from({ length: 10 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[crypto.randomInt(31)]).join('');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function startSession(req, res, user) {
  // One active device: signing in anywhere ends the student's other sessions.
  if (user.role === 'student') await q('DELETE FROM sessions WHERE user_id=$1', [user.id]);
  await q('DELETE FROM sessions WHERE expires_at < now()');
  const t = token(); const ms = HOURS[user.role] * 3600e3;
  await q('INSERT INTO sessions(id,user_id,ua,expires_at) VALUES($1,$2,$3,$4)', [sha(t), user.id, String(req.headers['user-agent'] || '').slice(0, 200), new Date(Date.now() + ms)]);
  await q('UPDATE users SET last_login=now() WHERE id=$1', [user.id]);
  res.cookie(COOKIE, t, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: ms, path: '/' });
}
export async function endSession(req, res) {
  if (req.cookies[COOKIE]) await q('DELETE FROM sessions WHERE id=$1', [sha(req.cookies[COOKIE])]);
  res.clearCookie(COOKIE, { path: '/' });
}
export async function loadUser(req, _res, next) {
  const t = req.cookies?.[COOKIE];
  if (typeof t === 'string') {
    req.sid = sha(t);
    req.user = await one(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND s.expires_at>now() AND u.active`, [req.sid]);
  }
  next();
}
export const need = (...roles) => (req, _res, next) => {
  if (!req.user) throw new Oops(401, 'Please sign in again.');
  if (!roles.includes(req.user.role)) throw new Oops(403, 'Your account cannot open this.');
  if (req.user.must_change) throw new Oops(403, 'Set your own password first.', { must_change: true });
  next();
};
export const needConsent = (req, _res, next) => {
  if (req.user.consent !== 'ok') throw new Oops(403, 'Waiting for parent consent.', { consent: req.user.consent });
  next();
};
export const audit = (user, action, detail = '') => q('INSERT INTO audit(user_id,action,detail) VALUES($1,$2,$3)', [user?.id ?? null, action, String(detail).slice(0, 500)]);

// Two-step login (TOTP, RFC 6238), works with any authenticator app.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newSecret = () => Array.from(crypto.randomBytes(32), (b) => B32[b % 32]).join('');
function hotp(secret, step) {
  let bits = ''; for (const c of secret) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', key).update(msg).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export const totpNow = (secret) => hotp(secret, Math.floor(Date.now() / 30000));
/** Returns the matching time step, or 0. A step can be used once only. */
export function checkTotp(secret, code, last = 0) {
  const now = Math.floor(Date.now() / 30000);
  for (const s of [now, now - 1, now + 1]) if (s > Number(last) && hotp(secret, s) === String(code || '').replace(/\s/g, '')) return s;
  return 0;
}
