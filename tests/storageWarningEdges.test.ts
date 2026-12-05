import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let api: typeof import('../src/composables/useStorageWarning')
const saved = new Map<string, string>()
const blocked = new Set<string>()

beforeEach(async () => {
  vi.resetModules()
  api = await import('../src/composables/useStorageWarning')
  saved.clear()
  blocked.clear()
  vi.stubGlobal('localStorage', {
    setItem(key: string, value: string) {
      if (blocked.has(key)) throw new DOMException('Quota exceeded', 'QuotaExceededError')
      saved.set(key, value)
    },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('разрешает перезаписать значение пустой строкой, в том числе по пустому ключу', () => {
  expect(api.trySetItem('', 'старое значение')).toBe(true)
  expect(api.trySetItem('', '')).toBe(true)
  expect(saved.get('')).toBe('')
  expect(api.storageWarning.value).toBeNull()
})

it('после отказа оставляет прежние данные и при повторе сохраняет новую версию', () => {
  api.trySetItem('rules', 'v1')
  blocked.add('rules')
  expect(api.trySetItem('rules', 'v2')).toBe(false)
  expect(saved.get('rules')).toBe('v1')
  expect(api.storageWarning.value).toBeTruthy()

  blocked.delete('rules')
  expect(api.trySetItem('rules', 'v3')).toBe(true)
  expect(saved.get('rules')).toBe('v3')
  expect(api.storageWarning.value).toBeNull()
})

it('при обратном порядке завершения двух сохранений ждёт восстановления обоих ключей', async () => {
  blocked.add('rules')
  blocked.add('tags')
  expect(api.trySetItem('rules', '[]')).toBe(false)
  expect(api.trySetItem('tags', '[]')).toBe(false)
  blocked.clear()

  let resumeRules!: () => void
  const rulesReady = new Promise<void>((resolve) => { resumeRules = resolve })
  const rulesWrite = rulesReady.then(() => api.trySetItem('rules', '[1]'))
  const tagsWrite = Promise.resolve().then(() => api.trySetItem('tags', '["new"]'))
  expect(await tagsWrite).toBe(true)
  expect(api.storageWarning.value).toBeTruthy()
  resumeRules()
  expect(await rulesWrite).toBe(true)
  expect(api.storageWarning.value).toBeNull()
})

it('закрытое предупреждение появляется снова при следующей неудачной записи', () => {
  blocked.add('rules')
  expect(api.trySetItem('rules', 'v1')).toBe(false)
  expect(api.storageWarning.value).toBeTruthy()
  api.dismissStorageWarning()
  expect(api.storageWarning.value).toBeNull()

  expect(api.trySetItem('rules', 'v2')).toBe(false)
  expect(api.storageWarning.value).toBeTruthy()
  expect(saved.has('rules')).toBe(false)
})

it('при запрете доступа сообщает об ошибке сохранения без ложного диагноза о квоте', () => {
  vi.stubGlobal('localStorage', {
    setItem() { throw new DOMException('Access denied', 'SecurityError') },
  })
  expect(api.trySetItem('rules', '[]')).toBe(false)
  expect(api.storageWarning.value).toBeTruthy()
  expect(api.storageWarning.value).not.toMatch(/storage is full|free up space/i)
})

it('при SecurityError во время чтения localStorage предлагает проверить разрешения', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new DOMException('Access denied', 'SecurityError') },
  })

  expect(api.trySetItem('rules', '[]')).toBe(false)
  expect(api.storageWarning.value).toMatch(/storage permissions/i)
  expect(api.storageWarning.value).not.toMatch(/storage is full|free up space/i)
})

it('при отсутствии localStorage сообщает, что хранилище недоступно', () => {
  Reflect.deleteProperty(globalThis, 'localStorage')

  expect(api.trySetItem('rules', '[]')).toBe(false)
  expect(api.storageWarning.value).toMatch(/storage is unavailable/i)
  expect(api.storageWarning.value).not.toMatch(/storage is full|free up space/i)
})
