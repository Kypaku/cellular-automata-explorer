import { describe, it, expect } from 'vitest'
import { stepIndex, basins, summary } from '../../src/utils/ca03/basins'
const eca = (c: number) => ({ k: 2, n: 3, D: 1 as const, mode: 'local' as const, table: Array.from({ length: 8 }, (_, p) => (c >> p) & 1) })
// Brute force with a centered ring window.
const step = (c: number, L: number, s: number) => { let o = 0; for (let j = 0; j < L; j++) { const a = (s >> ((j - 1 + L) % L)) & 1, b = (s >> j) & 1, d = (s >> ((j + 1) % L)) & 1; o |= ((c >> (4 * a + 2 * b + d)) & 1) << j } return o }
function brute(c: number, L: number) {
  const N = 1 << L, nx = Array.from({ length: N }, (_, s) => step(c, L, s)), indeg = new Array(N).fill(0)
  nx.forEach((t) => indeg[t]++)
  const byCycle = new Map<number, { size: number; maxT: number; garden: number; len: number }>()
  for (let s = 0; s < N; s++) {
    const seen = new Map<number, number>(); let u = s, t = 0
    while (!seen.has(u)) { seen.set(u, t++); u = nx[u] }
    const tail = seen.get(u)!; // u — первая точка цикла; мин. элемент цикла — ключ
    let m = u, v = nx[u], len = 1; while (v !== u) { m = Math.min(m, v); v = nx[v]; len++ }
    const e = byCycle.get(m) ?? { size: 0, maxT: 0, garden: 0, len }
    e.size++; e.maxT = Math.max(e.maxT, tail); if (!indeg[s]) e.garden++; byCycle.set(m, e)
  }
  return byCycle
}
describe('caBasins', () => {
  it('stepIndex matches brute force', () => {
    for (const c of [30, 110, 90, 54, 184]) for (let s = 0; s < 256; s++) expect(stepIndex(eca(c), 8, s)).toBe(step(c, 8, s))
  })
  it('basins match brute force (many rules, L = 3..10)', () => {
    for (const c of [0, 30, 54, 90, 110, 150, 170, 184, 204, 255, 62, 73]) for (const L of [3, 5, 8, 10]) {
      const bs = basins(eca(c), L), br = brute(c, L)
      expect(bs.length).toBe(br.size)
      expect(bs.reduce((a, b) => a + b.size, 0)).toBe(1 << L)
      for (const b of bs) {
        const e = br.get(b.cycle[0])!
        expect(e).toBeDefined()
        expect([b.size, b.maxTransient, b.gardenCount, b.cycleLen]).toEqual([e.size, e.maxT, e.garden, e.len])
        for (let i = 0; i < b.cycleLen; i++) expect(stepIndex(eca(c), L, b.cycle[i])).toBe(b.cycle[(i + 1) % b.cycleLen])
      }
      for (let i = 1; i < bs.length; i++) expect(bs[i - 1].size > bs[i].size || (bs[i - 1].size === bs[i].size && bs[i - 1].cycle[0] < bs[i].cycle[0])).toBe(true)
    }
  })
  // Centered window: 204 is identity; 170 and 240 shift.
  it('known cases: identity, zero rule, shift = necklaces', () => {
    expect(basins(eca(204), 6).length).toBe(64)
    expect(summary(eca(204), 6).gardenFraction).toBe(0)
    expect(summary(eca(170), 6).basins).toBe(14) // двоичных ожерелий длины 6
    expect(summary(eca(0), 6)).toEqual({ states: 64, basins: 1, cycleLens: [1], gardenFraction: 63 / 64, maxTransient: 1 })
    expect(summary(eca(240), 4).basins).toBe(6) // двоичных ожерелий длины 4
    expect(summary(eca(240), 6).cycleLens).toEqual([1, 2, 3, 6])
  })
  it('k = 3, n = 3 and the 2^22 guard', () => {
    const r = { k: 3, n: 3, D: 1 as const, mode: 'local' as const, table: Array.from({ length: 27 }, (_, p) => (Math.floor(p / 9) + Math.floor(p / 3) % 3 + p % 3) % 3) }
    expect(basins(r, 6).reduce((a, b) => a + b.size, 0)).toBe(729)
    expect(() => basins(eca(30), 23)).toThrow(RangeError)
  })
  it('stepIndex preserves safe ring indices above the 32-bit range', () => {
    const index = 2 ** 39 + 2 ** 34 + 3
    expect(stepIndex(eca(204), 40, index)).toBe(index)
    expect(() => stepIndex(eca(204), 54, 0)).toThrow(RangeError)
    expect(() => stepIndex(eca(204), 4, 16)).toThrow(RangeError)
    expect(() => basins(eca(204), 0)).toThrow(RangeError)
    expect(() => basins({ k: 2, n: 2, table: [0, 1, 1, 0] }, 4)).toThrow(/odd/)
  })
})
