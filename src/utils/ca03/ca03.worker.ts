import { runTask, type TaskRequest } from './tasks'

// Worker scope is typed loosely here: tsconfig.app has the DOM lib, not WebWorker.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<TaskRequest>) => void) | null
  postMessage: (message: unknown) => void
}

scope.onmessage = (event) => {
  try {
    scope.postMessage({ result: runTask(event.data) })
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
