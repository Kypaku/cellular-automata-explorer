// Limits and small rings the older basin tests never reached, found by a mutation run.
import { describe, expect, it } from 'vitest'
import { basins, ringGraph, stepIndex, summary } from '../../src/utils/ca03/basins'

const eca = (code: number) => ({ k: 2, n: 3, table: Array.from({ length: 8 }, (_, p) => (code >> p) & 1) })

function seededRule(k: number, n: number, seed: number) {
  let state = seed
  const table = Array.from({ length: k ** n }, () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return (state >> 12) % k
  })
  return { k, n, table }
}

/** Ring index = sum(x_j * k^j); the table reads the leftmost cell as most significant. */
function directStep(rule: { k: number; n: number; table: number[] }, L: number, index: number): number {
  const x = Array.from({ length: L }, (_, j) => Math.floor(index / rule.k ** j) % rule.k)
  const r = (rule.n - 1) / 2
  return x.reduce((sum, _, j) => {
    let p = 0
    for (let d = -r; d <= r; d++) p = p * rule.k + x[(((j + d) % L) + L) % L]
    return sum + rule.table[p] * rule.k ** j
  }, 0)
}

describe('stepIndex limits', () => {
  it('accepts the whole index range of the shortest ring', () => {
    expect(stepIndex(eca(204), 1, 0)).toBe(0)
    expect(stepIndex(eca(204), 1, 1)).toBe(1)
  })

  it.each([0, -1, 1.5])('rejects ring length %s', (L) => {
    expect(() => stepIndex(eca(204), L, 0)).toThrow(RangeError)
  })

  it.each([-1, 0.5, 16, 2 ** 53])('rejects index %s on a ring of 4', (index) => {
    expect(() => stepIndex(eca(204), 4, index)).toThrow(RangeError)
  })

  it('rejects a ring whose index range is not safe', () => {
    expect(() => stepIndex(eca(204), 53, 0)).toThrow(RangeError) // 2^53 is not safe
    expect(stepIndex(eca(204), 52, 5)).toBe(5)
  })
})

describe('ring graph', () => {
  it.each([0, -2, 1.5])('rejects ring length %s', (L) => {
    expect(() => ringGraph(eca(204), L)).toThrow(RangeError)
  })

  it.each([
    ['k=2 n=3', seededRule(2, 3, 1), [1, 2, 3, 6]],
    ['k=3 n=3', seededRule(3, 3, 2), [1, 2, 3, 5]],
    ['k=2 n=7, window wider than the ring', seededRule(2, 7, 3), [1, 2, 3, 4, 5, 8]],
    ['k=3 n=5, window wider than the ring', seededRule(3, 5, 4), [1, 2, 3, 4, 5]],
  ] as const)('%s matches direct evaluation', (_, rule, lengths) => {
    for (const L of lengths) {
      const expected = Array.from({ length: rule.k ** L }, (_, index) => directStep(rule, L, index))
      expect(Array.from(ringGraph(rule, L))).toEqual(expected)
      expected.forEach((image, index) => expect(stepIndex(rule, L, index)).toBe(image))
    }
  })

  it('allows exactly 2^22 states and refuses more', { timeout: 60_000 }, () => {
    expect(summary(eca(0), 22)).toMatchObject({ states: 2 ** 22, basins: 1, cycleLens: [1], maxTransient: 1 })
    expect(() => summary(eca(0), 23)).toThrow(/exceeds 2\^22/)
    expect(() => ringGraph(eca(0), 23)).toThrow(/exceeds 2\^22/)
  })
})

describe('basins', () => {
  it('handles the single-cell ring', () => {
    expect(basins(eca(204), 1).map((b) => b.cycle)).toEqual([[0], [1]])
    expect(summary(eca(204), 1)).toEqual({ states: 2, basins: 2, cycleLens: [1], gardenFraction: 0, maxTransient: 0 })
  })

  it('starts every cycle at its lowest index and keeps the walking order', () => {
    for (const code of [170, 240, 90, 30, 110]) {
      for (const basin of basins(eca(code), 9)) {
        expect(basin.cycle[0]).toBe(Math.min(...basin.cycle))
        basin.cycle.forEach((state, i) => {
          expect(stepIndex(eca(code), 9, state)).toBe(basin.cycle[(i + 1) % basin.cycle.length])
        })
      }
    }
  })

  it('orders equal-sized basins by their lowest index', () => {
    const lowest = basins(eca(204), 5).map((b) => b.cycle[0])
    expect(lowest).toEqual(Array.from({ length: 32 }, (_, i) => i))
  })

  it('reports the longest transient and the Garden of Eden share across basins', () => {
    const bs = basins(eca(30), 8)
    const result = summary(eca(30), 8)
    expect(result.maxTransient).toBe(Math.max(...bs.map((b) => b.maxTransient)))
    expect(result.gardenFraction).toBeCloseTo(bs.reduce((sum, b) => sum + b.gardenCount, 0) / 256, 12)
    expect(result.cycleLens).toEqual([...new Set(bs.map((b) => b.cycleLen))].sort((a, b) => a - b))
  })
})
