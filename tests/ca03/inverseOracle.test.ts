// Checks inverse.ts against answers obtained another way: direct enumeration of
// configurations, and published lists of elementary rules. No de Bruijn graph here.
// Written after a mutation run showed which conditions the older tests never tell apart.
import { describe, expect, it } from 'vitest'
import {
  countPreimages, isInjective, isSurjective, listPreimages, shortestGardenOfEden, shortestOrphan, edgeSensitivity,
} from '../../src/utils/ca03/inverse'

interface TestRule { k: number; n: number; table: number[] }

const eca = (code: number): TestRule => ({ k: 2, n: 3, table: Array.from({ length: 8 }, (_, p) => (code >> p) & 1) })

function seededRule(k: number, n: number, seed: number): TestRule {
  let state = seed
  const table = Array.from({ length: k ** n }, () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return (state >> 12) % k
  })
  return { k, n, table }
}

/** Every word of the length in ascending order, the leftmost cell most significant. */
function words(k: number, length: number): number[][] {
  let all: number[][] = [[]]
  for (let i = 0; i < length; i++) all = all.flatMap((word) => Array.from({ length: k }, (_, c) => [...word, c]))
  return all
}

function ringImage(rule: TestRule, x: number[]): number[] {
  const L = x.length
  const r = (rule.n - 1) / 2
  return x.map((_, j) => {
    let index = 0
    for (let d = -r; d <= r; d++) index = index * rule.k + x[(((j + d) % L) + L) % L]
    return rule.table[index]
  })
}

/** Image of a word of length m + n - 1 with no wrap-around: m cells. */
function openImage(rule: TestRule, x: number[]): number[] {
  const m = x.length - rule.n + 1
  return Array.from({ length: m }, (_, j) => {
    let index = 0
    for (let d = 0; d < rule.n; d++) index = index * rule.k + x[j + d]
    return rule.table[index]
  })
}

function ringPreimages(rule: TestRule, length: number): Map<string, string[]> {
  const preimages = new Map<string, string[]>()
  for (const x of words(rule.k, length)) {
    const key = ringImage(rule, x).join('')
    preimages.set(key, [...(preimages.get(key) ?? []), x.join('')])
  }
  return preimages
}

function firstMissing(k: number, maxLen: number, imagesOf: (length: number) => Set<string>): string | null {
  for (let length = 1; length <= maxLen; length++) {
    const images = imagesOf(length)
    const missing = words(k, length).find((word) => !images.has(word.join('')))
    if (missing) return missing.join('')
  }
  return null
}

const expectedGarden = (rule: TestRule, maxLen: number): string | null =>
  firstMissing(rule.k, maxLen, (length) => new Set(words(rule.k, length).map((x) => ringImage(rule, x).join(''))))

const expectedOrphan = (rule: TestRule, maxLen: number): string | null =>
  firstMissing(rule.k, maxLen, (length) => new Set(words(rule.k, length + rule.n - 1).map((x) => openImage(rule, x).join(''))))

describe('preimages against direct enumeration', () => {
  it.each([
    ['k=2 n=7', seededRule(2, 7, 11), [1, 2, 3, 4, 5, 6, 7]],
    ['k=3 n=3', seededRule(3, 3, 12), [1, 2, 3, 4, 5]],
    ['k=2 n=5', seededRule(2, 5, 13), [1, 2, 3, 4, 5, 6, 7]],
    ['k=3 n=5', seededRule(3, 5, 14), [1, 2, 3, 4, 5]],
  ] as const)('%s: count and list match on every ring length, windows wider than the ring included', (_, rule, lengths) => {
    for (const length of lengths) {
      const preimages = ringPreimages(rule, length)
      for (const target of words(rule.k, length)) {
        const expected = preimages.get(target.join('')) ?? []
        const row = Uint8Array.from(target)
        expect(countPreimages(rule, row)).toBe(expected.length)
        const listed = listPreimages(rule, row, rule.k ** length + 1).map((x) => Array.from(x).join(''))
        expect(listed.sort()).toEqual([...expected].sort())
      }
    }
  })

  it.each([
    ['ring walk', { k: 2, n: 3, table: new Array(8).fill(0) }, 6],
    ['window wider than the ring', { k: 2, n: 5, table: new Array(32).fill(0) }, 2],
  ])('%s: returns exactly the limit, never one more', (_, rule, length) => {
    const total = 2 ** length
    const row = new Uint8Array(length)
    for (const limit of [1, 2, 3, total - 1, total, total + 1]) {
      const listed = listPreimages(rule, row, limit)
      expect(listed).toHaveLength(Math.min(limit, total))
      expect(new Set(listed.map((x) => x.join(''))).size).toBe(listed.length)
    }
  })
})

describe('shortest words against direct enumeration', () => {
  const rules = [
    ...Array.from({ length: 256 }, (_, code) => [`W${code}`, eca(code)] as const),
    ['k=3 n=3 A', seededRule(3, 3, 21)] as const,
    ['k=3 n=3 B', seededRule(3, 3, 22)] as const,
    ['k=2 n=5', seededRule(2, 5, 23)] as const,
  ]

  it('finds the first shortest ring word with no preimage, stopping exactly at maxLen', () => {
    for (const [name, rule] of rules) {
      const maxLen = rule.k === 3 ? 4 : 6
      const expected = expectedGarden(rule, maxLen)
      expect(shortestGardenOfEden(rule, maxLen)?.join('') ?? null, name).toBe(expected)
      if (expected) {
        expect(shortestGardenOfEden(rule, expected.length)?.join(''), name).toBe(expected)
        expect(shortestGardenOfEden(rule, expected.length - 1), name).toBeNull()
      }
    }
  })

  it('finds the first shortest orphan, stopping exactly at maxLen', () => {
    for (const [name, rule] of rules) {
      const maxLen = rule.k === 3 ? 3 : rule.n === 5 ? 5 : 6
      const expected = expectedOrphan(rule, maxLen)
      expect(shortestOrphan(rule, maxLen)?.join('') ?? null, name).toBe(expected)
      if (expected) {
        expect(shortestOrphan(rule, expected.length)?.join(''), name).toBe(expected)
        expect(shortestOrphan(rule, expected.length - 1), name).toBeNull()
      }
    }
  })
})

describe('surjectivity and injectivity', () => {
  // The 30 surjective and 6 reversible elementary rules are published results.
  const SURJECTIVE = new Set([
    15, 30, 45, 51, 60, 75, 85, 86, 89, 90, 101, 102, 105, 106, 120,
    135, 149, 150, 153, 154, 165, 166, 169, 170, 180, 195, 204, 210, 225, 240,
  ])
  const REVERSIBLE = new Set([15, 51, 85, 170, 204, 240])

  it('classifies all 256 elementary rules', () => {
    for (let code = 0; code < 256; code++) {
      expect(isSurjective(eca(code)), `W${code} surjective`).toBe(SURJECTIVE.has(code))
      expect(isInjective(eca(code)), `W${code} injective`).toBe(REVERSIBLE.has(code))
    }
  })

  const fromCells = (k: number, n: number, f: (cells: number[]) => number): TestRule =>
    ({ k, n, table: words(k, n).map(f) })

  it.each([
    ['a shift with a permuted state', fromCells(3, 3, ([, , c]) => (c + 1) % 3), true, true],
    ['the sum of the outer cells mod 3', fromCells(3, 3, ([a, , c]) => (a + c) % 3), true, false],
    ['a constant', fromCells(3, 3, () => 1), false, false],
    ['a far shift', fromCells(2, 5, (cells) => cells[4]), true, true],
    ['XOR of the outer cells', fromCells(2, 5, (cells) => cells[0] ^ cells[4]), true, false],
    ['AND of the outer cells', fromCells(2, 5, (cells) => cells[0] & cells[4]), false, false],
  ] as const)('%s', (_, rule, surjective, injective) => {
    expect(isSurjective(rule)).toBe(surjective)
    expect(isInjective(rule)).toBe(injective)
  })
})

describe('outer-cell sensitivity against direct enumeration', () => {
  function expectedSide(rule: TestRule, position: number): number {
    let total = 0
    let different = 0
    const all = words(rule.k, rule.n)
    const output = (cells: number[]) => rule.table[all.findIndex((word) => word.join() === cells.join())]
    for (const cells of all) {
      for (let v = cells[position] + 1; v < rule.k; v++) {
        const other = [...cells]
        other[position] = v
        total++
        if (output(cells) !== output(other)) different++
      }
    }
    return different / total
  }

  it.each([
    ['k=3 n=3', seededRule(3, 3, 31)],
    ['k=4 n=3', seededRule(4, 3, 32)],
    ['k=3 n=5', seededRule(3, 5, 33)],
    ['k=2 n=5', seededRule(2, 5, 34)],
  ])('%s', (_, rule) => {
    const z = edgeSensitivity(rule)
    expect(z.left).toBeCloseTo(expectedSide(rule, 0), 12)
    expect(z.right).toBeCloseTo(expectedSide(rule, rule.n - 1), 12)
  })
})

describe('listPreimages limits and dead ends', () => {
  it.each([
    ['ring walk', { k: 2, n: 3, table: new Array(8).fill(0) }, 6],
    ['window wider than the ring', { k: 2, n: 5, table: new Array(32).fill(0) }, 2],
    ['empty row', { k: 2, n: 3, table: new Array(8).fill(0) }, 0],
  ])('%s: a limit of zero or less lists nothing', (_, rule, length) => {
    expect(listPreimages(rule, new Uint8Array(length), 0)).toEqual([])
    expect(listPreimages(rule, new Uint8Array(length), -1)).toEqual([])
  })

  it('cuts off walks that cannot close, instead of trying all of them', () => {
    const row = new Uint8Array(60)
    row[59] = 1 // W0 never outputs 1, but only the last cell shows it.
    expect(listPreimages(eca(0), row, 8)).toEqual([])
  })
})
