// Checks metrics.ts by definition rather than by its own formulas: direct enumeration,
// hand-computed rows, and the symmetry each rule transformation has to satisfy.
// Written after a mutation run showed these branches were barely exercised.
import { describe, expect, it } from 'vitest'
import {
  blockEntropy, canonicalRule, complementRule, damageSpreading, eca, langtonLambda, mirrorRule, rowEntropy, stepRow,
  type Rule, type StepFn,
} from '../../src/utils/ca03/metrics'

function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state >> 12
  }
}

function localRule(k: number, n: number, D: number, seed: number): Rule {
  const next = random(seed)
  return { k, n, D, mode: 'local', table: Array.from({ length: k ** (n * D) }, () => next() % k) }
}

function totalisticRule(k: number, n: number, D: number, seed: number): Rule {
  const next = random(seed)
  return { k, n, D, mode: 'totalistic', table: Array.from({ length: (k - 1) * n * D + 1 }, () => next() % k) }
}

function randomRow(k: number, length: number, seed: number): Uint8Array {
  const next = random(seed)
  return Uint8Array.from({ length }, () => next() % k)
}

function words(k: number, length: number): number[][] {
  let all: number[][] = [[]]
  for (let i = 0; i < length; i++) all = all.flatMap((word) => Array.from({ length: k }, (_, c) => [...word, c]))
  return all
}

const toIndex = (cells: number[], k: number) => cells.reduce((p, v) => p * k + v, 0)
const output = (rule: Rule, cells: number[]) =>
  rule.table[rule.mode === 'local' ? toIndex(cells, rule.k) : cells.reduce((sum, v) => sum + v, 0)]

function directStep(rule: Rule, rows: Uint8Array[]): number[] {
  const window = rows.slice(-rule.D)
  const N = window[0].length
  const r = (rule.n - 1) / 2
  return Array.from({ length: N }, (_, i) => {
    const cells = window.flatMap((row) =>
      Array.from({ length: rule.n }, (_, c) => row[(((i - r + c) % N) + N) % N]))
    return output(rule, cells)
  })
}

const samples: Array<[string, Rule]> = [
  ['local k=2 n=3', localRule(2, 3, 1, 1)],
  ['local k=3 n=3', localRule(3, 3, 1, 2)],
  ['local k=2 n=5', localRule(2, 5, 1, 3)],
  ['local k=2 n=3 D=2', localRule(2, 3, 2, 4)],
  ['local k=3 n=1 D=2', localRule(3, 1, 2, 5)],
  ['totalistic k=2 n=3', totalisticRule(2, 3, 1, 6)],
  ['totalistic k=3 n=3', totalisticRule(3, 3, 1, 7)],
  ['totalistic k=3 n=3 D=2', totalisticRule(3, 3, 2, 8)],
  ['totalistic k=4 n=5', totalisticRule(4, 5, 1, 9)],
]

function history(rule: Rule, length: number, seed: number): Uint8Array[] {
  return Array.from({ length: rule.D }, (_, i) => randomRow(rule.k, length, seed + i))
}

describe('stepRow', () => {
  it('computes W110 by hand', () => {
    const row = Uint8Array.from([0, 0, 0, 1, 0, 0, 0])
    expect(Array.from(stepRow(eca(110), [row]))).toEqual([0, 0, 1, 1, 0, 0, 0])
  })

  it.each(samples)('%s matches direct evaluation', (_, rule) => {
    for (let seed = 0; seed < 5; seed++) {
      const rows = history(rule, 11, 100 + seed * 10)
      expect(Array.from(stepRow(rule, rows))).toEqual(directStep(rule, rows))
    }
  })

  it('wraps correctly when the ring is narrower than the radius', () => {
    const rule = localRule(2, 7, 1, 41)
    for (const length of [1, 2, 3, 4]) {
      for (const cells of words(2, length)) {
        const rows = [Uint8Array.from(cells)]
        expect(Array.from(stepRow(rule, rows))).toEqual(directStep(rule, rows))
      }
    }
  })

  it('reads only the last D rows', () => {
    const rule = localRule(2, 3, 2, 42)
    const rows = history(rule, 9, 300)
    const older = randomRow(2, 9, 400)
    expect(Array.from(stepRow(rule, [older, ...rows]))).toEqual(directStep(rule, rows))
  })
})

describe('langtonLambda', () => {
  it.each(samples)('%s equals the share of templates with a nonzero output', (_, rule) => {
    const templates = words(rule.k, rule.n * rule.D)
    const nonzero = templates.filter((cells) => output(rule, cells) !== 0).length
    expect(langtonLambda(rule)).toBeCloseTo(nonzero / templates.length, 10)
  })
})

describe('entropy', () => {
  it('computes known values by hand', () => {
    expect(rowEntropy(Uint8Array.from([0, 0, 0, 1]), 2)).toBeCloseTo(0.811278124, 8)
    expect(rowEntropy(Uint8Array.from([0, 1, 2]), 3)).toBeCloseTo(Math.log2(3), 12)
    // A period-2 row has two equally frequent blocks of any length, so 1 bit over L cells.
    const alternating = Uint8Array.from({ length: 16 }, (_, i) => i % 2)
    expect(blockEntropy(alternating, 2, 2)).toBeCloseTo(0.5, 12)
    expect(blockEntropy(alternating, 2, 4)).toBeCloseTo(0.25, 12)
  })

  it.each([
    [2, 32, 1], [2, 32, 3], [2, 32, 6], [3, 30, 1], [3, 30, 2], [3, 30, 5], [5, 40, 3], [3, 7, 7],
  ])('k=%i N=%i L=%i counts ring blocks directly', (k, N, L) => {
    const row = randomRow(k, N, k * 1000 + N + L)
    const counts = new Map<string, number>()
    for (let i = 0; i < N; i++) {
      const block = Array.from({ length: L }, (_, d) => row[(i + d) % N]).join()
      counts.set(block, (counts.get(block) ?? 0) + 1)
    }
    let bits = 0
    for (const count of counts.values()) bits -= (count / N) * Math.log2(count / N)
    expect(blockEntropy(row, k, L)).toBeCloseTo(bits / L, 10)
  })

  it('rejects block lengths outside 1..N, and accepts both ends', () => {
    const row = Uint8Array.from([0, 1, 1])
    expect(blockEntropy(row, 2, 0)).toBeNaN()
    expect(blockEntropy(row, 2, -1)).toBeNaN()
    expect(blockEntropy(row, 2, 4)).toBeNaN()
    expect(blockEntropy(row, 2, 1)).not.toBeNaN()
    expect(blockEntropy(row, 2, 3)).not.toBeNaN()
  })
})

describe('damageSpreading', () => {
  const N = 16
  const rule: Rule = { k: 2, n: 1, D: 1, mode: 'local', table: [0, 1] }

  /** The trajectories call step in turn, x first; this one dictates their distance. */
  function scripted(distances: number[]): StepFn {
    let call = 0
    return () => {
      const distance = distances[call >> 1]
      const isY = call % 2 === 1
      call++
      const out = new Uint8Array(N)
      if (isY) out.fill(1, 0, distance)
      return out
    }
  }

  function leastSquaresSlope(values: number[]): number {
    const ys = values.map(Math.log)
    const meanT = (values.length - 1) / 2
    const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length
    let top = 0
    let bottom = 0
    ys.forEach((y, t) => { top += (t - meanT) * (y - meanY); bottom += (t - meanT) ** 2 })
    return top / bottom
  }

  const run = (distances: number[], steps: number) =>
    damageSpreading(rule, new Uint8Array(N), steps, scripted(distances))

  it('fits the slope of ln distance over every step', () => {
    const result = run([2, 4, 3, 9], 4)
    expect(result.dist).toEqual([1, 2, 4, 3, 9])
    expect(result.status).toBe('spreading')
    expect(result.lyapunov).toBeCloseTo(leastSquaresSlope([1, 2, 4, 3, 9]), 12)
  })

  it('stops fitting where the damage dies and pads the rest with zeros', () => {
    const result = run([3, 5, 0], 6)
    expect(result.dist).toEqual([1, 3, 5, 0, 0, 0, 0])
    expect(result.status).toBe('dies')
    expect(result.lyapunov).toBeCloseTo(leastSquaresSlope([1, 3, 5]), 12)
  })

  it('fits two points, but not one', () => {
    expect(run([2, 0], 3).lyapunov).toBeCloseTo(Math.LN2, 12)
    expect(run([0], 3).lyapunov).toBeNaN()
    expect(run([0], 3).dist).toEqual([1, 0, 0, 0])
  })

  it('reports damage that stays at one cell as bounded', () => {
    const result = run([1, 1, 1], 3)
    expect(result).toEqual({ dist: [1, 1, 1, 1], lyapunov: 0, status: 'bounded' })
  })

  it('takes exactly the requested number of steps', () => {
    expect(run([], 0)).toEqual({ dist: [1], lyapunov: NaN, status: 'bounded' })
    expect(run([1, 2, 3, 4], 2).dist).toEqual([1, 1, 2])
  })

  it('perturbs the middle cell by one state, wrapping at k, and only that one', () => {
    const row = Uint8Array.from([1, 2, 0, 2, 1, 2, 0, 1])
    const seen: number[][] = []
    damageSpreading({ ...rule, k: 3, table: [0, 1, 2] }, row, 1, (rows) => {
      seen.push(Array.from(rows[0]))
      return rows[0].slice()
    })
    expect(seen[0]).toEqual(Array.from(row))
    expect(seen[1]).toEqual([1, 2, 0, 2, 2, 2, 0, 1])
    const wrapped = Uint8Array.from([0, 0, 0, 0, 2, 0, 0, 0])
    const third: number[][] = []
    damageSpreading({ ...rule, k: 3, table: [0, 1, 2] }, wrapped, 1, (rows) => {
      third.push(Array.from(rows[0]))
      return rows[0].slice()
    })
    expect(third[1]).toEqual(new Array(8).fill(0))
  })

  it('keeps the last D rows in order, newest last', () => {
    const history: number[][] = []
    let t = 0
    const step: StepFn = (rows) => {
      const isY = history.length % 2 === 1
      history.push(rows.map((row) => row[0]))
      const out = new Uint8Array(N)
      out[0] = 1 + (t++ >> 1)
      if (isY) out[1] = 1 // keeps the damage alive, so all three steps run
      return out
    }
    damageSpreading({ k: 9, n: 1, D: 2, mode: 'local', table: [] }, new Uint8Array(N), 3, step)
    // x and y take turns; both must keep their own two rows.
    expect(history).toEqual([[0], [0], [0, 1], [0, 1], [1, 2], [1, 2]])
  })

  it('follows real rules: additive W90 gives the Pascal triangle mod 2, W0 kills, W204 holds', () => {
    const w90 = eca(90)
    const result = damageSpreading(w90, new Uint8Array(64), 8, (rows) => stepRow(w90, rows))
    expect(result.dist).toEqual([1, 2, 2, 4, 2, 4, 4, 8, 2])
    expect(result.status).toBe('spreading')
    const w0 = eca(0)
    expect(damageSpreading(w0, new Uint8Array(64), 3, (rows) => stepRow(w0, rows)).status).toBe('dies')
    const w204 = eca(204)
    expect(damageSpreading(w204, new Uint8Array(64), 3, (rows) => stepRow(w204, rows)).status).toBe('bounded')
  })
})

describe('rule transformations', () => {
  const invert = (row: Uint8Array, k: number) => row.map((v) => k - 1 - v)
  const reverse = (row: Uint8Array) => row.slice().reverse()

  it.each(samples)('%s: the mirror rule acts on reversed rows as the rule acts on rows', (_, rule) => {
    const mirror = mirrorRule(rule)
    expect(mirror.table).toHaveLength(rule.table.length)
    expect(mirrorRule(mirror).table).toEqual(rule.table)
    for (let seed = 0; seed < 5; seed++) {
      const rows = history(rule, 11, 500 + seed * 10)
      expect(Array.from(stepRow(mirror, rows.map(reverse)))).toEqual(Array.from(reverse(stepRow(rule, rows))))
    }
  })

  it.each(samples)('%s: the complement acts on inverted rows as the rule acts on rows', (_, rule) => {
    const complement = complementRule(rule)
    expect(complement.table).toHaveLength(rule.table.length)
    expect(complementRule(complement).table).toEqual(rule.table)
    for (let seed = 0; seed < 5; seed++) {
      const rows = history(rule, 11, 700 + seed * 10)
      const image = stepRow(complement, rows.map((row) => invert(row, rule.k)))
      expect(Array.from(image)).toEqual(Array.from(invert(stepRow(rule, rows), rule.k)))
    }
  })

  it('a totalistic rule stays its own mirror, as a separate copy', () => {
    const rule = totalisticRule(3, 3, 1, 51)
    const mirror = mirrorRule(rule)
    expect(mirror.table).toEqual(rule.table)
    expect(mirror.table).not.toBe(rule.table)
  })

  const code = (table: number[], k: number) =>
    table.reduceRight((sum, v) => sum * BigInt(k) + BigInt(v), 0n)

  /** Own orbit: every state renaming, with and without the mirror. */
  function orbit(rule: Rule): number[][] {
    const { k, n, D, table } = rule
    const permutations = words(k, k).filter((word) => new Set(word).size === k)
    const m = n * D
    const out: number[][] = []
    for (const pi of permutations) {
      for (const mirrored of [false, true]) {
        const image = new Array<number>(table.length)
        words(k, m).forEach((cells, p) => {
          const placed = mirrored
            ? Array.from({ length: D }, (_, row) => cells.slice(row * n, (row + 1) * n).reverse()).flat()
            : cells
          image[toIndex(placed.map((v) => pi[v]), k)] = pi[table[p]]
        })
        out.push(image)
      }
    }
    return out
  }

  it.each([
    ['k=2 n=3', localRule(2, 3, 1, 61)],
    ['k=3 n=3', localRule(3, 3, 1, 62)],
    ['k=2 n=3 D=2', localRule(2, 3, 2, 63)],
    ['k=4 n=1', localRule(4, 1, 1, 64)],
  ])('%s: the canonical form is the lowest code in the orbit, and every orbit member reaches it', (_, rule) => {
    const members = orbit(rule)
    const lowest = members.reduce((best, table) => (code(table, rule.k) < code(best, rule.k) ? table : best))
    expect(canonicalRule(rule).table).toEqual(lowest)
    for (const table of members) expect(canonicalRule({ ...rule, table }).table).toEqual(lowest)
  })

  it('a totalistic canonical form is the lower code of the rule and its complement', () => {
    for (const seed of [71, 72, 73, 74, 75, 76]) {
      const rule = totalisticRule(3, 3, 1, seed)
      const other = complementRule(rule)
      const lowest = code(other.table, 3) < code(rule.table, 3) ? other.table : rule.table
      expect(canonicalRule(rule).table).toEqual(lowest)
      expect(canonicalRule(other).table).toEqual(lowest)
    }
  })
})
