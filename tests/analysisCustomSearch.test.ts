// Tests for the custom-search detector: user-drawn negative templates (literal
// cells, wildcards, equality variables) slid over the evolved space-time diagram.
import { describe, expect, it } from 'vitest'
import { codeToLocalRule } from '../src/utils/caMath'
import { detectCustomSearch, templateSetEntries } from '../src/utils/analysis/customSearch'
import type { CustomPattern, CustomSearchOptions, RuleParts } from '../src/types/ca'

/** Elementary (2-state, radius-1) rule built from its Wolfram code. */
const el = (code: number): RuleParts => ({ stateCount: 2, mode: 'local', code: 0, localRule: codeToLocalRule(code, 2) })

/** Row-major template: cells hold state values, -1 = wildcard, <= -2 = variable. */
const pat = (width: number, height: number, cells: number[]): CustomPattern => ({ id: `${width}x${height}`, width, height, cells })

const opts = (negativePatterns: CustomPattern[], over: Partial<CustomSearchOptions> = {}): CustomSearchOptions => ({
  width: 9,
  height: 4,
  init: 'single',
  negativePatterns,
  ...over,
})

const NO_MATCH = { passes: false, matchedIndex: -1, matchedX: -1, matchedY: -1 }
const ALL_PASS = { passes: true, matchedIndex: -1, matchedX: -1, matchedY: -1 }

describe('detectCustomSearch (pattern usability & option normalization)', () => {
  it('treats an empty or non-array pattern list as "nothing to search" and cannot pass', () => {
    expect(detectCustomSearch(el(30), opts([]))).toEqual(NO_MATCH)
    expect(detectCustomSearch(el(30), opts(undefined as unknown as CustomPattern[]))).toEqual(NO_MATCH)
  })

  it('ignores oversized patterns and patterns with too few cells, leaving none usable', () => {
    const tooWide = pat(5, 1, [0, 0, 0, 0, 0]) // 5 > width 4
    const tooTall = pat(1, 4, [0, 0, 0, 0]) // 4 > height 3
    const shortCells = pat(2, 2, [0, 0, 0]) // cells.length 3 < 4
    expect(detectCustomSearch(el(30), opts([tooWide, tooTall, shortCells], { width: 4, height: 3 }))).toEqual(NO_MATCH)
  })

  it('floors fractional sizes and clamps tiny heights before the fit test', () => {
    // width 4.9 -> 4, so a 5-wide pattern no longer fits.
    expect(detectCustomSearch(el(204), opts([pat(5, 1, [0, 0, 0, 0, 0])], { width: 4.9, height: 2 }))).toEqual(NO_MATCH)
    // height 0 -> 1 row: a 2x1 zero pair still fits and matches on that single row.
    const res = detectCustomSearch(el(0), opts([pat(2, 1, [0, 0])], { width: 5, height: 0 }))
    expect(res).toMatchObject({ passes: false, matchedIndex: 0, matchedY: 0 })
  })

  it('reports matchedIndex within the FILTERED list, not the original one', () => {
    // The 5-wide pattern is dropped (width 4), so the 1x1 template becomes usable[0].
    const res = detectCustomSearch(el(204), opts([pat(5, 1, [0, 0, 0, 0, 0]), pat(1, 1, [1])], { width: 4, height: 3 }))
    expect(res).toMatchObject({ passes: false, matchedIndex: 0, matchedY: 0 })
  })
})

describe('detectCustomSearch (template matching)', () => {
  it('matches an all-wildcard template immediately at the top-left corner', () => {
    const res = detectCustomSearch(el(30), opts([pat(2, 2, [-1, -1, -1, -1])], { width: 5, height: 4 }))
    expect(res).toEqual({ passes: false, matchedIndex: 0, matchedX: 0, matchedY: 0 })
  })

  it('finds the adjacent live pair on row 1 of rule 110 (row 0 holds only the seed)', () => {
    const res = detectCustomSearch(el(110), opts([pat(2, 1, [1, 1])]))
    expect(res.passes).toBe(false)
    expect(res.matchedIndex).toBe(0)
    expect(res.matchedY).toBe(1) // single seed row has no adjacent pair
    expect(res.matchedX).toBeGreaterThanOrEqual(0)
    expect(res.matchedX).toBeLessThanOrEqual(7)
  })

  it('never matches the adjacent pair under identity rule 204 (seed row repeats)', () => {
    expect(detectCustomSearch(el(204), opts([pat(2, 1, [1, 1])]))).toEqual(ALL_PASS)
  })

  it('rule 90 keeps Sierpinski spacing: no adjacent live pair in the first rows', () => {
    // Live cells sit at even offsets (min gap 2) for rows 0..3, so the pair never occurs.
    expect(detectCustomSearch(el(90), opts([pat(2, 1, [1, 1])], { height: 4 })).passes).toBe(true)
  })

  it('rule 0 wipes every row after the first, so a zero block matches (any init)', () => {
    const single = detectCustomSearch(el(0), opts([pat(2, 2, [0, 0, 0, 0])], { width: 8, height: 4 }))
    expect(single.passes).toBe(false)
    expect(single.matchedIndex).toBe(0)
    expect(single.matchedY).toBeGreaterThanOrEqual(0)
    expect(single.matchedY).toBeLessThanOrEqual(2)
    const random = detectCustomSearch(el(0), opts([pat(2, 2, [0, 0, 0, 0])], { width: 8, height: 4, init: 'random' }))
    expect(random.passes).toBe(false)
  })

  it('repeated variable is an equality constraint: adjacent equal pair exists on identity rows', () => {
    const res = detectCustomSearch(el(204), opts([pat(2, 1, [-2, -2])]))
    expect(res).toMatchObject({ passes: false, matchedIndex: 0, matchedY: 0 })
    expect(res.matchedX).toBeGreaterThanOrEqual(0)
    expect(res.matchedX).toBeLessThanOrEqual(7)
  })

  it('repeated variable must bind ONE value: NOT-center rule 51 breaks vertical equality', () => {
    expect(detectCustomSearch(el(51), opts([pat(1, 2, [-2, -2])], { height: 4 }))).toEqual(ALL_PASS)
    // Same shape with pure wildcards matches trivially at (0, 0).
    expect(detectCustomSearch(el(51), opts([pat(1, 2, [-1, -1])], { height: 4 }))).toEqual({
      passes: false,
      matchedIndex: 0,
      matchedX: 0,
      matchedY: 0,
    })
  })

  it('a variable appearing once binds without constraining (wildcard-like)', () => {
    // x1 binds to row[x0] but is never compared again; only the literal 0 matters.
    const res = detectCustomSearch(el(204), opts([pat(2, 1, [-2, 0])]))
    expect(res).toMatchObject({ passes: false, matchedIndex: 0, matchedY: 0 })
  })

  it('ignores template cells beyond width*height', () => {
    // Trailing [1, 1] is never read: the leading 00 pair matches on the seed row.
    const res = detectCustomSearch(el(204), opts([pat(2, 1, [0, 0, 1, 1])]))
    expect(res).toMatchObject({ passes: false, matchedIndex: 0, matchedY: 0 })
  })

  it('scans patterns in order: the first matching template is reported', () => {
    // 00 occurs on row 0, 11 on row 1 of rule 110 -> pattern 0 wins at y = 0.
    const res = detectCustomSearch(el(110), opts([pat(2, 1, [0, 0]), pat(2, 1, [1, 1])]))
    expect(res).toMatchObject({ passes: false, matchedIndex: 0, matchedY: 0 })
  })

  it('keeps match coordinates inside the diagram (chaotic rule 30 from a seed)', () => {
    const res = detectCustomSearch(el(30), opts([pat(3, 2, [-1, 1, -1, -1, -1, -1])], { height: 5 }))
    expect(res.passes).toBe(false)
    expect(res.matchedIndex).toBe(0)
    expect(res.matchedX).toBeGreaterThanOrEqual(0)
    expect(res.matchedX).toBeLessThanOrEqual(6)
    expect(res.matchedY).toBeGreaterThanOrEqual(0)
    expect(res.matchedY).toBeLessThanOrEqual(3)
  })
})

// Found in the browser: a foreign JSON used to wipe the drawn templates, with no message.
describe('templateSetEntries', () => {
  const template = { id: 'a', width: 1, height: 1, cells: [1] }

  it('takes the file the panel saves, and a bare list', () => {
    expect(templateSetEntries({ patterns: [template] })).toEqual([template])
    expect(templateSetEntries([template])).toEqual([template])
  })

  it('leaves out only the entries that are not templates', () => {
    expect(templateSetEntries({ patterns: [template, 5, null, { width: 3 }, { cells: 'x' }] })).toEqual([template])
  })

  it.each([
    ['object', { hello: 'world' }],
    ['tags library', { tags: [], rules: [] }],
    ['numbers', [1, 2, 3]],
    ['null', null],
    ['number', 42],
    ['no templates', { patterns: [] }],
    ['empty list', []],
    ['entries without cells', { patterns: [{ width: 'x' }] }],
  ])('gives nothing for a file with no templates: %s', (_name, data) => {
    expect(templateSetEntries(data)).toEqual([])
  })
})
