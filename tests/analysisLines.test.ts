// Tests for the "lines" analysis (analysis/lines): full-height vertical and
// diagonal pattern streaks in a space-time diagram, the temporal-period
// sub-scan (maxPeriod) and the normalisation of LinesOptions.
import { describe, expect, it } from 'vitest'
import { codeToLocalRule } from '../src/utils/caMath'
import { detectLines } from '../src/utils/analysis/lines'
import type { LinesOptions, RuleParts } from '../src/types/ca'

/** An elementary (2-state, radius-1) rule as local-mode RuleParts. */
const elementary = (code: number): RuleParts => ({
  stateCount: 2,
  mode: 'local',
  code,
  localRule: codeToLocalRule(code, 2),
})

const base: LinesOptions = {
  width: 33,
  height: 24,
  init: 'single',
  cutTop: 0,
  minBlock: 1,
  maxBlock: 1,
  blockStep: 1,
  lineCount: 1,
  ignoreBackground: true,
}

const opts = (over: Partial<LinesOptions> = {}): LinesOptions => ({ ...base, ...over })

describe('detectLines (analysis/lines)', () => {
  it('rule 204 (identity) from a single seed: exactly one vertical line', () => {
    expect(detectLines(elementary(204), opts())).toEqual({
      hasLines: true,
      direction: 'vertical',
      lineCount: 1,
      blockSize: 1,
      period: 1,
    })
  })

  it('rule 204 from a random row: many vertical lines, found at the smallest M', () => {
    const r = detectLines(elementary(204), opts({ width: 64, height: 40, init: 'random', lineCount: 2 }))
    expect(r.hasLines).toBe(true)
    expect(r.direction).toBe('vertical')
    expect(r.lineCount).toBeGreaterThanOrEqual(2)
    expect(r.lineCount).toBeLessThanOrEqual(64)
    expect(r.blockSize).toBe(1)
    expect(r.period).toBe(1)
  })

  it('ignoreBackground: false also counts the constant background columns', () => {
    const all = detectLines(elementary(204), opts({ width: 12, height: 16, ignoreBackground: false }))
    expect(all.hasLines).toBe(true)
    expect(all.direction).toBe('vertical')
    expect(all.lineCount).toBe(12) // every column of an identity run is constant
    const skipped = detectLines(elementary(204), opts({ width: 12, height: 16 }))
    expect(skipped.lineCount).toBe(1) // default skips the 11 background columns
  })

  it('rule 0 extinguishes everything: no lines at any M up to maxBlock', () => {
    expect(detectLines(elementary(0), opts({ maxBlock: 3 }))).toEqual({
      hasLines: false,
      direction: null,
      lineCount: 0,
      blockSize: 3,
      period: 1,
    })
  })

  it('rule 90 from a single seed: the gasket edges form diagonal lines', () => {
    const r = detectLines(elementary(90), opts({ width: 129, height: 48 }))
    expect(r.hasLines).toBe(true)
    expect(r.direction).toBe('diagonal')
    // the live set is one 8-connected gasket; two components if the diagram
    // omits the seed row itself — the exact count depends on that convention
    expect(r.lineCount).toBeGreaterThanOrEqual(1)
    expect(r.lineCount).toBeLessThanOrEqual(2)
    expect(r.period).toBe(1)
    expect(r.blockSize).toBe(1)
  })

  it('rule 30 from a single seed: only the expanding envelope is a line', () => {
    expect(detectLines(elementary(30), opts({ width: 129, height: 48 }))).toEqual({
      hasLines: true,
      direction: 'diagonal',
      lineCount: 1,
      blockSize: 1,
      period: 1,
    })
    // a single streak cannot meet a threshold of two
    const strict = detectLines(elementary(30), opts({ width: 129, height: 48, lineCount: 2 }))
    expect(strict.hasLines).toBe(false)
    expect(strict.lineCount).toBe(1)
    expect(strict.direction).toBe('diagonal')
  })

  it('rule 51 (global complement blink): the zig-zag reads as one diagonal line at p = 1', () => {
    expect(detectLines(elementary(51), opts({ width: 21, height: 24 }))).toEqual({
      hasLines: true,
      direction: 'diagonal',
      lineCount: 1,
      blockSize: 1,
      period: 1,
    })
  })

  it('rule 51 random: the blink is invisible at maxPeriod 1, vertical at period 2', () => {
    const o = { width: 64, height: 40, init: 'random' as const, lineCount: 12 }
    const plain = detectLines(elementary(51), opts(o))
    expect(plain.hasLines).toBe(false) // every column alternates: no constant colour anywhere
    const blinking = detectLines(elementary(51), opts({ ...o, maxPeriod: 2 }))
    expect(blinking.hasLines).toBe(true)
    expect(blinking.direction).toBe('vertical')
    expect(blinking.period).toBe(2)
    expect(blinking.lineCount).toBeGreaterThanOrEqual(12)
    expect(blinking.lineCount).toBeLessThanOrEqual(32) // minority half of the columns
  })

  it('normalizes degenerate options instead of trusting them', () => {
    // height 1 → fewer than two block-rows → nothing analysable at any M
    expect(detectLines(elementary(204), opts({ height: 1, maxBlock: 4 }))).toEqual({
      hasLines: false,
      direction: null,
      lineCount: 0,
      blockSize: 4,
      period: 1,
    })
    // maxBlock is raised up to minBlock
    expect(detectLines(elementary(0), opts({ minBlock: 7, maxBlock: 2, height: 6 })).blockSize).toBe(7)
    // blockStep is clamped to ≥ 1, so M visits 1 and 5 only
    expect(detectLines(elementary(0), opts({ maxBlock: 6, blockStep: 4 })).blockSize).toBe(5)
    // lineCount is clamped to ≥ 1
    expect(detectLines(elementary(204), opts({ lineCount: 0 })).hasLines).toBe(true)
    // fractional width/height are floored, not rejected
    const frac = detectLines(elementary(204), opts({ width: 17.5, height: 20.9 }))
    expect(frac.hasLines).toBe(true)
    expect(frac.direction).toBe('vertical')
  })

  it('caps cutTop at 90%: the kept tail of an identity run still holds its line', () => {
    const r = detectLines(elementary(204), opts({ width: 33, height: 40, cutTop: 100 }))
    expect(r.hasLines).toBe(true)
    expect(r.direction).toBe('vertical')
    expect(r.lineCount).toBe(1)
  })
})
