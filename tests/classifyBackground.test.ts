// Regression tests for the background-aware class test and the late-reference glider
// test (December 2026). Before: a flickering or shifting background read as chaos, so
// no rule (110, 54, 3-colour 914) was ever Complex and shifting stripes were Chaotic;
// gliders were looked for in the random first row, so transients of rules that die
// out counted as gliders. Every rule here is evolved with the default parameters.
import { describe, expect, it } from 'vitest'
import { ANALYSIS_DEFAULTS, GLIDERS_DEFAULTS } from '../src/constants/ca'
import { backgroundResidual, classifyRule, defectCoverage, shiftedPeriod } from '../src/utils/analysis/classify'
import { evolveRows } from '../src/utils/analysis/evolve'
import { detectGliders } from '../src/utils/analysis/gliders'
import { codeToLocalRule } from '../src/utils/caMath'
import type { AnalysisInitMode, RuleParts } from '../src/types/ca'

const eca = (code: number): RuleParts => ({ stateCount: 2, mode: 'local', code, localRule: codeToLocalRule(code, 2) })
const tot3 = (code: number): RuleParts => ({ stateCount: 3, mode: 'totalistic', code, localRule: '' })
const classify = (parts: RuleParts, init: AnalysisInitMode = 'random') => classifyRule(parts, { ...ANALYSIS_DEFAULTS, init })
const gliders = (parts: RuleParts, init: AnalysisInitMode = 'random') => detectGliders(parts, { ...GLIDERS_DEFAULTS, init })
const rows = (...r: number[][]) => r.map((x) => Uint8Array.from(x))

describe('class test: what worked before still works', () => {
  // Wolfram class 3 rules and their symmetric twins stay Chaotic: their defects fill space.
  it.each([18, 22, 30, 45, 60, 90, 105, 122, 126, 146, 150, 129, 161, 182, 183])('elementary %i stays Chaotic', (code) => {
    const r = classify(eca(code))
    expect(r.tag).toBe('Chaotic')
    expect(r.stats.defectCoverage).toBeGreaterThanOrEqual(0.85)
  })

  it.each([588])('3-colour %i stays Chaotic', (code) => {
    expect(classify(tot3(code)).tag).toBe('Chaotic')
  })

  // From a single cell class-3 rules draw nested triangles; the old verdict is kept.
  it.each([18, 22, 90, 126, 146, 150])('elementary %i from a single cell stays Chaotic', (code) => {
    expect(classify(eca(code), 'single').tag).toBe('Chaotic')
  })

  it.each([
    [0, 'Dead'], [254, 'Dead'], [232, 'Fixed'], [4, 'Fixed'], [73, 'Periodic'],
  ])('elementary %i keeps %s', (code, tag) => {
    expect(classify(eca(code as number)).tag).toBe(tag)
  })
})

describe('class test: rows that move sideways', () => {
  // The number of cells of every colour is constant: up to version 0.6.2 these had a class of their own, Stable.
  it.each([2, 14, 57, 142, 170, 184])('elementary %i is Periodic from every start', (code) => {
    const r = classify(eca(code))
    expect(r).toMatchObject({ tag: 'Periodic', stats: { reason: 'shifted-cycle', residual: 0 } })
    expect(r.stats.backgroundShift).not.toBe(0)
  })

  it.each([2, 170, 184])('the lone moving cell of elementary %i is Periodic, not Complex', (code) => {
    expect(classify(eca(code), 'single').tag).toBe('Periodic')
  })
})

describe('class test: fixed verdicts', () => {
  // Wolfram class 4: particles on a periodic background (54: period 4, 110: period 7).
  it.each([54, 110, 124, 137, 147, 193])('elementary %i is Complex', (code) => {
    const r = classify(eca(code))
    expect(r.tag).toBe('Complex')
    expect(r.stats.residual).toBeGreaterThan(0)
    expect(r.stats.defectCoverage).toBeLessThan(0.85)
  })

  // Rules whose background flickers with period 3 and moves one cell, with sparse particles.
  it.each([914, 1061])('3-colour %i is Complex, not Chaotic', (code) => {
    const r = classify(tot3(code))
    expect(r.tag).toBe('Complex')
    expect(r.stats.backgroundPeriod).toBe(3)
    expect(Math.abs(r.stats.backgroundShift!)).toBe(1)
    expect(r.stats.residual).toBeLessThan(0.05)
  })

  // Shifting stripes change every cell each step but repeat exactly with a shift.
  it.each([
    [15, 2], [3, 2], [154, 16], [26, 16],
  ])('elementary %i is Periodic with period %i (shifted cycle)', (code, period) => {
    const r = classify(eca(code))
    expect(r.tag).toBe('Periodic')
    expect(r.stats.reason).toBe('shifted-cycle')
    expect(r.stats.period).toBe(period)
    // Check the claimed cycle on the diagram itself.
    const W = ANALYSIS_DEFAULTS.width
    const H = ANALYSIS_DEFAULTS.height
    const { rows: diagram } = evolveRows(eca(code), { width: W, height: H, keep: H, init: 'random' })
    const s = r.stats.backgroundShift!
    for (let y = H - Math.floor(H / 3); y < H; y++) {
      for (let x = 0; x < W; x++) expect(diagram[y][x]).toBe(diagram[y - period][(((x - s) % W) + W) % W])
    }
  })
})

describe('background helpers', () => {
  it('shiftedPeriod finds a moving stripe and rejects a broken one', () => {
    const moving = rows([1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [1, 0, 0, 0])
    expect(shiftedPeriod(moving, 1, 4, 3, 1)).toEqual({ period: 1, shift: 1 })
    const broken = rows([1, 0, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0])
    expect(shiftedPeriod(broken, 1, 4, 1, 1)).toBeNull()
  })

  it('backgroundResidual measures the cells off a flickering background', () => {
    // Period-2 flicker with one extra cell in the last row: 1 of 12 window cells differs.
    const flicker = rows([1, 1, 1, 1], [0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [1, 1, 1, 0])
    // Uniform rows match under any shift, so only the period is pinned down.
    expect(backgroundResidual(flicker, 2, 4, 2, 1)).toMatchObject({ residual: 1 / 12, period: 2 })
  })

  it('defectCoverage counts cells near a defect on the ring', () => {
    const background = rows([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    // One defect at x = 0; reach 2 covers x = 8, 9, 0, 1, 2.
    expect(defectCoverage(background, 1, 10, 1, 0, 2)).toBe(0.5)
    expect(defectCoverage(background, 1, 10, 1, 0, 0)).toBe(0.1)
  })

  it('a window with no earlier row keeps the flux verdict', () => {
    // H = 8 is the minimum window: nothing to compare it with, so Chaotic stays.
    const r = classifyRule(eca(110), { width: 64, height: 8, init: 'random' })
    expect(r.tag).toBe('Chaotic')
    expect(r.stats.residual).toBeUndefined()
  })
})

describe('glider test: only gliders that last', () => {
  // These rules die out or freeze; an early version counted their first random row
  // drifting for a few steps as gliders.
  it.each([40, 72, 96, 128, 136, 160, 168, 192, 224, 234, 248, 252])('elementary %i (dies or freezes) has no gliders', (code) => {
    expect(['Dead', 'Fixed']).toContain(classify(eca(code)).tag)
    expect(gliders(eca(code)).hasGliders).toBe(false)
  })

  // Static stripes, and checkerboard stripes whose one-cell shift looks like motion.
  it.each([124, 372, 527, 951, 1499, 1581, 1743])('3-colour %i (static stripes) has no gliders', (code) => {
    expect(gliders(tot3(code)).hasGliders).toBe(false)
  })

  // A single line crossing a uniform background is a glider.
  it.each([139, 209, 229, 245])('elementary %i from a single cell has a glider', (code) => {
    expect(gliders(eca(code), 'single').hasGliders).toBe(true)
  })

  it.each([2, 184])('elementary %i still has moving cars', (code) => {
    expect(gliders(eca(code), 'single').hasGliders).toBe(true)
  })

  // From Wolfram's list of class 4 rules (NKS p. 948), and two long-running twins.
  it.each([1815, 1659, 2049, 148, 1070])('3-colour %i has gliders', (code) => {
    expect(gliders(tot3(code)).hasGliders).toBe(true)
  })

  // Their structures pulse in place (1599, 1635) or grow and shrink (2007, 2043). Version 0.6.0
  // took a wide start that settles beside its first centre for motion.
  it.each([1599, 1635, 2007, 2043, 160, 176, 599, 843, 1663])('3-colour %i: a column that pulses in place is not a glider', (code) => {
    expect(gliders(tot3(code)).hasGliders).toBe(false)
  })

  // Gliders that are gone by step 300, which 0.6.0 began to look at.
  it.each([543, 472, 998, 1154])('3-colour %i has gliders early in the run', (code) => {
    expect(gliders(tot3(code)).hasGliders).toBe(true)
  })

  // Known misses: chaos swallows their diagonal gliders early, and fewer than 3 of 5 starts show one.
  it.each([1883, 1889])('3-colour %i loses its diagonal gliders to chaos', (code) => {
    expect(gliders(tot3(code)).hasGliders).toBe(false)
  })
})
