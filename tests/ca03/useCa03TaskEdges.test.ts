import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, watch } from 'vue'
import { useCa03Task } from '../../src/composables/useCa03Task'

const formula = (source: string) => ({ kind: 'formula' as const, k: 2, n: 1, source })
const identity = { k: 2, n: 1, table: [0, 1] }
const inverted = { k: 2, n: 1, table: [1, 0] }

describe('useCa03Task at the boundary between requests', () => {
  let scope: ReturnType<typeof effectScope>
  const createTask = () => scope.run(() => useCa03Task<'formula'>())!

  beforeEach(() => {
    scope = effectScope()
    vi.useFakeTimers()
    vi.stubGlobal('Worker', undefined)
  })

  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('restarts the debounce interval after an edit', async () => {
    const task = createTask()
    task.schedule(formula('unknown_cell'))
    await vi.advanceTimersByTimeAsync(119)
    task.schedule(formula('s0'))
    await vi.advanceTimersByTimeAsync(119)
    expect(task.status.value).toBe('pending')
    expect(task.result.value).toBeNull()
    expect(task.error.value).toBe('')
    // Allow the debounce timer and the background calculation to finish.
    await vi.advanceTimersByTimeAsync(2)
    expect(task.status.value).toBe('done')
    expect(task.result.value).toEqual(identity)
  })

  it('keeps the last successful result when an edit is cancelled just before dispatch', async () => {
    const task = createTask()
    task.run(formula('s0'))
    await vi.advanceTimersByTimeAsync(0)
    task.schedule(formula('1 - s0'))
    await vi.advanceTimersByTimeAsync(119)
    task.cancel()
    await vi.runAllTimersAsync()
    expect(task.status.value).toBe('idle')
    expect(task.result.value).toEqual(identity)
    expect(task.error.value).toBe('')
  })

  it('ignores an already computed result when clear wins before delivery', async () => {
    const task = createTask()
    task.run(formula('s0'))
    // Finish the calculation synchronously, leaving the promise reaction queued.
    vi.advanceTimersByTime(0)
    task.clear()
    await Promise.resolve()
    expect(task.status.value).toBe('idle')
    expect(task.result.value).toBeNull()
    expect(task.error.value).toBe('')
  })

  it('ignores a queued input error when a valid replacement is pending', async () => {
    const task = createTask()
    task.run(formula('unknown_cell'))
    vi.advanceTimersByTime(0)
    task.run(formula('1 - s0'))
    await Promise.resolve()
    expect(task.status.value).toBe('pending')
    expect(task.error.value).toBe('')
    await vi.runAllTimersAsync()
    expect(task.status.value).toBe('done')
    expect(task.result.value).toEqual(inverted)
  })

  it('reports which input failed and drops the result of the previous formula', async () => {
    const task = createTask()
    task.run(formula('s0'))
    await vi.advanceTimersByTimeAsync(0)
    expect(task.result.value).toEqual(identity)
    task.run(formula('unknown_cell'))
    await vi.advanceTimersByTimeAsync(0)
    expect(task.status.value).toBe('failed')
    expect(task.result.value).toBeNull()
    expect(task.error.value).toContain('unknown_cell')
  })

  it('removes the old input error while a corrected request is pending', async () => {
    const task = createTask()
    task.run(formula('unknown_cell'))
    await vi.advanceTimersByTimeAsync(0)
    expect(task.error.value).toContain('unknown_cell')
    task.schedule(formula('s0'))
    expect(task.status.value).toBe('pending')
    expect(task.error.value).toBe('')
  })

  it('honours cancellation as soon as the caller observes pending', async () => {
    const task = createTask()
    scope.run(() => watch(task.status, (status) => {
      if (status === 'pending') task.cancel()
    }, { flush: 'sync' }))
    task.run(formula('s0'))
    await vi.runAllTimersAsync()
    expect({ status: task.status.value, result: task.result.value }).toEqual({
      status: 'idle', result: null,
    })
  })
})
