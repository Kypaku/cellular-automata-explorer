// Inverse dynamics on a ring, depth 1.
// Table index: leftmost cell is most significant.
// Cell j reads x_(j-r)..x_(j+r), r=(n-1)/2.

import { validateRule, type CARule } from './rule'
export type { CARule } from './rule'

const LIM = Number.MAX_SAFE_INTEGER; // предел точных целых в Number

function evolve(r: CARule, x: Uint8Array): Uint8Array {
  const { k, n, table } = r, L = x.length, y = new Uint8Array(L);
  for (let j = 0; j < L; j++) {
    let p = 0;
    const radius = (n - 1) / 2;
    for (let d = 0; d < n; d++) p = p * k + x[((j - radius + d) % L + L) % L];
    y[j] = table[p];
  }
  return y;
}

function eq(a: Uint8Array, b: Uint8Array): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// перебор всех k^L конфигураций; visit(x) === true — досрочный стоп
function eachConfig(k: number, L: number, visit: (x: Uint8Array) => boolean): void {
  const x = new Uint8Array(L);
  for (let idx = 0; idx < k ** L; idx++) {
    let t = idx;
    for (let j = L - 1; j >= 0; j--) { x[j] = t % k; t = (t - t % k) / k; }
    if (visit(x)) return;
  }
}

// De Bruijn vertex v encodes n-1 cells, most significant on the left.
// Edge (v,a): label table[v*k+a], successor (v % k^(n-2))*k+a.
// The initial window starts at -r; N(y) = tr(M_0 ... M_(L-1)).

export function countPreimages(rule: CARule, row: Uint8Array): number {
  validateRule(rule);
  const { k, n, table } = rule, L = row.length;
  if (L === 0) return 1;
  if (L < n - 1) { // окно длиннее кольца — прямой перебор конфигураций
    let cnt = 0;
    eachConfig(k, L, x => { if (eq(evolve(rule, x), row)) cnt++; return false; });
    return cnt;
  }
  const V = k ** (n - 1), kp = k ** Math.max(0, n - 2);
  let total = 0;
  for (let s = 0; s < V; s++) { // s — окно старта; возврат в s замыкает цикл
    let vec = new Float64Array(V);
    vec[s] = 1;
    for (let i = 0; i < L; i++) {
      const nxt = new Float64Array(V), y = row[i];
      for (let v = 0; v < V; v++) {
        const c = vec[v];
        // Large intermediate counts may still die out before the ring closes.
        if (!c) continue;
        const base = (v % kp) * k;
        for (let a = 0; a < k; a++)
          if (table[v * k + a] === y) nxt[n === 1 ? 0 : base + a] += c;
      }
      vec = nxt;
      if (!vec.some(c => c > 0)) break; // у этого s предков нет — ранний выход
    }
    total += vec[s];
    if (total > LIM) return Infinity;
  }
  return total;
}

export function listPreimages(rule: CARule, row: Uint8Array, limit: number): Uint8Array[] {
  validateRule(rule);
  const { k, n, table } = rule, L = row.length, res: Uint8Array[] = [];
  if (limit <= 0) return res;
  if (L === 0) return [new Uint8Array(0)];
  const radius = (n - 1) / 2;
  if (L < n - 1) {
    eachConfig(k, L, x => {
      if (eq(evolve(rule, x), row)) res.push(x.slice());
      return res.length >= limit;
    });
    return res;
  }
  const V = k ** (n - 1), kp = k ** Math.max(0, n - 2);
  const x = new Uint8Array(L);
  // alive[i*V+v] = 1: из окна v на позиции i ещё можно замкнуться в s. Без этого среза
  // DFS уходит в экспоненту по тупикам на длинном кольце.
  const alive = new Uint8Array((L + 1) * V);
  const next = (v: number, a: number): number => (n === 1 ? 0 : (v % kp) * k + a);
  const prepare = (s: number): boolean => {
    alive.fill(0);
    alive[L * V + s] = 1;
    for (let i = L - 1; i >= 0; i--) {
      for (let v = 0; v < V; v++) {
        for (let a = 0; a < k; a++) {
          if (table[v * k + a] === row[i] && alive[(i + 1) * V + next(v, a)]) { alive[i * V + v] = 1; break; }
        }
      }
    }
    return alive[s] === 1;
  };
  // DFS по рёбрам с меткой y_i; путь длины L, замкнувшийся в стартовое окно s, — предок.
  // Явный стек: на широком кольце рекурсия переполняет стек вызовов.
  const windows = new Int32Array(L + 1), tried = new Int32Array(L + 1);
  const walk = (s: number): void => {
    let i = 0;
    windows[0] = s;
    tried[0] = 0;
    while (i >= 0) {
      if (i === L) {
        if (windows[L] === s) res.push(x.slice());
        if (res.length >= limit) return;
        i--;
        continue;
      }
      const v = windows[i];
      let a = tried[i];
      while (a < k && (table[v * k + a] !== row[i] || !alive[(i + 1) * V + next(v, a)])) a++;
      if (a === k) { i--; continue; }
      tried[i] = a + 1;
      x[(radius + i) % L] = a; // right edge of the centered window at i
      windows[i + 1] = next(v, a);
      tried[i + 1] = 0;
      i++;
    }
  };
  for (let s = 0; s < V && res.length < limit; s++) {
    if (!prepare(s)) continue;
    for (let j = 0; j < n - 1; j++) x[(j - radius + L) % L] = Math.floor(s / k ** (n - 2 - j)) % k;
    walk(s);
  }
  return res;
}

// Кратчайшее (при равной длине — лексикографически минимальное) слово без предков
// на кольце своей длины: m = 1..maxLen, отсев по countPreimages === 0.
export function shortestGardenOfEden(rule: CARule, maxLen: number): Uint8Array | null {
  for (let m = 1; m <= maxLen; m++) {
    let hit: Uint8Array | null = null;
    eachConfig(rule.k, m, w => {
      if (countPreimages(rule, w) === 0) { hit = w.slice(); return true; }
      return false;
    });
    if (hit !== null) return hit;
  }
  return null;
}

// Z-параметр Вуэнче: доля пар строк таблицы, отличающихся только крайним
// (левым/правым) клеточным разрядом, с разными выходами; при k = 2 — k^(n-1) пар.
export function zParameter(rule: CARule): { left: number; right: number } {
  const { k, n, table } = rule;
  const side = (i: number): number => {
    const ki = k ** i, groups = k ** (n - 1);
    let diff = 0, tot = 0;
    for (let g = 0; g < groups; g++) {
      const base = (g - g % ki) * k + g % ki; // разряд i обнулён
      for (let u = 0; u < k; u++)
        for (let v = u + 1; v < k; v++) {
          tot++;
          if (table[base + u * ki] !== table[base + v * ki]) diff++;
        }
    }
    return tot ? diff / tot : 1;
  };
  return { left: side(n - 1), right: side(0) };
}

// Сирота (классический «Сад Эдема» на бесконечной решётке): слово w длины m,
// у которого нет предка длины m+n-1 (без кольца). Сюръективные правила сирот
// не имеют. Кратчайшая и лексикографически минимальная, m = 1..maxLen.
// (Добавлено основным агентом: shortestGardenOfEden выше ищет по кольцу.)
export function shortestOrphan(rule: CARule, maxLen: number): Uint8Array | null {
  validateRule(rule);
  const { k, n, table } = rule, V = k ** (n - 1), kp = k ** Math.max(0, n - 2);
  const hasPre = (w: Uint8Array): boolean => {
    let cur = new Uint8Array(V).fill(1); // любое стартовое окно
    for (let i = 0; i < w.length; i++) {
      const nxt = new Uint8Array(V);
      for (let v = 0; v < V; v++) if (cur[v])
        for (let a = 0; a < k; a++) if (table[v * k + a] === w[i]) nxt[(n === 1 ? 0 : (v % kp) * k + a)] = 1;
      if (!nxt.some(Boolean)) return false;
      cur = nxt;
    }
    return true;
  };
  for (let m = 1; m <= maxLen; m++) {
    let hit: Uint8Array | null = null;
    eachConfig(k, m, w => { if (!hasPre(w)) { hit = w.slice(); return true; } return false; });
    if (hit !== null) return hit;
  }
  return null;
}

// caSurjective.ts — сюръективность/инъективность 1D КА (k состояний, окно n, только D=1).
// Парный де-Брёйнов граф: вершины — пары (n-1)-слов над k, диагональ склеена в вершину d;
// ребро (u,v)→(u',v') ⟺ сдвиги согласованы и метки окон равны. SCC — итеративный Тарьян.
// Мур–Майхилл: суръективно ⟺ пре-инъективно ⟺ SCC(d)={d}; инъективность нарушена
// ⟺ ∃ цикл через недиагональную вершину (нетривиальная SCC вне d либо самопетля вне d).



function analyze(rule: CARule): { surjective: boolean; injective: boolean } {
  const { k, n, table } = rule;
  validateRule(rule);
  if (n === 1) { // поклеточный код x↦table[x]: обе проверки ⟺ table — перестановка 0..k-1
    const perm = new Set(table).size === k;
    return { surjective: perm, injective: perm };
  }
  const V = k ** (n - 1), W = k ** (n - 2), NV = V * V + 1; // 0 = диагональ d; (u,v), u≠v → 1+uV+v
  const id = (u: number, v: number): number => (u === v ? 0 : 1 + u * V + v);
  const lab = (u: number, a: number): number => table[u * k + a]; // most significant cell on the left
  const shift = (u: number, a: number): number => (u % W) * k + a; // сдвиг влево + приписать a
  const succ: number[][] = Array.from({ length: NV }, (): number[] => []);
  const selfLoop = new Uint8Array(NV), dEdge = new Set<number>();
  const add = (u: number, v: number): void => {
    const x = id(u, v);
    for (let a = 0; a < k; a++)
      for (let b = 0; b < k; b++)
        if (lab(u, a) === lab(v, b)) {
          const y = id(shift(u, a), shift(v, b));
          if (x === 0) { if (y !== 0) dEdge.add(y); } // рёбра из d: без петель d, с дедупликацией
          else { if (y === x) selfLoop[x] = 1; succ[x].push(y); } // y=0 — возврат в d
        }
  };
  for (let u = 0; u < V; u++) add(u, u); // все диагональные истоки (u,u) склеены в d
  for (let u = 0; u < V; u++) for (let v = u + 1; v < V; v++) { add(u, v); add(v, u); }
  succ[0] = [...dEdge];
  // итеративный Тарьян: comp[x] — номер сильно связной компоненты
  const num = new Int32Array(NV).fill(-1), low = new Int32Array(NV), comp = new Int32Array(NV),
    iter = new Int32Array(NV), on = new Uint8Array(NV), st: number[] = [], fr: number[] = [];
  let cnt = 0, nc = 0;
  for (let s = 0; s < NV; s++) {
    if (num[s] >= 0) continue;
    fr.push(s);
    while (fr.length) {
      const x = fr[fr.length - 1];
      if (num[x] < 0) { num[x] = low[x] = cnt++; st.push(x); on[x] = 1; }
      const L = succ[x];
      let down = false;
      while (iter[x] < L.length) {
        const y = L[iter[x]++];
        if (num[y] < 0) { fr.push(y); down = true; break; }
        if (on[y] && num[y] < low[x]) low[x] = num[y];
      }
      if (down) continue;
      fr.pop();
      if (fr.length) { const p = fr[fr.length - 1]; if (low[x] < low[p]) low[p] = low[x]; }
      if (low[x] === num[x]) {
        let y = -1;
        do { y = st.pop()!; on[y] = 0; comp[y] = nc; } while (y !== x);
        nc++;
      }
    }
  }
  const size = new Int32Array(nc);
  for (let x = 0; x < NV; x++) size[comp[x]]++;
  const surjective = size[comp[0]] === 1; // SCC(d)={d} ⟺ пре-инъективность ⟺ сюръективность
  let injective = true; // нарушение: цикл через недиагональ ⟺ |SCC|>1 вне d или самопетля вне d
  for (let x = 1; x < NV; x++)
    if (selfLoop[x] || size[comp[x]] > 1) { injective = false; break; }
  return { surjective, injective };
}

export function isSurjective(rule: CARule): boolean { return analyze(rule).surjective; }
export function isInjective(rule: CARule): boolean { return analyze(rule).injective; }
