import { describe, expect, it } from 'vitest'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { encodeShareLink, parseShareLink } from '../src/utils/caShareLink'

function input(value: string): Event {
  return { target: { value } } as unknown as Event
}

function explorer() {
  const ca = useCellularAutomaton()
  ca.initialize()
  return ca
}

describe('cx019: сохранение правил и затравок', () => {
  it('сохраняет непустые ручные правила и затравки отдельно для каждого числа состояний', () => {
    const ca = explorer()
    ca.onRuleInput(input('01010101'))
    ca.onSeedInput(input('101'))
    ca.onEmissionInput(input('010'))
    ca.setStateCount(3)
    ca.onRuleInput(input('012012'))
    ca.onSeedInput(input('202'))
    ca.onEmissionInput(input('120201'))
    ca.setStateCount(2)
    expect(ca.ruleInputValue.value).toBe('01010101')
    expect(ca.seedInputValue.value).toBe('101')
    expect(ca.emissionInputValue.value).toBe('010')
    ca.setMode('totalistic')
    ca.onCodeNumberInput(input('9'))
    ca.setMode('local')
    expect(ca.ruleInputValue.value).toBe('01010101')
    ca.setStateCount(3)
    expect(ca.ruleInputValue.value).toBe('012012')
    expect(ca.seedInputValue.value).toBe('202')
    expect(ca.emissionInputValue.value).toBe('120201')
  })

  it('восстанавливает непустое local-правило из сериализованного snapshot', () => {
    const ca = explorer()
    ca.onRuleInput(input('10101010'))
    const saved = JSON.parse(JSON.stringify(ca.captureRuleSnapshot()))
    ca.onRuleInput(input('11111111'))
    ca.applyRuleSnapshot(saved)
    expect(ca.shareState.value.localRule).toBe('10101010')
  })

  // BUG useCellularAutomaton.ts:630-638: '' означает нулевое правило, но ||
  // восстанавливает производное от старого totalistic-кода 6: 01111110 (код 126).
  it('пустое local-правило остаётся нулевым после capture/apply snapshot', () => {
    const ca = explorer()
    ca.onRuleInput(input(''))
    expect(ca.codeValue.value).toBe(0)
    const saved = JSON.parse(JSON.stringify(ca.captureRuleSnapshot()))
    ca.onRuleInput(input('11111111'))
    ca.applyRuleSnapshot(saved)
    expect(ca.codeValue.value).toBe(0)
    expect(ca.shareState.value.localRule).toBe('00000000')
  })

  // BUG useCellularAutomaton.ts:641: пустой emission draft сохраняется как '',
  // а при восстановлении || defaultEmissionRule заменяет его на '111'.
  it('пустое descendants-правило остаётся нулевым после capture/apply snapshot', () => {
    const ca = explorer()
    ca.onEmissionInput(input(''))
    expect(ca.getRenderContext().emission).toEqual([0, 0, 0])
    const saved = JSON.parse(JSON.stringify(ca.captureRuleSnapshot()))
    ca.onEmissionInput(input('111'))
    ca.applyRuleSnapshot(saved)
    expect(ca.getRenderContext().emission).toEqual([0, 0, 0])
  })

  // BUG useCellularAutomaton.ts:560: fitTotalisticToShape вызывается только
  // для строковой таблицы. Числовой код 64 возвращается при максимуме 15;
  // легенда/рендер читают его как 0, а ссылка с r=64 отвергается парсером.
  it.each(['neighborhood', 'depth'] as const)(
    'ограничивает сохранённый числовой код после смены %s при другом stateCount',
    (shape) => {
      const ca = explorer()
      ca.setMode('totalistic')
      if (shape === 'neighborhood') ca.setNeighborhood(7)
      else ca.setDepth(2)
      ca.onCodeNumberInput(input('64'))
      ca.setStateCount(3)
      if (shape === 'neighborhood') ca.setNeighborhood(3)
      else ca.setDepth(1)
      ca.setStateCount(2)
      expect(ca.codeMax.value).toBe(15)
      expect(ca.codeValue.value).toBe(15)
      expect(ca.getRenderContext().sums).toEqual([1, 1, 1, 1])
      expect(parseShareLink(encodeShareLink(ca.shareState.value)).kind).toBe('ok')
    },
  )

  // BUG useCellularAutomaton.ts:216-221,442-446: случайные выходы лишь скрыты,
  // но не сброшены. Два клика возвращают прежнюю строку и оживляют stochastic.
  it('редактирование легенды окончательно снимает прежние случайные выходы', () => {
    const ca = explorer()
    ca.applyRuleJson('00000000', { '0': '01' })
    expect(ca.stochasticOptions.value).toEqual({ '0': '01' })
    ca.onLegendCellClick(0)
    expect(ca.stochasticOptions.value).toBeNull()
    ca.onLegendCellClick(0)
    expect(ca.stochasticOptions.value).toBeNull()
    expect(ca.getRenderContext().stochastic).toBeNull()
  })

  // BUG useCellularAutomaton.ts:698 -> 707 -> 619 -> 283: новая ширина
  // применяется до сохранения старой затравки, обрезая её под чужую ссылку.
  it('узкая share-ссылка другого stateCount не обрезает сохранённую затравку', () => {
    const ca = explorer()
    const seed = '10'.repeat(12)
    ca.onSeedInput(input(seed))
    const link = parseShareLink('#v=1&s=3&m=local&r=0&w=11&h=40')
    if (link.kind !== 'ok') throw new Error('Некорректная тестовая ссылка')
    ca.applyShareState(link.state)
    ca.onWidthNumberInput(input('401'))
    ca.setStateCount(2)
    expect(ca.seedInputValue.value).toBe(seed)
  })
})

describe('cx020: пустые поля чужого режима в снимке', () => {
  // Ссылки и известные правила в totalistic-режиме передают localRule: '' —
  // это «не задано», local-вид должен строиться из кода, а не обнуляться.
  it('totalistic-снимок с localRule "" даёт local-вид этого кода', () => {
    const ca = explorer()
    const base = ca.captureRuleSnapshot()
    ca.applyRuleSnapshot({ ...base, mode: 'totalistic', code: 6, totalisticRule: '', localRule: '', emissionRule: '' })
    const want = ca.shareState.value
    ca.setMode('local')
    expect(ca.shareState.value.localRule).toMatch(/1/)
    ca.setMode('totalistic')
    expect(ca.shareState.value.code).toBe(want.code)
    ca.setMode('descendants')
    expect(ca.emissionInputValue.value).not.toBe('')
  })
})
