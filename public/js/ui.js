import katex from '/vendor/katex/katex.mjs';
import { icon } from './icons.js';
export { icon };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const root = $('#app');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Safe text with $formula$ parts drawn as maths. */
export const rich = (s) => String(s ?? '').split(/(\$[^$\n]+\$)/).map((p) => (/^\$[^$]+\$$/.test(p) ? katex.renderToString(p.slice(1, -1), { throwOnError: false, strict: false, maxExpand: 200, trust: false }) : esc(p))).join('');
export const state = { user: null, exams: [], subjects: [], contact: null };
export class ApiError extends Error { constructor(m, status, data) { super(m); this.status = status; this.data = data; } }
export async function api(url, { method = 'GET', body, file, ...rest } = {}) {
  let r; const headers = { 'X-Purvank': '1' }; let payload;
  if (file) payload = file; else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  try { r = await fetch(`/api${url}`, { method, headers, body: payload, ...rest }); } catch { throw new ApiError('No connection. Check your internet and try again.', 0); }
  const v = r.headers.get('X-Version'); if (v) { state.version ??= v; if (v !== state.version && !state.stale) { state.stale = true; dispatchEvent(new Event('update')); } }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && state.user) { state.user = null; if (!document.body.classList.contains('exam') && url !== '/logout') { go('/login'); toast('You were signed out. Please sign in again.'); } }
    throw new ApiError(d.error || 'Something went wrong. Please try again.', r.status, d);
  }
  return d;
}
export const post = (u, body = {}) => api(u, { method: 'POST', body });
let tt; export function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 4500); }
export const go = (p, replace) => { history[replace ? 'replaceState' : 'pushState']({}, '', p); dispatchEvent(new Event('route')); };
/** Connects a form: collects values, blocks double submits and shows errors in its .err line. */
export function onForm(sel, fn, r = root) {
  const f = $(sel, r); if (!f) return; f.noValidate = false;
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const b = e.submitter || $('[type=submit]', f); const er = $('.err', f); if (er) er.textContent = '';
    const v = Object.fromEntries(new FormData(f)); $$('input[type=checkbox][name]', f).forEach((c) => { v[c.name] = c.checked; });
    if (b) b.disabled = true;
    try { await fn(v, f, b); } catch (x) { if (er) { er.textContent = x.message; er.scrollIntoView({ block: 'nearest' }); } else toast(x.message); if (!(x instanceof ApiError)) console.error(x); } finally { if (b) b.disabled = false; }
  });
}
/** Click handling by data attribute: click(area, {name: (value, button) => …}) */
export function click(r, map) {
  r.addEventListener('click', async (e) => {
    for (const k of Object.keys(map)) { const b = e.target.closest(`[data-${k}]`); if (b && r.contains(b)) { e.preventDefault(); if (b.disabled) return; b.disabled = true; try { await map[k](b.getAttribute(`data-${k}`), b); } catch (x) { toast(x.message); if (!(x instanceof ApiError)) console.error(x); } finally { b.disabled = false; } return; } }
  });
}
export const dt = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
export const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const local = (d) => { if (!d) return ''; const x = new Date(d); return new Date(x - x.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
export const iso = (v) => (v ? new Date(v).toISOString() : null);
export const n1 = (x) => (Math.round(x * 10) / 10).toString();
export const plural = (n, w, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;
export const options = (list, sel, first) => (first ? `<option value="">${esc(first)}</option>` : '') + list.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
export const ask = (m) => window.confirm(m);
export const CONF = { sure: 'Sure', unsure: 'Not sure', guess: 'Guess' };

export const strip = (t) => (t ? `<span class="strip" role="img" aria-label="${[...t].filter((x) => x === 'r').length} right of ${t.length}">${[...t].map((x) => `<i class="${x}"></i>`).join('')}</span>` : '');
export const LEGEND = '<div class="legend"><span><i class="r"></i>Right</span><span><i class="w"></i>Wrong</span><span><i></i>Seen, left blank</span><span><i class="t"></i>Never reached</span></div>';
export const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
export const minus = (neg) => (neg ? `Wrong answer: −${n1(neg * 100)}% of its marks` : 'No negative marking');
/** The correct answer in words, for any question type. */
export const keyText = (q) => (q.type === 'numeric' || q.qtype === 'numeric' ? (q.key ? `${q.key.v}${q.key.tol ? ` (± ${q.key.tol})` : ''}` : '') : q.key ? q.key.map((k) => 'ABCD'[k]).join(' and ') : 'ABCD'[q.answer] || '');
export const isKey = (q, k) => (Array.isArray(q.key) ? q.key.includes(k) : q.answer === k);
/** Signed-in frame. nav: [[href, label, icon, badge]], tabs: the phone's bottom bar. */
export function frame(title, nav, tabs, html) {
  document.title = `${title} · Purvank`; const p = location.pathname.replace(/^\/admin\/(exams\/\d+\/results|report\/\d+)$/, '/admin/results').replace(/^\/report\/\d+$/, '/results').replace(/^\/ticket\/\d+$/, '/tests'); const on = (h) => (['/home', '/admin', '/college'].includes(h) ? p === h : p === h || p.startsWith(`${h}/`)); const cur = (h) => (on(h) ? ' aria-current="page"' : '');
  const bell = state.user.role === 'student' ? `<a href="/notices" aria-label="Notifications${state.unread ? `, ${state.unread} new` : ''}">${icon('bell', 22)}${state.unread ? '<span class="dot"></span>' : ''}</a>` : '';
  root.innerHTML = `<div class="shell${tabs ? ' has-tabs' : ''}"><div class="bar-top"><a href="/" style="padding:0"><img src="/brand/logo-white.svg" alt="Purvank home"></a><div class="r">${bell}<button data-menu aria-label="Menu">${icon('menu', 22)}</button></div></div>
    <nav class="side" aria-label="Main"><a href="/" style="padding:0;background:none"><img src="/brand/logo-white.svg" alt="Purvank home"></a>${nav.map((n) => (n ? `<a href="${n[0]}"${cur(n[0])}>${icon(n[2])}${n[1]}${n[3] ? `<span class="dot">${n[3]}</span>` : ''}</a>` : '<hr>')).join('')}<span class="gap"></span><button data-update>${icon('refresh')}Check for updates</button><button data-logout>${icon('out')}Sign out</button></nav>
    <main>${html}</main>${tabs ? `<nav class="tabs" aria-label="Quick links">${tabs.map(([h, t, i]) => `<a href="${h}"${cur(h)}>${icon(i, 22)}${t}</a>`).join('')}<button data-menu>${icon('more', 22)}More</button></nav>` : ''}</div>`;
}
