import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import type { EffectScope } from 'vue'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { useComplexConditions } from '../src/composables/useComplexConditions'

const input = (value: string): Event => ({ target: { value } }) as unknown as Event
const scopes: EffectScope[] = []

function explorer() {
  const scope = effectScope()
  scopes.push(scope)
  const ca = scope.run(() => useCellularAutomaton())!
  ca.initialize()
  return ca
}

afterEach(() => {
  scopes.splice(0).forEach(scope => scope.stop())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('cx029: surviving composable mutants', () => {
  // M01: force || !dirty -> force && !dirty.
  it('M01: updates an unedited local table when the totalistic code changes', () => {
    const ca = explorer()
    ca.setMode('totalistic')
    ca.onCodeNumberInput(input('0'))
    ca.setMode('local')
    expect(ca.ruleInputValue.value).toBe('00000000')
    expect(ca.getRenderContext().explicitRule).toBe('00000000')
    expect(ca.codeValue.value).toBe(0)
  })

  it('M01: explicit conversion replaces a hand-edited local table', () => {
    const ca = explorer()
    ca.onRuleInput(input('11111111'))
    ca.setMode('totalistic')
    ca.onCodeNumberInput(input('0'))
    expect(ca.ruleInputValue.value).toBe('11111111')
    ca.convertTotalisticToTemplate()
    expect(ca.mode.value).toBe('local')
    expect(ca.ruleInputValue.value).toBe('00000000')
    expect(ca.codeValue.value).toBe(0)
  })

  // M02: states^localDigits - 1 -> + 1.
  it('M02: exposes and clamps to the last elementary rule code, 255', () => {
    const ca = explorer()
    expect(ca.codeMax.value).toBe(255)
    ca.onCodeNumberInput(input('256'))
    expect(ca.codeValue.value).toBe(255)
    expect(ca.ruleInputValue.value).toBe('11111111')
    expect(ca.sliderLabelText.value).toBe('Local rule code (0-255)')
  })

  // M03: removal of the local-mode guard on stochastic options.
  it.each(['totalistic', 'descendants'] as const)(
    'M03: hides stochastic options in %s and restores them in local mode', mode => {
      const ca = explorer()
      ca.applyRuleJson('01000000', { 1: '10' })
      expect(ca.stochasticOptions.value).toEqual({ 1: '10' })
      ca.setMode(mode)
      expect(ca.stochasticOptions.value).toBeNull()
      expect(ca.captureRuleSnapshot().stochastic).toBeUndefined()
      ca.setMode('local')
      expect(ca.stochasticOptions.value).toEqual({ 1: '10' })
    }
  )

  // M04: random() * (totalisticMax + 1) -> random() * totalisticMax.
  it.each([[2, 15, '1111'], [3, 2186, '2222222']] as const)(
    'M04: random totalistic rules can reach the maximum at %i states', (states, max, digits) => {
      const ca = explorer()
      ca.setStateCount(states)
      ca.setMode('totalistic')
      vi.spyOn(Math, 'random').mockReturnValue(1 - Number.EPSILON)
      ca.onRandomRule()
      expect(ca.codeValue.value).toBe(max)
      expect(ca.codeText.value).toBe(String(max))
      expect(ca.getRenderContext().sums).toEqual([...digits].map(Number))
    }
  )

  // M05 is equivalent: parseInt('') is NaN; the big-code parser rejects ''.
  it.each(['local', 'totalistic', 'big-totalistic'] as const)(
    'M05: empty code input leaves %s unchanged', variant => {
      const ca = explorer()
      if (variant !== 'local') ca.setMode('totalistic')
      if (variant === 'big-totalistic') {
        ca.setNeighborhood(7)
        ca.setDepth(8)
        expect(ca.bigCode.value).toBe(true)
      }
      ca.onCodeNumberInput(input('9'))
      const before = ca.captureRuleSnapshot()
      ca.onCodeNumberInput(input(''))
      expect(ca.captureRuleSnapshot()).toEqual(before)
      expect(ca.codeText.value).toBe('9')
    }
  )

  // M06: default init single -> random.
  it('M06: starts with one live cell in the center', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const ca = explorer()
    expect([...ca.getRenderContext().makeInitialRow(11)]).toEqual([
      0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0,
    ])
    expect(ca.init.value).toBe('single')
    expect(ca.shareState.value.init).toBe('single')
  })

  // M21: index >= digits -> index > digits. A shape change can precede
  // Vue's queued watcher, while the old condition still has its undo values.
  it('M21: ignores an undo index at the new table length before the shape watcher runs', () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn() })
    const states = ref(3)
    const rule = ref('0'.repeat(27))
    const scope = effectScope()
    scopes.push(scope)
    const api = scope.run(() => useComplexConditions({
      stateCount: () => states.value,
      neighborhood: () => 3,
      depth: () => 1,
      localRule: () => rule.value,
      stochasticOptions: () => null,
      apply: value => { rule.value = value.rule },
    }))!
    api.jsonInput.value = '{ "022": 1 }'
    api.mirrorInput.value = false
    api.submit()
    expect(api.error.value).toBe('')
    const condition = api.conditions.value[0]
    api.toggleCondition(condition)
    expect(condition.previous).toEqual({ 8: '0' })
    expect(rule.value[8]).toBe('1')

    states.value = 2
    api.toggleCondition(condition)
    expect(rule.value).toBe('00000000')
    expect(condition.enabled).toBe(false)
    expect(condition.previous).toBeNull()
  })
})
