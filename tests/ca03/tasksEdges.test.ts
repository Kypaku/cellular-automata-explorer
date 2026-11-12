// Result values and cost formulas of the panel tasks that the older tests never fixed, found by a mutation run.
// Every expected number is worked out by hand from the formula named beside it.
import { describe, expect, it } from 'vitest'
import { runBasins, runGardens, runMetrics, runPreimageCount, runPreimageList, runRelated, runSurjectivity } from '../../src/utils/ca03'

const eca = (code: number) => ({ k: 2, n: 3, table: Array.from({ length: 8 }, (_, p) => (code >> p) & 1) })
const zeros = (k: number, n: number) => ({ k, n, table: new Array<number>(k ** n).fill(0) })
/** The cost is checked before the table is read, so a large rule needs no table here. */
const unbuilt = (k: number, n: number) => ({ k, n, table: [] as number[] })

describe('runMetrics', () => {
  it('reports the last and the largest damage', () => {
    // W90 is linear: one flipped cell becomes 2^(ones in t) cells while the two fronts have not met.
    // 41 cells give 21 steps: t = 21 has three ones, and t = 15 is the largest with four.
    expect(runMetrics(eca(90), new Uint8Array(41)).damage).toMatchObject({ steps: 21, final: 8, max: 16, status: 'spreading' })
    expect(runMetrics(eca(0), new Uint8Array(8)).damage).toMatchObject({ steps: 4, final: 0, max: 1, status: 'dies' })
  })

  it.each([
    [2, 40, 2], [2, 39, null], [3, 90, 2], [3, 89, null], [2, 80, 3],
  ])('k=%i over %i cells: blocks of %s, each with about 10 samples', (k, length, L) => {
    expect(runMetrics(zeros(k, 3), new Uint8Array(length)).block?.L ?? null).toBe(L)
  })

  it('caps the damage run by its cost, 2 * steps * cells * n', () => {
    // Steps stop at 500. An all-zero rule ends the run at once, so the cases at the limit stay fast.
    expect(runMetrics(zeros(2, 5), new Uint8Array(10000)).damage).toMatchObject({ steps: 500, final: 0 })
    expect(runMetrics(zeros(2, 5), new Uint8Array(10001)).damage).toEqual({
      tooLarge: 'The run needs 5.0e+7 cell reads; the limit is 5.0e+7.',
    })
    expect(runMetrics(zeros(2, 3), new Uint8Array(20000)).damage).toEqual({
      tooLarge: 'The run needs 6.0e+7 cell reads; the limit is 5.0e+7.',
    })
  })
})

describe('costs', () => {
  it('surjectivity: V^2 * k^2 edges with V = k^(n-1)', () => {
    expect(runSurjectivity(zeros(3, 7))).toEqual({ surjective: false, injective: false }) // 3^14 = 4.8e6
    expect(runSurjectivity(unbuilt(6, 5))).toEqual({ // 6^10
      tooLarge: 'The pair graph has 6.0e+7 edges; the limit is 3.0e+7.',
    })
  })

  it('related rules: the canonical form costs 2 * k! * table', () => {
    const small = runRelated(zeros(5, 5)) // 2 * 120 * 3125 = 750000
    expect(small).toMatchObject({ canonicalNote: '' })
    expect('entries' in small && small.entries.map((entry) => entry.relation)).toContain('canonical')
    expect(runRelated(zeros(6, 5))).toMatchObject({ // 2 * 720 * 7776
      canonicalNote: 'The canonical form is not computed: it takes 1.1e+7 table writes.',
    })
  })

  it.each([
    // Below n - 1 cells the ring is walked by brute force: k^L * L * n.
    [7, 'This takes 6.3e+8 operations; the limit is 5.0e+8.'],
    // From n - 1 cells the pair graph is used: V^2 * k * L.
    [8, 'This takes 8.0e+17 operations; the limit is 5.0e+8.'],
  ])('preimages of %i cells', (length, tooLarge) => {
    const rule = unbuilt(10, 9)
    const row = new Uint8Array(length)
    expect(runPreimageCount(rule, row)).toEqual({ tooLarge })
    expect(runPreimageList(rule, row, 1)).toEqual({ tooLarge })
  })
})

describe('runGardens', () => {
  it('searches as far as the budget allows', () => {
    // Sum of m * 2^m up to M is (M-1) * 2^(M+1) + 2. The garden costs 32 per unit, the orphan 8,
    // so the budget of 2e8 stops them after 17 and 19.
    expect(runGardens(eca(0), null)).toEqual({
      garden: { word: '1', searchedTo: 17 },
      orphan: { word: '1', searchedTo: 19 },
    })
  })

  it('still looks for orphans when gardens are out of reach', () => {
    // k = 10, V = 10^4: one garden word costs 10 * 10^8 * 10; orphans cost 10^6, then 2 * 10^7, then 3 * 10^8.
    expect(runGardens(zeros(10, 5), null)).toEqual({
      garden: { word: null, searchedTo: 0, tooSmall: 'search budget too small for k=10, n=5' },
      orphan: { word: '1', searchedTo: 2 },
    })
  })

  it('gives up only when neither search can start', () => {
    expect(runGardens(unbuilt(36, 5), null)).toEqual({
      tooLarge: 'Even one-cell words cost more than 2.0e+8 operations.',
    })
  })
})

describe('runBasins', () => {
  it('sums up the basin table', () => {
    // W0 sends all 8 states to state 0, and 7 of them have no preimage.
    expect(runBasins(eca(0), 3, 4)).toMatchObject({
      L: 3,
      states: 8,
      basinCount: 1,
      gardenFraction: 7 / 8,
      maxTransient: 1,
      rows: [{ cycleLen: 1, size: 8, maxTransient: 1, gardenCount: 7, cycleHead: 0 }],
    })
  })

  it('draws up to 8192 states', () => {
    expect(runBasins(eca(0), 13, 4)).toMatchObject({ states: 8192, layouts: [{ cycle: [0] }] })
    expect(runBasins(eca(0), 14, 4)).toMatchObject({ states: 16384, layouts: null })
  })

  it('tabulates up to 2^22 states', { timeout: 60_000 }, () => {
    expect(runBasins(eca(0), 22, 4)).toMatchObject({ states: 2 ** 22, basinCount: 1, layouts: null })
    expect(runBasins(eca(0), 23, 4)).toEqual({
      tooLarge: 'A ring of 23 cells has 8.4e+6 states; the limit is about 4 million.',
    })
  })
})
