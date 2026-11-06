// Attractor basins on a ring; cell j reads x_(j-r)..x_(j+r).
// Ring index = sum(x_j*k^j); table index has the leftmost cell MOST significant.

import { validateRule, type CARule } from './rule'
export type { CARule } from './rule'

export interface BasinInfo {
  cycle: number[];       // состояния цикла, начиная с минимального idx, в порядке обхода
  cycleLen: number;
  size: number;          // сколько состояний (включая цикл) стекает в этот цикл
  maxTransient: number;  // наибольшее число шагов до цикла
  gardenCount: number;   // сколько состояний бассейна без прообраза
}

const MAX_STATES = 1 << 22;

// Образ одного состояния; x — переиспользуемый буфер цифр длины L.
function imageInto(rule: CARule, L: number, idx: number, x: Int32Array): number {
  const { k, n, table } = rule;
  let s = idx;
  for (let j = 0; j < L; j++) { x[j] = s % k; s = Math.floor(s / k); }
  // Centered neighborhood encoded most significant cell first.
  const radius = (n - 1) / 2;
  const wrap = (i: number) => ((i % L) + L) % L;
  let p = 0;
  for (let i = -radius; i <= radius; i++) p = p * k + x[wrap(i)];
  const top = Math.pow(k, n - 1); // вес старшей клетки окна
  let out = 0, pow = 1;
  for (let j = 0; j < L; j++) {
    out += table[p] * pow;
    pow *= k;
    // Drop the most significant cell, append the new right edge.
    p = (p % top) * k + x[wrap(j + radius + 1)];
  }
  return out;
}

export function stepIndex(rule: CARule, L: number, idx: number): number {
  validateRule(rule);
  if (!Number.isInteger(L) || L < 1 || !Number.isSafeInteger(rule.k ** L) ||
      !Number.isSafeInteger(idx) || idx < 0 || idx >= rule.k ** L) {
    throw new RangeError("stepIndex: require L >= 1 and a safe ring index in 0..k^L-1");
  }
  return imageInto(rule, L, idx, new Int32Array(L));
}

/** Global transition graph on a ring: next[idx] is the image of ring index idx. */
export function ringGraph(rule: CARule, L: number): Int32Array {
  validateRule(rule);
  if (!Number.isInteger(L) || L < 1) throw new RangeError("basins: L must be a positive integer");
  const states = Math.pow(rule.k, L);
  if (states > MAX_STATES) throw new RangeError(`k^L = ${states} exceeds 2^22`);
  // граф переходов за O(states·L): окно сдвигается за O(1) на клетку
  const next = new Int32Array(states);
  const x = new Int32Array(L);
  for (let idx = 0; idx < states; idx++) next[idx] = imageInto(rule, L, idx, x);
  return next;
}

export function basins(rule: CARule, L: number): BasinInfo[] {
  const next = ringGraph(rule, L);
  const states = next.length;
  // входящие степени и CSR обратных рёбер (off/radj)
  const indeg = new Int32Array(states);
  for (let i = 0; i < states; i++) indeg[next[i]]++;
  const garden = new Uint8Array(states); // 1 = прообразов нет
  for (let i = 0; i < states; i++) if (indeg[i] === 0) garden[i] = 1;
  const off = new Int32Array(states + 1);
  for (let i = 0; i < states; i++) off[i + 1] = off[i] + indeg[i];
  const radj = new Int32Array(states);
  const cur = off.slice(0, states);
  for (let v = 0; v < states; v++) radj[cur[next[v]]++] = v;
  // обрезка листьев (Кан): уцелеют только узлы на циклах
  const removed = new Uint8Array(states);
  const queue = new Int32Array(states);
  let qh = 0, qt = 0;
  for (let i = 0; i < states; i++) if (indeg[i] === 0) queue[qt++] = i;
  while (qh < qt) {
    const u = queue[qh++];
    removed[u] = 1;
    if (--indeg[next[u]] === 0) queue[qt++] = next[u];
  }
  // каждый уцелевший узел лежит на цикле: собрать цикл, затем BFS по обратным рёбрам
  const depth = new Int32Array(states);
  const tag = new Int32Array(states); // 0 = не посещён, иначе номер бассейна + 1
  const result: BasinInfo[] = [];
  for (let s0 = 0; s0 < states; s0++) {
    if (removed[s0]) continue;
    const cyc: number[] = [];
    let u = s0;
    do { cyc.push(u); removed[u] = 1; u = next[u]; } while (u !== s0);
    let m = 0; // поворот цикла к минимальному idx
    for (let i = 1; i < cyc.length; i++) if (cyc[i] < cyc[m]) m = i;
    const cycle = m === 0 ? cyc : cyc.slice(m).concat(cyc.slice(0, m));
    const id = result.length + 1;
    qh = qt = 0;
    for (const c of cycle) { queue[qt++] = c; depth[c] = 0; tag[c] = id; }
    let size = 0, maxT = 0, gc = 0;
    while (qh < qt) {
      const w = queue[qh++];
      size++;
      if (garden[w]) gc++;
      if (depth[w] > maxT) maxT = depth[w];
      for (let e = off[w]; e < off[w + 1]; e++) { // глубина транзиента = дистанция до цикла
        const v = radj[e];
        if (tag[v] === 0) { tag[v] = id; depth[v] = depth[w] + 1; queue[qt++] = v; }
      }
    }
    result.push({ cycle, cycleLen: cycle.length, size, maxTransient: maxT, gardenCount: gc });
  }
  result.sort((a, b) => b.size - a.size || a.cycle[0] - b.cycle[0]);
  return result;
}

export function summary(rule: CARule, L: number): {
  states: number; basins: number; cycleLens: number[]; gardenFraction: number; maxTransient: number;
} {
  const states = Math.pow(rule.k, L);
  if (states > MAX_STATES) throw new RangeError(`k^L = ${states} exceeds 2^22`);
  const bs = basins(rule, L);
  const cycleLens = Array.from(new Set(bs.map(b => b.cycleLen))).sort((a, b) => a - b);
  let garden = 0, maxT = 0;
  for (const b of bs) { garden += b.gardenCount; if (b.maxTransient > maxT) maxT = b.maxTransient; }
  return { states, basins: bs.length, cycleLens, gardenFraction: garden / states, maxTransient: maxT };
}
