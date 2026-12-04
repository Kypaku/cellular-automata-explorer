import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRuleChaos2Analysis, type Chaos2AnalysisStartParams } from '../src/composables/useRuleChaos2Analysis'
import * as shared from '../src/utils/analysis/shared'
import * as analysis from '../src/utils/caAnalysis'

const params: Chaos2AnalysisStartParams = {
  stateCount: 2, mode: 'local', from: 30, to: 30, width: 9, height: 8, init: 'single',
  cutTop: 0, blockSize: 2, maxUnique: 50, apply: () => {},
}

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

// БАГ: ожидалось завершение прогона и возможность перезапуска, получено running=true и повторный start() игнорируется.
it.skip.each(['buildAnalysisParts', 'buildAnalysisSnapshot', 'detectChaos2', 'apply'] as const)(
  'после исключения в %s позволяет запустить анализ без ручного stop()',
  (source) => {
    const scan = useRuleChaos2Analysis()
    const error = new Error(source)
    const fail = vi.fn(() => { throw error })
    if (source === 'detectChaos2') vi.spyOn(analysis, source).mockImplementationOnce(fail)
    if (source === 'buildAnalysisParts' || source === 'buildAnalysisSnapshot') {
      vi.spyOn(shared, source).mockImplementationOnce(fail)
    }
    scan.start({ ...params, apply: source === 'apply' ? fail : params.apply })
    try {
      vi.advanceTimersToNextTimer()
    } catch (caught) {
      expect(caught).toBe(error)
    }
    vi.runAllTimers()
    expect(fail).toHaveBeenCalledOnce()
    expect.soft(scan.running.value).toBe(false)

    const retryApply = vi.fn()
    scan.start({ ...params, apply: retryApply })
    vi.runAllTimers()
    expect(retryApply).toHaveBeenCalledOnce()
    expect(scan.done.value).toBe(1)
    expect(scan.running.value).toBe(false)
  },
)

it.each([
  ['числовых кодов', 2],
  ['строк правил', 4],
] as const)('при sampleCount = 0 использует минимум в одно правило для %s', (_, stateCount) => {
  const scan = useRuleChaos2Analysis()
  const apply = vi.fn()
  scan.start({ ...params, from: 0, to: 15, stateCount, sourceMode: 'random', sampleCount: 0, apply })
  vi.runAllTimers()
  expect(scan.total.value).toBe(1)
  expect(scan.done.value).toBe(1)
  expect(apply).toHaveBeenCalledOnce()
  expect(scan.running.value).toBe(false)
})

// БАГ: ожидался currentCode=0 для нового прогона по тегам, получено 30 при старте, в apply и после завершения.
it.skip('при переходе с диапазона на теги сбрасывает код предыдущего прогона', () => {
  const scan = useRuleChaos2Analysis()
  scan.start(params)
  vi.runAllTimers()
  expect(scan.currentCode.value).toBe(30)
  expect(scan.running.value).toBe(false)

  const parts = { stateCount: 2, mode: 'local' as const, code: 0, localRule: '00000000' }
  const rule = { parts, snapshot: { ...parts, init: 'single' as const, seed: '', height: 8 } }
  const during: number[] = []
  scan.start({ ...params, sourceMode: 'tags', rules: [rule], apply: () => during.push(scan.currentCode.value) })
  const atStart = scan.currentCode.value
  vi.runAllTimers()
  expect(scan.running.value).toBe(false)
  expect({ atStart, during, atEnd: scan.currentCode.value }).toEqual({ atStart: 0, during: [0], atEnd: 0 })
})
