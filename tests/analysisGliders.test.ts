// Tests for the "gliders" detector: clear elementary rules (extinction,
// identity, chaos, rule 110) plus option normalisation and result invariants.
import { describe, expect, it } from 'vitest'
import { codeToLocalRule } from '../src/utils/caMath'
import { detectGliders } from '../src/utils/analysis/gliders'
import type { GlidersOptions, GlidersResult, RuleParts } from '../src/types/ca'

const elementary = (code: number): RuleParts => ({
  stateCount: 2,
  mode: 'local',
  code: 0,
  localRule: codeToLocalRule(code, 2),
})

const glidersOptions = (overrides: Partial<GlidersOptions> = {}): GlidersOptions => ({
  width: 31,
  height: 12,
  blockWidth: 3,
  blockHeight: 1,
  maxPeriods: 3,
  minShift: 1,
  minMatches: 1,
  backgroundMin: 0,
  spaceshipRepeats: 2,
  spaceshipGap: 2,
  spaceshipStep: 1,
  spaceshipDetections: 2,
  condition: 'moving',
  init: 'single',
  ...overrides,
})

const noGliders = (): GlidersResult => ({
  hasGliders: false,
  matches: 0,
  bestShift: 0,
  bestDy: 0,
  bestX0: -1,
})

describe('analysis/gliders', () => {
  it('rule 0 extinguishes every initial pattern and finds no recurrence', () => {
    const result = detectGliders(elementary(0), glidersOptions({ condition: 'all' }))

    expect(result).toEqual(noGliders())
  })

  it('rule 204 repeats in place and counts under condition "all"', () => {
    const result = detectGliders(
      elementary(204),
      glidersOptions({ condition: 'all', minMatches: 1 })
    )

    expect(result.hasGliders).toBe(true)
    expect(result.matches).toBe(1)
    expect(result.bestShift).toBe(0)
    expect(result.bestDy).toBe(1)
    expect(result.bestX0).toBeGreaterThanOrEqual(0)
    expect(result.bestX0).toBeLessThanOrEqual(31 - 3)
  })

  it('caps the recurrence search at maxPeriods × blockHeight', () => {
    const result = detectGliders(
      elementary(204),
      glidersOptions({ condition: 'all', maxPeriods: 2, minMatches: 3 })
    )

    expect(result.hasGliders).toBe(false)
    expect(result.matches).toBe(2)
    expect(result.bestShift).toBe(0)
    expect(result.bestDy).toBe(2)
    expect(result.bestX0).toBeGreaterThanOrEqual(0)
  })

  it('rule 204 zero-shift recurrence does not satisfy the bidirectional condition', () => {
    const result = detectGliders(
      elementary(204),
      glidersOptions({ condition: 'bidirectional', minShift: 1 })
    )

    expect(result).toEqual(noGliders())
  })

  it.each([90, 30])('chaotic rule %d is rejected by the strict locality gate', (code) => {
    const result = detectGliders(
      elementary(code),
      glidersOptions({ condition: 'moving', backgroundMin: 100 })
    )

    expect(result).toEqual(noGliders())
  })

  it('normalises degenerate geometry and keeps rule-110 results well formed', () => {
    const degenerate = detectGliders(
      elementary(110),
      glidersOptions({
        condition: 'all',
        width: 1,
        height: 1,
        blockWidth: 0,
        blockHeight: 0,
        maxPeriods: 0,
        minShift: 0,
        minMatches: 0,
      })
    )
    expect(degenerate).toEqual(noGliders())

    const result = detectGliders(
      elementary(110),
      glidersOptions({ condition: 'all', width: 41, height: 20, maxPeriods: 6, minMatches: 2 })
    )

    expect(Number.isInteger(result.matches)).toBe(true)
    expect(result.matches).toBeGreaterThanOrEqual(0)
    expect(result.bestX0).toBeGreaterThanOrEqual(-1)
    expect(result.bestX0).toBeLessThanOrEqual(41 - 3)
    expect(result.bestDy).toBeGreaterThanOrEqual(0)
    expect(result.bestDy).toBeLessThanOrEqual(6)
    expect(Math.abs(result.bestShift)).toBeLessThanOrEqual(result.bestDy)
    if (result.hasGliders) {
      expect(result.matches).toBeGreaterThanOrEqual(2)
      expect(result.bestDy).toBeGreaterThanOrEqual(1)
      expect(result.bestX0).toBeGreaterThanOrEqual(0)
    }
  })
})
