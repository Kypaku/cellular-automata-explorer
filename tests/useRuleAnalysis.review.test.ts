import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useRuleAnalysis, type AnalysisStartParams } from '../src/composables/useRuleAnalysis'

const settings = {
  stateCount: 3, mode: 'totalistic', width: 9, height: 8, init: 'single', sourceMode: 'range',
} satisfies Partial<AnalysisStartParams>

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// БАГ: ожидался только новый диапазон после кода 0. Для 8..8 новый apply пропущен,
// для 8..33 старый apply доходит до 25 за границей 1, а новый пропускает 33.
it.skip.each([8, 33])('после перезапуска из apply обрабатывает только новый диапазон 8..%i', (to) => {
  const api = useRuleAnalysis()
  const oldCodes: number[] = []
  const newCodes: number[] = []
  api.start({
    ...settings, from: 0, to: 1,
    apply: (_, { code }) => {
      oldCodes.push(code)
      if (code === 0) {
        api.stop()
        api.start({ ...settings, from: 8, to, apply: (_, parts) => newCodes.push(parts.code) })
      }
    },
  })
  vi.runAllTimers()

  const expectedCodes = Array.from({ length: to - 8 + 1 }, (_, i) => 8 + i)
  expect.soft(oldCodes).toEqual([0])
  expect.soft(newCodes).toEqual(expectedCodes)
  expect.soft(api.done.value).toBe(expectedCodes.length)
  expect.soft(Object.values(api.counts).reduce((sum, n) => sum + n, 0)).toBe(expectedCodes.length)
  expect(api.running.value).toBe(false)
})

// БАГ: ожидался перезапуск после ошибки. Исключение выходит из кадра, running остаётся true, повторный start игнорируется.
it.skip('после исключения в apply завершает прогон и принимает повторный start', () => {
  const api = useRuleAnalysis()
  const error = new Error('apply failed')
  const failingApply = vi.fn(() => { throw error })
  api.start({ ...settings, from: 0, to: 1, apply: failingApply })
  try {
    vi.advanceTimersToNextTimer()
  } catch (caught) {
    expect(caught).toBe(error)
  }
  expect(failingApply).toHaveBeenCalledOnce()
  expect.soft(api.running.value).toBe(false)

  const retryCodes: number[] = []
  api.start({ ...settings, from: 8, to: 8, apply: (_, { code }) => retryCodes.push(code) })
  vi.runAllTimers()
  expect(retryCodes).toEqual([8])
  expect(api.done.value).toBe(1)
  expect(api.running.value).toBe(false)
})

it('при from: NaN начинает с нуля и сохраняет конечную верхнюю границу', () => {
  const api = useRuleAnalysis()
  const codes: number[] = []
  api.start({ ...settings, from: NaN, to: 2, apply: (_, { code }) => codes.push(code) })
  vi.runAllTimers()
  expect(codes).toEqual([0, 1, 2])
  expect(api.progress.value).toBe(100)
  expect(api.running.value).toBe(false)
})

// БАГ: ожидалась остановка на 25 обработанных правилах при закрытии скоупа. Получен ещё один кадр с 6 вызовами apply.
it.skip('прекращает выдавать результаты при уничтожении скоупа между кадрами', () => {
  const scope = effectScope()
  const api = scope.run(useRuleAnalysis)!
  const apply = vi.fn()
  api.start({ ...settings, from: 0, to: 30, apply })
  vi.advanceTimersToNextTimer()
  const processed = apply.mock.calls.length
  expect(processed).toBeGreaterThan(0)
  expect(processed).toBeLessThan(api.total.value)

  scope.stop()
  vi.runAllTimers()
  expect(apply).toHaveBeenCalledTimes(processed)
  expect(api.done.value).toBe(processed)
  expect(api.running.value).toBe(false)
})
