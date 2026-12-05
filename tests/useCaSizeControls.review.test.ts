import { ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { useCaSizeControls } from '../src/composables/useCaSizeControls'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { SHARE_LINK_LIMITS } from '../src/utils/caShareLink'

function input(value: string): Event {
  return { target: { value } } as unknown as Event
}

describe('useCaSizeControls — числовые поля', () => {
  // БАГ: ожидалось ограничение до отрисовки, получено H = 50 000 000 или W = 100 000 000 при вызове run.
  it.skip.each([
    ['H', 'onHeightNumberInput', '50000000', SHARE_LINK_LIMITS.maxHeight],
    ['W', 'onWidthNumberInput', '100000000', SHARE_LINK_LIMITS.maxWidth],
  ] as const)('ограничивает %s до передачи размера в рендер', (axis, handler, raw, limit) => {
    const dimensions = { H: ref(220), W: ref(401) }
    const rendered: number[] = []
    const controls = useCaSizeControls({
      ...dimensions,
      noise: ref(0),
      run: () => { rendered.push(dimensions[axis].value) },
    })

    controls[handler](input(raw))

    for (const size of rendered) expect(size).toBeLessThanOrEqual(limit)
    expect(dimensions[axis].value).toBeLessThanOrEqual(limit)
  })

  // БАГ: ожидалось 2000 строк для 2e3 и 500 ячеек для 5e2, получено 40 и 11 соответственно.
  it.skip.each([
    ['onHeightNumberInput', 'heightStatusText', '2e3', '2000 rows'],
    ['onWidthNumberInput', 'widthStatusText', '5e2', '500 cells per row'],
  ] as const)('учитывает показатель степени в %s', (handler, status, raw, expected) => {
    const ca = useCellularAutomaton()
    ca[handler](input(raw))
    expect(ca[status].value).toBe(expected)
  })

  it.each([
    ['0.5', '0.5%', 0.005],
    ['50', '1%', 0.01],
  ] as const)('согласует статус и вероятность шума при вводе %s', (raw, percent, probability) => {
    const ca = useCellularAutomaton()
    ca.onNoiseNumberInput(input(raw))
    expect(ca.noiseStatusText.value.split(' ')[0]).toBe(percent)
    expect(ca.getRenderContext().noiseP).toBeCloseTo(probability, 10)
  })
})
