// cx016: independent known answers; all detectors and their dependencies are real.
import { describe, expect, it } from 'vitest'
import type { AgentSurvivalOptions, CustomPattern, RuleParts, SubAnalyzeOptions } from '../src/types/ca'
import {
  AGENT_TAG, ALL_STATES_TAG, ANALYSIS_TAGS, CHAOS2_TAG, CHAOS_TAG,
  CUSTOM_SEARCH_DEFAULTS, CUSTOM_SEARCH_TAG, FIELDS_TAG, GLIDERS_TAG,
  LARGE_STRUCTURES_TAG, LINES_TAG,
} from '../src/constants/ca'
import { codeToLocalRule, getConfig, LOCAL_MATERIALIZE_LIMIT } from '../src/utils/caMath'
import { buildConservingRule, canCheckConservation, checkConservation } from '../src/utils/caConservation'
import { detectAgentSurvival } from '../src/utils/analysis/agentSurvival'
import { detectCustomSearch } from '../src/utils/analysis/customSearch'
import { createEvolver } from '../src/utils/analysis/evolve'
import { subAnalyzeRule } from '../src/utils/analysis/subAnalysis'
import { testRuleAgainstAllTags } from '../src/utils/analysis/tagTest'

const elementary = (code: number): RuleParts => ({
  stateCount: 2, mode: 'local', code: 0, localRule: codeToLocalRule(code, 2),
})

// For each left neighbor, the three right-neighbor entries share the center output.
const ternary = (centerOutputs: string): RuleParts => ({
  stateCount: 3, mode: 'local', code: 0,
  localRule: [...centerOutputs].map((state) => state.repeat(3)).join('').repeat(3),
})

const template = (...rows: number[][]): CustomPattern => ({
  id: 'hand-drawn', width: rows[0].length, height: rows.length, cells: rows.flat(),
})

const search = (parts: RuleParts, patterns: CustomPattern[], width = 5, height = 4) =>
  detectCustomSearch(parts, { width, height, init: 'single', negativePatterns: patterns })
const absent = { passes: true, matchedIndex: -1, matchedX: -1, matchedY: -1 }
const match = (x: number, y: number, index = 0) =>
  ({ passes: false, matchedIndex: index, matchedX: x, matchedY: y })

describe('custom search: hand-drawn space-time diagrams', () => {
  // Rule 184 moves an isolated 1 right, including across the periodic boundary.
  const traffic = template(
    [0, 0, 1, 0, 0],
    [0, 0, 0, 1, 0],
    [0, 0, 0, 0, 1],
    [1, 0, 0, 0, 0],
  )

  it('matches the entire manually drawn rule-184 diagram, including wraparound', () => {
    expect(search(elementary(184), [traffic])).toEqual(match(0, 0))
  })

  it('rejects a full-field template when only its last cell is wrong', () => {
    const wrong = { ...traffic, cells: [...traffic.cells.slice(0, -1), 1] }
    expect(search(elementary(184), [wrong])).toEqual(absent)
  })

  it('includes the last legal x and y offsets when scanning', () => {
    // The ternary clock produces 010 / 121 / 202; this patch occurs only at (1,1).
    expect(search(ternary('120'), [template([2, 1], [0, 2])], 3, 3)).toEqual(match(1, 1))
  })

  it('does not wrap a search template across the right edge of the picture', () => {
    // The initial row is [0,1]; 10 exists only if the search crosses the picture edge.
    expect(search(elementary(184), [template([1, 0])], 2, 1)).toEqual(absent)
  })

  it('resets equality variables after a failed position and keeps variables independent', () => {
    // Independent variables may bind equal values (00/00) or different ones (01/10).
    expect(search(elementary(204), [template([-2, -3], [-3, -2])], 2, 2)).toEqual(absent)
    expect(search(elementary(204), [template([-2, -3], [-3, -2])], 5, 2)).toEqual(match(0, 0))
    expect(search(elementary(51), [template([-2, -3], [-3, -2])], 3, 2)).toEqual(match(0, 0))
    expect(search(elementary(204), [template([-2, 0, -2])], 3, 1)).toEqual(absent)
    // At x=0 the first variable binds 0 before failing; x=1 must rebind it to 1.
    expect(search(elementary(51), [template([-2, 0], [0, -2])], 3, 2)).toEqual(match(1, 0))
  })

  it('reports the later usable template when an earlier one is absent', () => {
    expect(search(elementary(184), [template([1, 1]), traffic])).toEqual(match(0, 0, 1))
  })

  it('matches state 2 literally and binds it through a nonconsecutive variable id', () => {
    // 0->1->2->0: the center reads 1,2,0; the flanks read 0,1,2.
    const cycle = ternary('120')
    expect(search(cycle, [template([2])], 3, 3)).toEqual(match(1, 1))
    expect(search(cycle, [template([1, -4, 1], [-4, 0, -4])], 3, 3)).toEqual(match(0, 1))
    expect(search(cycle, [template([2, 2, 2])], 3, 3)).toEqual(absent)
  })

  it.each([0, 1])('normalizes a square of size %d to the exact initial row [0,1]', (size) => {
    expect(search(elementary(0), [template([0, 1])], size, size)).toEqual(match(0, 0))
    expect(search(elementary(0), [template([0, 0])], size, size)).toEqual(absent)
  })

  it.each([
    { id: 'zero-width', width: 0, height: 1, cells: [] },
    { id: 'zero-height', width: 1, height: 0, cells: [] },
  ])('ignores the zero-area template $id without hiding a later valid match', (empty) => {
    expect(search(elementary(184), [empty, traffic])).toEqual(match(0, 0))
  })
})

const subOptions = (over: Partial<SubAnalyzeOptions> = {}): SubAnalyzeOptions => ({
  minWidth: 8, maxWidth: 8, step: 1, height: 4, keep: 4,
  chunkPercent: 50, tolerance: 0, init: 'single', ...over,
})

describe('sub-analysis: exact chunk sums and threshold boundaries', () => {
  it.each([false, true])('accepts exactly 100%% deviation (usePatterns=%s)', (usePatterns) => {
    // Identity: cell sums [0,4]. M=2: six background blocks of weight 0,
    // two stripe blocks of weight 1-2/6, so chunk sums [0,4/3]. Both deviate by 1.
    const options = subOptions({ usePatterns, patternSize: 2 })
    expect(subAnalyzeRule(elementary(204), { ...options, tolerance: 99.999 })).toEqual({
      foundWidth: null, foundDev: null, bestWidth: 8, bestDev: 1, tested: 1,
    })
    expect(subAnalyzeRule(elementary(204), { ...options, tolerance: 100 })).toEqual({
      foundWidth: 8, foundDev: 1, bestWidth: 8, bestDev: 1, tested: 1,
    })
  })

  it('retains the earliest best width on a tie and counts every failed width', () => {
    expect(subAnalyzeRule(elementary(204), subOptions({ minWidth: 4, maxWidth: 8, step: 2 }))).toEqual({
      foundWidth: null, foundDev: null, bestWidth: 4, bestDev: 1, tested: 3,
    })
  })

  it('assigns zero rarity to both pattern types when their frequencies tie', () => {
    // Width 4 gives one background and one stripe column, both with weight zero.
    expect(subAnalyzeRule(elementary(204), subOptions({
      minWidth: 4, maxWidth: 8, usePatterns: true, patternSize: 2,
    }))).toEqual({ foundWidth: 4, foundDev: 0, bestWidth: 4, bestDev: 0, tested: 1 })
  })

  it('starts at the first eligible width when the initial pattern maps have only one chunk', () => {
    expect(subAnalyzeRule(elementary(204), subOptions({
      minWidth: 6, maxWidth: 10, usePatterns: true, patternSize: 2, tolerance: 100,
    }))).toEqual({ foundWidth: 8, foundDev: 1, bestWidth: 8, bestDev: 1, tested: 1 })
  })

  it('uses state magnitudes: ternary 0->1, 1->2 gives sums [2,3] and deviation 20%', () => {
    expect(subAnalyzeRule(ternary('120'), subOptions({
      minWidth: 4, maxWidth: 4, height: 2, keep: 1, tolerance: 20,
    }))).toEqual({ foundWidth: 4, foundDev: 0.2, bestWidth: 4, bestDev: 0.2, tested: 1 })
    expect(subAnalyzeRule(ternary('120'), subOptions({
      minWidth: 4, maxWidth: 4, height: 2, keep: 1, tolerance: 19.999,
    })).foundWidth).toBeNull()
  })

  it.each([0, 1])('zero/one options (%d) still measure the initial seed, not a later empty row', (size) => {
    expect(subAnalyzeRule(elementary(0), subOptions({
      minWidth: size, maxWidth: size, height: size, keep: size, step: size,
      chunkPercent: size,
    }))).toEqual({ foundWidth: null, foundDev: null, bestWidth: 4, bestDev: 3, tested: 1 })
  })
})

const agentOptions = (over: Partial<AgentSurvivalOptions> = {}): AgentSurvivalOptions => ({
  width: 3, height: 7, init: 'single', memorySize: 3,
  sequenceLength: 1, health: 4, stagnantRepeats: 1, ...over,
})

describe('agent survival: a three-state clock and exact terminal generation', () => {
  it('learns all three temporal states and survives with exactly one health point', () => {
    expect(detectAgentSurvival(ternary('120'), agentOptions())).toEqual({
      survived: true, stopReason: 'survived', generations: 7, healthLeft: 1, unknownHits: 3, learned: 3,
    })
  })

  it('loses every reading with only two slots for a three-state clock', () => {
    expect(detectAgentSurvival(ternary('120'), agentOptions({ memorySize: 2 }))).toEqual({
      survived: false, stopReason: 'died', generations: 4, healthLeft: 0, unknownHits: 4, learned: 2,
    })
  })

  it('does not report survival when the final reading spends the last health point', () => {
    expect(detectAgentSurvival(ternary('120'), agentOptions({ height: 3, health: 3 }))).toEqual({
      survived: false, stopReason: 'died', generations: 3, healthLeft: 0, unknownHits: 3, learned: 3,
    })
  })

  it('learns the first complete sequence exactly on the final generation', () => {
    expect(detectAgentSurvival(ternary('120'), agentOptions({ height: 3, sequenceLength: 3 }))).toEqual({
      survived: true, stopReason: 'survived', generations: 3, healthLeft: 3, unknownHits: 1, learned: 1,
    })
  })

  it('checks stagnation only if another generation is required', () => {
    expect(detectAgentSurvival(elementary(204), agentOptions({ height: 2, stagnantRepeats: 2 }))).toEqual({
      survived: true, stopReason: 'survived', generations: 2, healthLeft: 3, unknownHits: 1, learned: 1,
    })
    expect(detectAgentSurvival(elementary(204), agentOptions({ height: 3, stagnantRepeats: 2 }))).toEqual({
      survived: false, stopReason: 'stagnant', generations: 2, healthLeft: 3, unknownHits: 1, learned: 1,
    })
  })
})

describe('conservation: exact particle counts, not a simulation heuristic', () => {
  it.each([0, 1])('identifies all conserving elementary rules for particle %d', (particle) => {
    const accepted: number[] = []
    for (let code = 0; code < 256; code++) {
      const result = checkConservation(codeToLocalRule(code, 2), getConfig(2), particle)
      expect(result.supported).toBe(true)
      if (result.conserves) {
        accepted.push(code)
        expect(result.conflictIndex).toBe(-1)
      }
    }
    // Right shift, right traffic, identity, left traffic, left shift.
    expect(accepted).toEqual([170, 184, 204, 226, 240])
  })

  it.each([
    { code: 204, before: [1, 1, 0, 1, 0, 0], after: [1, 1, 0, 1, 0, 0] },
    { code: 184, before: [1, 1, 0, 1, 0, 0], after: [1, 0, 1, 0, 1, 0] },
    { code: 184, before: [0, 0, 0, 0, 0, 1], after: [1, 0, 0, 0, 0, 0] },
  ])('rule $code agrees with a hand-constructed cyclic row $before', ({ code, before, after }) => {
    const parts = elementary(code)
    const evolver = createEvolver(parts, { width: before.length, init: 'single' })
    evolver.current.set(before) // Set real initial data; no replacement of the evolver or detector.
    expect([...evolver.step()]).toEqual(after)
    expect(after.reduce((sum, state) => sum + state, 0)).toBe(before.reduce((sum, state) => sum + state, 0))
    expect(checkConservation(parts.localRule, getConfig(2), 1)).toMatchObject({
      supported: true, conserves: true, conflictIndex: -1,
    })
  })

  it.each([0, 255])('rejects constant rule %d, which changes the count on a mixed row', (code) => {
    for (const particle of [0, 1]) {
      const result = checkConservation(codeToLocalRule(code, 2), getConfig(2), particle)
      expect(result).toMatchObject({ supported: true, conserves: false })
      expect(result.conflictIndex).toBeGreaterThanOrEqual(0)
      expect(result.conflictIndex).toBeLessThan(8)
    }
  })

  it('three-state identity conserves every state; exchanging 0 and 1 conserves only 2', () => {
    for (const particle of [0, 1, 2]) {
      expect(checkConservation(ternary('012').localRule, getConfig(3), particle).conserves).toBe(true)
      expect(checkConservation(ternary('102').localRule, getConfig(3), particle).conserves).toBe(particle === 2)
    }
  })

  it.each([3, 5, 7])('recognizes identity with a %d-cell neighborhood', (neighborhood) => {
    const config = getConfig(3, neighborhood)
    const rule = Array.from({ length: config.localDigits }, (_, index) =>
      String(Math.floor(index / 3 ** config.radius) % 3)).join('')
    expect(checkConservation(rule, config, 2)).toMatchObject({
      supported: true, conserves: true, conflictIndex: -1,
    })
  })

  it('keeps the table-size support limit inclusive and rejects multi-row rules', () => {
    const config = getConfig(2)
    expect(canCheckConservation({ ...config, localDigits: LOCAL_MATERIALIZE_LIMIT })).toBe(true)
    expect(canCheckConservation({ ...config, localDigits: LOCAL_MATERIALIZE_LIMIT + 1 })).toBe(false)
    for (const unsupported of [getConfig(2, 3, 2), getConfig(6, 7)]) {
      expect(checkConservation('', unsupported, 1)).toMatchObject({
        supported: false, conserves: false, conflictIndex: -1,
      })
      expect(buildConservingRule('', unsupported, 1)).toBeNull()
    }
  })

  it('constructs the exact traffic rule from a flux seed, without mocking the builder', () => {
    // Node 2 (10) is closed under implications: its flux gives the right-moving rule 184.
    expect(buildConservingRule('00000000', getConfig(2), 1, () => 0.5)).toBe('00011101')
  })
})

describe('tag test: complete real-analysis decisions on simple rules', () => {
  it('assigns every tag as expected to the period-two NOT-center rule 51', () => {
    // Equal adjacent temporal values never occur. Twenty sampled rows give every
    // column exactly ten 1s, so LargeStructures is false; the agent learns two windows.
    const results = testRuleAgainstAllTags(elementary(51), [template([-2], [-2])])
    expect(results).toEqual([
      { tag: ANALYSIS_TAGS.PERIODIC, passed: true, kind: 'class' },
      { tag: FIELDS_TAG, passed: false, kind: 'orthogonal' },
      { tag: GLIDERS_TAG, passed: false, kind: 'orthogonal' },
      { tag: CUSTOM_SEARCH_TAG, passed: true, kind: 'orthogonal' },
      { tag: LINES_TAG, passed: false, kind: 'orthogonal' },
      { tag: CHAOS_TAG, passed: true, kind: 'orthogonal' },
      { tag: CHAOS2_TAG, passed: true, kind: 'orthogonal' },
      { tag: ALL_STATES_TAG, passed: true, kind: 'orthogonal' },
      { tag: AGENT_TAG, passed: true, kind: 'orthogonal' },
      { tag: LARGE_STRUCTURES_TAG, passed: false, kind: 'orthogonal' },
    ])
  })

  it('rejects custom search on identity because equal vertical cells always occur', () => {
    expect(testRuleAgainstAllTags(elementary(204), [template([-2], [-2])])).toContainEqual({
      tag: CUSTOM_SEARCH_TAG, passed: false, kind: 'orthogonal',
    })
  })

  it('an extinguished rule receives NoLines, but neither AllStates, Agent nor LargeStructures', () => {
    const results = testRuleAgainstAllTags(elementary(0))
    for (const [tag, passed] of [
      [LINES_TAG, true], [ALL_STATES_TAG, false], [AGENT_TAG, false], [LARGE_STRUCTURES_TAG, false],
    ] as const) {
      expect(results).toContainEqual({ tag, passed, kind: 'orthogonal' })
    }
  })

  // BUG: src/utils/analysis/tagTest.ts:81-84 checks neither diagram bounds nor cell count.
  // Input: rule 0, a 202x1 zero template (default diagram width 201).
  // Expected per the function contract: omit CustomSearch because no usable template remains.
  // Actual: includes { tag: CUSTOM_SEARCH_TAG, passed: false, kind: 'orthogonal' }.
  it('BUG: omits custom search when the sole template is wider than the diagram', () => {
    const oversized = template(new Array<number>(CUSTOM_SEARCH_DEFAULTS.width + 1).fill(0))
    expect(testRuleAgainstAllTags(elementary(0), [oversized]).some((r) => r.tag === CUSTOM_SEARCH_TAG)).toBe(false)
  })

  // Same BUG, src/utils/analysis/tagTest.ts:81-84.
  // Input: rule 0, { width: 2, height: 2, cells: [0] }.
  // Expected: omit CustomSearch (incomplete template); actual: includes it with passed=false.
  it('BUG: omits custom search when the sole template has too few cells', () => {
    const incomplete = { id: 'incomplete', width: 2, height: 2, cells: [0] }
    expect(testRuleAgainstAllTags(elementary(0), [incomplete]).some((r) => r.tag === CUSTOM_SEARCH_TAG)).toBe(false)
  })
})
