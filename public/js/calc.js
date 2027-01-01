// A small on-screen calculator for the exam. It reads sums itself and never runs text as code.
import { $ } from './ui.js';
import { compute } from './sum.js';

const KEYS = ['C', '⌫', '(', ')', '√', '²', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', 'π', '0', '.', '='];
const SAY = { C: 'Clear', '⌫': 'Delete last', '√': 'Square root', '²': 'Square', '%': 'Percent', '÷': 'Divide', '×': 'Multiply', '−': 'Minus', '+': 'Plus', π: 'Pi', '=': 'Equals', '.': 'Point', '(': 'Open bracket', ')': 'Close bracket' };
export function openCalc(host) {
  if ($('.calc')) return closeCalc(); let s = '', done = false; const box = document.createElement('div'); box.className = 'calc'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Calculator'); box.tabIndex = -1;
  box.innerHTML = `<div class="row between"><b>Calculator</b><button class="btn plain sm" data-x>Close</button></div><output aria-live="polite">0</output><div class="ck">${KEYS.map((k) => `<button data-k="${k}"${SAY[k] ? ` aria-label="${SAY[k]}"` : ''} class="${'0123456789.'.includes(k) ? '' : k === '=' ? 'eq' : 'op'}">${k}</button>`).join('')}</div>`;
  const out = $('output', box); const press = (k) => {
    if (k === 'C') { s = ''; done = false; } else if (k === '⌫') { s = done ? '' : s.slice(0, -1); done = false; }
    else if (k === '=') { if (!s) return; try { s = String(compute(s)).replace('-', '−'); done = true; } catch (e) { out.textContent = e.message; done = true; s = ''; return; } }
    else if (s.length < 60) { if (done && /[\d.π√(]/.test(k)) s = ''; done = false; s += k; } out.textContent = s || '0';
  };
  box.onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); else if (e.target.closest('[data-x]')) closeCalc(); };
  box.onkeydown = (e) => { const k = { Enter: '=', Backspace: '⌫', Delete: 'C', '*': '×', '/': '÷', '-': '−' }[e.key] || e.key; if (e.key === 'Escape') return closeCalc(); if (e.key === 'Enter' && e.target.closest('[data-x]')) return; if (KEYS.includes(k)) { e.preventDefault(); press(k); } };
  host.append(box); box.focus({ preventScroll: true });
}
export const closeCalc = () => $('.calc')?.remove();
