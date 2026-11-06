import { describe, it, expect } from 'vitest'
import { countPreimages, listPreimages, shortestGardenOfEden, shortestOrphan, zParameter } from '../../src/utils/ca03/inverse'
import { isSurjective, isInjective } from '../../src/utils/ca03/inverse'
// Project table index: 4l + 2c + r.
const eca = (c: number) => ({ k: 2, n: 3, D: 1 as const, mode: 'local' as const, table: Array.from({ length: 8 }, (_, p) => (c >> p) & 1) })
const row = (s: string) => Uint8Array.from(s, (ch) => +ch)
// Centered ring evolution.
const step = (c: number, x: Uint8Array) => { const L = x.length; return Uint8Array.from(x, (_, j) => (c >> (4 * x[(j - 1 + L) % L] + 2 * x[j] + x[(j + 1) % L])) & 1) }
describe('caInverse', () => {
  it('identity 204: one preimage equal to the target', () => {
    expect(countPreimages(eca(204), row('0110100'))).toBe(1)
    expect(Array.from(listPreimages(eca(204), row('0110100'), 5)[0])).toEqual([0, 1, 1, 0, 1, 0, 0])
  })
  it('rule 0: zeros have 2^L preimages, others none', () => {
    expect(countPreimages(eca(0), row('000000'))).toBe(64)
    expect(countPreimages(eca(0), row('000100'))).toBe(0)
  })
  it('count = brute force; listed preimages really map to row (30, 110, 90, 54; L=7)', () => {
    for (const c of [30, 110, 90, 54]) {
      const L = 7, cnt = new Map<string, number>()
      for (let x = 0; x < 1 << L; x++) { const xs = Uint8Array.from({ length: L }, (_, i) => (x >> i) & 1); const y = step(c, xs).join(''); cnt.set(y, (cnt.get(y) ?? 0) + 1) }
      for (const y of ['0000000', '1010010', '1111111', '0110001', '1101100']) {
        const want = cnt.get(y) ?? 0
        expect(countPreimages(eca(c), row(y))).toBe(want)
        const ps = listPreimages(eca(c), row(y), 1000)
        expect(ps.length).toBe(want)
        expect(new Set(ps.map((p) => p.join(''))).size).toBe(want)
        for (const p of ps) expect(step(c, p).join('')).toBe(y)
      }
    }
  })
  it('ring GoE: rule 30 has a length-1 one ("1"), 204 has none', () => {
    expect(Array.from(shortestGardenOfEden(eca(30), 4)!)).toEqual([1])
    expect(shortestGardenOfEden(eca(204), 6)).toBeNull()
  })
  it('orphans: 110 has one, surjective 30/90/204 do not; brute-force check', () => {
    const o = shortestOrphan(eca(110), 12)
    expect(o).not.toBeNull()
    const m = o!.length
    for (let x = 0; x < 1 << (m + 2); x++) { // нет предка длины m+2
      const xs = Uint8Array.from({ length: m + 2 }, (_, i) => (x >> i) & 1)
      const y = Array.from({ length: m }, (_, j) => (110 >> (4 * xs[j] + 2 * xs[j + 1] + xs[j + 2])) & 1).join('')
      expect(y).not.toBe(o!.join(''))
    }
    for (const c of [30, 90, 204]) expect(shortestOrphan(eca(c), 10)).toBeNull()
  })
  it('surjective/injective', () => {
    expect(isSurjective(eca(30))).toBe(true); expect(isSurjective(eca(90))).toBe(true)
    expect(isSurjective(eca(110))).toBe(false); expect(isInjective(eca(90))).toBe(false)
    expect(isInjective(eca(204))).toBe(true); expect(isInjective(eca(170))).toBe(true)
    expect(isSurjective(eca(0))).toBe(false); expect(isInjective(eca(30))).toBe(false)
  })
  it('Z: 30 -> {1, 0.5}, 110 -> {0.25, 0.75}, 90 -> {1, 1}', () => {
    expect(zParameter(eca(30))).toEqual({ left: 1, right: 0.5 })
    expect(zParameter(eca(110))).toEqual({ left: 0.25, right: 0.75 })
    expect(zParameter(eca(90))).toEqual({ left: 1, right: 1 })
  })
  it('one-cell neighborhoods and the empty row keep counts and lists consistent', () => {
    const rule = { k: 3, n: 1, table: [2, 0, 1] }
    const target = Uint8Array.from([0, 1, 2, 0])
    expect(countPreimages(rule, target)).toBe(1)
    expect(listPreimages(rule, target, 10)).toEqual([Uint8Array.from([1, 2, 0, 1])])
    expect(isSurjective(rule)).toBe(true)
    expect(isInjective(rule)).toBe(true)
    expect(shortestOrphan(rule, 4)).toBeNull()
    expect(countPreimages(rule, new Uint8Array())).toBe(1)
    expect(listPreimages(rule, new Uint8Array(), 1)).toEqual([new Uint8Array()])
    expect(listPreimages(rule, target, 0)).toEqual([])
    expect(countPreimages({ k: 2, n: 1, table: [0, 0] }, row('0000'))).toBe(16)
  })
  it('short rings and windows wider than a ring agree with direct centered enumeration', () => {
    const rule = { k: 2, n: 5, table: Array.from({ length: 32 }, (_, p) => (p >> 4 & 1) ^ (p & 1)) }
    for (const length of [1, 2, 3, 4]) {
      const images = new Map<string, string[]>()
      for (let index = 0; index < 2 ** length; index++) {
        const x = Uint8Array.from({ length }, (_, j) => index >> j & 1)
        const y = x.map((_, j) => x[((j - 2) % length + length) % length] ^ x[(j + 2) % length]).join('')
        images.set(y, [...(images.get(y) ?? []), x.join('')])
      }
      for (let index = 0; index < 2 ** length; index++) {
        const target = Uint8Array.from({ length }, (_, j) => index >> j & 1)
        const expected = images.get(target.join('')) ?? []
        expect(countPreimages(rule, target)).toBe(expected.length)
        expect(listPreimages(rule, target, 2 ** length).map(p => p.join('')).sort()).toEqual(expected.sort())
      }
    }
  })
  it('returns the lexicographically first shortest orphan, checked independently', () => {
    for (const code of [110, 124]) {
      let expected: string | null = null
      for (let length = 1; length <= 8 && expected === null; length++) {
        const images = new Set<string>()
        for (let index = 0; index < 2 ** (length + 2); index++) {
          const x = Uint8Array.from({ length: length + 2 }, (_, j) => index >> j & 1)
          images.add(Array.from({ length }, (_, j) => code >> (4 * x[j] + 2 * x[j + 1] + x[j + 2]) & 1).join(''))
        }
        for (let index = 0; index < 2 ** length; index++) {
          const word = index.toString(2).padStart(length, '0')
          if (!images.has(word)) { expected = word; break }
        }
      }
      expect(expected).not.toBeNull()
      expect(shortestOrphan(eca(code), 8)?.join('')).toBe(expected)
    }
  })
  it('reports counts outside the safe integer range as Infinity', () => {
    expect(countPreimages(eca(0), new Uint8Array(52))).toBe(2 ** 52)
    expect(countPreimages(eca(0), new Uint8Array(53))).toBe(Infinity)
  })
})

describe('listPreimages on a long ring', () => {
  it('does not explode on dead ends and returns true preimages', () => {
    const rule = { k: 2, n: 3, table: Array.from({ length: 8 }, (_, p) => (110 >> p) & 1) }
    let seed = 5; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) >> 8
    const x = Uint8Array.from({ length: 2001 }, () => rnd() & 1)
    const L = x.length
    const y = Uint8Array.from(x, (_, j) => rule.table[4 * x[(j + L - 1) % L] + 2 * x[j] + x[(j + 1) % L]])
    const start = Date.now()
    const found = listPreimages(rule, y, 8)
    expect(Date.now() - start).toBeLessThan(3000)
    expect(found.length).toBeGreaterThan(0)
    for (const f of found) {
      const image = Uint8Array.from(f, (_, j) => rule.table[4 * f[(j + L - 1) % L] + 2 * f[j] + f[(j + 1) % L]])
      expect(Array.from(image)).toEqual(Array.from(y))
    }
  })
})
