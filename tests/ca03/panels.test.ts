import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, type Component } from 'vue'
import BasinFieldPanel from '../../src/components/ca/BasinFieldPanel.vue'
import GollyExchangePanel from '../../src/components/ca/GollyExchangePanel.vue'
import InverseDynamicsPanel from '../../src/components/ca/InverseDynamicsPanel.vue'
import RuleFormulaPanel from '../../src/components/ca/RuleFormulaPanel.vue'
import RuleMetricsPanel from '../../src/components/ca/RuleMetricsPanel.vue'
import { useCa03Rule } from '../../src/composables/useCa03Rule'
import { useCellularAutomaton } from '../../src/composables/useCellularAutomaton'
import { exportRowDigits } from '../../src/utils/ca03/exchange'
import { toTable } from '../../src/utils/ca03/rule'
import { partsFromSnapshot } from '../../src/utils/caMath'
import type { RuleSnapshot } from '../../src/types/ca'
import {
  button, byClass, byType, change, click, clickButton, hasButton, labelled, mountPanel, openPanel, submit, textOf, type, waitFor, waitForText,
  type TestNode,
} from './panelHarness'

const PANELS: Component[] = [RuleMetricsPanel, InverseDynamicsPanel, BasinFieldPanel, RuleFormulaPanel, GollyExchangePanel]

vi.setConfig({ testTimeout: 30000 })

const unmounts: Array<() => void> = []
afterEach(() => {
  while (unmounts.length) unmounts.pop()!()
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
    const state = textOf(byType(dot, 'title')[0])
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
