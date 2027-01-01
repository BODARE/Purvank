// The exam screen. Answers are saved as they are given; without internet they wait on this device and are sent when it returns.
import { $, $$, api, esc, go, post, rich, root, toast, CONF } from './ui.js';
import { closeCalc, openCalc } from './calc.js';

let stop = () => {};
export function leaveExam() { stop(); closeCalc(); stop = () => {}; document.body.classList.remove('exam'); }

export async function examPage(id) {
  leaveExam();
  const key = `pv-exam-${id}`; let d, i = 0, dirty = {}, log = [], t0 = 0, saving = false, offline = false, alive = true, moving = false, saveTimer, tickAt = Date.now(), lastLog = 0, retryAt = 0;
  const store = { get: () => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }, set: () => { try { localStorage.setItem(key, JSON.stringify({ s: d.section, items: dirty, log })); } catch { /* storage full or blocked */ } }, clear: () => { try { localStorage.removeItem(key); } catch { /* ignore */ } } };
  const left = () => Math.max(0, d.left - (performance.now() - t0) / 1000);
  const elapsed = () => d.elapsedBase + d.sections[d.section].minutes * 60 - left();
  const item = (q) => ({ a: q.a, c: q.c, t: Math.round(q.t), v: q.v, m: q.m, f: q.f });
  /** Notes a step (opened, answered, cleared, marked) with its time since the exam began. */
  const step = (q, k, v) => { if (d.steps && log.length < 500) log.push([Math.round(d.since + (d.sections[d.section].minutes * 60 - left()) * 1000), q.id, k, ...(v === undefined ? [] : [v])]); };
  const touch = (q, wait = 700) => { dirty[q.id] = item(q); store.set(); clearTimeout(saveTimer); saveTimer = setTimeout(save, wait); };

  async function save() {
    if (saving || !alive || !Object.keys(dirty).length) return !Object.keys(dirty).length;
    saving = true; const sent = dirty; dirty = {}; const steps = log; log = []; let ok = false;
    try {
      const r = await api(`/attempts/${id}/answers`, { method: 'PUT', body: { items: sent, now: d.questions[i].id, log: steps } }); offline = false; ok = true;
      if (!alive) return true;
      if (r.submitted) return finishUp(); if (r.section !== d.section) { await load(); return true; }
      if (Object.keys(dirty).length) store.set(); else store.clear(); if (Math.abs(r.left - left()) > 2) { d.left = r.left; t0 = performance.now(); } // small rounding differences must not move the clock back
    } catch (e) {
      dirty = { ...sent, ...dirty }; log = [...steps, ...log]; store.set();
      if (e.status === 401) { alive = false; veil('You signed in on another device', 'This exam can be open on one device only. Your saved answers are safe. Sign in here to continue.', 'Sign in', () => { leaveExam(); go(`/login?next=/exam/${id}`); }); return false; }
      if (e.status && e.status !== 429 && e.status < 500) toast(e.message); offline = true;
    } finally { saving = false; status(); }
    return ok;
  }
  const status = () => { const s = $('#sync'); if (s) s.textContent = offline ? 'No internet. Answers are kept on this device.' : ''; };
  function finishUp() { store.clear(); leaveExam(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); go(`/report/${id}`, true); return true; }

  async function load(finish) {
    const r = finish === undefined ? await api(`/attempts/${id}`) : await post(`/attempts/${id}/finish`, { section: finish });
    if (r.submitted) { finishUp(); return; }
    d = r; t0 = performance.now(); i = 0; const kept = store.get();
    log = kept?.s === d.section && Array.isArray(kept.log) ? kept.log : [];
    if (kept?.s === d.section) for (const q of d.questions) if (kept.items[q.id]) { Object.assign(q, kept.items[q.id]); dirty[q.id] = item(q); }
    d.questions[0].v = true; step(d.questions[0], 'o'); frame(); draw(); touch(d.questions[0], 0);
  }

  function veil(h, p, b, fn) { $('.veil')?.remove(); const v = document.createElement('div'); v.className = 'veil'; v.setAttribute('role', 'alertdialog'); v.innerHTML = `<div><h2>${esc(h)}</h2><p>${esc(p)}</p><button class="btn main">${esc(b)}</button></div>`; $('button', v).onclick = () => { v.remove(); fn(); }; root.append(v); $('button', v).focus(); }
  const canFull = () => document.documentElement.requestFullscreen && document.fullscreenEnabled;
  const full = () => canFull() && document.documentElement.requestFullscreen().catch(() => {});

  const has = (q) => q.a !== null && q.a !== '' && !(Array.isArray(q.a) && !q.a.length);
  function frame() {
    const mark = `<svg xmlns="http://www.w3.org/2000/svg" width="270" height="160"><text x="10" y="115" transform="rotate(-24 100 80)" font-family="sans-serif" font-size="17">${esc(d.name)} ${esc(d.roll)}</text></svg>`; const subs = [...new Set(d.questions.map((q) => q.subject))];
    root.innerHTML = `<div class="xtop"><b>${esc(d.title)}</b><span class="small">Roll ${esc(d.roll)}</span><span class="small" id="sync" role="status"></span>${d.calc ? '<button class="btn sm xcalc" id="calc">Calculator</button>' : ''}<span class="tl small">Time left</span><span class="clock" id="clock" role="timer" aria-label="Time left"></span></div>
      <div class="xmain"><section class="xq">${subs.length > 1 ? `<div class="xsub" id="subs">${subs.map((x) => `<button data-sub="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}<div class="wm"></div><div class="in" id="q"></div></section>
      <aside class="xside" id="side"><button class="btn sm palbtn" data-close style="margin-bottom:16px">Back to question</button>
      ${d.sections.length > 1 ? `<p class="small"><b>Section ${d.section + 1} of ${d.sections.length}: ${esc(d.sections[d.section].name)}</b><br>You cannot return to a finished section.</p>` : ''}
      <div class="board" id="board" aria-label="Time board"></div><div id="ghost"></div><div class="key" id="key"></div><div id="pal"></div><button class="btn ink wide" id="finish">Preview and ${d.section < d.sections.length - 1 ? 'finish section' : 'submit'}</button></aside></div>
      <div class="xbar"><button class="btn" id="prev">Previous</button><button class="btn rev" id="mark">Review</button><button class="btn" id="clear">Clear</button><button class="btn palbtn" id="pals">All</button><span class="sp"></span><button class="btn main next" id="next">Next</button></div>`;
    $('.wm').style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(mark)}")`;
    $('#prev').onclick = () => jump(i - 1); $('#next').onclick = () => { save(); if (i < d.questions.length - 1) jump(i + 1); else preview(); }; if ($('#calc')) $('#calc').onclick = () => openCalc(root);
    $('#mark').onclick = () => { const q = d.questions[i]; q.m = !q.m; step(q, q.m ? 'm' : 'u'); touch(q); draw(); };
    $('#clear').onclick = () => { const q = d.questions[i]; if (has(q)) step(q, 'x'); q.a = null; q.c = null; touch(q); draw(); };
    $('#pals').onclick = () => $('#side').classList.add('open'); $('[data-close]').onclick = () => $('#side').classList.remove('open');
    if ($('#subs')) $('#subs').onclick = (e) => { const b = e.target.closest('[data-sub]'); if (b) jump(d.questions.findIndex((q) => q.subject === b.dataset.sub)); };
    $('#pal').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) { $('#side').classList.remove('open'); jump(+b.dataset.i); } };
    $('#finish').onclick = preview;
  }
  /** The last look before submitting: what is answered, what is left, and a way back to any question. */
  function preview() {
    $('#side').classList.remove('open'); closeCalc(); $('.preview')?.remove(); const last = d.section === d.sections.length - 1; const done = d.questions.filter(has).length; const blank = d.questions.length - done; const marked = d.questions.filter((q) => q.m).length;
    const v = document.createElement('div'); v.className = 'preview'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Preview before you submit');
    v.innerHTML = `<div><h2 tabindex="-1" style="outline:0">Preview${last ? '' : `: ${esc(d.sections[d.section].name)}`}</h2><div class="facts"><div><b>${done}</b>answered</div><div><b>${blank}</b>not answered</div><div><b>${marked}</b>for review</div></div><p class="small muted">Tap a number to go back to that question.</p><div class="pv">${$('#pal').innerHTML}</div><p>${blank ? `<b>${blank} question${blank > 1 ? 's are' : ' is'} not answered.</b> ` : ''}${last ? 'After you submit, you cannot come back.' : 'You cannot return to this section after you finish it.'}</p><div class="row"><button class="btn" data-back>Back to questions</button><button class="btn main" data-send>${last ? 'Submit exam' : 'Finish section'}</button></div></div>`;
    v.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) { v.remove(); jump(+b.dataset.i); } else if (e.target.closest('[data-back]')) { v.remove(); $('#qh').focus({ preventScroll: true }); } else if (e.target.closest('[data-send]')) { e.target.closest('[data-send]').disabled = true; finish().finally(() => { const x = $('[data-send]', v); if (x) x.disabled = false; }); } };
    v.onkeydown = (e) => { if (e.key === 'Escape') v.remove(); }; root.append(v); $('h2', v).focus({ preventScroll: true });
  }
  function board() {
    const b = $('#board'); if (!b) return; const s = left(); const total = d.sections[d.section].minutes * 60; const rest = d.questions.filter((q) => !has(q)).length; const f = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
    b.innerHTML = `<div><b>${f(s)}</b>left</div><div><b>${f(total - s)}</b>used</div><div><b>${rest ? `${Math.floor(s / rest)} s` : 'Done'}</b>${rest ? 'for each question left' : 'all answered'}</div><div class="bar"><i style="width:${100 * (total - s) / total}%"></i></div>`;
  }
  async function finish() {
    if (moving) return; moving = true; $('#finish').disabled = true;
    for (let k = 0; k < 40 && saving; k++) await new Promise((r) => setTimeout(r, 100));
    const s = d.section; count(); dirty[d.questions[i].id] = item(d.questions[i]); store.set();
    try { const ok = await save(); if (!alive) return; if (!ok && offline) throw new Error('No internet. Your answers are safe here. Keep this page open and we will send them when you are back online.'); if (s === d.section) { dirty = {}; store.clear(); await load(s); } } catch (e) { retryAt = Date.now() + 5000; toast(e.message); } finally { moving = false; const b = $('#finish'); if (b) b.disabled = false; }
  }
  function jump(n) { if (n < 0 || n >= d.questions.length) return; count(); dirty[d.questions[i].id] = item(d.questions[i]); i = n; const q = d.questions[i]; q.v = true; step(q, 'o'); touch(q, 2500); draw(); $('.xq').scrollIntoView({ block: 'start' }); $('#qh').focus({ preventScroll: true }); }
  function count() { const now = Date.now(); const s = Math.min(5, (now - tickAt) / 1000); tickAt = now; if (d) d.questions[i].t += s; }
  function draw() {
    const q = d.questions[i]; const many = q.type === 'multiple';
    const answer = q.type === 'numeric' ? `<label for="nv">Your answer<span class="hint">Type a number. Use a minus sign or a decimal point if you need one.</span></label><input id="nv" inputmode="decimal" autocomplete="off" maxlength="16" style="max-width:240px;font-size:1.3rem" value="${esc(q.a ?? '')}">`
      : `<div role="${many ? 'group' : 'radiogroup'}" aria-labelledby="qh">${q.options.map((o, k) => `<label class="opt"><input type="${many ? 'checkbox' : 'radio'}" name="o" value="${k}"${(many ? (q.a || []).includes(k) : q.a === k) ? ' checked' : ''}><b>${'ABCD'[k]}</b><span>${rich(o)}</span></label>`).join('')}</div>`;
    $('#q').innerHTML = `<div class="row between" style="margin-bottom:14px"><h2 id="qh" tabindex="-1" style="outline:0;margin:0">Question ${i + 1} <span class="muted small">of ${d.questions.length}</span></h2><span class="row small" style="gap:8px"><span class="tag ok">+${q.marks}</span>${d.negative ? `<span class="tag bad">−${Math.round(q.marks * d.negative * 100) / 100}</span>` : ''}${many ? '<span class="tag blue">One or more correct</span>' : q.type === 'numeric' ? '<span class="tag blue">Number answer</span>' : ''}</span></div>
      <div class="qbody pre">${rich(q.body)}</div>${q.image ? `<img class="qimg" src="/api/images/${q.image}" alt="Figure for question ${i + 1}">` : ''}${answer}
      <div style="margin-top:22px${has(q) ? '' : ';visibility:hidden'}" id="conf"><p class="label">How sure are you?</p><div class="seg" role="radiogroup" aria-label="How sure are you?">${Object.entries(CONF).map(([k, v]) => `<label><input type="radio" name="c" value="${k}"${q.c === k ? ' checked' : ''}>${v}</label>`).join('')}</div><p class="small muted" style="margin-top:8px">This does not change your marks. Your report uses it to show where you were guessing.</p></div>`;
    const answered = () => { if (has(q)) q.f ??= Math.round(elapsed()); $('#conf').style.visibility = has(q) ? 'visible' : 'hidden'; touch(q); palette(); };
    $$('[name=o]').forEach((x) => { x.onchange = () => { q.a = many ? $$('[name=o]:checked').map((y) => +y.value) : +x.value; if (many && !q.a.length) q.a = null; step(q, has(q) ? 'a' : 'x', q.a ?? undefined); answered(); }; });
    if ($('#nv')) $('#nv').oninput = (e) => { const v = e.target.value.replace(/[^0-9.\-]/g, '').replace(/(?!^)-/g, ''); if (v !== e.target.value) e.target.value = v; q.a = v === '' ? null : v; answered(); };
    if ($('#nv')) $('#nv').onchange = () => { step(q, has(q) ? 'a' : 'x', q.a ?? undefined); touch(q); };
    $$('[name=c]').forEach((x) => { x.onchange = () => { q.c = x.value; touch(q); }; });
    $('#prev').disabled = i === 0; $('#next').textContent = i === d.questions.length - 1 ? `Preview and ${d.section < d.sections.length - 1 ? 'finish' : 'submit'}` : 'Next'; $('#mark').textContent = q.m ? 'Marked' : 'Review'; $('#mark').classList.toggle('on', q.m); $('#mark').setAttribute('aria-pressed', q.m); $$('[data-sub]').forEach((b) => (b.dataset.sub === q.subject ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'))); palette();
  }
  function palette() {
    let last = ''; let h = ''; const n = { d: 0, s: 0, m: 0, v: 0 };
    d.questions.forEach((q, k) => { const done = has(q); if (q.m) n.m++; else if (done) n.d++; else if (q.v) n.s++; else n.v++; if (q.subject !== last) { h += `${last ? '</div>' : ''}<p class="label small">${esc(q.subject)}</p><div class="pal">`; last = q.subject; } h += `<button data-i="${k}" class="${q.m ? 'mark ' : ''}${done ? 'done' : q.v && !q.m ? 'seen' : ''}"${k === i ? ' aria-current="true"' : ''} aria-label="Question ${k + 1}, ${done ? 'answered' : q.v ? 'not answered' : 'not visited'}${q.m ? ', marked for review' : ''}">${k + 1}</button>`; });
    $('#pal').innerHTML = `${h}</div>`; $('#key').innerHTML = `<span><i class="d">${n.d}</i>Answered</span><span><i class="s">${n.s}</i>Not answered</span><span><i class="m">${n.m}</i>For review</span><span><i>${n.v}</i>Not visited</span>`;
  }
  function ghost() {
    if (!d.ghost) return; const now = elapsed(); const g = d.ghost.filter((s) => s <= now).length; const me = d.answeredBefore + d.questions.filter(has).length;
    const h = `<div class="note small"><b>You: ${me} answered. Last time: ${g}.</b><br>${me > g ? 'You are ahead of your last attempt.' : me < g ? 'Your last attempt was quicker here.' : 'Level with your last attempt.'}</div>`; if ($('#ghost').innerHTML !== h) $('#ghost').innerHTML = h;
  }
  const clock = setInterval(() => {
    if (!d || !alive) return; count(); const s = left(); const c = $('#clock'); if (!c) return;
    c.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`; c.classList.toggle('low', s < 300);
    ghost(); board();
    if (s <= 0 && !moving && Date.now() > retryAt) finish();
  }, 500);
  const beat = setInterval(() => { if (d && alive) touch(d.questions[i], 0); }, 15000);

  const report = (kind) => { if (!alive || !d || Date.now() - lastLog < 1500) return; lastLog = Date.now(); post(`/attempts/${id}/event`, { kind }).catch(() => {}); };
  const L = [
    [document, 'visibilitychange', () => { if (document.hidden) report('left_tab'); else if (alive && d) veil('You left the exam screen', 'This was recorded. The clock kept running. Stay on this page until you submit.', 'Continue exam', full); }],
    [document, 'fullscreenchange', () => { if (!document.fullscreenElement && alive && !document.hidden) { report('left_fullscreen'); veil('Return to full screen', 'The exam runs in full screen. Leaving it is recorded, and the clock keeps running.', 'Continue exam', full); } }],
    [document, 'copy', (e) => { e.preventDefault(); report('copy_blocked'); }], [document, 'contextmenu', (e) => e.preventDefault()],
    [window, 'online', () => save()], [window, 'beforeunload', (e) => { if (alive) { store.set(); e.preventDefault(); } }],
  ];
  L.forEach(([t, e, f]) => t.addEventListener(e, f));
  stop = () => { alive = false; clearInterval(clock); clearInterval(beat); clearTimeout(saveTimer); L.forEach(([t, e, f]) => t.removeEventListener(e, f)); };
  document.body.classList.add('exam'); root.innerHTML = '<p class="loading">Opening your paper…</p>';
  try { await load(); } catch (e) { leaveExam(); throw e; }
  if (alive && canFull() && !document.fullscreenElement) veil('Ready to continue?', 'The exam opens in full screen.', 'Open exam', full);
}
