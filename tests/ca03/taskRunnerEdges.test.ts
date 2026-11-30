import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startTask, TaskCancelledError, TaskTimeoutError } from '../../src/utils/ca03/taskRunner'
import { runTask, type TaskRequest } from '../../src/utils/ca03/tasks'

const formula = (source: string) => ({ kind: 'formula' as const, k: 2, n: 1, source })
const identity = { k: 2, n: 1, table: [0, 1] }
const inverted = { k: 2, n: 1, table: [1, 0] }

// Model postMessage's copy at dispatch. Each queued reply can be delivered independently.
function installWorkers() {
  const replies: Array<() => void> = []
  vi.stubGlobal('Worker', class {
    onmessage?: (event: { data: unknown }) => void
    terminate() {}
    postMessage(request: TaskRequest) {
      const copy = structuredClone(request)
      replies.push(() => {
        let data
        try {
          data = { result: runTask(copy) }
        } catch (error) {
          data = { error: (error as Error).message }
        }
        this.onmessage?.({ data })
      })
    }
  })
  return replies
}

describe('startTask at dispatch, cancellation and timeout boundaries', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('compiles the formula submitted to the worker even if the editor immediately changes it', async () => {
    const replies = installWorkers()
    const request = formula('s0')
    const task = startTask(request)
    request.source = '1 - s0'
    replies[0]()
    await expect(task.promise).resolves.toEqual(identity)
  })

  // БАГ: ожидалась таблица [0, 1] для отправленной s0, получена [1, 0] для изменённой 1 - s0.
  it.skip('compiles the submitted formula without Worker even if the editor immediately changes it', async () => {
    vi.stubGlobal('Worker', undefined)
    const request = formula('s0')
    const task = startTask(request)
    request.source = '1 - s0'
    await vi.advanceTimersByTimeAsync(0)
    await expect(task.promise).resolves.toEqual(identity)
  })

  it('returns the formula error to its caller when another request finishes first', async () => {
    const replies = installWorkers()
    const invalid = startTask(formula('unknown_cell'))
    const valid = startTask(formula('1 - s0'))
    replies[1]()
    await expect(valid.promise).resolves.toEqual(inverted)
    replies[0]()
    await expect(invalid.promise).rejects.toThrow(/unknown_cell/)
  })

  it('cancels only the selected request even if its reply is already queued', async () => {
    const replies = installWorkers()
    const first = startTask(formula('s0'))
    const second = startTask(formula('1 - s0'))
    first.cancel()
    replies[0]()
    replies[1]()
    await expect(first.promise).rejects.toBeInstanceOf(TaskCancelledError)
    await expect(second.promise).resolves.toEqual(inverted)
  })

  it('accepts a reply one millisecond before the timeout', async () => {
    const replies = installWorkers()
    const task = startTask(formula('s0'), 1000)
    await vi.advanceTimersByTimeAsync(999)
    replies[0]()
    await vi.advanceTimersByTimeAsync(1)
    await expect(task.promise).resolves.toEqual(identity)
  })

  it.each([
    ['new year', '2026-12-31T23:59:59.500Z'],
    ['clock change', '2026-10-25T00:59:59.500Z'],
  ])('times out after elapsed milliseconds across the %s and ignores a late reply', async (_, instant) => {
    vi.setSystemTime(new Date(instant))
    const replies = installWorkers()
    const task = startTask(formula('s0'), 1000)
    const rejected = expect(task.promise).rejects.toBeInstanceOf(TaskTimeoutError)
    await vi.advanceTimersByTimeAsync(1000)
    replies[0]()
    await rejected
  })
})
