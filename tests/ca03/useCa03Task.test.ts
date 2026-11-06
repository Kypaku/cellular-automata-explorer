import { afterEach, describe, expect, it } from 'vitest'
import { effectScope } from 'vue'
import { useCa03Task } from '../../src/composables/useCa03Task'
import type { RuleTable } from '../../src/utils/ca03/rule'

const rule = (code: number): RuleTable => ({ k: 2, n: 3, table: Array.from({ length: 8 }, (_, i) => (code >> i) & 1) })
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 400 && !check(); i++) await wait(5)
  expect(check()).toBe(true)
}

const scopes: Array<ReturnType<typeof effectScope>> = []
function task(timeoutMs?: number) {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(() => useCa03Task<'surjectivity'>(timeoutMs))!
}

afterEach(() => {
  while (scopes.length) scopes.pop()!.stop()
})

describe('useCa03Task', () => {
  it('goes from pending to done with the result', async () => {
    const t = task()
    expect(t.status.value).toBe('idle')
    t.run({ kind: 'surjectivity', rule: rule(30) })
    expect(t.status.value).toBe('pending')
    await until(() => t.status.value === 'done')
    expect(t.result.value).toMatchObject({ surjective: true, injective: false })
  })

  it('a newer request wins over a running one', async () => {
    const t = task()
    t.run({ kind: 'surjectivity', rule: rule(30) })
    t.run({ kind: 'surjectivity', rule: rule(110) })
    await until(() => t.status.value === 'done')
    await wait(30)
    expect(t.result.value).toMatchObject({ surjective: false })
  })

  it('schedule waits and keeps only the last input', async () => {
    const t = task()
    t.schedule({ kind: 'surjectivity', rule: rule(30) })
    t.schedule({ kind: 'surjectivity', rule: rule(110) })
    expect(t.status.value).toBe('pending')
    expect(t.result.value).toBeNull()
    await until(() => t.status.value === 'done')
    expect(t.result.value).toMatchObject({ surjective: false })
  })

  it('keeps the old result while a new one is on the way, and clear removes it', async () => {
    const t = task()
    t.run({ kind: 'surjectivity', rule: rule(30) })
    await until(() => t.status.value === 'done')
    const first = t.result.value
    t.schedule({ kind: 'surjectivity', rule: rule(110) })
    expect(t.result.value).toBe(first)
    t.clear()
    expect(t.status.value).toBe('idle')
    expect(t.result.value).toBeNull()
    await wait(200)
    expect(t.status.value).toBe('idle')
  })

  it('a bad request becomes an error line, not an exception', async () => {
    const t = task()
    t.run({ kind: 'surjectivity', rule: { k: 2, n: 4, table: [] } })
    await until(() => t.status.value === 'failed')
    expect(t.error.value.length).toBeGreaterThan(0)
    t.run({ kind: 'surjectivity', rule: rule(30) })
    await until(() => t.status.value === 'done')
    expect(t.error.value).toBe('')
  })

  it('stops when its scope ends', async () => {
    const scope = effectScope()
    const t = scope.run(() => useCa03Task<'surjectivity'>())!
    t.schedule({ kind: 'surjectivity', rule: rule(30) })
    scope.stop()
    await wait(200)
    expect(t.result.value).toBeNull()
  })
})
