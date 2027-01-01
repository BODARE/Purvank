// Sign in with Google (OpenID Connect, authorization code with PKCE). Off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
import crypto from 'node:crypto';
import { q, one } from './db.js';
import { token } from './auth.js';

const COOKIE = 'pv_google'; const MIN = 20;
export const googleReady = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const sha = (s) => crypto.createHash('sha256').update(s);
const back = (req) => `${req.protocol}://${req.get('host')}/api/google/callback`;

export async function begin(req, res) {
  const state = token(); const verifier = token(48); const nonce = token(16);
  await q('DELETE FROM google_logins WHERE expires_at<now()');
  await q(`INSERT INTO google_logins(id,user_id,verifier,nonce,expires_at) VALUES($1,$2,$3,$4,now()+interval '${MIN} minutes')`, [sha(state).digest('hex'), req.user?.role === 'student' ? req.user.id : null, verifier, nonce]);
  res.cookie(COOKIE, state, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: MIN * 60e3, path: '/' });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: back(req), response_type: 'code', scope: 'openid email profile', state, nonce, code_challenge: sha(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account' })}`);
}
/** Checks Google's answer and returns { id, user_id, sub, email, name }, or null when anything does not match. */
export async function finish(req) {
  const state = String(req.query.state || ''); if (!state || state !== req.cookies[COOKIE] || !req.query.code) return null;
  const id = sha(state).digest('hex'); const [x] = await q('SELECT * FROM google_logins WHERE id=$1 AND expires_at>now() AND sub IS NULL', [id]); if (!x) return null;
  const r = await fetch(process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(10000), body: new URLSearchParams({ code: String(req.query.code), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: back(req), grant_type: 'authorization_code', code_verifier: x.verifier }) });
  if (!r.ok) { console.error('google sign-in:', r.status, (await r.text()).slice(0, 200)); return null; }
  // The ID token comes straight from Google over TLS, so its claims are checked here and its signature need not be.
  const c = JSON.parse(Buffer.from((await r.json()).id_token.split('.')[1], 'base64url').toString());
  if (c.aud !== process.env.GOOGLE_CLIENT_ID || !['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) || c.exp * 1000 < Date.now() || c.nonce !== x.nonce || c.email_verified !== true || !c.sub) return null;
  return { id, user_id: x.user_id, sub: String(c.sub), email: String(c.email).toLowerCase(), name: String(c.name || '').slice(0, 100) };
}
/** Keeps the checked Google account while a new student fills in the rest of the form. */
export const hold = (g) => q('UPDATE google_logins SET sub=$2,email=$3,name=$4 WHERE id=$1', [g.id, g.sub, g.email, g.name]);
export const pending = async (req) => { const s = req.cookies?.[COOKIE]; return typeof s === 'string' ? one('SELECT id,sub,email,name FROM google_logins WHERE id=$1 AND sub IS NOT NULL AND expires_at>now()', [sha(s).digest('hex')]) : null; };
export const clear = async (res, id) => { if (id) await q('DELETE FROM google_logins WHERE id=$1', [id]); res.clearCookie(COOKIE, { path: '/' }); };
