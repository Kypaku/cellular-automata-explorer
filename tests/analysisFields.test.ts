// Tests for the "fields" analysis: tiling the space-time diagram into
// shift-invariant patches and flagging rules whose dominant patch class
// covers a configurable share of non-uniform blocks.
import { describe, expect, it } from 'vitest'
import { codeToLocalRule } from '../src/utils/caMath'
import { detectFields } from '../src/utils/analysis/fields'
import type { FieldsOptions, FieldsResult, RuleParts } from '../src/types/ca'

/** An elementary (2-state, neighborhood 3) rule as local RuleParts. */
const elementary = (code: number): RuleParts => ({
  stateCount: 2,
  mode: 'local',
  code,
  localRule: codeToLocalRule(code, 2),
})

const opts = (over: Partial<FieldsOptions> = {}): FieldsOptions => ({
  width: 8,
  height: 8,
  blockWidth: 2,
  blockHeight: 2,
  minPercent: 100,
  init: 'single',
  ...over,
})

const run = (code: number, over: Partial<FieldsOptions> = {}): FieldsResult =>
  detectFields(elementary(code), opts(over))

/** Counting invariants that must hold whatever the rule produced. */
const expectConsistent = (r: FieldsResult, minPercent: number): void => {
  expect(r.totalBlocks).toBeGreaterThanOrEqual(0)
  expect(r.dominantCount).toBeLessThanOrEqual(r.totalBlocks)
  expect(r.distinctBlocks).toBeLessThanOrEqual(r.totalBlocks)
  if (r.totalBlocks > 0) {
    expect(r.dominantCount).toBeGreaterThanOrEqual(1)
    expect(r.dominantFraction).toBeCloseTo(r.dominantCount / r.totalBlocks)
  } else {
    expect(r.dominantFraction).toBe(0)
  }
  expect(r.hasFields).toBe(
    r.totalBlocks >= 2 && r.dominantCount >= 2 && r.dominantFraction * 100 >= minPercent,
  )
}

describe('detectFields — option normalization', () => {
  it('floors fractional sizes to the same result as integer sizes', () => {
    const exact = run(30, { init: 'random', minPercent: 40 })
    const fractional = run(30, {
      init: 'random',
      minPercent: 40,
      width: 8.9,
      height: 8.9,
      blockWidth: 2.9,
      blockHeight: 2.9,
    })
    expect(fractional).toEqual(exact)
  })

  it('clamps minPercent into [0, 100]', () => {
    expect(run(204, { minPercent: -50 })).toEqual(run(204, { minPercent: 0 }))
    expect(run(204, { minPercent: 250 })).toEqual(run(204, { minPercent: 100 }))
    expect(run(204, { minPercent: 100 }).hasFields).toBe(true)
  })

  it('treats an unknown init mode as random', () => {
    const bogus = detectFields(elementary(30), {
      ...opts(),
      init: 'weird' as unknown as FieldsOptions['init'],
      minPercent: 50,
    })
    expect(bogus).toEqual(run(30, { init: 'random', minPercent: 50 }))
  })

  it('clamps tiny sizes instead of throwing', () => {
    const r = run(30, { width: 0, height: 0, blockWidth: 0, blockHeight: 0, init: 'random', minPercent: 50 })
    expectConsistent(r, 50)
  })

  it('caps blockWidth at width, so one lone block can never flag fields', () => {
    const r = run(30, { width: 4, height: 2, blockWidth: 99, blockHeight: 2, init: 'random', minPercent: 0 })
    expect(r.totalBlocks).toBeLessThanOrEqual(1)
    expect(r.hasFields).toBe(false)
  })

  it('ignores leftover cells that do not fill a whole block', () => {
    // width 8 with blockWidth 3 → only 2 full block columns; rule 0 leaves
    // at most the initial row non-uniform, i.e. only its first block-row.
    const r = run(0, { blockWidth: 3, init: 'random', minPercent: 0 })
    expect(r.totalBlocks).toBeLessThanOrEqual(2)
  })
})

describe('detectFields — clear rules', () => {
  it('rule 0 kills everything: at most the seed block is ever considered', () => {
    const r = run(0)
    expect(r.totalBlocks).toBeLessThanOrEqual(1)
    expect(r.hasFields).toBe(false)
    expectConsistent(r, 100)
  })

  it('rule 204 (identity) repeats the seed block as one dominant class', () => {
    // Every row is the initial single-seed row, so each block-row has exactly
    // one non-uniform block (the seed column) and all four are identical.
    expect(run(204)).toEqual({
      hasFields: true,
      dominantCount: 4,
      dominantFraction: 1,
      distinctBlocks: 1,
      totalBlocks: 4,
    })
  })

  it('requires two blocks even when the single block covers 100%', () => {
    const r = run(204, { height: 2, minPercent: 0 })
    expect(r.totalBlocks).toBe(1)
    expect(r.dominantCount).toBe(1)
    expect(r.dominantFraction).toBe(1)
    expect(r.hasFields).toBe(false)
  })

  it('rule 170 (pure shift): a drifting diagonal collapses into at most two classes', () => {
    // The seed moves one cell left per row. Consecutive rows land in the same
    // 2-wide block (one rotation class) or in two blocks (top-live/bottom-live
    // classes), depending on seed parity — 4 dominant repeats either way.
    const r = run(170, { minPercent: 50 })
    expect(r.hasFields).toBe(true)
    expect(r.dominantCount).toBe(4)
    expect([4, 8]).toContain(r.totalBlocks)
    expect([1, 2]).toContain(r.distinctBlocks)
    expectConsistent(r, 50)
  })

  it('rule 51 (NOT center): alternating texture dominates exactly 12 of 16 blocks', () => {
    // Rows alternate seed-row / all-ones-except-seed: every far block becomes
    // the same [0,0;1,1] class (12 blocks) plus one diagonal class per row.
    const r = run(51)
    expect(r.totalBlocks).toBe(16)
    expect(r.dominantCount).toBe(12)
    expect(r.distinctBlocks).toBe(2)
    expect(run(51, { minPercent: 75 }).hasFields).toBe(true)
    expect(run(51, { minPercent: 76 }).hasFields).toBe(false)
  })

  it('rule 90 from a single seed stays inside the invariants', () => {
    const r = run(90, { minPercent: 100 })
    expect(r.totalBlocks).toBeGreaterThanOrEqual(1)
    expect(r.totalBlocks).toBeLessThanOrEqual(16)
    expectConsistent(r, 100)
  })

  it('rules 30 and 110 keep the invariants and stay non-empty', () => {
    for (const code of [30, 110]) {
      const r = run(code, { minPercent: 60 })
      expect(r.totalBlocks).toBeGreaterThanOrEqual(1)
      expectConsistent(r, 60)
    }
  })

  it('returns identical output for identical input (seeded randomness)', () => {
    expect(run(30, { init: 'random', minPercent: 30 })).toEqual(run(30, { init: 'random', minPercent: 30 }))
  })

  it('accepts totalistic parts unchanged', () => {
    const paritySum: RuleParts = {
      stateCount: 2,
      mode: 'totalistic',
      code: 10, // digit table [0,1,0,1]: next = neighbour-sum parity
      localRule: '',
      neighborhood: 3,
      depth: 1,
    }
    const r = detectFields(paritySum, opts({ minPercent: 40 }))
    expect(r.totalBlocks).toBeGreaterThanOrEqual(1)
    expectConsistent(r, 40)
  })
})
