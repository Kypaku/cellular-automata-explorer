// Tests for the per-rule sub-analysis (analysis/subAnalysis): the ascending
// width search judging spatial uniformity of the kept rows via per-chunk sums —
// raw cell values, or rarity-weighted M×M patterns with usePatterns.
// Clear rules: 0 (extinguishes), 255 (all live), 90/30 (chaos), 110 (complex);
// all elementary, 2 states, neighborhood 3.
import { describe, expect, it } from 'vitest'
import { codeToLocalRule } from '../src/utils/caMath'
import { subAnalyzeRule } from '../src/utils/analysis/subAnalysis'
import type { RuleParts, SubAnalyzeOptions } from '../src/types/ca'

/** Elementary local rule (2 states, neighborhood 3) from its Wolfram code. */
const local = (code: number): RuleParts => ({
  stateCount: 2,
  mode: 'local',
  code: 0,
  localRule: codeToLocalRule(code, 2),
})

/** Defaults: chunkPercent 50 → exactly the even widths split into 2 chunks. */
const opts = (over: Partial<SubAnalyzeOptions> = {}): SubAnalyzeOptions => ({
  keep: 4,
  chunkPercent: 50,
  tolerance: 0,
  height: 8,
  init: 'random',
  minWidth: 4,
  maxWidth: 12,
  step: 1,
  ...over,
})

describe('subAnalyzeRule (analysis/subAnalysis)', () => {
  describe('uniform diagrams are found', () => {
    it('rule 0: an extinguished diagram is uniform — found at the first eligible width', () => {
      // Every kept row is zero → all chunk sums 0 → mean 0 → deviation 0.
      expect(subAnalyzeRule(local(0), opts())).toEqual({
        foundWidth: 4, foundDev: 0, bestWidth: 4, bestDev: 0, tested: 1,
      })
    })

    it('rule 255: a fully live diagram is uniform through the mean > 0 path', () => {
      expect(subAnalyzeRule(local(255), opts({ minWidth: 6, maxWidth: 6 }))).toEqual({
        foundWidth: 6, foundDev: 0, bestWidth: 6, bestDev: 0, tested: 1,
      })
    })

    it('rule 0 with the single-cell init mode behaves the same', () => {
      const r = subAnalyzeRule(local(0), opts({ init: 'single', minWidth: 4, maxWidth: 4 }))
      expect(r.foundWidth).toBe(4)
      expect(r.foundDev).toBe(0)
    })

    it('rule 90: a huge tolerance accepts the first tested width (deviation ≤ chunks − 1)', () => {
      const r = subAnalyzeRule(local(90), opts({ minWidth: 4, maxWidth: 16, tolerance: 200 }))
      expect(r.foundWidth).toBe(4)
      expect(r.tested).toBe(1)
      expect(r.foundDev).toBeGreaterThanOrEqual(0)
      expect(r.foundDev).toBeLessThanOrEqual(1) // 2 chunks → max deviation 1
    })

    it('rule 110: a reported width really meets the requested tolerance', () => {
      const r = subAnalyzeRule(local(110), opts({ minWidth: 4, maxWidth: 64, step: 2, tolerance: 45 }))
      expect(r.foundWidth).not.toBeNull()
      expect(r.foundWidth! % 2).toBe(0) // on the 4..64 step-2 grid
      expect(r.foundDev).toBeLessThanOrEqual(0.45)
      expect(r.bestWidth).toBe(r.foundWidth)
    })
  })

  describe('widths that cannot be split into ≥ 2 chunks', () => {
    it('odd widths are skipped at chunkPercent 50 (chunk width rounds half up)', () => {
      // width 5 → round(2.5)=3 → 1 chunk; width 7 likewise; only 6 qualifies.
      const r = subAnalyzeRule(local(30), opts({ minWidth: 5, maxWidth: 7 }))
      expect(r.tested).toBe(1)
      expect(r.foundWidth === null ? r.bestWidth : r.foundWidth).toBe(6)
    })

    it('chunkPercent 60 over widths 5–8 never yields 2 chunks → nothing tested', () => {
      expect(subAnalyzeRule(local(0), opts({ minWidth: 5, maxWidth: 8, chunkPercent: 60 }))).toEqual({
        foundWidth: null, foundDev: null, bestWidth: null, bestDev: null, tested: 0,
      })
    })

    it('chunkPercent 100 always gives a single chunk, even for a uniform live rule', () => {
      expect(
        subAnalyzeRule(local(255), opts({ minWidth: 4, maxWidth: 16, chunkPercent: 100, tolerance: 50 })),
      ).toEqual({ foundWidth: null, foundDev: null, bestWidth: null, bestDev: null, tested: 0 })
    })
  })

  describe('option normalization', () => {
    it('clamps minWidth up to 4 and maxWidth up to minWidth', () => {
      expect(subAnalyzeRule(local(0), opts({ minWidth: 1, maxWidth: 3 })).foundWidth).toBe(4)
      expect(subAnalyzeRule(local(255), opts({ minWidth: 8, maxWidth: 2 })).foundWidth).toBe(8)
    })

    it('floors fractional widths', () => {
      expect(subAnalyzeRule(local(0), opts({ minWidth: 4.9, maxWidth: 7.9 })).foundWidth).toBe(4)
    })

    it('clamps keep to ≥ 1 and height to ≥ keep without breaking the search', () => {
      const r = subAnalyzeRule(local(0), opts({ keep: 0, height: 3, minWidth: 4, maxWidth: 4 }))
      expect(r.foundWidth).toBe(4)
      expect(r.foundDev).toBe(0)
    })

    it('treats step 0 as 1 (the search still advances and terminates)', () => {
      const r = subAnalyzeRule(local(255), opts({ minWidth: 4, maxWidth: 6, step: 0 }))
      expect(r.foundWidth).toBe(4)
      expect(r.tested).toBe(1)
    })

    it('clamps a negative tolerance to 0', () => {
      expect(subAnalyzeRule(local(0), opts({ minWidth: 4, maxWidth: 4, tolerance: -5 }))).toEqual({
        foundWidth: 4, foundDev: 0, bestWidth: 4, bestDev: 0, tested: 1,
      })
    })
  })

  describe('chaotic rules: best-width bookkeeping', () => {
    it('rule 30 with tolerance 0 either finds exact uniformity or tracks the best width', () => {
      const r = subAnalyzeRule(local(30), opts({ minWidth: 4, maxWidth: 16, step: 4 }))
      if (r.foundWidth === null) {
        expect(r.tested).toBe(4) // 4, 8, 12, 16 — all split into 2 chunks
        expect(r.bestWidth).toBeGreaterThanOrEqual(4)
        expect(r.bestWidth).toBeLessThanOrEqual(16)
        expect(r.bestDev).toBeGreaterThan(0) // a 0-deviation width would have returned
      } else {
        expect(r.foundWidth! % 4).toBe(0)
        expect(r.foundDev).toBe(0)
        expect(r.bestWidth).toBe(r.foundWidth)
      }
    })

    it('a looser tolerance finds a width no later than a stricter one (rule 90)', () => {
      const loose = subAnalyzeRule(local(90), opts({ minWidth: 4, maxWidth: 16, step: 2, tolerance: 500 }))
      const strict = subAnalyzeRule(local(90), opts({ minWidth: 4, maxWidth: 16, step: 2, tolerance: 1 }))
      expect(loose.foundWidth).toBe(4)
      if (strict.foundWidth !== null) {
        expect(strict.foundWidth).toBeGreaterThanOrEqual(loose.foundWidth!)
        expect(strict.tested).toBeGreaterThanOrEqual(loose.tested)
      } else {
        expect(strict.tested).toBe(7) // 4, 6, …, 16 — all eligible
        expect(strict.bestDev).toBeGreaterThan(0.01)
      }
    })

    it('is deterministic for identical inputs', () => {
      const a = subAnalyzeRule(local(30), opts({ minWidth: 4, maxWidth: 16, step: 2, tolerance: 5 }))
      const b = subAnalyzeRule(local(30), opts({ minWidth: 4, maxWidth: 16, step: 2, tolerance: 5 }))
      expect(a).toEqual(b)
    })
  })

  describe('usePatterns: rarity-weighted pattern chunks', () => {
    it('rule 0: a dead diagram is one pattern of weight 0 → uniform', () => {
      const r = subAnalyzeRule(
        local(0),
        opts({ minWidth: 16, maxWidth: 16, keep: 8, height: 16, usePatterns: true, patternSize: 4 }),
      )
      expect(r).toEqual({ foundWidth: 16, foundDev: 0, bestWidth: 16, bestDev: 0, tested: 1 })
    })

    it('rule 255: a fully live diagram is likewise a single pattern', () => {
      const r = subAnalyzeRule(
        local(255),
        opts({ minWidth: 16, maxWidth: 16, keep: 8, height: 16, usePatterns: true, patternSize: 4 }),
      )
      expect(r.foundWidth).toBe(16)
      expect(r.foundDev).toBe(0)
    })

    it('rule 30 with tolerance 0 reports the single tested width either way', () => {
      const r = subAnalyzeRule(
        local(30),
        opts({ minWidth: 16, maxWidth: 16, keep: 8, height: 16, usePatterns: true, patternSize: 4 }),
      )
      expect(r.tested).toBe(1)
      if (r.foundWidth === null) {
        expect(r.bestWidth).toBe(16)
        expect(r.bestDev).toBeGreaterThan(0)
      } else {
        expect(r.foundDev).toBe(0)
      }
    })

    it('clamps patternSize 0 up to 1 (single-cell patterns)', () => {
      const r = subAnalyzeRule(local(0), opts({ minWidth: 8, maxWidth: 8, usePatterns: true, patternSize: 0 }))
      expect(r.foundWidth).toBe(8)
      expect(r.foundDev).toBe(0)
    })

    it('widths too narrow for the pattern size are skipped (tested 0)', () => {
      // patternSize 100 clamps to 64; no width ≤ 16 yields two pattern columns.
      expect(
        subAnalyzeRule(
          local(0),
          opts({ minWidth: 4, maxWidth: 16, keep: 8, height: 16, usePatterns: true, patternSize: 100 }),
        ),
      ).toEqual({ foundWidth: null, foundDev: null, bestWidth: null, bestDev: null, tested: 0 })
    })

    it('rule 110: a generous tolerance finds the first eligible pattern width', () => {
      const r = subAnalyzeRule(
        local(110),
        opts({ minWidth: 16, maxWidth: 16, keep: 8, height: 16, usePatterns: true, patternSize: 2, tolerance: 1e6 }),
      )
      expect(r.foundWidth).toBe(16)
      expect(r.tested).toBe(1)
      expect(r.foundDev).toBeLessThanOrEqual(1) // 2 chunks → max deviation 1
    })
  })
})
