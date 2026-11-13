// Runs a task off the UI thread. A worker lives for one task, so a task that outgrows
// its estimate can really be stopped: terminate() does what a flag in a loop cannot.

import { runTask, type TaskKind, type TaskRequest, type TaskResultMap } from './tasks'

export const TASK_TIMEOUT_MS = 8000

export interface TaskHandle<K extends TaskKind> {
  promise: Promise<TaskResultMap[K]>
  cancel: () => void
}

export class TaskTimeoutError extends Error {
  constructor(ms: number) {
    super(`Stopped after ${Math.round(ms / 1000)} s: this rule and size take too long here.`)
    this.name = 'TaskTimeoutError'
  }
}

export class TaskCancelledError extends Error {
  constructor() {
    super('Cancelled')
    this.name = 'TaskCancelledError'
  }
}

export function startTask<K extends TaskKind>(
  request: Extract<TaskRequest, { kind: K }>,
  timeoutMs: number = TASK_TIMEOUT_MS,
): TaskHandle<K> {
  let cancel = () => {}
  const promise = new Promise<TaskResultMap[K]>((resolve, reject) => {
    if (typeof Worker === 'undefined') {
      // No workers (unit tests): same code on a later tick, without a hard stop.
      const timer = setTimeout(() => {
        try {
          resolve(runTask(request) as TaskResultMap[K])
        } catch (error) {
          reject(error)
        }
      }, 0)
      cancel = () => {
        clearTimeout(timer)
        reject(new TaskCancelledError())
      }
      return
    }
    const worker = new Worker(new URL('./ca03.worker.ts', import.meta.url), { type: 'module' })
    const stop = (error?: Error) => {
      clearTimeout(timer)
      worker.terminate()
      if (error) reject(error)
    }
    const timer = setTimeout(() => stop(new TaskTimeoutError(timeoutMs)), timeoutMs)
    worker.onmessage = (event: MessageEvent<{ result?: TaskResultMap[K]; error?: string }>) => {
      stop()
      if (event.data.error !== undefined) reject(new Error(event.data.error))
      else resolve(event.data.result as TaskResultMap[K])
    }
    worker.onerror = (event) => {
      event.preventDefault()
      stop(new Error(event.message || 'The calculation failed.'))
    }
    cancel = () => stop(new TaskCancelledError())
    // Rule objects may be reactive proxies, which structured clone refuses.
    try {
      worker.postMessage(plainRequest(request))
    } catch (error) {
      stop(error instanceof Error ? error : new Error(String(error)))
    }
  })
  return { promise, cancel: () => cancel() }
}

function plainRequest(request: TaskRequest): TaskRequest {
  if (!('rule' in request)) return request
  return { ...request, rule: { k: request.rule.k, n: request.rule.n, table: Array.from(request.rule.table) } }
}
