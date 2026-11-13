// caMetrics.ts — метрики 1D КА (strict TS, без зависимостей)

import type { Rule } from './rule'
export type { Rule } from './rule'

export type StepFn = (rows: Uint8Array[]) => Uint8Array; // поле-история, свежая строка — последняя

// --- служебные ---

function digits(p: number, k: number, m: number): number[] {
  const d = new Array<number>(m);
  for (let i = m - 1; i >= 0; i--) { d[i] = p % k; p = (p / k) | 0; }
  return d; // d[0] — старший разряд: первая (старшая) строка окна, крайняя левая позиция
}

function fromDigits(d: number[], k: number): number {
  let p = 0;
  for (const v of d) p = p * k + v;
  return p;
}

function mirrorDigits(d: number[], n: number, D: number): number[] {
  const q = d.slice();
  for (let r = 0; r < D; r++)
    for (let i = 0; i < n; i++) q[r * n + i] = d[r * n + (n - 1 - i)]; // обратить n позиций в каждой строке
  return q;
}

function perms(k: number): number[][] {
  const out: number[][] = [];
  const go = (pre: number[]): void => {
    if (pre.length === k) { out.push(pre.slice()); return; }
    for (let v = 0; v < k; v++) if (!pre.includes(v)) { pre.push(v); go(pre); pre.pop(); }
  };
  go([]);
  return out;
}

function tableCode(t: number[], k: number): bigint {
  let c = 0n;
  for (let i = t.length - 1; i >= 0; i--) c = c * BigInt(k) + BigInt(t[i]);
  return c; // выходы в лексикографическом порядке шаблонов как число в базе k
}

const copyRule = (r: Rule): Rule => ({ ...r, table: r.table.slice() });

// --- λ Лэнгтона ---
export function langtonLambda(rule: Rule): number {
  const m = rule.n * rule.D;
  const K = BigInt(rule.k) ** BigInt(m);
  let N0 = 0n;
  if (rule.mode === 'local') {
    for (const v of rule.table) if (v === 0) N0++;
  } else {
    let c: bigint[] = [1n]; // c ← c·(1+x+…+x^(k-1)) m раз: c(s)=#[шаблонов с суммой s]
    for (let i = 0; i < m; i++) {
      const nc = new Array<bigint>(c.length + rule.k - 1).fill(0n);
      for (let s = 0; s < c.length; s++)
        for (let v = 0; v < rule.k; v++) nc[s + v] += c[s];
      c = nc;
    }
    for (let s = 0; s < c.length; s++) if (rule.table[s] === 0) N0 += c[s];
  }
  return 1 - Number((N0 * 10n ** 12n) / K) / 1e12; // 1 − N0/k^m, ~12 знаков
}

// --- энтропии Шеннона (биты) ---
export function rowEntropy(row: Uint8Array, k: number): number {
  const cnt = new Array<number>(k).fill(0);
  for (const v of row) cnt[v]++;
  let H = 0;
  for (const c of cnt) if (c > 0) { const p = c / row.length; H -= p * Math.log2(p); }
  return H;
}

export function blockEntropy(row: Uint8Array, k: number, L: number): number {
  const N = row.length;
  if (L < 1 || N < L) return NaN;
  const K = k ** (L - 1);
  const cnt = new Map<number, number>();
  let h = 0;
  for (let i = 0; i < L; i++) h = h * k + row[i];
  for (let i = 0; i < N; i++) {
    cnt.set(h, (cnt.get(h) ?? 0) + 1);
    h = (h % K) * k + row[(i + L) % N]; // скользящее окно по кольцу
  }
  let H = 0;
  for (const c of cnt.values()) { const p = c / N; H -= p * Math.log2(p); }
  return H / L;
}

// --- шаг поля (эталонный движок для damageSpreading; можно подставить свой) ---
export function stepRow(rule: Rule, rows: Uint8Array[]): Uint8Array {
  const { k, n, D } = rule;
  const win = rows.slice(-D);
  const N = win[win.length - 1].length;
  const r = (n - 1) >> 1;
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let p = 0, s = 0;
    for (const row of win)
      for (let c = 0; c < n; c++) {
        const v = row[((i - r + c) % N + N) % N]; // the ring may be narrower than the radius
        p = p * k + v; s += v;
      }
    out[i] = rule.mode === 'local' ? rule.table[p] : rule.table[s];
  }
  return out;
}

// --- damage spreading ---
export interface DamageResult {
  dist: number[]; // dist[t] — хэммингово расстояние свежих строк после t шагов; dist[0]=1
  lyapunov: number; // λ̂ — наклон МНК ln dist(t) по t (до гибели повреждения)
  status: 'dies' | 'bounded' | 'spreading';
}

export function damageSpreading(rule: Rule, row: Uint8Array, steps: number, step: StepFn): DamageResult {
  const N = row.length, site = N >> 1;
  const x: Uint8Array[] = [row.slice()];
  const y: Uint8Array[] = [row.slice()];
  y[0][site] = (y[0][site] + 1) % rule.k; // возмущение одной клетки в самой свежей строке
  const dist: number[] = [1];
  let status: DamageResult['status'] = 'bounded';
  for (let t = 1; t <= steps; t++) {
    x.push(step(x)); if (x.length > rule.D) x.shift();
    y.push(step(y)); if (y.length > rule.D) y.shift();
    const a = x[x.length - 1], b = y[y.length - 1];
    let d = 0;
    for (let i = 0; i < N; i++) if (a[i] !== b[i]) d++;
    if (d === 0) { while (dist.length <= steps) dist.push(0); status = 'dies'; break; }
    if (d > 1) status = 'spreading';
    dist.push(d);
  }
  let T = 0;
  while (T < dist.length && dist[T] > 0) T++; // Δ=0 дальше не логарифмируем
  let lyapunov = NaN;
  if (T >= 2) {
    let sx = 0, sxx = 0, sy = 0, sxy = 0;
    for (let t = 0; t < T; t++) { const ln = Math.log(dist[t]); sx += t; sxx += t * t; sy += ln; sxy += t * ln; }
    lyapunov = (T * sxy - sx * sy) / (T * sxx - sx * sx);
  }
  return { dist, lyapunov, status };
}

// --- преобразования правил ---
export function mirrorRule(rule: Rule): Rule {
  if (rule.mode === 'totalistic') return copyRule(rule); // сумма инвариантна к перестановке позиций
  const { k, n, D } = rule, size = k ** (n * D);
  const table = new Array<number>(size);
  for (let p = 0; p < size; p++)
    table[fromDigits(mirrorDigits(digits(p, k, n * D), n, D), k)] = rule.table[p];
  return { ...rule, table };
}

export function complementRule(rule: Rule): Rule {
  const { k, n, D } = rule, m = n * D;
  if (rule.mode === 'totalistic') {
    const S = (k - 1) * m; // g((k-1)m − s) = (k-1) − f(s)
    const table = new Array<number>(S + 1);
    for (let s = 0; s <= S; s++) table[s] = (k - 1) - rule.table[S - s];
    return { ...rule, table };
  }
  const size = k ** m;
  const table = new Array<number>(size);
  for (let p = 0; p < size; p++)
    table[fromDigits(digits(p, k, m).map((v) => k - 1 - v), k)] = (k - 1) - rule.table[p];
  return { ...rule, table }; // π: s↦k-1-s применена к шаблону и к выходу
}

export function canonicalRule(rule: Rule): Rule {
  const { k, n, D } = rule;
  if (rule.mode === 'totalistic') { // из S_k форму totalistic сохраняют id и дополнение
    const g = complementRule(rule);
    return tableCode(g.table, k) < tableCode(rule.table, k) ? g : copyRule(rule);
  }
  const m = n * D, size = k ** m;
  let best = copyRule(rule);
  let bestCode = tableCode(rule.table, k);
  for (const pi of perms(k)) // орбита Z2(зеркало) × S_k(переименование)
    for (const mir of [false, true]) {
      const t = new Array<number>(size);
      for (let p = 0; p < size; p++) {
        const d = mir ? mirrorDigits(digits(p, k, m), n, D) : digits(p, k, m);
        t[fromDigits(d.map((v) => pi[v]), k)] = pi[rule.table[p]];
      }
      const c = tableCode(t, k);
      if (c < bestCode) { bestCode = c; best = { ...rule, table: t }; }
    }
  return best; // минимальный код в орбите
}

export function eca(code: number): Rule {
  const table = new Array<number>(8);
  for (let p = 0; p < 8; p++) table[p] = (code >> p) & 1; // p = 4·левый + 2·центр + 1·правый
  return { k: 2, n: 3, D: 1, mode: 'local', table };
}
