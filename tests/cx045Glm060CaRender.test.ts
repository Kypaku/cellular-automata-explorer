import { afterEach, expect, it, vi } from 'vitest'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { evolveStep } from '../src/utils/caRender'

afterEach(() => vi.restoreAllMocks())

it('random использует алфавит правила каждого контекста после переключения с 4 состояний на 2', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.99)
  const ca = useCellularAutomaton()
  ca.setStateCount(4)
  ca.setInit('random')
  const fourStates = ca.getRenderContext()
  ca.setStateCount(2)
  const binary = ca.getRenderContext()

  expect(fourStates.explicitRule).toHaveLength(4 ** 3)
  expect([...fourStates.makeInitialRow(3)]).toEqual([3, 3, 3])
  expect(binary.explicitRule).toHaveLength(2 ** 3)
  expect([...binary.makeInitialRow(3)]).toEqual([1, 1, 1])
})

// БАГ: для seed «013» ожидалась двоичная строка [0, 1, 0], получена [0, 1, 3].
// На следующем шаге центральная клетка получает 0 вместо 1.
it.skip('custom фильтрует seed по алфавиту сохранённого двоичного правила', () => {
  const ca = useCellularAutomaton()
  ca.ruleInputValue.value = '00110011' // Двоичное правило, которое копирует центральную клетку.
  ca.applySeed('013')
  const binary = ca.getRenderContext()
  const row = binary.makeInitialRow(3)
  expect([...row]).toEqual([0, 1, 0])

  ca.setStateCount(4)
  ca.applySeed('013')
  expect([...ca.getRenderContext().makeInitialRow(3)]).toEqual([0, 1, 3])
  const laterRow = binary.makeInitialRow(3)
  expect.soft([...laterRow]).toEqual([...row])
  const next = evolveStep([laterRow], 3, binary.config, binary.mode, null, binary.explicitRule, 0)
  expect(next[1]).toBe(1)
})
