// Tests for the conservation panel's glue (composables/useRuleConservation):
// which rule table it checks, how the offending template is spelled out, and
// that "make it conserve" / undo go through the explorer's own actions.
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import {
  conservationRuleTable,
  describeConservation,
  useRuleConservation,
} from '../src/composables/useRuleConservation'
import { checkConservation } from '../src/utils/caConservation'
import { buildLocalRuleFromTotalistic, codeToLocalRule, getConfig } from '../src/utils/caMath'
import type { RuleMode, RuleSnapshot } from '../src/types/ca'

const rule184 = codeToLocalRule(184, 2)
const rule110 = codeToLocalRule(110, 2)

/** Small deterministic random source (LCG) so built rules are reproducible. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** A minimal stand-in for the explorer: refs plus the rule actions the composable calls. */
function setup(initial: { mode?: RuleMode; stateCount?: number; neighborhood?: number; depth?: number; code?: number; rule?: string }) {
  const mode = ref<RuleMode>(initial.mode ?? 'local')
  const stateCount = ref(initial.stateCount ?? 2)
  const neighborhood = ref(initial.neighborhood ?? 3)
  const depth = ref(initial.depth ?? 1)
  const codeValue = ref(initial.code ?? 0)
  const ruleInputValue = ref(initial.rule ?? '')
  const applied: string[] = []
  const restored: RuleSnapshot[] = []

  const snapshot = (): RuleSnapshot => ({
    stateCount: stateCount.value,
    mode: mode.value,
    code: codeValue.value,
    localRule: ruleInputValue.value,
    neighborhood: neighborhood.value,
    depth: depth.value,
    init: 'single',
    seed: '',
    height: 100,
  })

  const api = useRuleConservation({
    mode,
    stateCount,
    neighborhood,
    depth,
    codeValue,
    ruleInputValue,
    applyRule: (rule) => {
      applied.push(rule)
      mode.value = 'local'
      ruleInputValue.value = rule
    },
    captureRuleSnapshot: snapshot,
    applyRuleSnapshot: (s) => {
      restored.push(s)
      mode.value = s.mode
      codeValue.value = s.code
      ruleInputValue.value = s.localRule
    },
    random: seeded(7),
  })
  return { api, mode, stateCount, neighborhood, depth, codeValue, ruleInputValue, applied, restored }
}

describe('conservationRuleTable', () => {
  it('pads a short local rule to the full template table', () => {
    expect(conservationRuleTable('local', 2, 3, 1, 0, '0111')).toBe('01110000')
  })

  it('expands a totalistic code into its template table', () => {
    expect(conservationRuleTable('totalistic', 3, 3, 1, 1155, '')).toBe(buildLocalRuleFromTotalistic(1155, 3))
  })

  it('has no table for descendants rules or tables too large to materialize', () => {
    expect(conservationRuleTable('descendants', 2, 3, 1, 0, '01')).toBeNull()
    expect(conservationRuleTable('local', 6, 7, 1, 0, '')).toBeNull()
  })
})

describe('describeConservation', () => {
  it('reports rule 184 as conserving state 1 with no conflict', () => {
    const view = describeConservation(rule184, getConfig(2), 1)
    expect(view).toMatchObject({ supported: true, conserves: true, conflict: null })
  })

  it('spells out the window checkConservation blames', () => {
    const config = getConfig(2)
    const view = describeConservation(rule110, config, 1)
    const { conflictIndex, detail } = checkConservation(rule110, config, 1)
    expect(view.conserves).toBe(false)
    expect(view.detail).toBe(detail)
    expect(view.conflict).not.toBeNull()
    const conflict = view.conflict!
    expect(conflict.index).toBe(conflictIndex)
    // Leftmost cell is the most significant digit of the template index.
    expect(conflict.cells.reduce((n, cell) => n * 2 + cell, 0)).toBe(conflictIndex)
    expect(conflict.centre).toBe(1)
    expect(conflict.output).toBe(Number(rule110[conflictIndex]))
    expect(detail).toContain(conflict.cells.join(''))
  })
})

describe('useRuleConservation', () => {
  it('follows the current rule and the chosen state', () => {
    const { api, ruleInputValue } = setup({ rule: rule184 })
    expect(api.supported.value).toBe(true)
    expect(api.view.value?.conserves).toBe(true)
    api.setParticle(0)
    // Rule 184 conserves 0s as well (cars and gaps swap places).
    expect(api.view.value?.conserves).toBe(true)
    ruleInputValue.value = rule110
    expect(api.view.value?.conserves).toBe(false)
  })

  it('keeps the chosen state inside the state range', () => {
    const { api, stateCount } = setup({ stateCount: 3, rule: '' })
    api.setParticle(2)
    expect(api.particle.value).toBe(2)
    stateCount.value = 2
    expect(api.particle.value).toBe(1)
    api.setParticle(-4)
    expect(api.particle.value).toBe(0)
  })

  it('switches off with a reason for unsupported shapes', () => {
    const multiRow = setup({ depth: 2 })
    expect(multiRow.api.supported.value).toBe(false)
    expect(multiRow.api.view.value).toBeNull()
    expect(multiRow.api.unsupportedText.value).toMatch(/single previous row/)
    expect(multiRow.api.makeConserving()).toBe(false)
    expect(multiRow.applied).toEqual([])

    const huge = setup({ stateCount: 6, neighborhood: 7 })
    expect(huge.api.supported.value).toBe(false)
    expect(huge.api.unsupportedText.value).toMatch(/too large/)

    const descendants = setup({ mode: 'descendants' })
    expect(descendants.api.supported.value).toBe(false)
    expect(descendants.api.unsupportedText.value).toMatch(/Descendants/)
  })

  it('makes the rule conserving through applyRule and can undo it', () => {
    const { api, applied, restored, ruleInputValue } = setup({ rule: rule110 })
    expect(api.view.value?.conserves).toBe(false)
    expect(api.canUndo.value).toBe(false)

    expect(api.makeConserving()).toBe(true)
    expect(applied).toHaveLength(1)
    expect(checkConservation(applied[0], getConfig(2), 1).conserves).toBe(true)
    expect(api.view.value?.conserves).toBe(true)
    expect(api.canUndo.value).toBe(true)
    expect(api.lastChange.value).toMatch(/templates changed|nothing changed/)

    api.undo()
    expect(restored).toHaveLength(1)
    expect(ruleInputValue.value).toBe(rule110)
    expect(api.canUndo.value).toBe(false)
    expect(api.lastChange.value).toBe('')
  })

  it('turns a totalistic rule into a conserving template rule', () => {
    const { api, mode, applied, restored } = setup({ mode: 'totalistic', stateCount: 3, code: 1155 })
    api.setParticle(2)
    expect(api.makeConserving()).toBe(true)
    expect(mode.value).toBe('local')
    expect(checkConservation(applied[0], getConfig(3), 2).conserves).toBe(true)
    api.undo()
    expect(restored[0]).toMatchObject({ mode: 'totalistic', code: 1155 })
    expect(mode.value).toBe('totalistic')
  })
})
