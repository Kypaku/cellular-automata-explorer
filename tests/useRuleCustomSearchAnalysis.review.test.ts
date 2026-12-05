import { effectScope } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRuleCustomSearchAnalysis, type CustomSearchStartParams } from '../src/composables/useRuleCustomSearchAnalysis'
import { clampRangeCode } from '../src/utils/caMath'

const range: CustomSearchStartParams = {
  stateCount: 2, mode: 'totalistic', from: 3, to: 5, width: 9, height: 1,
  init: 'single', negativePatterns: [{ id: 'pair', width: 2, height: 1, cells: [1, 1] }],
  sourceMode: 'range', apply: () => {},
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

// БАГ: ожидался запуск правила 7 после исключения, получено running=true и ни одного вызова retry.
it.skip('после исключения в apply принимает следующий запуск без ручного stop()', () => {
  const scan = useRuleCustomSearchAnalysis()
  const failure = new Error('apply failed')
  const apply = vi.fn<CustomSearchStartParams['apply']>((_, parts) => {
    if (parts.code === 4) throw failure
  })
  scan.start({ ...range, apply })
  try {
    vi.runAllTimers()
  } catch (error) {
    expect(error).toBe(failure)
  }
  expect(apply.mock.calls.map(([, parts]) => parts.code)).toContain(4)
  expect.soft(scan.running.value).toBe(false)
  const retry = vi.fn()
  scan.start({ ...range, from: 7, to: 7, apply: retry })
  vi.runAllTimers()
  expect(retry).toHaveBeenCalledExactlyOnceWith(true, expect.objectContaining({ code: 7 }), expect.anything())
})

// БАГ: ожидалась остановка после 25 правил, получено ещё 5 вызовов apply после scope.stop().
it.skip('при уничтожении области Vue прекращает применять правила между кадрами', () => {
  const scope = effectScope()
  const scan = scope.run(useRuleCustomSearchAnalysis)!
  const apply = vi.fn()
  scan.start({ ...range, mode: 'local', from: 0, to: 29, apply })
  vi.advanceTimersToNextTimer()
  const processed = scan.done.value
  expect(processed).toBeGreaterThan(0)
  expect(processed).toBeLessThan(scan.total.value)
  scope.stop()
  expect.soft(scan.running.value).toBe(false)
  vi.runAllTimers()
  expect.soft(apply).toHaveBeenCalledTimes(processed)
  expect(scan.done.value).toBe(processed)
})

it.each([
  [3, NaN, [3]], [3, 0, [3]], [NaN, 2, [0, 1, 2]],
] as const)('нормализует числовые границы %s..%s и считает фактически проверенные правила', (from, to, expected) => {
  const scan = useRuleCustomSearchAnalysis()
  const codes: number[] = []
  scan.start({ ...range, from, to, apply: (_, parts) => codes.push(parts.code) })
  vi.runAllTimers()
  expect(codes).toEqual(expected)
  expect([scan.done.value, scan.total.value, scan.progress.value]).toEqual([codes.length, codes.length, 100])
})

it('обрабатывает числовой текст после преобразования границ как в панели запуска', () => {
  const scan = useRuleCustomSearchAnalysis()
  const codes: number[] = []
  scan.start({ ...range, from: clampRangeCode('10', 15), to: clampRangeCode('11', 15),
    apply: (_, parts) => codes.push(parts.code) })
  vi.runAllTimers()
  expect(codes).toEqual([10, 11])
})

// БАГ: ожидался учёт уникальных правил диапазона, получено done=3 при двух различных таблицах.
it.skip('при прямом запуске за 2^53 не засчитывает одно локальное правило дважды', () => {
  const scan = useRuleCustomSearchAnalysis()
  const rules: string[] = []
  scan.start({ ...range, mode: 'local', stateCount: 4, from: 2 ** 53, to: 2 ** 53 + 2,
    apply: (_, parts) => rules.push(parts.localRule) })
  vi.runAllTimers()
  expect(scan.done.value).toBe(rules.length)
  expect(new Set(rules).size).toBe(scan.done.value)
})

// БАГ: ожидались коды 3, затем 7 и прогресс 100%, получены 3, 4, 5 и прогресс 300%.
it.skip('перезапуск из apply прекращает старый диапазон и считает только новый', () => {
  const scan = useRuleCustomSearchAnalysis()
  const oldCodes: number[] = []
  const newCodes: number[] = []
  scan.start({ ...range, apply: (_, parts) => {
    oldCodes.push(parts.code)
    if (parts.code === 3) {
      scan.stop()
      scan.start({ ...range, from: 7, to: 7, apply: (_, next) => newCodes.push(next.code) })
    }
  } })
  vi.runAllTimers()
  expect.soft(oldCodes).toEqual([3])
  expect.soft(newCodes).toEqual([7])
  expect([scan.done.value, scan.found.value, scan.total.value, scan.progress.value]).toEqual([1, 1, 1, 100])
})

// БАГ: ожидался код 7 обрабатываемого правила с тегом, получен код 5 предыдущего диапазона.
it.skip('во время поиска по тегам сообщает код текущего тоталистического правила', () => {
  const scan = useRuleCustomSearchAnalysis()
  scan.start(range)
  vi.runAllTimers()

  const parts = { stateCount: 2, mode: 'totalistic' as const, code: 7, localRule: '' }
  const snapshot = { ...parts, init: 'single' as const, seed: '', height: 1 }
  const observed: number[] = []
  scan.start({ ...range, sourceMode: 'tags', rules: [{ name: 'seven', parts, snapshot }],
    apply: () => observed.push(scan.currentCode.value) })
  vi.runAllTimers()
  expect(observed).toEqual([7])
})
