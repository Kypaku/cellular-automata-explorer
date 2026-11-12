import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, type Component } from 'vue'
import BasinFieldPanel from '../../src/components/ca/BasinFieldPanel.vue'
import BasinFieldView from '../../src/components/ca/BasinFieldView.vue'
import GollyExchangePanel from '../../src/components/ca/GollyExchangePanel.vue'
import InverseDynamicsPanel from '../../src/components/ca/InverseDynamicsPanel.vue'
import RuleFormulaPanel from '../../src/components/ca/RuleFormulaPanel.vue'
import RuleMetricsPanel from '../../src/components/ca/RuleMetricsPanel.vue'
import { useCa03Rule } from '../../src/composables/useCa03Rule'
import { useCellularAutomaton } from '../../src/composables/useCellularAutomaton'
import { layoutRuleBasins } from '../../src/utils/ca03/basinLayout'
import { exportRowDigits } from '../../src/utils/ca03/exchange'
import { gollyToRule } from '../../src/utils/ca03/golly'
import { toTable } from '../../src/utils/ca03/rule'
import { partsFromSnapshot } from '../../src/utils/caMath'
import type { RuleSnapshot } from '../../src/types/ca'
import { runTask, type TaskRequest } from '../../src/utils/ca03/tasks'
import * as taskRunner from '../../src/utils/ca03/taskRunner'
import {
  allNodes, button, byClass, byType, change, click, clickButton, hasButton, hasClass, labelled, mountPanel, openPanel, submit, textOf, type, waitFor, waitForText,
  type TestNode,
} from './panelHarness'

const PANELS: Component[] = [RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, RuleFormulaPanel, GollyExchangePanel]

vi.setConfig({ testTimeout: 30000 })

const unmounts: Array<() => void> = []
afterEach(() => {
  while (unmounts.length) unmounts.pop()!()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function tableOf(code: number) {
  return { k: 2, n: 3, table: Int32Array.from({ length: 8 }, (_, i) => (code >> i) & 1) as unknown as number[] }
}

// The field needs a canvas to draw on; here it only has to accept the calls.
function fakeCanvas(): HTMLCanvasElement {
  const context = new Proxy({}, {
    get: (_, key) => (key === 'createImageData'
      ? (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4), width, height })
      : () => {}),
    set: () => true,
  })
  return { width: 0, height: 0, style: {}, getContext: () => context } as unknown as HTMLCanvasElement
}

function setup(code?: number) {
  const ca = useCellularAutomaton()
  ca.canvasRef.value = fakeCanvas()
  ca.initialize()
  ca.run()
  const api = useCa03Rule({
    snapshot: ca.captureRuleSnapshot,
    grid: ca.grid,
    noise: ca.noise,
    hasRandomTemplates: () => ca.stochasticOptions.value !== null,
    applyRuleSnapshot: ca.applyRuleSnapshot,
    applySeed: ca.applySeed,
  })
  if (code !== undefined) api.applyRule({ k: 2, n: 3, table: Array.from(tableOf(code).table) }, 'test', 'golly')
  return { ca, api }
}

async function show(panel: Component, api: ReturnType<typeof setup>['api']): Promise<TestNode> {
  const { root, unmount } = mountPanel(panel, { api })
  unmounts.push(unmount)
  await openPanel(root)
  return root
}

const currentTable = (ca: ReturnType<typeof setup>['ca']) => Array.from(toTable(partsFromSnapshot(ca.captureRuleSnapshot())).table)
const expected = (code: number) => Array.from({ length: 8 }, (_, i) => (code >> i) & 1)

describe('0.3 panels: common behaviour', () => {
  it('stay collapsed until asked, with the same title button as the other panels', async () => {
    const { api } = setup(110)
    for (const panel of PANELS) {
      const { root, unmount } = mountPanel(panel, { api })
      unmounts.push(unmount)
      const toggle = byClass(root, 'ca-panel-title--toggle')[0]
      expect(toggle.props['aria-expanded']).toBe(false)
      expect(byClass(root, 'ca-control')).toHaveLength(0)
      await click(toggle)
      expect(toggle.props['aria-expanded']).toBe(true)
      expect(byClass(root, 'ca-control')).toHaveLength(1)
    }
  })

  it('explain themselves instead of failing on descendants rules', async () => {
    const { ca, api } = setup()
    ca.setMode('descendants')
    await nextTick()
    for (const panel of [RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, RuleFormulaPanel]) {
      const root = await show(panel, api)
      expect(textOf(root)).toContain('Descendants rules have no template table')
    }
  })

  it('explain themselves instead of failing at depth 2', async () => {
    const { ca, api } = setup()
    ca.setDepth(2)
    await nextTick()
    for (const panel of [RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, RuleFormulaPanel]) {
      const root = await show(panel, api)
      expect(textOf(root)).toContain('works only at depth 1')
      expect(textOf(root)).toContain('block of 2 rows')
    }
  })

  it('refuse a table too large to hold, in words', async () => {
    const snapshot = { ...setup().ca.captureRuleSnapshot(), stateCount: 9, neighborhood: 7, localRule: '' } as RuleSnapshot
    const api = useCa03Rule({
      snapshot: () => snapshot,
      grid: ref<Uint8Array[]>([]),
      noise: ref(0),
      hasRandomTemplates: () => false,
      applyRuleSnapshot() {},
      applySeed() {},
    })
    expect(api.rule.value).toBeNull()
    for (const panel of [RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, RuleFormulaPanel]) {
      expect(textOf(await show(panel, api))).toContain('4782969 templates')
    }
  })

  it('warn when the field does not follow the table, because of noise', async () => {
    const { ca, api } = setup(110)
    ca.noise.value = 1
    const root = await show(RuleMetricsPanel, api)
    expect(textOf(root)).toContain('The field is drawn with noise')
  })
})

describe('0.3 panels: rule metrics', () => {
  it('shows the known numbers of rule 110', async () => {
    const { api } = setup(110)
    const root = await show(RuleMetricsPanel, api)
    await waitForText(root, '0.625')
    expect(textOf(root)).toContain('0.250 / 0.750')
    expect(textOf(root)).toContain('0.375 of the templates give state 0')
    await waitForText(root, 'mirror: rule 124')
    expect(textOf(root)).toContain('complement: rule 137')
    expect(textOf(root)).toContain('mirror + complement: rule 193')
    expect(textOf(root)).toContain('canonical: rule 110')
    expect(button(root, 'canonical: rule 110').props.disabled).toBe(true)
  })

  it('shows the known numbers of rule 30', async () => {
    const { api } = setup(30)
    const root = await show(RuleMetricsPanel, api)
    await waitForText(root, '1.000 / 0.500')
    expect(textOf(root)).toContain('0.500')
    await waitForText(root, 'mirror: rule 86')
  })

  it('applies a related rule and takes it back', async () => {
    const { ca, api } = setup(110)
    const root = await show(RuleMetricsPanel, api)
    await waitForText(root, 'mirror: rule 124')
    await clickButton(root, 'mirror: rule 124')
    expect(currentTable(ca)).toEqual(expected(124))
    await waitForText(root, 'mirror: rule 110')
    await clickButton(root, 'back to the previous rule')
    expect(currentTable(ca)).toEqual(expected(110))
    await waitForText(root, 'mirror: rule 124')
  })

  it('opens the help of a number on request', async () => {
    const { api } = setup(110)
    const root = await show(RuleMetricsPanel, api)
    await waitForText(root, 'Langton')
    expect(textOf(root)).not.toContain('fraction of the rule')
    await click(labelled(root, "About Langton's λ"))
    expect(textOf(root)).toContain('fraction of the rule')
  })
})

describe('0.3 panels: inverse dynamics', () => {
  it('rule 30 is surjective, so it has no orphan', async () => {
    const { api } = setup(30)
    const root = await show(InverseDynamicsPanel, api)
    await waitForText(root, 'none: the rule is surjective', 15000)
    expect(textOf(root)).toContain('not reversible')
    expect(textOf(root)).not.toContain('not surjective')
  })

  it('rule 110 is not surjective, with the known orphan', async () => {
    const { api } = setup(110)
    const root = await show(InverseDynamicsPanel, api)
    await waitForText(root, '01010', 15000)
    expect(textOf(root)).toContain('not surjective')
  })

  it('finds the real row above among the preimages of the last row', async () => {
    const { ca, api } = setup(30)
    const root = await show(InverseDynamicsPanel, api)
    await waitForText(root, '(the row above on the field)', 15000)
    const rows = ca.grid.value
    const above = exportRowDigits(rows[rows.length - 2])
    const states = byClass(root, 'ca03-state--row').map(textOf)
    expect(states).toContain(above)
  })

  it('reads another row of the field, and a preimage can become the seed', async () => {
    const { ca, api } = setup(30)
    const root = await show(InverseDynamicsPanel, api)
    await waitForText(root, '(the row above on the field)', 15000)
    await change(root, 'row of the field', '100')
    expect(labelled(root, 'row of the field').props.value).toBe(100)
    await waitFor(() => byClass(root, 'ca03-state--row').map(textOf).includes(exportRowDigits(ca.grid.value[99])), 'row 99')
    await clickButton(root, 'first')
    expect(labelled(root, 'row of the field').props.value).toBe(0)
    await clickButton(root, 'last')
    await waitFor(() => byClass(root, 'ca03-state--row').length > 0, 'preimages of the last row')
    const chosen = textOf(byClass(root, 'ca03-state--row')[0])
    await clickButton(root, 'use as seed')
    expect(ca.init.value).toBe('custom')
    expect(ca.seedInputValue.value).toBe(chosen)
    expect(exportRowDigits(ca.grid.value[0])).toBe(chosen)
  })

  it('says when the calculation is over its limit', async () => {
    const { ca, api } = setup()
    ca.setStateCount(5)
    ca.setNeighborhood(7)
    await nextTick()
    const root = await show(InverseDynamicsPanel, api)
    await waitFor(() => !textOf(root).includes('Counting…'), 'count result')
    expect(textOf(root)).toMatch(/operations; the limit is/)
  })
})

describe('0.3 panels: basins', () => {
  it('rule 110 on a ring of 8: the table and the picture agree', async () => {
    const { api } = setup(110)
    const root = await show(BasinFieldPanel, api)
    await waitForText(root, '256 states, 6 basin(s)')
    const rows = byType(byType(root, 'tbody')[0], 'tr')
    expect(rows).toHaveLength(6)
    expect(byType(root, 'circle')).toHaveLength(256)
    const titles = byClass(root, 'ca03-basin-caption').map(textOf)
    rows.forEach((row, i) => {
      const cells = byType(row, 'td').map(textOf)
      expect(titles[i]).toContain(`basin ${i + 1}: cycle of ${cells[1]}, ${cells[2]} states, depth ${cells[3]}`)
    })
  })

  it('a clicked dot shows its state and the next one, and can become the seed', async () => {
    const { ca, api } = setup(110)
    const root = await show(BasinFieldPanel, api)
    await waitForText(root, '256 states')
    const dot = byType(root, 'circle')[40]
    const state = /^state (\d+),/.exec(String(dot.props['aria-label']))![1]
    expect(textOf(byType(dot, 'title')[0])).toBe(dot.props['aria-label'])
    await click(dot)
    const shown = byClass(root, 'ca03-state').map(textOf)
    const x = [...state].map(Number)
    const next = x.map((c, j) => (110 >> (x[(j + 7) % 8] * 4 + c * 2 + x[(j + 1) % 8])) & 1).join('')
    expect(shown.slice(-2)).toEqual([state, next])
    await clickButton(root, 'use as seed')
    expect(ca.seedInputValue.value).toBe(state)
  })

  it('a large ring keeps the table and drops the picture, with a note', async () => {
    const { api } = setup(30)
    const root = await show(BasinFieldPanel, api)
    await waitForText(root, '256 states')
    await change(root, 'ring length', '14')
    await waitForText(root, '16384 states')
    expect(textOf(root)).toContain('The picture stops at 8192 states')
    expect(byType(root, 'circle')).toHaveLength(0)
    expect(hasButton(root, 'download SVG')).toBe(false)
  })

  it('never goes past the limit of the ring length', async () => {
    const { api } = setup(30)
    const root = await show(BasinFieldPanel, api)
    await waitForText(root, '256 states')
    await change(root, 'ring length', '99')
    expect(labelled(root, 'ring length').props.value).toBe(22)
  })

  it('starts from a ring that can be drawn when the rule has many states', async () => {
    const { ca, api } = setup()
    ca.setStateCount(5)
    await nextTick()
    const root = await show(BasinFieldPanel, api)
    expect(labelled(root, 'ring length').props.value).toBe(5)
    await waitForText(root, '3125 states')
    expect(byType(root, 'circle')).toHaveLength(3125)
  })
})

describe('0.3 panels: rule formula', () => {
  it('applies a formula: rule 30 and rule 110', async () => {
    const { ca, api } = setup()
    const root = await show(RuleFormulaPanel, api)
    await type(root, 'formula', 'l ^ (c | r)')
    expect(textOf(root)).toContain('gives rule 30')
    await submit(root)
    expect(currentTable(ca)).toEqual(expected(30))
    expect(ca.mode.value).toBe('local')
    await type(root, 'formula', '(c + r + c*r + l*c*r) % 2')
    await submit(root)
    expect(currentTable(ca)).toEqual(expected(110))
  })

  it('shows an error as a clear line and leaves the rule alone', async () => {
    const { ca, api } = setup(30)
    const root = await show(RuleFormulaPanel, api)
    await type(root, 'formula', 'l ^^ (c')
    await submit(root)
    expect(textOf(byClass(root, 'ca-render-warn')[0])).toMatch(/Unexpected character .*at position 3/)
    expect(currentTable(ca)).toEqual(expected(30))
    await type(root, 'formula', 'x + 1')
    expect(byClass(root, 'ca-render-warn')).toHaveLength(0)
    await submit(root)
    expect(textOf(byClass(root, 'ca-render-warn')[0])).toContain('x')
    await type(root, 'formula', '')
    await submit(root)
    expect(textOf(byClass(root, 'ca-render-warn')[0])).toContain('Type a formula first')
  })

  it('reads the current rule back into a formula, and undoes', async () => {
    const { ca, api } = setup(110)
    const root = await show(RuleFormulaPanel, api)
    await clickButton(root, 'current rule')
    expect(textOf(root)).toContain('gives rule 110')
    await type(root, 'formula', 'l ^ r')
    await submit(root)
    expect(currentTable(ca)).toEqual(expected(90))
    await clickButton(root, 'back to the previous rule')
    expect(currentTable(ca)).toEqual(expected(110))
  })

  it('names the variables of a wider neighbourhood', async () => {
    const { ca, api } = setup()
    ca.setStateCount(3)
    ca.setNeighborhood(5)
    await nextTick()
    const root = await show(RuleFormulaPanel, api)
    expect(textOf(root)).toContain('For 3 states and 5 cells')
    expect(textOf(root)).toContain('s0, s1, s2, s3, s4')
    await type(root, 'formula', 'sum % k')
    await submit(root)
    const table = toTable(partsFromSnapshot(ca.captureRuleSnapshot()))
    expect([table.k, table.n, table.table.length]).toEqual([3, 5, 243])
    expect(table.table[1]).toBe(1) // 0 0 0 0 1
    expect(table.table[242]).toBe(1) // 2 2 2 2 2, sum 10
  })
})

describe('0.3 panels: Golly and export', () => {
  const exported = (root: TestNode) => labelled(root, 'export text').props.value as string

  it('gives the W-number and the .rule of rule 110', async () => {
    const { api } = setup(110)
    const root = await show(GollyExchangePanel, api)
    expect(exported(root)).toBe('W110')
    await clickButton(root, '.rule')
    expect(exported(root)).toContain('@RULE W110')
    expect(exported(root)).toContain('n_states: 2')
    expect(textOf(root)).toContain('download W110.rule')
  })

  it('warns about an odd W-number', async () => {
    const { api } = setup(111)
    const root = await show(GollyExchangePanel, api)
    expect(exported(root)).toBe('W111')
    expect(textOf(root)).toMatch(/odd|Golly/i)
  })

  it('imports a W-number and a .rule file text, with undo', async () => {
    const { ca, api } = setup(30)
    const root = await show(GollyExchangePanel, api)
    await type(root, 'import text', 'W110')
    await clickButton(root, 'import')
    expect(currentTable(ca)).toEqual(expected(110))
    expect(textOf(root)).toContain('Applied W110')
    await clickButton(root, '.rule')
    const ruleFile = exported(root)
    await clickButton(root, 'back to the previous rule')
    expect(currentTable(ca)).toEqual(expected(30))
    await type(root, 'import text', ruleFile)
    await clickButton(root, 'import')
    expect(currentTable(ca)).toEqual(expected(110))
  })

  it('shows a clear line for text it cannot read, and keeps the rule', async () => {
    const { ca, api } = setup(30)
    const root = await show(GollyExchangePanel, api)
    await type(root, 'import text', 'no idea what this is')
    await clickButton(root, 'import')
    expect(byClass(root, 'ca-render-warn')).toHaveLength(1)
    expect(textOf(byClass(root, 'ca-render-warn')[0]).length).toBeGreaterThan(10)
    expect(currentTable(ca)).toEqual(expected(30))
  })

  it('the seed RLE comes back as the same first row', async () => {
    const { ca, api } = setup(30)
    const root = await show(GollyExchangePanel, api)
    await type(root, 'random seed', 'abc')
    await clickButton(root, 'make the first row')
    const first = exportRowDigits(ca.grid.value[0])
    await clickButton(root, 'seed RLE')
    const rle = exported(root)
    expect(rle).toContain('rule = W30')
    await type(root, 'random seed', 'other')
    await clickButton(root, 'make the first row')
    expect(exportRowDigits(ca.grid.value[0])).not.toBe(first)
    await type(root, 'import text', rle)
    await clickButton(root, 'import')
    expect(exportRowDigits(ca.grid.value[0])).toBe(first)
  })

  it('a random seed word gives the same row each time', async () => {
    const { ca, api } = setup(30)
    const root = await show(GollyExchangePanel, api)
    await clickButton(root, 'make the first row')
    const once = ca.seedInputValue.value
    expect(once).toMatch(/^[01]+$/)
    expect(once).toHaveLength(ca.grid.value[0].length)
    await type(root, 'random seed', 'other')
    await clickButton(root, 'make the first row')
    expect(ca.seedInputValue.value).not.toBe(once)
    await type(root, 'random seed', 'ca2026')
    await clickButton(root, 'make the first row')
    expect(ca.seedInputValue.value).toBe(once)
  })

  it('exports the field as CSV and JSON', async () => {
    const { ca, api } = setup(30)
    const root = await show(GollyExchangePanel, api)
    await clickButton(root, 'field CSV')
    expect(exported(root).trim().split('\n')).toHaveLength(ca.grid.value.length + 1)
    await clickButton(root, 'field JSON')
    const parsed = JSON.parse(exported(root))
    expect(parsed.meta?.rule ?? parsed.rule).toBe('W30')
  })

  it('in descendants mode the rule formats explain themselves, the rows still export', async () => {
    const { ca, api } = setup()
    ca.setMode('descendants')
    await nextTick()
    const root = await show(GollyExchangePanel, api)
    expect(textOf(root)).toContain('Descendants rules have no template table')
    await clickButton(root, 'seed digits')
    expect(exported(root)).toBe(exportRowDigits(ca.grid.value[0]))
    await type(root, 'import text', 'W110')
    await clickButton(root, 'import')
    expect(ca.mode.value).toBe('local')
    expect(currentTable(ca)).toEqual(expected(110))
  })
})

function controlledTasks() {
  vi.useFakeTimers()
  interface ControlledTask {
    request: TaskRequest
    cancel: ReturnType<typeof vi.fn>
    finish: (result?: ReturnType<typeof runTask>) => void
    fail: (message: string) => void
  }
  const created: ControlledTask[] = []
  vi.spyOn(taskRunner, 'startTask').mockImplementation((request) => {
    let resolve!: (value: never) => void
    let reject!: (error: Error) => void
    const promise = new Promise<never>((yes, no) => { resolve = yes; reject = no })
    const task = {
      request,
      cancel: vi.fn(() => reject(new taskRunner.TaskCancelledError())),
      finish: (result = runTask(request)) => resolve(result as never),
      fail: (message: string) => reject(new Error(message)),
    }
    created.push(task)
    return { promise, cancel: task.cancel }
  })
  return created
}

async function flush() {
  await Promise.resolve()
  await nextTick()
}

describe('cx034: panel regressions', () => {
  it('hides old metrics and related-rule actions as soon as the rule changes', async () => {
    const pending = controlledTasks()
    const { api } = setup(110)
    const root = await show(RuleMetricsPanel, api)
    await vi.advanceTimersByTimeAsync(120)
    pending.forEach((worker) => worker.finish())
    await flush()
    expect(textOf(root)).toContain('0.625')
    expect(hasButton(root, 'mirror: rule 124')).toBe(true)
    api.applyRule({ k: 3, n: 3, table: Array(27).fill(0) }, 'new', 'golly')
    await nextTick()
    expect(textOf(root)).not.toContain('0.625')
    expect(hasButton(root, 'mirror: rule 124')).toBe(false)
  })

  it('hides the old basin table and picture while a new ring length is pending', async () => {
    const pending = controlledTasks()
    const { api } = setup(110)
    const root = await show(BasinFieldPanel, api)
    await vi.advanceTimersByTimeAsync(120)
    pending[0].finish()
    await flush()
    expect(byType(root, 'circle')).toHaveLength(256)
    await change(root, 'ring length', '7')
    expect(textOf(root)).not.toContain('256 states')
    expect(byType(root, 'circle')).toHaveLength(0)
    expect(hasButton(root, 'download SVG')).toBe(false)
  })

  it('hides the old count and seed actions while a different field row is pending', async () => {
    const pending = controlledTasks()
    const { api } = setup(204)
    const root = await show(InverseDynamicsPanel, api)
    await vi.advanceTimersByTimeAsync(120)
    pending.filter((w) => w.request.kind.startsWith('preimage')).forEach((w) => w.finish())
    await flush()
    expect(byClass(root, 'ca03-state--row')).toHaveLength(1)
    await clickButton(root, 'first')
    expect(byClass(root, 'ca03-state--row')).toHaveLength(0)
    expect(textOf(root)).not.toContain('preimage(s) on a ring')
  })

  it('cancels the old garden search immediately when the rule changes', async () => {
    const pending = controlledTasks()
    const { api } = setup(110)
    const root = await show(InverseDynamicsPanel, api)
    pending[0].finish()
    await flush()
    const oldGarden = pending.find((w) => w.request.kind === 'gardens')!
    expect(oldGarden).toBeDefined()
    api.applyRule({ k: 2, n: 3, table: expected(30) }, 'new', 'golly')
    await nextTick()
    expect(oldGarden.cancel).toHaveBeenCalledTimes(1)
    oldGarden.finish({ garden: { word: '111', searchedTo: 3 }, orphan: null })
    await flush()
    expect(textOf(root)).not.toContain('no predecessor on a ring of 3')
  })

  it('allows explicitly choosing length 8 for five states after the drawable default', async () => {
    controlledTasks()
    const { ca, api } = setup()
    ca.setStateCount(5)
    const root = await show(BasinFieldPanel, api)
    expect(labelled(root, 'ring length').props.value).toBe(5)
    await change(root, 'ring length', '8')
    expect(labelled(root, 'ring length').props.value).toBe(8)
  })

  it.each(['Calculation failed in worker', 'Worker failed to load', 'Stopped after 8 s'])('shows task failure: %s', async (message) => {
    const pending = controlledTasks()
    const { api } = setup(110)
    const root = await show(BasinFieldPanel, api)
    await vi.advanceTimersByTimeAsync(120)
    pending[0].fail(message)
    await flush()
    expect(textOf(byClass(root, 'ca-render-warn')[0])).toBe(message)
  })

  it('shows a failed file read without changing the current rule', async () => {
    const { api, ca } = setup(110)
    const root = await show(GollyExchangePanel, api)
    const onChange = labelled(root, 'import file').props.onChange as (event: unknown) => Promise<void>
    await onChange({ target: { value: 'broken.rule', files: [{ text: async () => { throw new Error('File could not be read') } }] } })
    await nextTick()
    expect(textOf(root)).toContain('File could not be read')
    expect(currentTable(ca)).toEqual(expected(110))
  })

  it('ignores a slow file after a newer file has been imported', async () => {
    const { api, ca } = setup(110)
    const root = await show(GollyExchangePanel, api)
    const onChange = labelled(root, 'import file').props.onChange as (event: unknown) => Promise<void>
    let resolve!: (text: string) => void
    const slowText = new Promise<string>((done) => { resolve = done })
    const slow = onChange({ target: { value: 'a', files: [{ text: () => slowText }] } })
    await onChange({ target: { value: 'b', files: [{ text: async () => 'W30' }] } })
    resolve('W90')
    await slow
    expect(currentTable(ca)).toEqual(expected(30))
  })

  it('ignores a file read completed after the panel was unmounted', async () => {
    const { api, ca } = setup(110)
    const { root, unmount } = mountPanel(GollyExchangePanel, { api })
    await openPanel(root)
    const onChange = labelled(root, 'import file').props.onChange as (event: unknown) => Promise<void>
    let resolve!: (text: string) => void
    const text = new Promise<string>((done) => { resolve = done })
    const reading = onChange({ target: { value: 'a', files: [{ text: () => text }] } })
    unmount()
    resolve('W90')
    await reading
    expect(currentTable(ca)).toEqual(expected(110))
  })
})

describe('review 035: a drag of the basin field ends with the button', () => {
  const pointer = (extra: Record<string, unknown>) => ({ preventDefault() {}, button: 0, pointerId: 1, ...extra })
  const fire = (el: TestNode, name: string, event: unknown) => (el.props[name] as (e: unknown) => void)(event)

  function mountView() {
    const layouts = layoutRuleBasins(gollyToRule('W110')!, 4)
    const view = mountPanel(BasinFieldView, { layouts, formatState: (id: number) => String(id) })
    unmounts.push(view.unmount)
    const svg = byClass(view.root, 'ca03-basin-svg')[0]
    return { svg, transform: () => String(byType(svg, 'g')[0].props.transform) }
  }

  it('does not go on moving the picture after a release outside the picture', async () => {
    const { svg, transform } = mountView()
    const before = transform()
    fire(svg, 'onPointerdown', pointer({ clientX: 10, clientY: 10, buttons: 1 }))
    // The pointer left the picture in one jump and the button went up there, so no pointerup
    // came here; then it comes back with no button held.
    fire(svg, 'onPointermove', pointer({ clientX: 150, clientY: 90, buttons: 0 }))
    fire(svg, 'onPointermove', pointer({ clientX: 220, clientY: 140, buttons: 0 }))
    await nextTick()
    expect(transform()).toBe(before)
    expect(hasClass(svg, 'ca03-basin-svg--drag')).toBe(false)
  })

  it('still drags while the button is held', async () => {
    const { svg, transform } = mountView()
    const before = transform()
    fire(svg, 'onPointerdown', pointer({ clientX: 10, clientY: 10, buttons: 1 }))
    fire(svg, 'onPointermove', pointer({ clientX: 60, clientY: 40, buttons: 1 }))
    await nextTick()
    expect(transform()).not.toBe(before)
    expect(transform()).toContain('translate(50 30)')
    fire(svg, 'onPointerup', pointer({ clientX: 60, clientY: 40, buttons: 0 }))
    await nextTick()
    expect(hasClass(svg, 'ca03-basin-svg--drag')).toBe(false)
  })
})

describe('review 035: a garden search that cannot start', () => {
  it('says the budget is too small instead of "none up to length 0"', async () => {
    const pending = controlledTasks()
    const { api } = setup(110)
    const root = await show(InverseDynamicsPanel, api)
    pending.find((w) => w.request.kind === 'surjectivity')!.finish({ tooLarge: 'too large' })
    await flush()
    const tooSmall = 'search budget too small for k=36, n=3'
    pending.find((w) => w.request.kind === 'gardens')!.finish({
      garden: { word: null, searchedTo: 0, tooSmall },
      orphan: { word: null, searchedTo: 0, tooSmall },
    })
    await flush()
    expect(textOf(root)).toContain(tooSmall)
    expect(textOf(root)).not.toContain('none up to length 0')
  })
})

describe('review 035: the basin field from the keyboard and a screen reader', () => {
  const layouts = () => layoutRuleBasins(gollyToRule('W110')!, 4)
  const nodeOrder = () => layouts().flatMap((l) => l.nodes.map((n) => n.id))

  function mountView(selected: number | null = null) {
    const onSelect = vi.fn()
    const view = mountPanel(BasinFieldView, {
      layouts: layouts(), formatState: (id: number) => id.toString(2).padStart(4, '0'), selected, onSelect,
    })
    unmounts.push(view.unmount)
    const dots = () => byType(view.root, 'circle')
    const active = () => dots().filter((d) => d.props.tabindex === 0).map((d) => d.props['data-node'])
    const key = async (id: number, k: string) => {
      const event = { key: k, preventDefault: vi.fn() }
      const dot = dots().find((d) => d.props['data-node'] === id)!
      ;(dot.props.onKeydown as (e: unknown) => void)(event)
      await nextTick()
      return event
    }
    return { ...view, order: nodeOrder(), dots, active, key, onSelect }
  }

  it('is a group of named buttons, not an image with hidden controls', () => {
    const { root, dots } = mountView()
    const svg = byClass(root, 'ca03-basin-svg')[0]
    expect(svg.props.role).toBe('group')
    expect(String(svg.props['aria-label'])).toMatch(/^Basin field: \d+ basin\(s\), 16 states$/)
    const hint = allNodes(root).find((el) => el.props.id === svg.props['aria-describedby'])!
    expect(textOf(hint)).toMatch(/arrows.*Page Up.*Enter or Space/)
    const depth = new Map(layouts().flatMap((l) => l.nodes.map((n) => [n.id, n.depth] as const)))
    expect(dots()).toHaveLength(16)
    for (const dot of dots()) {
      const id = dot.props['data-node'] as number
      expect(dot.props.role).toBe('button')
      expect(String(dot.props['aria-label']).startsWith(`state ${id.toString(2).padStart(4, '0')}, basin `)).toBe(true)
      expect(dot.props['aria-label']).toContain(`depth ${depth.get(id)}, ${depth.get(id) === 0 ? 'on the cycle' : 'not on the cycle'}`)
      expect(dot.props['aria-pressed']).toBe(false)
    }
  })

  it('has one tab stop, and arrows, Page keys, Home and End move it over every state', async () => {
    const { order, active, key } = mountView()
    const basins = layouts()
    expect(basins.length).toBeGreaterThan(1)
    expect(active()).toEqual([order[0]])
    expect((await key(order[0], 'ArrowRight')).preventDefault).toHaveBeenCalled()
    expect(active()).toEqual([order[1]])
    await key(order[1], 'ArrowDown')
    expect(active()).toEqual([order[2]])
    await key(order[2], 'ArrowLeft')
    await key(order[1], 'ArrowUp')
    expect(active()).toEqual([order[0]])
    await key(order[0], 'ArrowUp')
    expect(active()).toEqual([order[0]])
    await key(order[0], 'End')
    expect(active()).toEqual([order[order.length - 1]])
    await key(order[order.length - 1], 'Home')
    expect(active()).toEqual([order[0]])
    await key(order[0], 'PageDown')
    expect(active()).toEqual([basins[1].nodes[0].id])
    await key(basins[1].nodes[0].id, 'PageUp')
    expect(active()).toEqual([order[0]])
  })

  it('reads a state on Enter and on Space', async () => {
    const { order, key, onSelect, active } = mountView()
    await key(order[3], 'Enter')
    const space = await key(order[5], ' ')
    expect(space.preventDefault).toHaveBeenCalled()
    expect(onSelect.mock.calls).toEqual([[order[3]], [order[5]]])
    expect(active()).toEqual([order[5]])
  })

  it('the selected state is the tab stop and is marked pressed', () => {
    const fourth = nodeOrder()[4]
    const { dots, active } = mountView(fourth)
    expect(dots().find((d) => d.props['data-node'] === fourth)!.props['aria-pressed']).toBe(true)
    expect(active()).toEqual([fourth])
  })
})

describe('review 035: ca03 panels speak their waiting lines once and label their fields', () => {
  const statuses = (root: TestNode) => allNodes(root).filter((el) => el.props.role === 'status')
  const lineage = (el: TestNode): TestNode[] => (el.parent ? [el, ...lineage(el.parent)] : [el])
  // Elements whose own text holds this and that a screen reader would read outside a live region.
  const heardOutsideLive = (root: TestNode, text: string) => allNodes(root).filter((el) =>
    el.children.some((c) => c.type === '#text' && c.text.includes(text))
    && !lineage(el).some((a) => a.props.role === 'status' || a.props['aria-hidden'] === 'true' || a.props['aria-hidden'] === true))

  it.each([
    ['basins', BasinFieldPanel],
    ['metrics', RuleMetricsPanel],
    ['inverse', InverseDynamicsPanel],
  ] as const)('%s: the waiting line is in one live region, heard once', async (_, panel) => {
    const pending = controlledTasks()
    const { api } = setup(110)
    const root = await show(panel, api)
    await vi.advanceTimersByTimeAsync(120)
    const live = statuses(root)
    expect(live).toHaveLength(1)
    expect(textOf(live[0])).toBe('Calculating…')
    for (const text of ['Calculating…', 'Searching…', 'Counting…']) expect(heardOutsideLive(root, text)).toHaveLength(0)
    for (let round = 0; round < 3; round++) {
      pending.forEach((w) => w.finish())
      await flush()
      await vi.advanceTimersByTimeAsync(120)
    }
    expect(textOf(statuses(root)[0])).toBe('')
    expect(statuses(root)).toEqual(live)
  })

  it('Golly: "copied" and the import notes land in live regions that are always there', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => {} } })
    const { api } = setup(30)
    const root = await show(GollyExchangePanel, api)
    const live = statuses(root)
    expect(live).toHaveLength(2)
    expect(textOf(live[0])).toBe('')
    await clickButton(root, 'copy')
    await nextTick()
    expect(textOf(live[0])).toBe('copied')
    await type(root, 'import text', 'W110')
    await clickButton(root, 'import')
    expect(statuses(root)).toEqual(live)
    expect(textOf(live[1])).toBe('Applied W110.')
    expect(heardOutsideLive(root, 'Applied W110.')).toHaveLength(0)
  })

  it.each([
    ['basins', BasinFieldPanel, 'ring length'],
    ['inverse', InverseDynamicsPanel, 'row of the field'],
  ] as const)('%s: every label names its field', async (_, panel, field) => {
    const { api } = setup(110)
    const root = await show(panel, api)
    const labels = byType(root, 'label')
    expect(labels).toHaveLength(1)
    const input = labelled(root, field)
    expect(textOf(labels[0])).toBe(field)
    expect(labels[0].props.for).toBeTruthy()
    expect(allNodes(root).filter((el) => el.props.id === labels[0].props.for)).toEqual([input])
    const about = allNodes(root).find((el) => el.props.id === input.props['aria-describedby'])!
    expect(hasClass(about, 'ca-label')).toBe(true)
  })

  it('metrics: the caption is not a label, because the panel has no field', async () => {
    const { api } = setup(110)
    const root = await show(RuleMetricsPanel, api)
    expect(byType(root, 'label')).toHaveLength(0)
    expect(textOf(byClass(root, 'ca-label')[0])).toContain('Numbers for')
  })
})
