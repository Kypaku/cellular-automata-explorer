import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRuleAgentAnalysis, type AgentAnalysisStartParams } from '../src/composables/useRuleAgentAnalysis'

const params: AgentAnalysisStartParams = {
  stateCount: 2, mode: 'local', from: 255, to: 255, width: 9, height: 4, init: 'single',
  memorySize: 5, sequenceLength: 1, health: 7, stagnantRepeats: 0, apply: () => {},
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('после исключения в apply позволяет повторить анализ без ручного stop()', () => {
  const api = useRuleAgentAnalysis()
  const error = new Error('apply failed')
  const failingApply = vi.fn(() => { throw error })
  api.start({ ...params, apply: failingApply })
  try {
    vi.advanceTimersToNextTimer()
  } catch (caught) {
    // Способ передачи ошибки вызывающему коду не влияет на возможность перезапуска.
    expect(caught).toBe(error)
  }
  expect(failingApply).toHaveBeenCalledOnce()
  expect.soft(api.running.value).toBe(false)

  const retryApply = vi.fn()
  api.start({ ...params, apply: retryApply })
  vi.runAllTimers()
  expect(retryApply).toHaveBeenCalledOnce()
  expect(api.done.value).toBe(1)
  expect(api.running.value).toBe(false)
})

it('при переходе с диапазона на теги не показывает код из предыдущего запуска', () => {
  const api = useRuleAgentAnalysis()
  api.start(params)
  vi.runAllTimers()
  expect(api.done.value).toBe(1)
  expect(api.running.value).toBe(false)

  const parts = { stateCount: 2, mode: 'local' as const, code: 0, localRule: '00110011' }
  const rule = { name: 'identity', parts, snapshot: { ...parts, init: 'single' as const, seed: '', height: 4 } }
  const observedCodes: number[] = []
  api.start({
    ...params, sourceMode: 'tags', rules: [rule],
    apply: () => observedCodes.push(api.currentCode.value),
  })
  const codeAtStart = api.currentCode.value
  vi.runAllTimers()
  expect(api.done.value).toBe(1)
  expect(api.running.value).toBe(false)
  expect({ start: codeAtStart, during: observedCodes, end: api.currentCode.value })
    .toEqual({ start: 0, during: [0], end: 0 })
})
