// Exact motion/geometry oracles; all detectors and the evolver are real.
import { describe, expect, it } from 'vitest'
import type { GlidersOptions, LinesOptions, RuleParts } from '../src/types/ca'
import { codeToLocalRule } from '../src/utils/caMath'
import { evolveRows } from '../src/utils/analysis/evolve'
import { detectGliders } from '../src/utils/analysis/gliders'
import { detectLines } from '../src/utils/analysis/lines'
import { isUniformPatch, patchesEqual } from '../src/utils/analysis/patches'
import { buildPatternMap } from '../src/utils/analysis/patternMap'

const elementary = (code: number): RuleParts => ({
  stateCount: 2, mode: 'local', code, localRule: codeToLocalRule(code, 2),
})

const motion = (overrides: Partial<GlidersOptions> = {}): GlidersOptions => ({
  width: 32, height: 8, init: 'single',
  blockWidth: 3, blockHeight: 2, maxPeriods: 3,
  minShift: 1, minMatches: 3, backgroundMin: 80,
  spaceshipRepeats: 2, spaceshipGap: 2, spaceshipStep: 1, spaceshipDetections: 2,
  condition: 'moving', ...overrides,
})

const lines = (overrides: Partial<LinesOptions> = {}): LinesOptions => ({
  width: 32, height: 8, init: 'single', cutTop: 0,
  minBlock: 1, maxBlock: 1, blockStep: 1, lineCount: 1,
  ignoreBackground: true, maxPeriod: 1, maxDrift: 1, ...overrides,
})

const noMotion = { hasGliders: false, matches: 0, bestShift: 0, bestDy: 0, bestX0: -1 }
const noLines = { hasLines: false, direction: null, lineCount: 0, blockSize: 1, period: 1 }
const diagonal = { hasLines: true, direction: 'diagonal', lineCount: 1, blockSize: 1, period: 1 }
const field = (...rows: number[][]): Uint8Array[] => rows.map((row) => Uint8Array.from(row))

// Three states: new(x) = 0 if left == 0, otherwise 3 - left.
// The isolated seed moves right and changes 1 -> 2 -> 1, so its period is 2.
const alternatingMover: RuleParts = {
  stateCount: 3, mode: 'local', code: 0,
  localRule: '000000000222222222111111111',
}

describe('real glider detector: known translations', () => {
  it('rule 0 has no moving recurrence even with the locality gate disabled', () => {
    // Existing rule-0 test covers condition "all"; this exercises moving mode.
    expect(detectGliders(elementary(0), motion({ backgroundMin: 0 }))).toEqual(noMotion)
  })

  it.each(['all', 'moving', 'bidirectional'] as const)(
    'rule 255 fills the field and has no gliders under %s', (condition) => {
      expect(detectGliders(elementary(255), motion({ condition, backgroundMin: 0 }))).toEqual(noMotion)
    },
  )

  it.each([
    { code: 184, shift: 3, x0: 14 },
    { code: 170, shift: -3, x0: 13 },
  ])('rule $code confirms three recurrences with displacement $shift', ({ code, shift, x0 }) => {
    // 184 moves an isolated car right; 170 copies the right neighbour (left shift).
    // The whole run stays away from the periodic boundary.
    expect(detectGliders(elementary(code), motion())).toEqual({
      hasGliders: true, matches: 3, bestShift: shift, bestDy: 3, bestX0: x0,
    })
  })

  it('a right-moving car does not satisfy bidirectional motion', () => {
    expect(detectGliders(elementary(184), motion({ condition: 'bidirectional' }))).toEqual({
      hasGliders: false, matches: 3, bestShift: 3, bestDy: 3, bestX0: 14,
    })
  })

  it('minShift includes the last available displacement and rejects one cell more', () => {
    // The reference row is height − blockHeight − maxDy = 8 − 1 − 3 = 4, where the car
    // started at 16 has reached 20: the first 3-wide patch holding it starts at 18.
    const opts = motion({ blockHeight: 1, maxPeriods: 3, minMatches: 1, minShift: 3 })
    expect(detectGliders(elementary(184), opts)).toEqual({
      hasGliders: true, matches: 1, bestShift: 3, bestDy: 3, bestX0: 18,
    })
    expect(detectGliders(elementary(184), { ...opts, minShift: 4 })).toEqual(noMotion)
  })

  it('height minus blockHeight limits hits, including the last complete patch', () => {
    const opts = motion({ height: 5, maxPeriods: 100 })
    const threeHits = { matches: 3, bestShift: 3, bestDy: 3, bestX0: 14 }
    expect(detectGliders(elementary(184), opts)).toEqual({ hasGliders: true, ...threeHits })
    expect(detectGliders(elementary(184), { ...opts, minMatches: 4 })).toEqual({
      hasGliders: false, ...threeHits,
    })
  })

  it('locality accepts exactly 95 percent background and rejects just above it', () => {
    // One live cell per 20-cell row: exactly 19/20 background in every generation.
    const opts = motion({ width: 20, height: 6, backgroundMin: 95 })
    expect(detectGliders(elementary(184), opts)).toEqual({
      hasGliders: true, matches: 3, bestShift: 3, bestDy: 3, bestX0: 8,
    })
    expect(detectGliders(elementary(184), { ...opts, backgroundMin: 95.01 })).toEqual(noMotion)
  })

  it('a one-cell-wide temporal patch detects motion, while a 1x1 patch is uniform', () => {
    expect(detectGliders(elementary(184), motion({ blockWidth: 1 }))).toEqual({
      hasGliders: true, matches: 3, bestShift: 3, bestDy: 3, bestX0: 16,
    })
    expect(detectGliders(elementary(184), motion({ blockWidth: 1, blockHeight: 1 }))).toEqual(noMotion)
  })

  it('a patch spanning the full width cannot translate inside the diagram', () => {
    expect(detectGliders(elementary(184), motion({ blockWidth: 32 }))).toEqual(noMotion)
  })

  it('three-state colour-changing motion recurs every two generations', () => {
    expect(detectGliders(alternatingMover, motion({ minMatches: 2 }))).toEqual({
      hasGliders: true, matches: 2, bestShift: 4, bestDy: 4, bestX0: 14,
    })
  })

  it('rule 110 has a left-moving edge recurrence in a small window', () => {
    // Independent finite oracle, not an assertion that a single seed produces
    // an isolated spaceship: the 001/011 edge repeats while the live region grows.
    const opts = motion({ width: 16, height: 4, minMatches: 2, backgroundMin: 0 })
    const { rows } = evolveRows(elementary(110), { width: 16, height: 4, keep: 4, init: 'single' })
    expect(rows.map((row) => [...row.slice(4, 10)])).toEqual([
      [0, 0, 0, 0, 1, 0],
      [0, 0, 0, 1, 1, 0],
      [0, 0, 1, 1, 1, 0],
      [0, 1, 1, 0, 1, 0],
    ])
    expect(detectGliders(elementary(110), opts)).toEqual({
      hasGliders: true, matches: 2, bestShift: -2, bestDy: 2, bestX0: 5,
    })
  })
})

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
    expect(detectGliders(elementary(184), motion({ width: size, height: size }))).toEqual(noMotion)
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
