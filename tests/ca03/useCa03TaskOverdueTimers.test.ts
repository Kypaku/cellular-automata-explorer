import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useCa03Task } from '../../src/composables/useCa03Task'
import * as runner from '../../src/utils/ca03/taskRunner'

const debounceMs = 120
const formula = (source: string) => ({ kind: 'formula' as const, k: 2, n: 1, source })

// Registered immediately after schedule(), this timer witnesses the same deadline.
const afterDebounce = () => new Promise<void>(resolve => setTimeout(resolve, debounceMs))

function keepEventLoopBusyPastDeadline() {
  // Stay in the current JS turn while the native timers become due.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, debounceMs + 10)
}

describe('useCa03Task with an overdue debounce timer', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    scope = effectScope()
    vi.spyOn(runner, 'startTask')
  })

  afterEach(() => {
    scope.stop()
    vi.restoreAllMocks()
  })

  it.each(['clear', 'cancel', 'dispose'] as const)('%s prevents an overdue request from starting', async action => {
    const task = scope.run(() => useCa03Task<'formula'>())!
    task.schedule(formula('s0'))
    const afterA = afterDebounce()
    keepEventLoopBusyPastDeadline()

    if (action === 'dispose') scope.stop()
    else task[action]()
    await afterA

    expect(runner.startTask).not.toHaveBeenCalled()
    expect(task.status.value).toBe('idle')
    expect(task.result.value).toBeNull()
    expect(task.error.value).toBe('')
  })

  it('can clear the replacement after the old timer had its turn', async () => {
    const task = scope.run(() => useCa03Task<'formula'>())!
    task.schedule(formula('s0'))
    const afterA = afterDebounce()
    keepEventLoopBusyPastDeadline()

    task.schedule(formula('1 - s0'))
    const afterB = afterDebounce()
    await afterA
    expect(runner.startTask).not.toHaveBeenCalled()
    expect(task.status.value).toBe('pending')

    task.clear()
    await afterB
    expect(runner.startTask).not.toHaveBeenCalled()
    expect(task.status.value).toBe('idle')
    expect(task.result.value).toBeNull()
    expect(task.error.value).toBe('')
  })
})
