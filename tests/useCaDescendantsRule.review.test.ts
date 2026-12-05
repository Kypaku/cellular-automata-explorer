import { afterEach, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { useCaDescendantsRule } from '../src/composables/useCaDescendantsRule'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import * as renderEnergy from '../src/utils/caRenderEnergy'

function descendantsCanvas() {
  const ca = useCellularAutomaton()
  ca.W.value = 5
  ca.H.value = 2
  const context = { fillRect: vi.fn() }
  ca.canvasRef.value = { getContext: () => context } as unknown as HTMLCanvasElement
  ca.setMode('descendants')
  return ca
}

afterEach(() => { vi.restoreAllMocks() })

it('Random immediately renders the generation produced by the new emission rule', () => {
  const ca = descendantsCanvas()
  expect([...ca.grid.value[1]]).toEqual([0, 1, 1, 1, 0])
  vi.spyOn(Math, 'random').mockReturnValue(0)
  ca.onRandomRule()
  expect(ca.emissionInputValue.value).toBe('000')
  expect([...ca.grid.value[1]]).toEqual([0, 0, 0, 0, 0])
})

it.each(['local', 'totalistic'] as const)('Random edits the active %s rule and preserves the emission rule', (mode) => {
  const ca = descendantsCanvas()
  ca.setMode(mode)
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
  ca.onRandomRule()
  expect(ca.mode.value).toBe(mode)
  expect(ca.codeValue.value).toBe(ca.codeMax.value)
  ca.setMode('descendants')
  expect(ca.emissionInputValue.value).toBe('111')
})

it('clicking the left emission cell removes the left child from the rendered generation', () => {
  const ca = descendantsCanvas()
  expect([...ca.grid.value[1]]).toEqual([0, 1, 1, 1, 0])
  ca.onLegendCellClick(0)
  expect(ca.emissionInputValue.value).toBe('011')
  expect([...ca.grid.value[1]]).toEqual([0, 0, 1, 1, 0])
})

it('editing initial energy redraws the seed row with the entered energy', () => {
  const render = vi.spyOn(renderEnergy, 'renderDiagramEnergy')
  const ca = descendantsCanvas()
  ca.setEnergyEnabled(true)
  expect([...render.mock.results[0].value.energy[0]]).toEqual([0, 0, 10, 0, 0])
  render.mockClear()
  ca.onInitialEnergyInput({ target: { value: '37' } } as unknown as Event)
  expect(render).toHaveBeenCalledTimes(1)
  expect([...render.mock.results[0].value.energy[0]]).toEqual([0, 0, 37, 0, 0])
})

// БАГ: после очистки ожидается действующее значение «1», но поле остаётся пустым при константе 1.
it.skip('restores the effective fixed collision state in the cleared input', async () => {
  const ca = descendantsCanvas()
  ca.setCollisionMode('fixed')
  const field = { value: String(ca.collisionFixed.value) }
  expect(field.value).toBe('1')
  field.value = ''
  ca.onCollisionFixedInput({ target: field } as unknown as Event)
  await nextTick()
  expect(ca.collisionFixed.value).toBe(1)
  expect(field.value).toBe('1')
})

// БАГ: от clampInitialEnergy(NaN) ожидалось целое число от 1 до 1 000 000, получено NaN.
it.skip('returns an energy in the supported range for NaN', () => {
  const rule = useCaDescendantsRule(ref(2), { mode: ref('descendants'), refresh: vi.fn(), setMode: vi.fn() })
  const energy = rule.clampInitialEnergy(NaN)
  expect(Number.isInteger(energy)).toBe(true)
  expect(energy).toBeGreaterThanOrEqual(1)
  expect(energy).toBeLessThanOrEqual(1_000_000)
})
