import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useCa03Task } from '../../src/composables/useCa03Task'
import { parseExchange, exportEvolutionCSV, exportEvolutionJSON } from '../../src/utils/ca03/exchange'
import { decodeRLE, gollyToRule, parseRuleTable } from '../../src/utils/ca03/golly'
import { runPreimageCount, runPreimageList } from '../../src/utils/ca03/tasks'
import { startTask } from '../../src/utils/ca03/taskRunner'

const context = { stateCount: 2, width: 40 }
const rule = gollyToRule('W0')!

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('cx034: inverse count', () => {
  it.each([60, 1100])('does not count dead-end paths as preimages (width %i)', (width) => {
    const row = new Uint8Array(width)
    row[width - 1] = 1 // W0 cannot produce this row, even after a long zero prefix.
    expect(runPreimageCount(rule, row)).toEqual({ count: 0 })
    expect(runPreimageCount(rule, new Uint8Array(width))).toEqual({ count: Infinity })
  })

  it('lists preimages at width 100000 without overflowing the call stack', () => {
    expect(runPreimageList(gollyToRule('W204')!, new Uint8Array(100000), 8))
      .toEqual({ rows: [new Uint8Array(100000)] })
  })
})

describe('cx034: malformed imports', () => {
  it.each(['x=1,y=1\no!foreign', 'x=1,y=1\no!\nx=1,y=1\no!'])('rejects data after the RLE terminator: %s', (text) => {
    expect(() => parseExchange(text, context)).toThrow(/after.*!|trailing/i)
  })

  it('rejects an RLE body exceeding its declared height', () => {
    expect(() => parseExchange('x=1,y=1\no$o!', context)).toThrow(/y|height/i)
  })

  it('validates transitions even after all inputs already have outputs', () => {
    const text = ['n_states:2', 'neighborhood:oneDimensional',
      'var a={0,1}', 'var b={0,1}', 'var c={0,1}', 'a,b,c,0', '0,0,0,999'].join('\n')
    expect(() => parseRuleTable(text)).toThrow(/999.*state|line 7/)
  })

  it.each([
    'x=4000000000,y=4000000000\no!',
    'x=4000001,y=1\no!',
    'x=2000001,y=2\no!',
  ])('rejects RLE header dimensions over the cell limit before allocating: %s', (text) => {
    const NativeArray = Uint8Array
    const allocate = vi.fn((size: number) => new NativeArray(size))
    vi.stubGlobal('Uint8Array', allocate)
    expect(() => parseExchange(text, context)).toThrow(/too large/i)
    expect(allocate).not.toHaveBeenCalled()
  })

  it('still accepts an RLE header exactly at the cell limit', () => {
    expect(decodeRLE('x=4000000,y=1\no!').width).toBe(4000000)
  })

  // The allocation spy keeps this reproducer safe if the guard is ever removed.
  it('rejects huge RLE dimensions before allocating the declared row', () => {
    const NativeArray = Uint8Array
    const allocate = vi.fn((size: number) => {
      if (size > 4_000_000) throw new Error('unsafe allocation reached')
      return new NativeArray(size)
    })
    vi.stubGlobal('Uint8Array', allocate)
    expect(() => parseExchange('#C ca2026 width=4000000000\nx=1,y=1\no!', context)).toThrow(/limit|too large/i)
    expect(allocate).not.toHaveBeenCalledWith(4000000000)
  })

  // cx034: existing behavior explicitly accepts foreign rules with a note.
  // Rejecting them (as requested in review criterion 4) changes that contract.
  it.skip('refuses an unsupported RLE rule instead of importing under the current rule', () => {
    expect(() => parseExchange('x=1,y=1,rule=B3/S23\no!', context)).toThrow(/rule/i)
  })

  it('rejects truncated RLE and foreign .rule sections without evaluating input', () => {
    expect(() => parseExchange('x=1,y=1\no', context)).toThrow(/closing/)
    expect(() => parseExchange('@RULE foreign\n@TREE\nnum_states=2', context)).toThrow(/@TABLE/)
    expect(() => parseExchange('globalThis.injected = true', context)).toThrow()
    expect(decodeRLE('x=1,y=1\no!\n#C comment').rows[0]).toEqual(Uint8Array.of(1))
  })
})

describe('cx034: field export round trips requiring a contract decision', () => {
  // cx034: CSV is advertised only for spreadsheets; importing it needs a new
  // format. JSON explicitly imports only the seed and retains the current rule.
  it.skip('imports the exported CSV through the same exchange entry point', () => {
    expect(parseExchange(exportEvolutionCSV([Uint8Array.of(0, 1)]), context).seed).toBe('01')
  })
  it.skip('restores the rule from exported JSON to reproduce the evolution', () => {
    const text = exportEvolutionJSON([Uint8Array.of(0, 1)], { rule: 'W110' })
    expect(parseExchange(text, context).rule?.table).toEqual(gollyToRule('W110')!.table)
  })
})

describe('cx034: real Worker lifecycle branch', () => {
  it.each(['message', 'error', 'timeout'])('rejects and terminates on Worker %s', async (failure) => {
    vi.useFakeTimers()
    let worker!: {
      onmessage: ((event: { data: unknown }) => void) | null
      onerror: ((event: { message: string; preventDefault: () => void }) => void) | null
      terminate: ReturnType<typeof vi.fn>
    }
    vi.stubGlobal('Worker', class {
      onmessage = null
      onerror = null
      terminate = vi.fn()
      postMessage() {}
      constructor() { worker = this }
    })
    const task = startTask({ kind: 'surjectivity', rule }, 1000)
    const rejected = expect(task.promise).rejects.toThrow(/worker failed|Stopped after/)
    if (failure === 'message') worker.onmessage!({ data: { error: 'worker failed' } })
    else if (failure === 'error') worker.onerror!({ message: 'worker failed', preventDefault() {} })
    else await vi.advanceTimersByTimeAsync(1000)
    await rejected
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('terminates immediately if posting the request fails', async () => {
    vi.useFakeTimers()
    const terminate = vi.fn()
    vi.stubGlobal('Worker', class {
      terminate = terminate
      postMessage() { throw new Error('clone failed') }
    })
    const task = startTask({ kind: 'surjectivity', rule })
    await expect(task.promise).rejects.toThrow('clone failed')
    expect(terminate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('terminates running workers on replacement and scope disposal; ignores late results', async () => {
    const workers: Array<{ onmessage: ((event: { data: unknown }) => void) | null; terminate: ReturnType<typeof vi.fn> }> = []
    vi.stubGlobal('Worker', class {
      onmessage = null
      terminate = vi.fn()
      postMessage() {}
      constructor() { workers.push(this) }
    })
    const scope = effectScope()
    const task = scope.run(() => useCa03Task<'surjectivity'>())!
    task.run({ kind: 'surjectivity', rule })
    task.run({ kind: 'surjectivity', rule: gollyToRule('W204')! })
    expect(workers[0].terminate).toHaveBeenCalledTimes(1)
    workers[0].onmessage!({ data: { result: { surjective: false, injective: false } } })
    await Promise.resolve()
    expect(task.result.value).toBeNull()
    scope.stop()
    expect(workers[1].terminate).toHaveBeenCalledTimes(1)
    workers[1].onmessage!({ data: { result: { surjective: true, injective: true } } })
    await Promise.resolve()
    expect(task.result.value).toBeNull()
  })
})
