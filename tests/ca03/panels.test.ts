import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, type Component } from 'vue'
import BasinFieldPanel from '../../src/components/ca/BasinFieldPanel.vue'
import BasinFieldView from '../../src/components/ca/BasinFieldView.vue'
import EnsemblePanel from '../../src/components/ca/EnsemblePanel.vue'
import GollyExchangePanel from '../../src/components/ca/GollyExchangePanel.vue'
import InverseDynamicsPanel from '../../src/components/ca/InverseDynamicsPanel.vue'
import RuleFormulaPanel from '../../src/components/ca/RuleFormulaPanel.vue'
import RuleMetricsPanel from '../../src/components/ca/RuleMetricsPanel.vue'
import RulePassportPanel from '../../src/components/ca/RulePassportPanel.vue'
import RuleTablePanel from '../../src/components/ca/RuleTablePanel.vue'
import { useRuleTableEdit } from '../../src/composables/useRuleTableEdit'
import { useCa03Rule } from '../../src/composables/useCa03Rule'
import { useCellularAutomaton } from '../../src/composables/useCellularAutomaton'
import { layoutRuleBasins } from '../../src/utils/ca03/basinLayout'
import { exportRowDigits } from '../../src/utils/ca03/exchange'
import { gollyToRule } from '../../src/utils/ca03/golly'
import { toTable } from '../../src/utils/ca03/rule'
import { localRuleToCode, partsFromSnapshot } from '../../src/utils/caMath'
import type { RuleSnapshot } from '../../src/types/ca'
import { runTask, type TaskRequest } from '../../src/utils/ca03/tasks'
import * as taskRunner from '../../src/utils/ca03/taskRunner'
import {
  allNodes, button, byClass, byType, change, click, clickButton, hasButton, hasClass, labelled, mountPanel, openPanel, submit, textOf, type, waitFor, waitForText,
  type TestNode,
} from './panelHarness'

const PANELS: Component[] = [RulePassportPanel, RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, EnsemblePanel, RuleFormulaPanel, GollyExchangePanel]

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

const allNodesOf = (root: TestNode): TestNode[] => [root, ...root.children.flatMap(allNodesOf)]
const allLabels = (root: TestNode) => allNodesOf(root).map((el) => el.props['aria-label']).filter(Boolean)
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
    for (const panel of [RulePassportPanel, RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, EnsemblePanel, RuleFormulaPanel]) {
      const root = await show(panel, api)
      expect(textOf(root)).toContain('Descendants rules have no template table')
    }
  })

  it('explain themselves instead of failing at depth 2', async () => {
    const { ca, api } = setup()
    ca.setDepth(2)
    await nextTick()
    for (const panel of [RulePassportPanel, RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, EnsemblePanel, RuleFormulaPanel]) {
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
    for (const panel of [RulePassportPanel, RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, EnsemblePanel, RuleFormulaPanel]) {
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

describe('0.3 panels: rule passport', () => {
  it('rule 30: the class, the numbers and the description', async () => {
    const { api } = setup(30)
    const root = await show(RulePassportPanel, api)
    await waitForText(root, 'Surjective, not reversible; left-permutive; equivalent to rules 86, 135, 149.')
    const text = textOf(root)
    expect(text).toContain('Wolfram class 3 in the famous-rules gallery.')
    expect(text).toContain('rule 30 (this rule, canonical)')
    expect(text).toContain('rule 86 (mirror)')
    expect(text).toContain('rule 135 (complement)')
    expect(text).toContain('rule 149 (mirror + complement)')
    expect(text).toContain('4 rules in the class')
    expect(text).toContain('0.500 / 1.000')
    expect(text).toContain('chaotic, Rule 30 in the gallery')
    expect(button(root, 'rule 30 (this rule').props.disabled).toBe(true)
  })

  it('rule 90: a class of two, left-right symmetric', async () => {
    const { api } = setup(90)
    const root = await show(RulePassportPanel, api)
    await waitForText(root, '2 rules in the class; left-right symmetric')
    expect(textOf(root)).toContain('rule 165 (complement)')
    expect(textOf(root)).toContain('permutive on both sides')
  })

  it('applies a member of the class and takes it back', async () => {
    const { ca, api } = setup(110)
    const root = await show(RulePassportPanel, api)
    await waitForText(root, 'rule 124 (mirror)')
    expect(textOf(root)).toContain('Not surjective')
    expect(textOf(root)).toContain('Wolfram class 4')
    await clickButton(root, 'rule 124 (mirror)')
    expect(currentTable(ca)).toEqual(expected(124))
    await waitForText(root, 'rule 110 (mirror, canonical)')
    expect(textOf(root)).toContain('canonical form rule 110')
    expect(textOf(root)).toContain('as its equivalent Rule 110')
    await clickButton(root, 'back to the previous rule')
    expect(currentTable(ca)).toEqual(expected(110))
    await waitForText(root, 'rule 110 (this rule, canonical)')
  })

  it('a rule outside the gallery says so; tags show only when given', async () => {
    const { api } = setup(105)
    const root = await show(RulePassportPanel, api)
    await waitForText(root, 'not in the famous-rules gallery')
    expect(textOf(root)).not.toMatch(/Wolfram class \d/)
    expect(textOf(root)).toContain('alone in its class; left-right symmetric; self-complementary')
    expect(textOf(root)).not.toContain('Tags')
    const { root: tagged, unmount } = mountPanel(RulePassportPanel, { api, tags: ['Chaotic', 'Gliders'] })
    unmounts.push(unmount)
    await openPanel(tagged)
    await waitForText(tagged, 'Chaotic')
    expect(textOf(tagged)).toContain('Gliders')
    const { root: empty, unmount: unmountEmpty } = mountPanel(RulePassportPanel, { api, tags: [] })
    unmounts.push(unmountEmpty)
    await openPanel(empty)
    await waitForText(empty, 'no tags saved for this rule')
  })
})

describe('0.3 panels: rule metrics', () => {
  it('shows the known numbers of rule 110', async () => {
    const { api } = setup(110)
    const root = await show(RuleMetricsPanel, api)
    await waitForText(root, '0.625')
    expect(textOf(root)).toContain('0.750 / 0.625')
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
    await waitForText(root, '0.500 / 1.000')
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
  // The formula is compiled as a 0.3 task; without workers it finishes on a later tick.
  async function applyFormula(root: TestNode): Promise<void> {
    await submit(root)
    await waitFor(() => !textOf(root).includes('Compiling the formula'), 'the formula to compile')
  }

  it('applies a formula: rule 30 and rule 110', async () => {
    const { ca, api } = setup()
    const root = await show(RuleFormulaPanel, api)
    await type(root, 'formula', 'l ^ (c | r)')
    expect(textOf(root)).toContain('gives rule 30')
    await applyFormula(root)
    expect(currentTable(ca)).toEqual(expected(30))
    expect(ca.mode.value).toBe('local')
    await type(root, 'formula', '(c + r + c*r + l*c*r) % 2')
    await applyFormula(root)
    expect(currentTable(ca)).toEqual(expected(110))
  })

  it('shows an error as a clear line and leaves the rule alone', async () => {
    const { ca, api } = setup(30)
    const root = await show(RuleFormulaPanel, api)
    await type(root, 'formula', 'l ^^ (c')
    await applyFormula(root)
    expect(textOf(byClass(root, 'ca-render-warn')[0])).toMatch(/Unexpected character .*at position 3/)
    expect(currentTable(ca)).toEqual(expected(30))
    await type(root, 'formula', 'x + 1')
    expect(byClass(root, 'ca-render-warn')).toHaveLength(0)
    await applyFormula(root)
    expect(textOf(byClass(root, 'ca-render-warn')[0])).toContain('x')
    await type(root, 'formula', '')
    await applyFormula(root)
    expect(textOf(byClass(root, 'ca-render-warn')[0])).toContain('Type a formula first')
  })

  it('reads the current rule back into a formula, and undoes', async () => {
    const { ca, api } = setup(110)
    const root = await show(RuleFormulaPanel, api)
    await clickButton(root, 'current rule')
    expect(textOf(root)).toContain('gives rule 110')
    await type(root, 'formula', 'l ^ r')
    await applyFormula(root)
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
    await applyFormula(root)
    const table = toTable(partsFromSnapshot(ca.captureRuleSnapshot()))
    expect([table.k, table.n, table.table.length]).toEqual([3, 5, 243])
    expect(table.table[1]).toBe(1) // 0 0 0 0 1
    expect(table.table[242]).toBe(1) // 2 2 2 2 2, sum 10
  })

  const statusText = (root: TestNode) => allNodes(root).filter((el) => el.props.role === 'status').map(textOf).join(' ')

  it('compiles the formula as a task and applies it only when the task finishes', async () => {
    const pending = controlledTasks()
    const { ca, api } = setup(110)
    const root = await show(RuleFormulaPanel, api)
    await type(root, 'formula', 'l ^ (c | r)')
    await submit(root)
    expect(pending.map((task) => task.request)).toEqual([{ kind: 'formula', source: 'l ^ (c | r)', k: 2, n: 3 }])
    expect(statusText(root)).toContain('Compiling the formula')
    expect(currentTable(ca)).toEqual(expected(110))
    pending[0].finish()
    await flush()
    expect(currentTable(ca)).toEqual(expected(30))
    expect(statusText(root)).toBe('')
    expect(textOf(root)).toContain('the formula as rule 30')
  })

  it('cancels an unfinished compilation when the rule changes or the panel closes', async () => {
    const pending = controlledTasks()
    const { ca, api } = setup(110)
    const root = await show(RuleFormulaPanel, api)
    await type(root, 'formula', 'l ^ r')
    await submit(root)
    api.applyRule({ k: 2, n: 3, table: expected(30) }, 'new', 'golly')
    await nextTick()
    expect(pending[0].cancel).toHaveBeenCalledTimes(1)
    pending[0].finish()
    await flush()
    expect(currentTable(ca)).toEqual(expected(30))
    expect(statusText(root)).toBe('')

    await submit(root)
    expect(pending).toHaveLength(2)
    await openPanel(root) // the title button closes it
    expect(pending[1].cancel).toHaveBeenCalledTimes(1)
    pending[1].finish()
    await flush()
    expect(currentTable(ca)).toEqual(expected(30))
  })

  it('shows a failed compilation as an alert and keeps the rule', async () => {
    const pending = controlledTasks()
    const { ca, api } = setup(110)
    const root = await show(RuleFormulaPanel, api)
    await type(root, 'formula', 'l ^ r')
    await submit(root)
    pending[0].fail('Stopped after 8 s: this rule and size take too long here.')
    await flush()
    const alert = allNodes(root).find((el) => el.props.role === 'alert')!
    expect(textOf(alert)).toBe('Stopped after 8 s: this rule and size take too long here.')
    expect(currentTable(ca)).toEqual(expected(110))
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

describe('0.3 panels: ensemble', () => {
  it('does nothing until asked, and starts from the size of the field', async () => {
    const start = vi.spyOn(taskRunner, 'startTask')
    const { ca, api } = setup(90)
    const root = await show(EnsemblePanel, api)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(start).not.toHaveBeenCalled()
    expect(labelled(root, 'ensemble runs').props.value).toBe(64)
    expect(labelled(root, 'ensemble width').props.value).toBe(ca.grid.value[0].length)
    expect(labelled(root, 'ensemble steps').props.value).toBe(ca.grid.value.length - 1)
    expect(hasButton(root, 'download CSV')).toBe(false)
  })

  it('rule 90: the damage widens by 2 cells a step, with charts of all three curves', async () => {
    const { api } = setup(90)
    const root = await show(EnsemblePanel, api)
    await change(root, 'ensemble runs', '8')
    await change(root, 'ensemble width', '101')
    await change(root, 'ensemble steps', '40')
    await clickButton(root, 'run ensemble')
    await waitForText(root, 'front speed 2.000 cells per step (at most 2)')
    expect(textOf(root)).toContain('8 runs of 40 steps on 101 cells, seed 1')
    expect(textOf(root)).toContain('81.0 ± 0.0 cells wide')
    expect(textOf(root)).toContain('spreads')
    expect(textOf(root)).toContain('of 1.000 bits')
    const charts = byType(root, 'svg')
    expect(charts.map((el) => el.props['aria-label'])).toEqual([
      'Share of each state by step', 'Mean row entropy by step', 'Damage from one changed cell by step',
    ])
    expect(byType(charts[0], 'polyline')).toHaveLength(2)
    expect(byType(charts[2], 'polygon')).toHaveLength(2)
    expect(hasButton(root, 'run again')).toBe(true)
  })

  it('rule 0: zeros take over and the damage dies out', async () => {
    const { api } = setup(0)
    const root = await show(EnsemblePanel, api)
    await change(root, 'ensemble steps', '5')
    await clickButton(root, 'run ensemble')
    await waitForText(root, 'state 0: 1.000 ± 0.000')
    expect(textOf(root)).toContain('state 1: 0.000 ± 0.000')
    expect(textOf(root)).toContain('dies out')
    expect(textOf(root)).toContain('log₂ slope — per step')
  })

  it('the seed repeats the numbers, a word is a seed too, and density is asked for only in its mode', async () => {
    const { api } = setup(30)
    const root = await show(EnsemblePanel, api)
    await change(root, 'ensemble steps', '10')
    const shares = () => byClass(root, 'ca-meter').map(textOf).filter((text) => text.startsWith('state 1:'))[0]
    await clickButton(root, 'run ensemble')
    await waitForText(root, 'seed 1;')
    const first = shares()
    await type(root, 'ensemble seed', 'ca2026')
    await clickButton(root, 'run again')
    await waitFor(() => !textOf(root).includes('seed 1;') && textOf(root).includes('runs of 10 steps'))
    expect(shares()).not.toBe(first)
    await type(root, 'ensemble seed', '1')
    await clickButton(root, 'run again')
    await waitForText(root, 'seed 1;')
    expect(shares()).toBe(first)
    expect(allLabels(root)).not.toContain('ensemble density')
    await clickButton(root, 'non-zero with probability p')
    await change(root, 'ensemble density', '0')
    await change(root, 'ensemble steps', '1')
    await clickButton(root, 'run again')
    await waitForText(root, 'runs of 1 steps')
    // rule 30 keeps an empty row empty
    expect(textOf(root)).toContain('state 0: 1.000 ± 0.000')
  })

  it('keeps typed sizes inside their limits', async () => {
    const { api } = setup(30)
    const root = await show(EnsemblePanel, api)
    await change(root, 'ensemble runs', '99999')
    expect(labelled(root, 'ensemble runs').props.value).toBe(1024)
    await change(root, 'ensemble runs', '0')
    expect(labelled(root, 'ensemble runs').props.value).toBe(1)
    await change(root, 'ensemble width', 'abc')
    await change(root, 'ensemble width', '100000')
    expect(labelled(root, 'ensemble width').props.value).toBe(4096)
    await change(root, 'ensemble steps', '-3')
    expect(labelled(root, 'ensemble steps').props.value).toBe(1)
  })

  it('says in words when the work is over the limit', async () => {
    const { api } = setup(30)
    const root = await show(EnsemblePanel, api)
    await change(root, 'ensemble runs', '1024')
    await change(root, 'ensemble width', '4096')
    await change(root, 'ensemble steps', '2000')
    await clickButton(root, 'run ensemble')
    await waitForText(root, 'the limit is')
    const alert = allNodesOf(root).find((el) => el.props.role === 'alert')
    expect(alert && textOf(alert)).toContain('1024 runs of 2000 steps on 4096 cells')
    expect(hasButton(root, 'download CSV')).toBe(false)
  })

  it('downloads the curves as CSV, named after the rule and the sizes', async () => {
    const saved: Array<{ text: string; name: string }> = []
    let blob: Blob | null = null
    vi.stubGlobal('URL', { createObjectURL: (b: Blob) => { blob = b; return 'blob:x' }, revokeObjectURL() {} })
    vi.stubGlobal('document', { createElement: () => ({ download: '', click() { saved.push({ text: '', name: this.download }) } }) })
    const { api } = setup(204)
    const root = await show(EnsemblePanel, api)
    await change(root, 'ensemble runs', '4')
    await change(root, 'ensemble width', '20')
    await change(root, 'ensemble steps', '3')
    await clickButton(root, 'run ensemble')
    await waitForText(root, 'download CSV')
    await clickButton(root, 'download CSV')
    expect(saved[0].name).toBe('ensemble-rule_204-N4-w20-t3-seed1.csv')
    const lines = (await blob!.text()).split('\n')
    expect(lines[0]).toBe('t,state0_mean,state0_sd,state1_mean,state1_sd,entropy_mean,entropy_sd,hamming_mean,hamming_sd,span_mean,span_sd')
    expect(lines).toHaveLength(5)
    // identity: every step repeats the first
    expect(lines.slice(2).map((line) => line.slice(2))).toEqual(new Array(3).fill(lines[1].slice(2)))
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

  it('ensemble: waiting is announced, cancel stops the worker and keeps the last result', async () => {
    const pending = controlledTasks()
    const { api } = setup(90)
    const root = await show(EnsemblePanel, api)
    await change(root, 'ensemble steps', '4')
    await clickButton(root, 'run ensemble')
    expect(pending).toHaveLength(1)
    expect(pending[0].request).toMatchObject({ kind: 'ensemble', params: { runs: 64, steps: 4, seed: 1, init: 'uniform' } })
    const status = allNodesOf(root).find((el) => el.props.role === 'status')
    expect(status && textOf(status)).toBe('Calculating…')
    pending[0].finish()
    await flush()
    expect(textOf(root)).toContain('64 runs of 4 steps')
    expect(allNodesOf(root).some((el) => el.props.role === 'status')).toBe(false)
    await clickButton(root, 'run again')
    await clickButton(root, 'cancel')
    await flush()
    expect(pending[1].cancel).toHaveBeenCalled()
    expect(hasButton(root, 'cancel')).toBe(false)
    expect(textOf(root)).toContain('64 runs of 4 steps')
  })

  it('ensemble: a new rule drops the result and the running work, and a late answer is ignored', async () => {
    const pending = controlledTasks()
    const { api } = setup(90)
    const root = await show(EnsemblePanel, api)
    await change(root, 'ensemble steps', '4')
    await clickButton(root, 'run ensemble')
    pending[0].finish()
    await flush()
    expect(hasButton(root, 'download CSV')).toBe(true)
    await clickButton(root, 'run again')
    const late = runTask(pending[1].request)
    api.applyRule({ k: 2, n: 3, table: Array(8).fill(0) }, 'new', 'golly')
    await nextTick()
    expect(pending[1].cancel).toHaveBeenCalled()
    expect(textOf(root)).not.toContain('64 runs of 4 steps')
    expect(hasButton(root, 'download CSV')).toBe(false)
    pending[1].finish(late)
    await flush()
    expect(hasButton(root, 'download CSV')).toBe(false)
    expect(hasButton(root, 'run ensemble')).toBe(true)
    expect(pending).toHaveLength(2)
  })

  it('ensemble: a failed calculation is reported as an alert', async () => {
    const pending = controlledTasks()
    const { api } = setup(90)
    const root = await show(EnsemblePanel, api)
    await clickButton(root, 'run ensemble')
    pending[0].fail('Stopped after 30 s: this rule and size take too long here.')
    await flush()
    const alert = allNodesOf(root).find((el) => el.props.role === 'alert')
    expect(alert && textOf(alert)).toContain('Stopped after 30 s')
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

describe('0.3 panels: rule table', () => {
  const COLORS = ['#000', '#111', '#222', '#333', '#444']

  /** The panel wired the way the explorer wires it. */
  async function showTable(env: ReturnType<typeof setup>): Promise<TestNode> {
    const edit = useRuleTableEdit({
      snapshot: env.ca.captureRuleSnapshot,
      randomTemplates: () => env.ca.stochasticOptions.value,
      cycleLegendCell: env.ca.onLegendCellClick,
      applyRuleJson: env.ca.applyRuleJson,
    })
    // A parent that re-renders, so the props follow the rule as they do in the explorer.
    const host = defineComponent({
      setup: () => () => h(RuleTablePanel, {
        api: env.api, colors: COLORS, randomTemplates: env.ca.stochasticOptions.value, onCycle: edit.cycle,
      }),
    })
    const { root, unmount } = mountPanel(host, {})
    unmounts.push(unmount)
    await openPanel(root)
    return root
  }

  const outputs = (root: TestNode) => byClass(root, 'ca03-rule-out')
  const labels = (root: TestNode) => outputs(root).map((el) => el.props['aria-label'])
  const background = (el: TestNode) => (el.props.style as { background: string }).background
  const wolfram = (env: ReturnType<typeof setup>) => localRuleToCode(env.ca.captureRuleSnapshot().localRule, 2)

  it('stays collapsed until asked and builds nothing before that', async () => {
    const env = setup(30)
    const { root, unmount } = mountPanel(RuleTablePanel, { api: env.api, colors: COLORS })
    unmounts.push(unmount)
    expect(outputs(root)).toHaveLength(0)
    expect(byClass(root, 'ca-panel-title--toggle')[0].props['aria-expanded']).toBe(false)
    await openPanel(root)
    expect(outputs(root)).toHaveLength(8)
  })

  it('rule 30: neighborhoods 111 … 000 as coloured cells, outputs 0,0,0,1,1,1,1,0', async () => {
    const root = await showTable(setup(30))
    expect(labels(root)).toEqual([
      'neighborhood 1 1 1 → 0, click to change', 'neighborhood 1 1 0 → 0, click to change',
      'neighborhood 1 0 1 → 0, click to change', 'neighborhood 1 0 0 → 1, click to change',
      'neighborhood 0 1 1 → 1, click to change', 'neighborhood 0 1 0 → 1, click to change',
      'neighborhood 0 0 1 → 1, click to change', 'neighborhood 0 0 0 → 0, click to change',
    ])
    expect(outputs(root).map(background)).toEqual([0, 0, 0, 1, 1, 1, 1, 0].map((state) => COLORS[state]))
    const pictures = byClass(root, 'ca03-rule-cells')
    expect(pictures).toHaveLength(8)
    expect(byClass(pictures[1], 'ca03-rule-cell').map(background)).toEqual([COLORS[1], COLORS[1], COLORS[0]])
    for (const el of outputs(root)) expect(el.type).toBe('button')
    expect(textOf(root)).toContain('8 neighborhoods of 3 cells')
  })

  it('a click steps the output, Shift+click and Shift+Enter step it back; the rule number follows', async () => {
    const env = setup(30)
    const root = await showTable(env)
    await click(outputs(root)[1]) // 110: 0 → 1
    expect(wolfram(env)).toBe(94)
    expect(env.ca.codeValue.value).toBe(94)
    expect(labels(root)[1]).toBe('neighborhood 1 1 0 → 1, click to change')
    expect(textOf(root)).toContain('110→1')

    const shiftClick = outputs(root)[1].props.onClick as (event: unknown) => void
    shiftClick({ shiftKey: true, preventDefault() {} })
    await nextTick()
    expect(wolfram(env)).toBe(30)

    await click(outputs(root)[7]) // 000: 0 → 1
    expect(wolfram(env)).toBe(31)
    const keydown = outputs(root)[7].props.onKeydown as (event: unknown) => void
    keydown({ key: 'Enter', shiftKey: true, preventDefault() {} })
    await nextTick()
    expect(wolfram(env)).toBe(30)
    keydown({ key: 'Enter', shiftKey: false, preventDefault() {} })
    await nextTick()
    expect(wolfram(env)).toBe(30) // plain Enter is the button's own click, not this handler
  })

  it('the field is redrawn with the edited rule', async () => {
    const env = setup(30)
    const root = await showTable(env)
    const before = env.ca.grid.value.map((row) => row.join('')).join('|')
    await click(outputs(root)[6]) // 001: 1 → 0, rule 28
    expect(wolfram(env)).toBe(28)
    expect(env.ca.grid.value.map((row) => row.join('')).join('|')).not.toBe(before)
    expect(Array.from(env.api.rule.value?.table ?? [])).toEqual([0, 0, 1, 1, 1, 0, 0, 0])
  })

  it('three states cycle 0 → 1 → 2 → 0', async () => {
    const env = setup()
    env.ca.applyRuleSnapshot({ ...env.ca.captureRuleSnapshot(), stateCount: 3, mode: 'local', localRule: '0'.repeat(27), neighborhood: 3, depth: 1 })
    await nextTick()
    const root = await showTable(env)
    expect(outputs(root)).toHaveLength(27)
    expect(labels(root)[0]).toBe('neighborhood 2 2 2 → 0, click to change')
    const seen: unknown[] = []
    for (let step = 0; step < 3; step++) {
      await click(outputs(root)[0])
      seen.push(labels(root)[0])
    }
    expect(seen).toEqual([
      'neighborhood 2 2 2 → 1, click to change', 'neighborhood 2 2 2 → 2, click to change', 'neighborhood 2 2 2 → 0, click to change',
    ])
  })

  it('a totalistic rule shows its sums and stays totalistic after a click', async () => {
    const env = setup()
    env.ca.applyRuleSnapshot({ ...env.ca.captureRuleSnapshot(), stateCount: 3, mode: 'totalistic', code: 1599, neighborhood: 3, depth: 1 })
    await nextTick()
    const root = await showTable(env)
    expect(labels(root)).toEqual([2, 0, 1, 2, 0, 2, 0].map((out, at) => `neighbor sum ${6 - at} → ${out}, click to change`))
    expect(textOf(root)).toContain('7 neighbor sums')
    await click(outputs(root)[6]) // sum 0: 0 → 1
    expect(env.ca.mode.value).toBe('totalistic')
    expect(env.ca.codeValue.value).toBe(1600)
    expect(env.ca.captureRuleSnapshot()).toMatchObject({ mode: 'totalistic', code: 1600 })
    expect(labels(root)[6]).toBe('neighbor sum 0 → 1, click to change')
  })

  it('hides the grid past 256 entries and says why', async () => {
    const env = setup()
    env.ca.applyRuleSnapshot({ ...env.ca.captureRuleSnapshot(), stateCount: 4, mode: 'local', localRule: '', neighborhood: 5, depth: 1 })
    await nextTick()
    const root = await showTable(env)
    expect(outputs(root)).toHaveLength(0)
    expect(textOf(root)).toContain('4 states and 5 cells give 1024 neighborhoods, more than the 256')
  })

  it('explains itself on descendants rules and at depth 2', async () => {
    const env = setup(30)
    env.ca.setDepth(2)
    await nextTick()
    const root = await showTable(env)
    expect(outputs(root)).toHaveLength(0)
    expect(textOf(root)).toContain('blocks of 2 rows')
    env.ca.setMode('descendants')
    await nextTick()
    expect(textOf(root)).toContain('Descendants rules have no table of neighborhoods')
  })

  it('keeps the other random templates when one template is clicked', async () => {
    const env = setup(30)
    env.ca.applyRuleJson(env.ca.captureRuleSnapshot().localRule, { 0: '01', 5: '01' })
    await nextTick()
    const root = await showTable(env)
    expect(textOf(root)).toContain('Templates with a random output')
    expect(outputs(root).filter((el) => hasClass(el, 'ca03-rule-out--random'))).toHaveLength(2)
    await click(outputs(root)[7]) // template 000 becomes fixed: 0 → 1
    expect(wolfram(env)).toBe(31)
    expect(env.ca.stochasticOptions.value).toEqual({ 5: '01' })
    await click(outputs(root)[1]) // an ordinary template
    expect(wolfram(env)).toBe(95)
    expect(env.ca.stochasticOptions.value).toEqual({ 5: '01' })
  })

  it('opens its help on request', async () => {
    const root = await showTable(setup(30))
    expect(textOf(root)).not.toContain('order, the largest input on the left')
    await click(labelled(root, 'About Rule table'))
    expect(textOf(root)).toContain('order, the largest input on the left')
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
