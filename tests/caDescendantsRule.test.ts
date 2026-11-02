import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { useCaDescendantsRule } from '../src/composables/useCaDescendantsRule'
import type { CollisionMode, RuleMode } from '../src/types/ca'

function setup(states = 3, initialMode: RuleMode = 'descendants') {
  const stateCount = ref(states)
  const mode = ref<RuleMode>(initialMode)
  const refresh = vi.fn()
  const setMode = vi.fn((next: RuleMode) => { mode.value = next })
  const rule = useCaDescendantsRule(stateCount, { mode, refresh, setMode })
  return { rule, stateCount, mode, refresh, setMode }
}

// Handlers only read target.value; no browser or component mounting is needed.
const input = (value: string): Event => ({ target: { value } }) as unknown as Event

afterEach(() => { vi.restoreAllMocks() })

describe('useCaDescendantsRule: initial state and emission tables', () => {
  it('initializes independent state without invoking the context callbacks', () => {
    const { rule, refresh, setMode } = setup()
    expect(rule.emissionRules).toEqual({ 2: '111', 3: '111222', 4: '111222333', 5: '111222333444' })
    expect(rule.collisionMode.value).toBe('sum')
    expect(rule.collisionFixed.value).toBe(1)
    expect(rule.energyEnabled.value).toBe(false)
    expect(rule.initialEnergy.value).toBe(10)
    expect(rule.emissionInputValue.value).toBe('')
    expect(rule.emissionLabelText.value).toBe('')
    expect(rule.emissionStatusText.value).toBe('')
    rule.emissionRules[3] = '012'
    rule.energyEnabled.value = true
    const other = setup().rule
    expect(other.emissionRules[3]).toBe('111222')
    expect(other.energyEnabled.value).toBe(false)
    expect(refresh).not.toHaveBeenCalled()
    expect(setMode).not.toHaveBeenCalled()
  })

  it.each([2, 3, 4, 5, 11, 36])('builds three ordered children for each live state at %i states', (states) => {
    const { rule } = setup(states)
    rule.syncDescendantsInputs()
    const table = rule.currentEmissionTable()
    expect(table).toHaveLength(3 * (states - 1))
    for (let parent = 1; parent < states; parent++) {
      expect(table.slice((parent - 1) * 3, parent * 3)).toEqual([parent, parent, parent])
    }
    expect(rule.currentEmissionRule()).toHaveLength(table.length)
    expect(rule.emissionRules[states]).toBe(rule.emissionInputValue.value)
  })

  it.each([
    ['', '000000', [0, 0, 0, 0, 0, 0]],
    ['2', '200000', [2, 0, 0, 0, 0, 0]],
    [' 2?1\n0!9a-2', '210200', [2, 1, 0, 2, 0, 0]],
    ['012210120', '012210', [0, 1, 2, 2, 1, 0]],
    ['!?9z', '000000', [0, 0, 0, 0, 0, 0]],
  ])('normalizes %j into a padded string and numeric table without editing input', (raw, serialized, table) => {
    const { rule } = setup()
    rule.emissionInputValue.value = raw
    expect(rule.currentEmissionRule()).toBe(serialized)
    expect(rule.currentEmissionTable()).toEqual(table)
    expect(rule.emissionInputValue.value).toBe(raw)
    expect(rule.emissionRules[3]).toBe('111222')
  })

  it('serializes base-36 states in lowercase and restores the same directional table', () => {
    const { rule } = setup(36)
    rule.emissionInputValue.value = 'Z A!09Y'
    const serialized = rule.currentEmissionRule()
    expect(serialized).toBe('za09y' + '0'.repeat(100))
    expect(rule.currentEmissionTable().slice(0, 6)).toEqual([35, 10, 0, 9, 34, 0])
    const restored = setup(36).rule
    restored.emissionInputValue.value = serialized
    expect(restored.currentEmissionTable()).toEqual(rule.currentEmissionTable())
    expect(restored.currentEmissionRule()).toBe(serialized)
  })

  it('reacts to both input and state-count changes and returns a fresh table', () => {
    const { rule, stateCount } = setup(2)
    const table = computed(() => rule.currentEmissionTable())
    rule.emissionInputValue.value = '120'
    expect(table.value).toEqual([1, 0, 0])
    stateCount.value = 3
    expect(table.value).toEqual([1, 2, 0, 0, 0, 0])
    rule.emissionInputValue.value = '210'
    expect(table.value).toEqual([2, 1, 0, 0, 0, 0])
    rule.currentEmissionTable()[0] = 99
    expect(rule.currentEmissionTable()[0]).toBe(2)
  })
})

describe('emission storage and status', () => {
  it('stores a cleaned, truncated draft without padding or modifying the input', () => {
    const { rule } = setup()
    rule.emissionInputValue.value = '2?1'
    rule.storeCurrentEmission()
    expect(rule.emissionRules[3]).toBe('21')
    expect(rule.emissionInputValue.value).toBe('2?1')
    rule.emissionInputValue.value = '012210120'
    rule.storeCurrentEmission()
    expect(rule.emissionRules[3]).toBe('012210')
  })

  it.each([
    ['2?1', '21', '2/6 positions, the rest are treated as 0'],
    ['', '', '0/6 positions, the rest are treated as 0'],
    ['012210120', '012210', '6/6 positions filled'],
  ])('updates input, storage and status for %j', (raw, clean, status) => {
    const { rule, refresh, setMode } = setup()
    rule.emissionInputValue.value = raw
    rule.collisionFixed.value = 99
    rule.updateDescendantsStatus()
    expect(rule.emissionInputValue.value).toBe(clean)
    expect(rule.emissionRules[3]).toBe(clean)
    expect(rule.emissionStatusText.value).toBe(status)
    expect(rule.emissionLabelText.value).toBe('Emission: 6 digits, each live state (1..2) → (left, center, right) child')
    expect(rule.collisionFixed.value).toBe(2)
    expect(refresh).not.toHaveBeenCalled()
    expect(setMode).not.toHaveBeenCalled()
  })

  it('restores separate drafts while collision and energy settings remain global', () => {
    const { rule, stateCount } = setup(5)
    rule.emissionInputValue.value = '432'
    rule.storeCurrentEmission()
    rule.collisionMode.value = 'fixed'
    rule.collisionFixed.value = 4
    rule.energyEnabled.value = true
    rule.setInitialEnergy(25)
    stateCount.value = 2
    rule.syncDescendantsInputs()
    expect(rule.emissionInputValue.value).toBe('111')
    expect(rule.collisionFixed.value).toBe(1)
    rule.emissionInputValue.value = '01'
    rule.storeCurrentEmission()
    stateCount.value = 5
    rule.syncDescendantsInputs()
    expect(rule.emissionInputValue.value).toBe('432')
    expect(rule.emissionRules[2]).toBe('01')
    expect(rule.collisionMode.value).toBe('fixed')
    expect(rule.collisionFixed.value).toBe(1)
    expect(rule.energyEnabled.value).toBe(true)
    expect(rule.initialEnergy.value).toBe(25)
  })

  // Was a bug (found by Codex, cx005): a saved empty draft was treated as
  // missing. Input '' at 3 states, then 3 -> 2 -> 3 + sync gave the default
  // rule '111222' instead of '' (effective rule '000000').
  it('preserves an explicitly empty rule when switching away and back', () => {
    const { rule, stateCount } = setup()
    rule.onEmissionInput(input(''))
    expect(rule.currentEmissionRule()).toBe('000000')
    stateCount.value = 2
    rule.syncDescendantsInputs()
    stateCount.value = 3
    rule.syncDescendantsInputs()
    expect(rule.emissionInputValue.value).toBe('')
    expect(rule.currentEmissionRule()).toBe('000000')
  })
})

describe('emission editing', () => {
  it.each([
    ['012210', 0, 1, '112210'],
    ['012210', 2, 1, '010210'],
    ['012210', 0, -1, '212210'],
    ['012210', 4, -1, '012200'],
    ['2', 5, 1, '200001'],
    ['2', -1, 1, '200000'],
    ['2', 6, 1, '200000'],
  ] as const)('cycles %s at %i in direction %i', (raw, index, direction, expected) => {
    const { rule, refresh, setMode } = setup()
    rule.emissionInputValue.value = raw
    rule.onLegendEmissionCellClick(index, direction)
    expect(rule.emissionInputValue.value).toBe(expected)
    expect(rule.emissionRules[3]).toBe(expected)
    expect(rule.emissionStatusText.value).toBe('6/6 positions filled')
    // The parent composable owns rendering after legend/random actions.
    expect(refresh).not.toHaveBeenCalled()
    expect(setMode).not.toHaveBeenCalled()
  })

  it('defaults to forward cycling and wraps the highest base-36 digit in either direction', () => {
    const { rule } = setup(36)
    rule.emissionInputValue.value = 'z'
    rule.onLegendEmissionCellClick(0)
    expect(rule.currentEmissionRule()).toBe('0'.repeat(105))
    rule.onLegendEmissionCellClick(104, -1)
    expect(rule.currentEmissionRule()).toBe('0'.repeat(104) + 'z')
  })

  it.each([2, 3, 36])('generates and stores a deterministic random rule for %i states', (states) => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.999999)
      .mockReturnValueOnce(0).mockReturnValueOnce(0.5)
    const { rule, refresh, setMode } = setup(states)
    rule.onRandomEmission()
    const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz'
    const expected = '0' + alphabet[Math.floor(states / 2)] + alphabet[states - 1].repeat(3 * (states - 1) - 2)
    expect(rule.emissionInputValue.value).toBe(expected)
    expect(rule.emissionRules[states]).toBe(expected)
    expect(rule.emissionStatusText.value).toBe(`${expected.length}/${expected.length} positions filled`)
    expect(random).toHaveBeenCalledTimes(expected.length)
    expect(refresh).not.toHaveBeenCalled()
    expect(setMode).not.toHaveBeenCalled()
  })
})

describe('input callbacks and mode switching', () => {
  const edits: Array<[string, (rule: ReturnType<typeof useCaDescendantsRule>) => void]> = [
    ['emission', (rule) => rule.onEmissionInput(input('2?1'))],
    ['collision mode', (rule) => rule.setCollisionMode('fixed')],
    ['collision constant', (rule) => rule.setCollisionFixed(2)],
    ['collision input', (rule) => rule.onCollisionFixedInput(input('2'))],
    ['energy toggle', (rule) => rule.setEnergyEnabled(true)],
  ]

  it.each(edits)('%s refreshes once when already in descendants mode', (_name, edit) => {
    const { rule, refresh, setMode } = setup()
    edit(rule)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(setMode).not.toHaveBeenCalled()
  })

  it.each(edits)('%s switches from each other mode and refreshes on the next edit', (_name, edit) => {
    for (const initialMode of ['totalistic', 'local'] as const) {
      const { rule, mode, refresh, setMode } = setup(3, initialMode)
      edit(rule)
      expect(setMode).toHaveBeenCalledExactlyOnceWith('descendants')
      expect(mode.value).toBe('descendants')
      expect(refresh).not.toHaveBeenCalled()
      edit(rule)
      expect(refresh).toHaveBeenCalledTimes(1)
      expect(setMode).toHaveBeenCalledTimes(1)
    }
  })

  it('finishes sanitization and status updates before invoking refresh', () => {
    const { rule, refresh } = setup()
    refresh.mockImplementation(() => {
      expect(rule.emissionInputValue.value).toBe('21')
      expect(rule.emissionRules[3]).toBe('21')
      expect(rule.emissionStatusText.value).toBe('2/6 positions, the rest are treated as 0')
      expect(rule.currentEmissionTable()).toEqual([2, 1, 0, 0, 0, 0])
    })
    rule.onEmissionInput(input('2?1'))
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

describe('collision settings', () => {
  it.each<CollisionMode>(['sum', 'fixed', 'random'])('sets collision mode %s', (mode) => {
    const { rule } = setup()
    rule.setCollisionMode(mode)
    expect(rule.collisionMode.value).toBe(mode)
  })

  it.each([
    [-5, 0], [0, 0], [2.9, 2], [4, 4], [99, 4], [Infinity, 0], [-Infinity, 0],
  ])('clamps collision constant %s to %s', (value, expected) => {
    const { rule } = setup(5)
    rule.collisionFixed.value = value
    expect(rule.currentCollisionFixed()).toBe(expected)
    expect(rule.collisionFixed.value).toBe(value)
    rule.setCollisionFixed(value)
    expect(rule.collisionFixed.value).toBe(expected)
  })

  it('ignores a NaN setter input without switching modes or refreshing', () => {
    const { rule, mode, refresh, setMode } = setup(3, 'local')
    rule.setCollisionFixed(NaN)
    expect(rule.collisionFixed.value).toBe(1)
    expect(mode.value).toBe('local')
    expect(refresh).not.toHaveBeenCalled()
    expect(setMode).not.toHaveBeenCalled()
    rule.collisionFixed.value = NaN
    expect(rule.currentCollisionFixed()).toBe(0)
  })

  it.each(['', ' ', 'invalid', 'NaN'])('ignores invalid numeric input %j', (raw) => {
    const { rule, refresh, setMode } = setup(5, 'local')
    rule.onCollisionFixedInput(input(raw))
    expect(rule.collisionFixed.value).toBe(1)
    expect(refresh).not.toHaveBeenCalled()
    expect(setMode).not.toHaveBeenCalled()
  })

  it.each([[' 3 ', 3], ['2.9', 2], ['-2', 0], ['99', 4], ['3abc', 3], ['0x10', 0]] as const)(
    'parses input %j as a decimal integer, giving %i', (raw, expected) => {
      const { rule } = setup(5)
      rule.onCollisionFixedInput(input(raw))
      expect(rule.collisionFixed.value).toBe(expected)
    }
  )
})

describe('energy settings', () => {
  it.each([
    [-Infinity, 1], [-10, 1], [0, 1], [1, 1], [1.9, 1], [25.9, 25],
    [1000000, 1000000], [1000001, 1000000], [Infinity, 1000000],
  ])('clamps initial energy %s to %s without mode changes or rendering', (value, expected) => {
    const { rule, refresh, setMode } = setup(3, 'local')
    expect(rule.clampInitialEnergy(value)).toBe(expected)
    expect(rule.initialEnergy.value).toBe(10)
    rule.setInitialEnergy(value)
    expect(rule.initialEnergy.value).toBe(expected)
    expect(refresh).not.toHaveBeenCalled()
    expect(setMode).not.toHaveBeenCalled()
  })

  it('ignores NaN and retains the previously chosen energy', () => {
    const { rule } = setup()
    rule.setInitialEnergy(42)
    rule.setInitialEnergy(NaN)
    expect(rule.initialEnergy.value).toBe(42)
  })

  it('can enable and disable energy without losing the configured initial value', () => {
    const { rule } = setup()
    rule.setInitialEnergy(42)
    rule.setEnergyEnabled(true)
    expect(rule.energyEnabled.value).toBe(true)
    rule.setEnergyEnabled(false)
    expect(rule.energyEnabled.value).toBe(false)
    expect(rule.initialEnergy.value).toBe(42)
  })
})
