// Tests for the batch-analysis detectors: patch primitives (analysis/patches),
// the pattern-map reduction (analysis/patternMap), the all-states test
// (analysis/allStates) and the two chaos tests (analysis/chaos, analysis/chaos2).
import { describe, expect, it } from 'vitest'
import { codeToLocalRule } from '../src/utils/caMath'
import { isUniformPatch, patchesEqual } from '../src/utils/analysis/patches'
import { buildPatternMap } from '../src/utils/analysis/patternMap'
import { detectAllStates } from '../src/utils/analysis/allStates'
import { detectChaos } from '../src/utils/analysis/chaos'
import { detectChaos2 } from '../src/utils/analysis/chaos2'
import type { RuleParts } from '../src/types/ca'

const local = (code: number): RuleParts => ({
  stateCount: 2,
  mode: 'local',
  code: 0,
  localRule: codeToLocalRule(code, 2),
})

const totalistic = (code: number, stateCount = 3): RuleParts => ({
  stateCount,
  mode: 'totalistic',
  code,
  localRule: '',
  neighborhood: 3,
  depth: 1,
})

const field = (...rows: number[][]): Uint8Array[] => rows.map((row) => Uint8Array.from(row))

describe('patch primitives (patches)', () => {
  const f = field(
    [0, 0, 1, 1],
    [0, 0, 1, 1],
    [0, 0, 1, 1],
  )

  it('isUniformPatch accepts solid sub-rectangles only', () => {
    expect(isUniformPatch(f, 0, 0, 2, 3)).toBe(true)
    expect(isUniformPatch(f, 2, 0, 2, 3)).toBe(true)
    expect(isUniformPatch(f, 0, 0, 4, 3)).toBe(false)
    expect(isUniformPatch(f, 1, 1, 2, 1)).toBe(false)
  })

  it('isUniformPatch is trivially true for a 1×1 patch', () => {
    expect(isUniformPatch(f, 1, 1, 1, 1)).toBe(true)
    expect(isUniformPatch(f, 2, 2, 1, 1)).toBe(true)
  })

  it('patchesEqual compares cell-for-cell at arbitrary offsets', () => {
    expect(patchesEqual(f, 0, 0, 0, 0, 2, 3)).toBe(true)
    expect(patchesEqual(f, 0, 0, 0, 1, 2, 2)).toBe(true)
    expect(patchesEqual(f, 0, 0, 2, 0, 2, 3)).toBe(false)
  })

  it('patchesEqual works for non-square (1×3) patches', () => {
    const g = field([0, 1], [0, 1], [0, 1])
    expect(patchesEqual(g, 0, 0, 0, 1, 1, 2)).toBe(true)
    expect(patchesEqual(g, 0, 0, 1, 0, 1, 2)).toBe(false)
  })
})

describe('pattern map reduction (patternMap)', () => {
  it('counts patterns, sorts by descending frequency and remaps cell indices', () => {
    const map = buildPatternMap(field([0, 1, 1], [0, 1, 1]), 2, 1)
    expect(map.cols).toBe(3)
    expect(map.rows).toBe(2)
    expect(map.patterns).toHaveLength(2)
    expect([...map.patterns[0].cells]).toEqual([1])
    expect(map.patterns[0].count).toBe(4)
    expect(map.patterns[0].index).toBe(0)
    expect([...map.patterns[1].cells]).toEqual([0])
    expect(map.patterns[1].count).toBe(2)
    expect([...map.cellIndex]).toEqual([1, 0, 0, 1, 0, 0])
    expect(map.patterns.reduce((sum, p) => sum + p.count, 0)).toBe(6)
  })

  it('keeps creation order when pattern counts tie', () => {
    const map = buildPatternMap(field([0, 1], [0, 1]), 2, 1)
    expect(map.patterns).toHaveLength(2)
    expect([...map.patterns[0].cells]).toEqual([0])
    expect([...map.patterns[1].cells]).toEqual([1])
    expect(map.patterns.every((p) => p.count === 2)).toBe(true)
  })

  it('clamps fractional and non-positive block sizes to M ≥ 1', () => {
    for (const blockSize of [0.9, 0, -3]) {
      const map = buildPatternMap(field([0, 1], [1, 1]), 2, blockSize)
      expect(map.blockSize).toBe(1)
      expect(map.patterns).toHaveLength(2)
    }
    expect(buildPatternMap(field([0, 0, 0, 0], [0, 0, 0, 0]), 2, 2.9).blockSize).toBe(2)
  })

  it('ignores trailing cells that do not fill a full block', () => {
    const map = buildPatternMap(field([0, 0, 0, 0, 7], [0, 0, 0, 0, 7]), 3, 2)
    expect(map.cols).toBe(2)
    expect(map.rows).toBe(1)
    expect(map.states).toBe(3)
    expect(map.patterns).toHaveLength(1) // the 7s in column 4 never enter a block
    expect([...map.patterns[0].cells]).toEqual([0, 0, 0, 0])
    expect(map.patterns[0].count).toBe(2)
    expect([...map.cellIndex]).toEqual([0, 0])
  })

  it('returns an empty map when the field is smaller than one block', () => {
    const map = buildPatternMap(field([0, 0], [0, 0]), 2, 3)
    expect(map.cols).toBe(0)
    expect(map.rows).toBe(0)
    expect(map.patterns).toHaveLength(0)
    expect(map.cellIndex).toHaveLength(0)
  })

  it('assigns distinct palette colors per pattern index', () => {
    const color = buildPatternMap(field([0, 1], [1, 0]), 2, 1)
    expect(color.patterns.every((p) => /^hsl\([\d.]+, 45%, 65%\)$/.test(p.color))).toBe(true)
    expect(new Set(color.patterns.map((p) => p.color)).size).toBe(2)
    const gray = buildPatternMap(field([0, 1], [1, 0]), 2, 1, 'grayscale')
    expect(gray.patterns[0].color).toBe('hsl(0, 0%, 12.0%)')
    expect(gray.patterns.every((p) => /^hsl\(0, 0%, [\d.]+%\)$/.test(p.color))).toBe(true)
  })
})

describe('all-states detector (allStates)', () => {
  it('rule 0: the settled bottom rows only hold state 0, so state 1 is missing', () => {
    const r = detectAllStates(local(0), { width: 16, height: 24, init: 'single', bottomPercent: 50 })
    expect(r.hasAllStates).toBe(false)
    expect(r.presentStates).toBe(1)
    expect(r.missingStates).toEqual([1])
    expect(r.totalStates).toBe(2)
  })

  it('rule 30: live cells and the zero flank coexist in the bottom window', () => {
    const r = detectAllStates(local(30), { width: 64, height: 20, init: 'single', bottomPercent: 50 })
    expect(r.hasAllStates).toBe(true)
    expect(r.presentStates).toBe(2)
    expect(r.missingStates).toEqual([])
    expect(r.totalStates).toBe(2)
  })

  it('totalistic 3-state rule 0 collapses to state 0, missing 1 and 2', () => {
    const r = detectAllStates(totalistic(0), { width: 9, height: 12, init: 'single', bottomPercent: 50 })
    expect(r.hasAllStates).toBe(false)
    expect(r.presentStates).toBe(1)
    expect(r.missingStates).toEqual([1, 2])
    expect(r.totalStates).toBe(3)
  })

  it('clamps bottomPercent: 0 still checks one row, 100 reaches the seeded initial row', () => {
    const base = { width: 16, height: 24, init: 'single' as const }
    expect(detectAllStates(local(0), { ...base, bottomPercent: 0 }).hasAllStates).toBe(false)
    expect(detectAllStates(local(0), { ...base, bottomPercent: 100 }).hasAllStates).toBe(true)
  })

  it('keeps present/missing consistent for a random rule-90 field', () => {
    const r = detectAllStates(local(90), { width: 48, height: 40, init: 'random', bottomPercent: 30 })
    expect(r.totalStates).toBe(2)
    expect(r.presentStates).toBeGreaterThan(0)
    expect(r.presentStates).toBeLessThanOrEqual(r.totalStates)
    expect(r.missingStates).toHaveLength(r.totalStates - r.presentStates)
    expect(r.missingStates.every((s) => s >= 0 && s < r.totalStates)).toBe(true)
    expect(r.hasAllStates).toBe(true)
  })
})

describe('dominant-pattern chaos detector (chaos)', () => {
  const dead = { width: 16, height: 16, init: 'single' as const, cutTop: 25, blockSize: 2 }

  it('rule 0: a dead field has one pattern covering every block', () => {
    const r = detectChaos(local(0), { ...dead, maxDominant: 50 })
    expect(r.totalBlocks).toBe(48) // 8 block columns × 6 block rows after the 25% cut
    expect(r.distinctPatterns).toBe(1)
    expect(r.dominantCount).toBe(48)
    expect(r.dominantFraction).toBeCloseTo(1, 10)
    expect(r.meanCount).toBe(48)
    expect(r.isChaotic).toBe(false)
  })

  it('rule 204: a static single stripe gives one big background pattern', () => {
    const r = detectChaos(local(204), {
      width: 16, height: 16, init: 'single', cutTop: 0, blockSize: 2, maxDominant: 50,
    })
    expect(r.totalBlocks).toBe(64)
    expect(r.distinctPatterns).toBe(2)
    expect(r.dominantCount).toBe(56)
    expect(r.dominantFraction).toBeCloseTo(0.875, 10)
    expect(r.meanCount).toBeCloseTo(32, 10)
    expect(r.isChaotic).toBe(false)
  })

  it('rule 30 from a random row: no pattern sticks out', () => {
    const r = detectChaos(local(30), {
      width: 60, height: 64, init: 'random', cutTop: 50, blockSize: 3, maxDominant: 50,
    })
    expect(r.totalBlocks).toBe(200) // 20 × 10 blocks over the 32 kept rows
    expect(r.isChaotic).toBe(true)
    expect(r.dominantFraction).toBeGreaterThan(0)
    expect(r.dominantFraction).toBeLessThanOrEqual(0.5)
    expect(r.distinctPatterns).toBeGreaterThan(50)
    expect(r.meanCount).toBeLessThan(4)
  })

  it('returns the zero result when the kept field is smaller than one block', () => {
    const r = detectChaos(local(0), {
      width: 16, height: 10, init: 'single', cutTop: 100, blockSize: 2, maxDominant: 50,
    })
    expect(r).toEqual({
      isChaotic: false, dominantFraction: 0, dominantCount: 0, meanCount: 0, distinctPatterns: 0, totalBlocks: 0,
    })
  })

  it('maxDominant is a clamped inclusive threshold on the dominant share', () => {
    const identity = { width: 16, height: 16, init: 'single' as const, cutTop: 0, blockSize: 2 }
    expect(detectChaos(local(204), { ...identity, maxDominant: 80 }).isChaotic).toBe(false) // 0.875 > 0.80
    expect(detectChaos(local(204), { ...identity, maxDominant: 90 }).isChaotic).toBe(true) // 0.875 ≤ 0.90
    expect(detectChaos(local(0), { ...dead, maxDominant: 100 }).isChaotic).toBe(true) // clamped to 1.0
  })
})

describe('distinct-pattern chaos detector (chaos2)', () => {
  const dead = { width: 16, height: 16, init: 'single' as const, cutTop: 25, blockSize: 2 }

  it('rule 0 with default ignoreStatic: every block is static, nothing is counted', () => {
    const r = detectChaos2(local(0), { ...dead, maxUnique: 50 })
    expect(r).toEqual({
      isChaotic: false, uniqueFraction: 0, distinctPatterns: 0, singletonPatterns: 0, totalBlocks: 0,
    })
  })

  it('rule 0 with ignoreStatic false: one uniform pattern of 48 blocks is not diverse', () => {
    const r = detectChaos2(local(0), { ...dead, maxUnique: 5, ignoreStatic: false })
    expect(r.totalBlocks).toBe(48)
    expect(r.distinctPatterns).toBe(1)
    expect(r.uniqueFraction).toBeCloseTo(1 / 48, 10)
    expect(r.singletonPatterns).toBe(0)
    expect(r.isChaotic).toBe(false)
  })

  it('rule 204: ignoreStatic drops the 56 zero blocks and keeps only the 8-block stripe', () => {
    const opts = { width: 16, height: 16, init: 'single' as const, cutTop: 0, blockSize: 2, maxUnique: 10 }
    const withStatic = detectChaos2(local(204), { ...opts, ignoreStatic: false })
    expect(withStatic.totalBlocks).toBe(64)
    expect(withStatic.distinctPatterns).toBe(2)
    expect(withStatic.uniqueFraction).toBeCloseTo(2 / 64, 10)
    expect(withStatic.isChaotic).toBe(false)
    const withoutStatic = detectChaos2(local(204), opts) // ignoreStatic defaults to true
    expect(withoutStatic.totalBlocks).toBe(8)
    expect(withoutStatic.distinctPatterns).toBe(1)
    expect(withoutStatic.uniqueFraction).toBeCloseTo(0.125, 10)
    expect(withoutStatic.isChaotic).toBe(true) // 0.125 > 0.10 once the static background is gone
  })

  it('rule 30 from a random row: nearly every 5×5 block is distinct', () => {
    const r = detectChaos2(local(30), {
      width: 60, height: 60, init: 'random', cutTop: 50, blockSize: 5, maxUnique: 50,
    })
    expect(r.totalBlocks).toBeGreaterThan(0)
    expect(r.totalBlocks).toBeLessThanOrEqual(72) // 12 × 6 blocks at most
    expect(r.distinctPatterns).toBeGreaterThan(r.totalBlocks / 2)
    expect(r.uniqueFraction).toBeGreaterThan(0.6)
    expect(r.singletonPatterns).toBeGreaterThan(0)
    expect(r.isChaotic).toBe(true)
  })

  it('maxUnique is a clamped strict threshold', () => {
    const opts = { width: 16, height: 16, init: 'single' as const, cutTop: 0, blockSize: 2 }
    expect(detectChaos2(local(204), { ...opts, maxUnique: 0 }).isChaotic).toBe(true) // any share beats 0
    expect(detectChaos2(local(30), {
      width: 60, height: 60, init: 'random', cutTop: 50, blockSize: 5, maxUnique: 200,
    }).isChaotic).toBe(false) // clamped to 100%, and uniqueFraction can never exceed 1
  })
})
