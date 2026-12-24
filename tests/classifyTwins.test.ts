// The class test must not depend on how a rule is coloured. Swapping the colours of a rule
// (and swapping left and right) gives the same automaton, so such twins need one class.
// Before (0.4.0) 218 of the 1080 pairs of 3-colour totalistic twins had different classes:
// state 0 was treated as "empty" (a chaotic rule whose colour 0 dies out or stays put had a
// constant live-cell count and was called Stable), and one random start decided near the thresholds.
import { describe, expect, it } from 'vitest'
import { ANALYSIS_DEFAULTS } from '../src/constants/ca'
import { classifyRule, locallyPeriodic } from '../src/utils/analysis/classify'
import { createEvolver, evolveRows } from '../src/utils/analysis/evolve'
import { codeToLocalRule } from '../src/utils/caMath'
import type { RuleParts } from '../src/types/ca'

const eca = (code: number): RuleParts => ({ stateCount: 2, mode: 'local', code, localRule: codeToLocalRule(code, 2) })
const tot3 = (code: number): RuleParts => ({ stateCount: 3, mode: 'totalistic', code, localRule: '' })
const classify = (parts: RuleParts) => classifyRule(parts, { ...ANALYSIS_DEFAULTS })
const rows = (...r: number[][]) => r.map((x) => Uint8Array.from(x))

/** The code of a 3-colour totalistic rule with colours 0 and 2 swapped: f'(S) = 2 − f(6 − S). */
function swapColours(code: number): number {
  const f = Array.from({ length: 7 }, (_, s) => Math.floor(code / 3 ** s) % 3)
  return f.reduce((sum, _, s) => sum + (2 - f[6 - s]) * 3 ** s, 0)
}

describe('colour-swapped twins', () => {
  it('1599 and 1635 are one rule in other colours', () => {
    expect(swapColours(1599)).toBe(1635)
    const step = (code: number, row: number[]) => row.map((c, x) => {
      const sum = row[(x + row.length - 1) % row.length] + c + row[(x + 1) % row.length]
      return Math.floor(code / 3 ** sum) % 3
    })
    let a = Array.from(evolveRows(tot3(1599), { width: 101, height: 1, init: 'random' }).rows[0])
    let b = a.map((c) => 2 - c)
    for (let y = 0; y < 200; y++) {
      a = step(1599, a)
      b = step(1635, b)
    }
    expect(b).toEqual(a.map((c) => 2 - c))
  })

  // Chaos between colours 1 and 2 only; every one of these was Stable.
  it.each([1163, 1166, 1169, 1173, 1174, 1175])('3-colour %i without colour 0 is Chaotic, like its twin', (code) => {
    const { rows: grid } = evolveRows(tot3(code), { width: 201, height: 160, keep: 20, init: 'random' })
    expect(grid.every((row) => row.every((c) => c !== 0))).toBe(true)
    expect(classify(tot3(code)).tag).toBe('Chaotic')
    expect(classify(tot3(swapColours(code))).tag).toBe('Chaotic')
  })

  it.each([357, 1329, 1599, 1635, 1815, 2007, 2049])('3-colour %i, usually counted as class 4, is Complex', (code) => {
    expect(classify(tot3(code)).tag).toBe('Complex')
    expect(classify(tot3(swapColours(code))).tag).toBe('Complex')
  })

  it.each([[54, 147], [110, 137], [110, 124], [110, 193], [30, 135], [73, 109], [184, 226]])('elementary %i and %i agree', (a, b) => {
    expect(classify(eca(b)).tag).toBe(classify(eca(a)).tag)
  })

  it('fill is the share of cells off the most common colour, whichever it is', () => {
    const s = classify(tot3(1635)).stats
    expect(s.fill).toBeGreaterThan(0)
    expect(s.fill).toBeLessThanOrEqual(2 / 3)
  })
})

describe('recheck of Dead and Fixed on a longer row', () => {
  const once = { ...ANALYSIS_DEFAULTS, recheckWidth: undefined, recheckHeight: undefined }

  it('3-colour 42 and 2-colour 5-cell 20 are not Dead: gliders survive in some starts', () => {
    for (const parts of [tot3(42), { stateCount: 2, mode: 'totalistic' as const, code: 20, localRule: '', neighborhood: 5 }]) {
      expect(classifyRule(parts, once).tag).toBe('Dead')
      const { tag, stats } = classify(parts)
      expect(tag).toBe('Periodic')
      expect(stats).toMatchObject({ starts: 15, recheckedOn: 801 })
      expect(stats.votes).toBeLessThan(15)
    }
  })

  it('one survivor is enough, and a glider alone on the ring is Periodic', () => {
    expect(classify(tot3(771))).toMatchObject({ tag: 'Periodic', stats: { votes: 1, starts: 15, reason: 'shifted-cycle' } })
  })

  it('Dead stays Dead when every start dies, Fixed stays Fixed', () => {
    expect(classify(tot3(0))).toMatchObject({ tag: 'Dead', stats: { votes: 15, starts: 15, recheckedOn: 801 } })
    expect(classify(eca(4))).toMatchObject({ tag: 'Fixed', stats: { votes: 15, starts: 15, recheckedOn: 801 } })
  })

  it('other classes and single runs are left alone', () => {
    expect(classify(eca(110))).toEqual(classifyRule(eca(110), once))
    expect(classify(eca(110)).stats.recheckedOn).toBeUndefined()
    expect(classifyRule(tot3(0), { ...ANALYSIS_DEFAULTS, starts: 1 }).stats.recheckedOn).toBeUndefined()
  })
})

describe('vote over random starts', () => {
  it('start 0 is the one evolveRows draws; others are different and reproducible', () => {
    const row = (start?: number) => Array.from(createEvolver(tot3(1599), { width: 201, init: 'random', start }).current)
    expect(row(0)).toEqual(Array.from(evolveRows(tot3(1599), { width: 201, height: 1, init: 'random' }).rows[0]))
    expect(row()).toEqual(row(0))
    expect(row(1)).not.toEqual(row(0))
    expect(row(1)).toEqual(row(1))
  })

  it('ends after five starts that agree, goes on while they do not', () => {
    expect(classify(eca(30)).stats).toMatchObject({ starts: 5, votes: 5 })
    const s = classify(tot3(1599)).stats
    expect(s.starts).toBeGreaterThan(5)
    expect(s.votes).toBeGreaterThan((s.starts as number) / 2)
    expect(classify(tot3(1599))).toEqual(classify(tot3(1599)))
  })

  it('without starts, or from a single cell, one run decides and no votes are reported', () => {
    const one = classifyRule(eca(30), { ...ANALYSIS_DEFAULTS, starts: undefined })
    expect(one.stats.votes).toBeUndefined()
    expect(classifyRule(eca(30), { ...ANALYSIS_DEFAULTS, init: 'single' }).stats.votes).toBeUndefined()
    expect(classifyRule(eca(30), { ...ANALYSIS_DEFAULTS, starts: NaN })).toEqual(one)
  })
})

describe('locallyPeriodic', () => {
  // Column 0 has period 1, column 1 period 2, column 2 period 3: the row repeats after 6 rows.
  const grid = rows(...Array.from({ length: 10 }, (_, y) => [1, y % 2, y % 3 === 0 ? 1 : 0]))

  it('accepts columns that each repeat with their own period', () => {
    expect(locallyPeriodic(grid, 5, 3, 3)).toBe(true)
  })

  it('rejects a column whose period is longer than allowed, and a moving cell', () => {
    expect(locallyPeriodic(grid, 5, 3, 2)).toBe(false)
    const mover = rows(...Array.from({ length: 10 }, (_, y) => Array.from({ length: 12 }, (_, x) => (x === y ? 1 : 0))))
    expect(locallyPeriodic(mover, 5, 12, 5)).toBe(false)
  })

  it('needs rows before the window', () => {
    expect(locallyPeriodic(grid, 0, 3, 3)).toBe(false)
    expect(locallyPeriodic(grid, 10, 3, 3)).toBe(false)
  })

  it('elementary 109 (walls with their own cycles between them) is Periodic by this test', () => {
    const r = classify(eca(109))
    expect(r.tag).toBe('Periodic')
    expect(r.stats.reason).toBe('local-cycles')
  })
})
