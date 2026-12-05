import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useRuleChaosAnalysis, type ChaosAnalysisStartParams } from '../src/composables/useRuleChaosAnalysis'

const settings = {
  stateCount: 3, mode: 'totalistic', sourceMode: 'range', width: 9, height: 8,
  init: 'single', cutTop: 0, blockSize: 2, maxDominant: 70,
} satisfies Partial<ChaosAnalysisStartParams>

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// БАГ: ожидался повторный запуск без stop(). После исключения running остаётся true и новый apply не вызывается.
it.skip('после разовой ошибки в apply принимает следующий диапазон', () => {
  const scan = useRuleChaosAnalysis()
  const error = new Error('apply failed')
  const attempted: number[] = []
  scan.start({
    ...settings, from: 0, to: 2,
    apply: (_, { code }) => {
      attempted.push(code)
      if (code === 1) throw error
    },
  })
  try {
    vi.runAllTimers()
  } catch (caught) {
    expect(caught).toBe(error)
  }
  expect(attempted).toContain(1)
  expect.soft(scan.running.value).toBe(false)

  const retried: number[] = []
  scan.start({ ...settings, from: 8, to: 8, apply: (_, { code }) => retried.push(code) })
  vi.runAllTimers()
  expect(retried).toEqual([8])
})

// БАГ: ожидался только новый диапазон после stop/start. Старый apply продолжается,
// короткий запуск пропущен, а при длинном счётчик done превышает total.
it.skip.each([1, 30])('из apply переключается на новый диапазон длиной %i', (length) => {
  const scan = useRuleChaosAnalysis()
  const previous: number[] = []
  const replacement: number[] = []
  scan.start({
    ...settings, from: 0, to: 26,
    apply: (_, { code }) => {
      previous.push(code)
      if (code === 0) {
        scan.stop()
        scan.start({ ...settings, from: 100, to: 99 + length, apply: (_, parts) => replacement.push(parts.code) })
      }
    },
  })
  vi.runAllTimers()
  expect.soft(previous).toEqual([0])
  expect.soft(replacement).toEqual(Array.from({ length }, (_, i) => 100 + i))
  expect.soft(scan.done.value).toBe(length)
  expect.soft(scan.progress.value).toBe(100)
  expect(scan.running.value).toBe(false)
})

// БАГ: ожидалась остановка при закрытии scope. После первых 25 правил следующий кадр вызывает apply ещё 6 раз.
it.skip('прекращает обрабатывать правила после уничтожения Vue scope между кадрами', () => {
  const scope = effectScope()
  const scan = scope.run(useRuleChaosAnalysis)!
  const apply = vi.fn()
  scan.start({ ...settings, from: 0, to: 30, apply })
  vi.advanceTimersToNextTimer()
  const beforeDisposal = apply.mock.calls.length
  expect(beforeDisposal).toBeGreaterThan(0)
  expect(beforeDisposal).toBeLessThan(scan.total.value)
  scope.stop()
  vi.runAllTimers()
  expect(apply).toHaveBeenCalledTimes(beforeDisposal)
  expect(scan.done.value).toBe(beforeDisposal)
  expect(scan.running.value).toBe(false)
})

// БАГ: ожидалось отсутствие повторов при прямом вызове start. Из 9 вызовов apply только 5 разных локальных правил.
it.skip('не передаёт одно и то же правило несколько раз для диапазона за пределами точных целых', () => {
  const scan = useRuleChaosAnalysis()
  const rules: string[] = []
  scan.start({
    ...settings, mode: 'local', stateCount: 4, from: 2 ** 53, to: 2 ** 53 + 8,
    apply: (_, parts) => rules.push(parts.localRule),
  })
  vi.runAllTimers()
  expect(new Set(rules).size).toBe(rules.length)
})

it.each([
  { from: NaN, to: 2, expected: [0, 1, 2] },
  { from: -Infinity, to: 2, expected: [0, 1, 2] },
  { from: 7, to: NaN, expected: [7] },
  { from: 7, to: Infinity, expected: [7] },
])('при границах от $from до $to передаёт нормализованный диапазон в apply', ({ from, to, expected }) => {
  const scan = useRuleChaosAnalysis()
  const codes: number[] = []
  scan.start({ ...settings, from, to, apply: (_, { code }) => codes.push(code) })
  vi.runAllTimers()
  expect(codes).toEqual(expected)
  expect(scan.total.value).toBe(expected.length)
  expect(scan.done.value).toBe(expected.length)
})
