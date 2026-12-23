// Tests for the "gliders" detector (utils/analysis/gliders.ts): exact oracles on a lone
// moving cell (rules 184 and 170 from a single cell), the limits of every option, the
// ring, and the verdicts on well-known elementary rules from random starts.
import { describe, expect, it } from 'vitest'
import { GLIDERS_DEFAULTS } from '../src/constants/ca'
import { codeToLocalRule } from '../src/utils/caMath'
import { detectGliders, quietBackground, rowClusters, trackDrift } from '../src/utils/analysis/gliders'
import type { GlidersOptions, RuleParts } from '../src/types/ca'

const elementary = (code: number): RuleParts => ({
  stateCount: 2,
  mode: 'local',
  code,
  localRule: codeToLocalRule(code, 2),
})

// One car on an empty ring of 64 cells, followed over the last 40 of 60 rows.
const lone = (overrides: Partial<GlidersOptions> = {}): GlidersOptions => ({
  width: 64,
  height: 60,
  init: 'single',
  window: 40,
  starts: 5,
  votes: 3,
  minLength: 20,
  maxWidth: 4,
  gap: 1,
  minDrift: 2,
  condition: 'moving',
  ...overrides,
})

const random = (overrides: Partial<GlidersOptions> = {}): GlidersOptions => ({ ...GLIDERS_DEFAULTS, init: 'random', ...overrides })

describe('analysis/gliders: a lone moving cell', () => {
  it('rule 184 moves one cell right per step on a still background', () => {
    expect(detectGliders(elementary(184), lone())).toEqual({
      hasGliders: true, votes: 1, starts: 1, gliders: 1, speed: 1, foundAt: { start: 0, row: 20, cell: 51 }, backgroundPeriod: 1, backgroundShift: 0,
    })
  })

  it('rule 170 moves one cell left per step', () => {
    expect(detectGliders(elementary(170), lone())).toMatchObject({ hasGliders: true, gliders: 1, speed: -1 })
  })

  it('a single-cell start is tried once, whatever starts and votes say', () => {
    expect(detectGliders(elementary(184), lone({ starts: 9, votes: 9 }))).toMatchObject({ hasGliders: true, votes: 1, starts: 1 })
  })

  it('follows the cell across the edge of the ring', () => {
    // On 48 cells the car, started at cell 24, crosses the edge at row 24, inside the
    // 40 rows searched; its track must not break.
    expect(detectGliders(elementary(184), lone({ width: 48, minLength: 40 }))).toMatchObject({ hasGliders: true, gliders: 1, speed: 1 })
  })

  it('minLength accepts the whole window and rejects one row more', () => {
    expect(detectGliders(elementary(184), lone({ minLength: 40 })).hasGliders).toBe(true)
    expect(detectGliders(elementary(184), lone({ minLength: 41 })).hasGliders).toBe(false)
  })

  it('maxWidth: the defects of a moving cell span its old and new place, two cells', () => {
    expect(detectGliders(elementary(184), lone({ maxWidth: 2 })).hasGliders).toBe(true)
    expect(detectGliders(elementary(184), lone({ maxWidth: 1 })).hasGliders).toBe(false)
  })

  it('minDrift: the car moves 39 cells in 40 rows', () => {
    expect(detectGliders(elementary(184), lone({ minDrift: 39 })).hasGliders).toBe(true)
    expect(detectGliders(elementary(184), lone({ minDrift: 40 })).hasGliders).toBe(false)
  })

  it('condition "all" also accepts a structure that does not drift far enough', () => {
    expect(detectGliders(elementary(184), lone({ minDrift: 1000 })).hasGliders).toBe(false)
    expect(detectGliders(elementary(184), lone({ minDrift: 1000, condition: 'all' })).hasGliders).toBe(true)
  })

  it('condition "bidirectional" needs gliders going both ways', () => {
    expect(detectGliders(elementary(184), lone({ condition: 'bidirectional' })).hasGliders).toBe(false)
  })

  it('a three-state cell that changes colour every step is still one glider', () => {
    // new(x) = 0 if left == 0, otherwise 3 - left: the seed moves right, 1 -> 2 -> 1.
    const alternating: RuleParts = { stateCount: 3, mode: 'local', code: 0, localRule: '000000000222222222111111111' }
    expect(detectGliders(alternating, lone())).toMatchObject({ hasGliders: true, gliders: 1, speed: 1 })
  })

  it('a still cell (rule 204) and an empty row (rule 0) have no gliders', () => {
    for (const code of [0, 204]) {
      expect(detectGliders(elementary(code), lone({ condition: 'all' }))).toMatchObject({ hasGliders: false, gliders: 0, speed: 0 })
    }
  })

  it('normalises degenerate geometry', () => {
    const result = detectGliders(elementary(110), lone({ width: 1, height: 1, window: 0, minLength: 0, maxWidth: 0, gap: -1, minDrift: 0 }))
    expect(result).toMatchObject({ hasGliders: false, votes: 0, starts: 1, gliders: 0 })
  })
})

describe('analysis/gliders: helpers', () => {
  it('trackDrift: a steady motion counts in full, whatever its length', () => {
    for (const n of [2, 3, 20, 21]) {
      expect(trackDrift(Array.from({ length: n }, (_, i) => 5 + i / 2))).toBeCloseTo((n - 1) / 2)
      expect(trackDrift(Array.from({ length: n }, (_, i) => -i))).toBeCloseTo(1 - n)
    }
    expect(trackDrift([7])).toBe(0)
  })

  it('trackDrift: a structure that ends up beside its start but stays in place does not move', () => {
    // A wide patch shrinks to one side in two rows, then stands still for 38.
    expect(trackDrift([0, 4, ...Array(38).fill(8)])).toBeLessThan(2)
    // A zigzag of eight cells cut off at its far end.
    const zigzag = Array.from({ length: 41 }, (_, i) => Math.abs(((i + 8) % 16) - 8))
    expect(Math.abs(trackDrift(zigzag))).toBeLessThan(3)
    // The ends and the halves disagree about the direction.
    expect(trackDrift([0, 9, 9, 9, 1, 1, 1, 1])).toBe(0)
  })

  it('rowClusters joins defects across up to `gap` background cells, also across the edge', () => {
    const row = Uint8Array.from([1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1])
    expect(rowClusters(row, 3)).toEqual([{ a: 5, w: 2 }, { a: 12, w: 6 }])
    expect(rowClusters(row, 2)).toEqual([{ a: 5, w: 2 }, { a: 12, w: 1 }, { a: 16, w: 2 }])
    expect(rowClusters(new Uint8Array(6), 3)).toEqual([])
    expect(rowClusters(Uint8Array.from([1, 1, 0, 1, 1, 1]), 3)).toEqual([{ a: 0, w: 6 }])
  })

  it('quietBackground prefers a still background that fits almost as well', () => {
    // A lone cell moving right: moving with it explains every cell, standing still
    // misses 2 of 64 cells per row (3 %), within the 5 % preference.
    const rows = Array.from({ length: 10 }, (_, y) => {
      const row = new Uint8Array(64)
      row[10 + y] = 1
      return row
    })
    expect(quietBackground(rows, 2, 64, 2, 1)).toEqual({ residual: 2 / 64, period: 1, shift: 0 })
    // A dense row moving as a whole has no still background close to it.
    const first = Uint8Array.from({ length: 64 }, (_, x) => ((x * 7919) % 13) % 2)
    const dense = Array.from({ length: 10 }, (_, y) => Uint8Array.from({ length: 64 }, (_, x) => first[(x - y + 64) % 64]))
    expect(quietBackground(dense, 2, 64, 2, 1)).toEqual({ residual: 0, period: 1, shift: 1 })
  })
})

describe('analysis/gliders: elementary rules from random starts (default options)', () => {
  it.each([54, 110])('class 4 rule %i has gliders', (code) => {
    const result = detectGliders(elementary(code), random())
    expect(result.hasGliders).toBe(true)
    expect(result.votes).toBe(3)
    expect(result.starts).toBeGreaterThanOrEqual(3)
    expect(result.starts).toBeLessThanOrEqual(5)
  })

  it.each([18, 22, 30, 45, 60, 90, 106, 105, 150])('chaotic rule %i has none, and the vote stops after 3 starts', (code) => {
    expect(detectGliders(elementary(code), random())).toMatchObject({ hasGliders: false, votes: 0, starts: 3, gliders: 0, speed: 0, foundAt: null })
  })

  // A wall between two different areas that runs across the field and is gone by step 150.
  it.each([11, 52])('totalistic 5-cell code %i: a moving wall early in the run counts', (code) => {
    const parts: RuleParts = { stateCount: 2, mode: 'totalistic', code, localRule: '', neighborhood: 5 }
    expect(detectGliders(parts, random())).toMatchObject({ hasGliders: true, votes: 3 })
    expect(detectGliders(parts, random({ window: 300 })).hasGliders).toBe(false)
  })

  it('rule 184 from a random start: the jam moves against the traffic', () => {
    expect(detectGliders(elementary(184), random())).toMatchObject({ hasGliders: true })
  })
})
