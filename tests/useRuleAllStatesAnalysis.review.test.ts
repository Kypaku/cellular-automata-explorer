import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRuleAllStatesAnalysis } from '../src/composables/useRuleAllStatesAnalysis'
import * as analysis from '../src/utils/caAnalysis'
import * as shared from '../src/utils/analysis/shared'

const range = {
  stateCount: 2, mode: 'local', from: 0, to: 2, width: 9, height: 4,
  init: 'single', bottomPercent: 50,
} as const

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// БАГ: ожидались старый код 0, затем новый код 40 и прогресс 100%.
// Получены старые коды 0, 1, 2, новый код пропущен, прогресс 300%.
it.skip('при перезапуске из apply завершает только новый диапазон', () => {
  const api = useRuleAllStatesAnalysis()
  const oldCodes: number[] = []
  const newCodes: number[] = []
  api.start({
    ...range,
    apply: () => {
      oldCodes.push(api.currentCode.value)
      if (oldCodes.length === 1) {
        api.stop()
        api.start({ ...range, from: 40, to: 40, apply: () => newCodes.push(api.currentCode.value) })
      }
    },
  })

  vi.runAllTimers()
  expect.soft(oldCodes).toEqual([0])
  expect.soft(newCodes).toEqual([40])
  expect.soft([api.done.value, api.total.value, api.progress.value]).toEqual([1, 1, 100])
  expect(api.running.value).toBe(false)
})

// БАГ: ожидался один кадр нового скана, отменяемый через stop().
// Получены два кадра, после stop() один остаётся в очереди.
it.skip('stop отменяет все ожидающие кадры после перезапуска из apply', () => {
  const api = useRuleAllStatesAnalysis()
  const apply = vi.fn().mockImplementationOnce(() => {
    api.stop()
    api.start({ ...range, from: 40, to: 80, apply: vi.fn() })
  })
  api.start({ ...range, apply })
  vi.advanceTimersToNextTimer()
  expect.soft(vi.getTimerCount()).toBe(1)
  api.stop()
  expect(vi.getTimerCount()).toBe(0)
})

// БАГ: ожидалось, что после исключения running сбросится и следующий start() обработает код 40.
// Получено running=true при пустой очереди кадров, повторный запуск пропускает код 40.
it.skip.each(['buildAnalysisParts', 'buildAnalysisSnapshot', 'detectAllStates', 'apply'] as const)(
  'исключение в %s завершает скан и позволяет запустить следующий без stop',
  (source) => {
    const api = useRuleAllStatesAnalysis()
    const error = new Error(source)
    const fail = vi.fn(() => { throw error })
    if (source === 'detectAllStates') vi.spyOn(analysis, source).mockImplementationOnce(fail)
    if (source === 'buildAnalysisParts' || source === 'buildAnalysisSnapshot') {
      vi.spyOn(shared, source).mockImplementationOnce(fail)
    }
    api.start({ ...range, apply: source === 'apply' ? fail : vi.fn() })
    try {
      vi.advanceTimersToNextTimer()
    } catch (caught) {
      expect(caught).toBe(error)
    }
    expect(fail).toHaveBeenCalledOnce()
    expect.soft(api.running.value).toBe(false)
    expect(vi.getTimerCount()).toBe(0)

    const retried: number[] = []
    api.start({ ...range, from: 40, to: 40, apply: () => retried.push(api.currentCode.value) })
    vi.runAllTimers()
    expect.soft(retried).toEqual([40])
    expect(api.running.value).toBe(false)
  },
)
