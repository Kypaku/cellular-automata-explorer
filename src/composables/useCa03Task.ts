import { onScopeDispose, ref, shallowRef } from 'vue'
import { TaskCancelledError, startTask, type TaskHandle } from '../utils/ca03/taskRunner'
import type { TaskKind, TaskRequest, TaskResultMap } from '../utils/ca03/tasks'

export type Ca03TaskStatus = 'idle' | 'pending' | 'done' | 'failed'

const DEBOUNCE_MS = 120

/**
 * One background calculation of a panel. A new request replaces the running one;
 * the previous result stays on screen until the new one arrives, so it does not flicker.
 */
export function useCa03Task<K extends TaskKind>(timeoutMs?: number) {
  const status = ref<Ca03TaskStatus>('idle')
  const result = shallowRef<TaskResultMap[K] | null>(null)
  const error = ref('')
  let handle: TaskHandle<K> | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  function cancel(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
    const running = handle
    handle = null
    running?.cancel()
    if (status.value === 'pending') status.value = 'idle'
  }

  function run(request: Extract<TaskRequest, { kind: K }>): void {
    cancel()
    error.value = ''
    const current = startTask<K>(request, timeoutMs)
    handle = current
    // 'pending' only after the handle exists, so a watcher reacting to it can cancel this task
    status.value = 'pending'
    current.promise.then(
      (value) => {
        if (handle !== current) return
        handle = null
        result.value = value
        error.value = ''
        status.value = 'done'
      },
      (reason: unknown) => {
        if (reason instanceof TaskCancelledError || handle !== current) return
        handle = null
        result.value = null
        error.value = reason instanceof Error ? reason.message : String(reason)
        status.value = 'failed'
      },
    )
  }

  /** Waits for a pause, for inputs that change on every keystroke or field redraw. */
  function schedule(request: Extract<TaskRequest, { kind: K }>): void {
    cancel()
    error.value = ''
    timer = setTimeout(() => {
      timer = null
      run(request)
    }, DEBOUNCE_MS)
    status.value = 'pending'
  }

  function clear(): void {
    cancel()
    status.value = 'idle'
    result.value = null
    error.value = ''
  }

  onScopeDispose(cancel)

  return { status, result, error, run, schedule, cancel, clear }
}
