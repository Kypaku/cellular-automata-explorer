// Exact motion/geometry oracles; all detectors and the evolver are real. The glider
// detector's own oracles are in analysisGliders.test.ts.
import { describe, expect, it } from 'vitest'
import type { GlidersOptions, LinesOptions, RuleParts } from '../src/types/ca'
import { codeToLocalRule } from '../src/utils/caMath'
import { detectGliders } from '../src/utils/analysis/gliders'
import { detectLines } from '../src/utils/analysis/lines'
import { isUniformPatch, patchesEqual } from '../src/utils/analysis/patches'
import { buildPatternMap } from '../src/utils/analysis/patternMap'

const elementary = (code: number): RuleParts => ({
  stateCount: 2, mode: 'local', code, localRule: codeToLocalRule(code, 2),
})

const motion = (overrides: Partial<GlidersOptions> = {}): GlidersOptions => ({
  width: 32, height: 8, init: 'single', window: 4, starts: 1, votes: 1,
  minLength: 3, maxWidth: 4, gap: 1, minDrift: 1, condition: 'moving', ...overrides,
})

const lines = (overrides: Partial<LinesOptions> = {}): LinesOptions => ({
  width: 32, height: 8, init: 'single', cutTop: 0,
  minBlock: 1, maxBlock: 1, blockStep: 1, lineCount: 1,
  ignoreBackground: true, maxPeriod: 1, maxDrift: 1, ...overrides,
})

const noLines = { hasLines: false, direction: null, lineCount: 0, blockSize: 1, period: 1 }
const diagonal = { hasLines: true, direction: 'diagonal', lineCount: 1, blockSize: 1, period: 1 }
const field = (...rows: number[][]): Uint8Array[] => rows.map((row) => Uint8Array.from(row))

// Three states: new(x) = 0 if left == 0, otherwise 3 - left.
// The isolated seed moves right and changes 1 -> 2 -> 1, so its period is 2.
const alternatingMover: RuleParts = {
  stateCount: 3, mode: 'local', code: 0,
  localRule: '000000000222222222111111111',
}

describe('real line detector: motion, periods and finite geometry', () => {
  it.each([184, 170])('rule %d has one full-height diagonal before wrapping', (code) => {
    expect(detectLines(elementary(code), lines())).toEqual(diagonal)
  })

  it('a wrapped trajectory is not a full-height line in a flat pattern map', () => {
    // Width 8: positions 4,5,6,7 form a line; the next position 0 breaks it.
    expect(detectLines(elementary(184), lines({ width: 8, height: 4 }))).toEqual(diagonal)
    expect(detectLines(elementary(184), lines({ width: 8, height: 5 }))).toEqual(noLines)
  })

  it('rule 255 has only background lines after its transient is cut', () => {
    expect(detectLines(elementary(255), lines({ cutTop: 25 }))).toEqual(noLines)
    expect(detectLines(elementary(255), lines({ cutTop: 25, ignoreBackground: false }))).toEqual({
      hasLines: true, direction: 'vertical', lineCount: 32, blockSize: 1, period: 1,
    })
  })

  it('a three-state mover needs both period 2 and drift 2 to reconnect its colour', () => {
    expect(detectLines(alternatingMover, lines({ maxPeriod: 1, maxDrift: 2 }))).toEqual(noLines)
    expect(detectLines(alternatingMover, lines({ maxPeriod: 2, maxDrift: 1 }))).toEqual(noLines)
    expect(detectLines(alternatingMover, lines({ maxPeriod: 2, maxDrift: 2 }))).toEqual({
      ...diagonal, period: 2,
    })
  })

  it('cutTop crosses the boundary between two kept rows and one', () => {
    expect(detectLines(elementary(184), lines({ height: 10, cutTop: 89.99 }))).toEqual(diagonal)
    expect(detectLines(elementary(184), lines({ height: 10, cutTop: 90 }))).toEqual(noLines)
  })

  it.each([0, 1])('requested %dx%d geometry has no temporal evidence', (size) => {
    expect(detectGliders(elementary(184), motion({ width: size, height: size })).hasGliders).toBe(false)
    expect(detectLines(elementary(184), lines({ width: size, height: size }))).toEqual(noLines)
  })

  it.each([0, 1])('requested width %d clamps to two cells while preserving real evolution', (width) => {
    // Two generations of a car on a two-cell ring are 01 / 10.
    expect(detectLines(elementary(184), lines({ width, height: 2 }))).toEqual(diagonal)
  })
})

describe('hand-built patches and pattern maps', () => {
  const movingSpot = field(
    [0, 1, 2, 0, 0, 0, 0],
    [0, 0, 1, 2, 0, 0, 0],
    [0, 0, 0, 1, 2, 0, 0],
    [0, 0, 0, 0, 1, 2, 0],
  )

  it('matches a translated multicolour 4x2 patch, but not its old column or mirror', () => {
    expect(isUniformPatch(movingSpot, 0, 0, 4, 2)).toBe(false)
    expect(patchesEqual(movingSpot, 0, 0, 2, 2, 4, 2)).toBe(true)
    expect(patchesEqual(movingSpot, 0, 0, 0, 2, 4, 2)).toBe(false)
    const mirrored = field([0, 1, 2, 0, 2, 1])
    expect(patchesEqual(mirrored, 0, 0, 3, 0, 3, 1)).toBe(false)
  })

  it('notices a mismatch in the very last cell of a translated patch', () => {
    const changed = movingSpot.map((row) => row.slice())
    changed[3][5] = 1 // last cell of the destination 4x2 patch, originally state 2
    expect(patchesEqual(changed, 0, 0, 2, 2, 4, 2)).toBe(false)
  })

  it('spots a single defect at the bottom-right boundary of an otherwise uniform field', () => {
    const blank = Array.from({ length: 3 }, () => new Uint8Array(5))
    expect(isUniformPatch(blank, 0, 0, 5, 3)).toBe(true)
    blank[2][4] = 2
    expect(isUniformPatch(blank, 0, 0, 5, 3)).toBe(false)
    expect(isUniformPatch(blank, 0, 0, 4, 3)).toBe(true)
  })

  it.each([
    { name: 'stripe', cells: [[0, 0, 1, 0, 0, 0], [0, 0, 1, 0, 0, 0], [0, 0, 1, 0, 0, 0], [0, 0, 1, 0, 0, 0]], indices: [0, 1, 0, 0, 1, 0], counts: [4, 2], pattern: [1, 0, 1, 0] },
    { name: 'spot', cells: [[0, 0, 0, 0, 0, 0], [0, 0, 0, 2, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]], indices: [0, 1, 0, 0, 0, 0], counts: [5, 1], pattern: [0, 0, 0, 2] },
    { name: 'blank', cells: Array.from({ length: 4 }, () => [0, 0, 0, 0, 0, 0]), indices: [0, 0, 0, 0, 0, 0], counts: [6], pattern: undefined },
  ])('preserves the exact geometry of a hand-built $name in 2x2 blocks', ({ cells, indices, counts, pattern }) => {
    const map = buildPatternMap(field(...cells), 3, 2)
    expect({ cols: map.cols, rows: map.rows, states: map.states }).toEqual({ cols: 3, rows: 2, states: 3 })
    expect([...map.cellIndex]).toEqual(indices)
    expect(map.patterns.map((entry) => entry.count)).toEqual(counts)
    expect(map.patterns.map((entry) => [...entry.cells])).toEqual(
      pattern ? [[0, 0, 0, 0], pattern] : [[0, 0, 0, 0]],
    )
  })

  it.each([
    { name: 'no rows', rows: [], height: 0 },
    { name: 'one empty row', rows: [new Uint8Array(0)], height: 1 },
  ])('accepts a zero-area field with $name', ({ rows, height }) => {
    const map = buildPatternMap(rows, 3, 1)
    expect(map).toMatchObject({ blockSize: 1, cols: 0, rows: height, states: 3, patterns: [] })
    expect(map.cellIndex).toEqual(new Int32Array(0))
  })

  it('retains state 2 in a one-cell three-state map', () => {
    const map = buildPatternMap(field([2]), 3, 1)
    expect(map).toMatchObject({ cols: 1, rows: 1, states: 3 })
    expect([...map.cellIndex]).toEqual([0])
    expect(map.patterns).toHaveLength(1)
    expect(map.patterns[0]).toMatchObject({ cells: Uint8Array.of(2), count: 1, index: 0 })
  })
})
