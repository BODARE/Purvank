/** Works out a sum such as 2×(3+4)²÷√49. Throws when it cannot be read. */
export function compute(text) {
  const t = text.replace(/\s/g, '').match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[+\-−×÷()√²%π]/g) || []; if (t.join('') !== text.replace(/\s/g, '')) throw new Error('Cannot read this'); let i = 0;
  const atom = () => { const x = t[i++]; if (x === undefined) throw new Error('Incomplete'); if (x === '-' || x === '−') return -power(); if (x === '√') { const v = power(); if (v < 0) throw new Error('No real root'); return Math.sqrt(v); } if (x === 'π') return Math.PI; if (x === '(') { const v = sum(); if (t[i] === ')') i++; else if (i < t.length) throw new Error('Cannot read this'); return v; } const n = Number(x); if (!Number.isFinite(n)) throw new Error('Cannot read this'); return n; };
  const power = () => { let v = atom(); while (t[i] === '²' || t[i] === '%') v = t[i++] === '²' ? v * v : v / 100; return v; };
  const product = () => { let v = power(); for (;;) { const x = t[i]; if (x === '×') { i++; v *= power(); } else if (x === '÷') { i++; const d = power(); if (d === 0) throw new Error('Cannot divide by 0'); v /= d; } else if (x === '(' || x === '√' || x === 'π') v *= power(); else return v; } };
  const sum = () => { let v = product(); while (t[i] === '+' || t[i] === '-' || t[i] === '−') v = t[i++] === '+' ? v + product() : v - product(); return v; };
  const v = sum(); if (i < t.length || !Number.isFinite(v)) throw new Error('Cannot read this'); return Number(v.toPrecision(12));
}
