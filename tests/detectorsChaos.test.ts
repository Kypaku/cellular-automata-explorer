// cx015: independent, hand-counted oracles; no mocked detectors or evolution.
import { describe, expect, it } from 'vitest'
import type { RuleParts } from '../src/types/ca'
import { codeToLocalRule } from '../src/utils/caMath'
import { detectChaos } from '../src/utils/analysis/chaos'
import { detectChaos2 } from '../src/utils/analysis/chaos2'
import { detectFields } from '../src/utils/analysis/fields'
import { classifyRule } from '../src/utils/analysis/classify'
import { detectAllStates } from '../src/utils/analysis/allStates'
import { evolveRows } from '../src/utils/analysis/evolve'

const elementary = (code: number): RuleParts => ({
  stateCount: 2, mode: 'local', code: 0, localRule: codeToLocalRule(code, 2),
})

// In ascending (left, centre, right) order, each centre value repeats 3 times.
const identity3: RuleParts = {
  stateCount: 3, mode: 'local', code: 0, localRule: '000111222'.repeat(3),
}
const constant2: RuleParts = { ...identity3, localRule: '2'.repeat(27) }
const field = (...rows: number[][]): Uint8Array[] => rows.map((row) => Uint8Array.from(row))
const noFields = {
  hasFields: false, dominantCount: 0, dominantFraction: 0, distinctBlocks: 0, totalBlocks: 0,
}
const noDiversity = {
  isChaotic: false, uniqueFraction: 0, distinctPatterns: 0, singletonPatterns: 0, totalBlocks: 0,
}

describe('chaos detectors: additional known-rule oracles', () => {
  // Random rule 30, extinction and identity are already covered in analysisDetectors.
  it.each([
    [30, 'single'], [45, 'single'], [45, 'random'],
  ] as const)('rule %i, %s seed: both detectors recognise sustained chaos', (code, init) => {
    const options = { width: 80, height: 160, init, cutTop: 50, blockSize: 5 }
    const dominance = detectChaos(elementary(code), { ...options, maxDominant: 20 })
    const diversity = detectChaos2(elementary(code), { ...options, maxUnique: 50 })
    expect(dominance.isChaotic).toBe(true)
    expect(dominance.totalBlocks).toBe(256) // 16 columns x 16 rows of complete blocks
    expect(dominance.dominantFraction).toBeLessThan(0.2)
    expect(diversity.isChaotic).toBe(true)
    expect(diversity.uniqueFraction).toBeGreaterThan(0.5)
    expect(diversity.singletonPatterns).toBeGreaterThan(0)
  })

  it('rule 250 (left OR right) settles to two checkerboard phases on an even ring', () => {
    const options = { width: 80, height: 160, init: 'single' as const, cutTop: 50, blockSize: 5 }
    // By row 80 the growing alternating cone has covered the ring. Odd-sized
    // blocks distinguish the two phases, each appearing 128 times.
    expect(detectChaos(elementary(250), { ...options, maxDominant: 20 })).toEqual({
      isChaotic: false, dominantFraction: 0.5, dominantCount: 128,
      meanCount: 128, distinctPatterns: 2, totalBlocks: 256,
    })
    expect(detectChaos2(elementary(250), { ...options, maxUnique: 50 })).toEqual({
      isChaotic: false, uniqueFraction: 2 / 256,
      distinctPatterns: 2, singletonPatterns: 0, totalBlocks: 256,
    })
  })

  it.each([
    [49.999, false], [50, true], [50.001, true],
  ] as const)('chaos includes the exact 50%% boundary: threshold %s', (maxDominant, expected) => {
    // Rule 51 on width 2: [0,1], [1,0], ...; four 1x1 blocks per colour.
    const result = detectChaos(elementary(51), {
      width: 2, height: 4, init: 'single', cutTop: 0, blockSize: 1, maxDominant,
    })
    expect(result).toEqual({
      isChaotic: expected, dominantFraction: 0.5, dominantCount: 4,
      meanCount: 4, distinctPatterns: 2, totalBlocks: 8,
    })
  })

  it.each([
    [24.999, true], [25, false], [25.001, false],
  ] as const)('chaos2 excludes equality at 25%%: threshold %s', (maxUnique, expected) => {
    // Four identical non-uniform 2x2 checkerboard blocks: 1/4 unique.
    expect(detectChaos2(elementary(51), {
      width: 2, height: 8, init: 'single', cutTop: 0, blockSize: 2, maxUnique,
    })).toEqual({
      isChaotic: expected, uniqueFraction: 0.25,
      distinctPatterns: 1, singletonPatterns: 0, totalBlocks: 4,
    })
  })

  it('chaos2 counts a lone non-uniform block as a singleton at the 100% boundary', () => {
    const options = { width: 2, height: 2, init: 'single' as const, cutTop: 0, blockSize: 2 }
    expect(detectChaos2(elementary(51), { ...options, maxUnique: 99.999 })).toEqual({
      isChaotic: true, uniqueFraction: 1, distinctPatterns: 1, singletonPatterns: 1, totalBlocks: 1,
    })
    expect(detectChaos2(elementary(51), { ...options, maxUnique: 100 }).isChaotic).toBe(false)
  })

  it('chaos2 removes every 1x1 patch, even from an evolving checkerboard', () => {
    const options = { width: 2, height: 4, init: 'single' as const, cutTop: 0, blockSize: 1, maxUnique: 0 }
    expect(detectChaos2(elementary(51), options)).toEqual(noDiversity)
    expect(detectChaos2(elementary(51), { ...options, ignoreStatic: false })).toEqual({
      isChaotic: true, uniqueFraction: 0.25, distinctPatterns: 2, singletonPatterns: 0, totalBlocks: 8,
    })
  })

  it.each([0, 1])('normalises size %i to the explicit initial row [0,1]', (size) => {
    const options = { width: size, height: size, init: 'single' as const, cutTop: 0, blockSize: size }
    expect(detectChaos(elementary(0), { ...options, maxDominant: 50 })).toEqual({
      isChaotic: true, dominantFraction: 0.5, dominantCount: 1,
      meanCount: 1, distinctPatterns: 2, totalBlocks: 2,
    })
    expect(detectChaos2(elementary(0), { ...options, maxUnique: 99, ignoreStatic: false })).toEqual({
      isChaotic: true, uniqueFraction: 1, distinctPatterns: 2, singletonPatterns: 2, totalBlocks: 2,
    })
  })

  it('cuts at most 90% and retains exactly one complete checkerboard block', () => {
    const options = { width: 2, height: 20, init: 'single' as const, blockSize: 2 }
    for (const cutTop of [90, 100, 200]) {
      expect(detectChaos(elementary(51), { ...options, cutTop, maxDominant: 99 })).toEqual({
        isChaotic: false, dominantFraction: 1, dominantCount: 1,
        meanCount: 1, distinctPatterns: 1, totalBlocks: 1,
      })
      expect(detectChaos2(elementary(51), { ...options, cutTop, maxUnique: 99 })).toEqual({
        isChaotic: true, uniqueFraction: 1, distinctPatterns: 1, singletonPatterns: 1, totalBlocks: 1,
      })
    }
  })

  it('chaos2 has no blocks when only the width is smaller than the block size', () => {
    expect(detectChaos2(elementary(51), {
      width: 2, height: 8, init: 'single', cutTop: 0, blockSize: 3, maxUnique: 0, ignoreStatic: false,
    })).toEqual(noDiversity)
  })
})

describe('fields: hand-built space-time diagrams reached by real rules', () => {
  // detectFields has no rows parameter. Assert the entire evolved diagram
  // against a literal matrix before invoking the detector with the same inputs.
  it.each([0, 1, 2])('ignores solid state-%i rows, including a nonzero third state', (state) => {
    const parts = state === 2 ? constant2 : elementary(state === 0 ? 0 : 255)
    const options = { width: 2, height: 4, init: 'single' as const }
    const expected = field([0, 1], [state, state], [state, state], [state, state])
    expect(evolveRows(parts, options).rows).toEqual(expected)
    // Only the initial [0,1] row remains; solid rows do not add any classes.
    expect(detectFields(parts, { ...options, blockWidth: 2, blockHeight: 1, minPercent: 0 })).toEqual({
      hasFields: false, dominantCount: 1, dominantFraction: 1, distinctBlocks: 1, totalBlocks: 1,
    })
    expect(detectFields(parts, { ...options, blockWidth: 1, blockHeight: 1, minPercent: 0 })).toEqual(noFields)
  })

  it('merges opposite checkerboard phases by a common horizontal rotation', () => {
    const options = { width: 2, height: 6, init: 'single' as const }
    expect(evolveRows(elementary(51), options).rows).toEqual(field(
      [0, 1], [1, 0], [0, 1], [1, 0], [0, 1], [1, 0],
    ))
    // The two 2x3 patches start in opposite phases; rotating both columns
    // together makes the patches equal. Without canonicalisation: two singletons.
    expect(detectFields(elementary(51), {
      ...options, blockWidth: 2, blockHeight: 3, minPercent: 100,
    })).toEqual({ hasFields: true, dominantCount: 2, dominantFraction: 1, distinctBlocks: 1, totalBlocks: 2 })
  })

  it('keeps top-only and bottom-only patches in separate classes', () => {
    const options = { width: 4, height: 4, init: 'single' as const }
    expect(evolveRows(elementary(170), options).rows).toEqual(field(
      [0, 0, 1, 0], [0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1],
    ))
    // Two top-only and two bottom-only patches remain separate classes.
    expect(detectFields(elementary(170), {
      ...options, blockWidth: 2, blockHeight: 2, minPercent: 50,
    })).toEqual({ hasFields: true, dominantCount: 2, dominantFraction: 0.5, distinctBlocks: 2, totalBlocks: 4 })
    expect(detectFields(elementary(170), {
      ...options, blockWidth: 2, blockHeight: 2, minPercent: 50.001,
    }).hasFields).toBe(false)
  })

  it.each([0, 1])('size %i yields only uniform 1x1 patches', (size) => {
    expect(detectFields(elementary(51), {
      width: size, height: size, init: 'single', blockWidth: size, blockHeight: size, minPercent: 0,
    })).toEqual(noFields)
  })
})

describe('classify: known classes and exact statistical boundaries', () => {
  it.each([0, 1])('rule 0 still becomes extinct at generation 1 for size %i', (size) => {
    expect(classifyRule(elementary(0), { width: size, height: size, init: 'single' })).toEqual({
      tag: 'Dead', stats: { reason: 'extinct', generation: 1, period: 0, density: 0, flux: 0 },
    })
  })

  it.each(['single', 'random'] as const)('rule 4 preserves isolated cells: class II (%s)', (init) => {
    const result = classifyRule(elementary(4), { width: 201, height: 160, init })
    expect(result).toMatchObject({ tag: 'Fixed', stats: { reason: 'cycle', period: 1, flux: 0 } })
    expect(result.stats.density).toBeGreaterThan(0)
    expect(result.stats.generation).toBe(init === 'single' ? 1 : 2)
  })

  it('rule 30 from a single seed reaches class III after its transient', () => {
    expect(classifyRule(elementary(30), { width: 80, height: 160, init: 'single' })).toMatchObject({
      tag: 'Chaotic', stats: { reason: 'window', generation: 160, period: 0 },
    })
  })

  // ВОПРОС, не подтверждённый баг: classify.ts:132-133. Правило 110,
  // W=201 H=160 random: ожидаемый класс Вольфрама IV (Complex), факт Chaotic,
  // flux=0.4205388153571765. Классификатор явно использует приближённую эвристику.
  it.skip('QUESTION: should rule 110 receive Complex with the default heuristic?', () => {
    expect(classifyRule(elementary(110), { width: 201, height: 160, init: 'random' }).tag).toBe('Complex')
  })

  // Rule 250 before wraparound: row y has y+1 live cells. Over 8 rows,
  // mean density = 4.5, fill = 9/128. Adjacent rows have disjoint support:
  // flux sum = 1 (initial sentinel) + (3+5+7+9+11+13+15)/64, mean = 127/512.
  it.each([
    { chaosFlux: 127 / 512, sparseFill: 9 / 128, tag: 'Chaotic' },
    { chaosFlux: 127 / 512 + 1e-9, sparseFill: 9 / 128, tag: 'Complex' },
    { chaosFlux: 127 / 512 + 1e-9, sparseFill: 9 / 128 - 1e-9, tag: 'Undefined' },
  ])('uses inclusive flux/fill boundaries: $tag', ({ tag, ...thresholds }) => {
    expect(classifyRule(elementary(250), {
      width: 64, height: 8, init: 'single', ...thresholds,
    })).toEqual({
      tag, stats: { reason: 'window', generation: 8, period: 0, density: 5, flux: 127 / 512, fill: 9 / 128 },
    })
  })

  it('windowFraction=1 uses the complete history of a single drifting cell', () => {
    expect(classifyRule(elementary(2), {
      width: 64, height: 16, init: 'single', windowFraction: 1,
    })).toEqual({
      tag: 'Periodic', stats: { reason: 'shifted-cycle', generation: 16, period: 1, density: 1, flux: 47 / 512, fill: 1 / 64, residual: 0, backgroundPeriod: 1, backgroundShift: -1 },
    })
  })

  // БАГ: classify.ts:111-122 не ограничивает windowSize высотой.
  // Вход: правило 2, W=64 H=16 single, windowFraction=0.5. start=-16;
  // ожидание: конечная статистика по доступным 16 строкам (как при fraction=1);
  // факт: Stable с density=NaN, flux=NaN, fill=NaN (чтение отрицательных индексов).
  it('BUG: a fractional window divisor must not read rows before the diagram', () => {
    expect(classifyRule(elementary(2), {
      width: 64, height: 16, init: 'single', windowFraction: 0.5,
    })).toEqual({
      tag: 'Periodic', stats: { reason: 'shifted-cycle', generation: 16, period: 1, density: 1, flux: 47 / 512, fill: 1 / 64, residual: 0, backgroundPeriod: 1, backgroundShift: -1 },
    })
  })
})

describe('allStates: non-extinct rules with missing states', () => {
  it('a three-state identity preserves 0 and 1 but never creates state 2', () => {
    expect(detectAllStates(identity3, { width: 7, height: 9, init: 'single', bottomPercent: 50 })).toEqual({
      hasAllStates: false, presentStates: 2, missingStates: [2], totalStates: 3,
    })
  })

  it.each([
    { bottomPercent: 87.499, presentStates: 1, missingStates: [0, 1], hasAllStates: false },
    { bottomPercent: 87.5, presentStates: 3, missingStates: [], hasAllStates: true },
    { bottomPercent: 101, presentStates: 3, missingStates: [], hasAllStates: true },
    { bottomPercent: -1, presentStates: 1, missingStates: [0, 1], hasAllStates: false },
  ])('rounds the bottom window and clamps percentages: $bottomPercent', ({ bottomPercent, ...expected }) => {
    // Literal rows: [0,1], [2,2], [2,2], [2,2]. The seed enters the
    // window exactly when round(4 * percent / 100) changes from 3 to 4.
    expect(detectAllStates(constant2, { width: 2, height: 4, init: 'single', bottomPercent })).toEqual({
      ...expected, totalStates: 3,
    })
  })

  it.each([0, 1])('size %i examines only the initial row and leaves the third state missing', (size) => {
    expect(detectAllStates(constant2, { width: size, height: size, init: 'single', bottomPercent: 100 })).toEqual({
      hasAllStates: false, presentStates: 2, missingStates: [2], totalStates: 3,
    })
  })
})
