import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, markRaw, ref } from 'vue'
import { useCaCanvasRender, type CaCanvasRenderDeps } from '../src/composables/useCaCanvasRender'
import { CA_PIXEL_SIZE, stateColor } from '../src/constants/ca'
import { getConfig } from '../src/utils/caMath'
import type { InitMode, RuleMode } from '../src/types/ca'
import type { StochasticTable } from '../src/utils/caRuleJson'

const elementaryRule = (code: number): string =>
  Array.from({ length: 8 }, (_, i) => String((code >> i) & 1)).join('')

const cells = (rows: Array<Uint8Array | Float64Array>): number[][] =>
  rows.map((row) => Array.from(row))

const inputEvent = (value: string): Event => ({ target: { value } }) as unknown as Event

function makeHarness(overrides: Partial<CaCanvasRenderDeps> = {}) {
  const stateCount = overrides.stateCount ?? ref(2)
  const depth = overrides.depth ?? ref(1)
  const config = computed(() => getConfig(stateCount.value, 3, depth.value))
  const deps: CaCanvasRenderDeps = {
    W: ref(5),
    H: ref(3),
    mode: ref<RuleMode>('local'),
    stateCount,
    noise: ref(0),
    init: ref<InitMode>('single'),
    seedInputValue: ref(''),
    depth,
    totalisticCodes: { 2: 6, 3: 0 },
    collisionMode: ref('sum'),
    energyEnabled: ref(false),
    initialEnergy: ref(8),
    activeConfig: vi.fn(() => config.value),
    currentLocalRule: vi.fn(() => elementaryRule(90)),
    currentStochastic: vi.fn((): StochasticTable | null => null),
    currentEmissionTable: vi.fn(() => [0, 0, 1]),
    currentCollisionFixed: vi.fn(() => 0),
    currentRuleLabel: vi.fn(() => 'test-rule'),
    ...overrides,
  }
  const calls: Array<{ color: string; rect: number[] }> = []
  const context = {
    fillStyle: '',
    fillRect: vi.fn((...rect: number[]) => {
      calls.push({ color: context.fillStyle, rect })
    }),
  }
  const ctx = context as unknown as CanvasRenderingContext2D
  const canvas = markRaw({
    width: 0,
    height: 0,
    getContext: vi.fn((_kind: string): CanvasRenderingContext2D | null => ctx),
  })
  const api = useCaCanvasRender(deps)
  const attach = () => { api.canvasRef.value = canvas as unknown as HTMLCanvasElement }
  return { deps, api, canvas, calls, attach }
}

afterEach(() => vi.restoreAllMocks())

describe('useCaCanvasRender: run', () => {
  it('starts with empty diagrams, no canvas and 50 extra rows', () => {
    const { api } = makeHarness()
    expect(api.canvasRef.value).toBeNull()
    expect(api.grid.value).toEqual([])
    expect(api.energyGrid.value).toEqual([])
    expect(api.extraRows.value).toBe(50)
  })

  it.each(['run', 'continueSimulation'] as const)('%s is a no-op without a canvas', (action) => {
    const { api, deps, calls } = makeHarness()
    api[action]()
    expect(api.grid.value).toEqual([])
    expect(api.energyGrid.value).toEqual([])
    expect(deps.H.value).toBe(3)
    expect(deps.activeConfig).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })

  it.each(['run', 'continueSimulation'] as const)('%s preserves an existing diagram when 2D context is unavailable', (action) => {
    const { api, deps, canvas, calls, attach } = makeHarness()
    attach()
    api.run()
    const previous = api.grid.value
    const painted = calls.length
    canvas.getContext.mockReturnValue(null)
    deps.W.value = 9
    api[action]()
    expect(api.grid.value).toBe(previous)
    expect(deps.H.value).toBe(3)
    expect(canvas.width).toBe(5 * CA_PIXEL_SIZE)
    expect(canvas.height).toBe(3 * CA_PIXEL_SIZE)
    expect(calls).toHaveLength(painted)
  })

  it('sizes the canvas and paints rule 90 with the expected coordinates and colors', () => {
    const { api, canvas, calls, attach } = makeHarness()
    attach()
    api.run()
    expect(canvas.getContext).toHaveBeenCalledWith('2d')
    expect(canvas.width).toBe(5 * CA_PIXEL_SIZE)
    expect(canvas.height).toBe(3 * CA_PIXEL_SIZE)
    expect(cells(api.grid.value)).toEqual([
      [0, 0, 1, 0, 0], [0, 1, 0, 1, 0], [1, 0, 0, 0, 1],
    ])
    const px = CA_PIXEL_SIZE
    expect(calls).toEqual([
      { color: stateColor(0), rect: [0, 0, 5 * px, 3 * px] },
      ...[[2, 0], [1, 1], [3, 1], [0, 2], [4, 2]].map(([x, y]) => ({
        color: stateColor(1), rect: [x * px, y * px, px, px],
      })),
    ])
    expect(api.energyGrid.value).toEqual([])
  })

  it.each([
    ['totalistic', [0, 1, 1, 1, 0]],
    ['local', [0, 1, 0, 1, 0]],
    ['descendants', [0, 0, 0, 1, 0]],
  ] as const)('selects %s rules and only their relevant providers', (mode, expected) => {
    const { api, deps, attach } = makeHarness({ mode: ref<RuleMode>(mode) })
    attach()
    api.run()
    expect(Array.from(api.grid.value[1])).toEqual(expected)
    expect(deps.currentLocalRule).toHaveBeenCalledTimes(mode === 'local' ? 1 : 0)
    expect(deps.currentStochastic).toHaveBeenCalledTimes(mode === 'local' ? 1 : 0)
    expect(deps.currentEmissionTable).toHaveBeenCalledTimes(mode === 'descendants' ? 1 : 0)
  })

  it.each([undefined, '0001'])('uses the numeric totalistic code or explicit table (%s)', (rule) => {
    const { api, attach } = makeHarness({
      mode: ref('totalistic'), currentTotalisticRule: () => rule,
    })
    attach()
    api.run()
    expect(Array.from(api.grid.value[1])).toEqual(rule ? [0, 0, 0, 0, 0] : [0, 1, 1, 1, 0])
  })

  it('passes stochastic outputs to local evolution', () => {
    const { api, attach } = makeHarness({
      currentLocalRule: () => elementaryRule(0),
      currentStochastic: () => new Map([[0, '1']]),
    })
    attach()
    api.run()
    expect(Array.from(api.grid.value[1])).toEqual([1, 0, 0, 0, 1])
  })

  it('converts noise from percent to probability', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { api, attach } = makeHarness({ noise: ref(100), currentLocalRule: () => elementaryRule(0) })
    attach()
    api.run()
    expect(Array.from(api.grid.value[1])).toEqual([1, 1, 1, 1, 1])
  })

  it('feeds random prehistory into a depth-2 run', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9)
    const rule = Array.from({ length: 64 }, (_, i) => String(((i >> 4) ^ (i >> 1)) & 1)).join('')
    const { api, attach } = makeHarness({
      H: ref(2), depth: ref(2), init: ref('random'), currentLocalRule: () => rule,
    })
    attach()
    api.run()
    expect(cells(api.grid.value)).toEqual([[1, 1, 1, 1, 1], [0, 0, 0, 0, 0]])
  })

  it('passes fixed collision settings to descendants evolution', () => {
    const { api, attach } = makeHarness({
      W: ref(3), mode: ref('descendants'), init: ref('custom'), seedInputValue: ref('101'),
      currentEmissionTable: () => [1, 0, 1], collisionMode: ref('fixed'), currentCollisionFixed: () => 0,
    })
    attach()
    api.run()
    expect(Array.from(api.grid.value[1])).toEqual([1, 0, 1])
  })

  it('rebuilds and repaints from the current dimensions, seed and rule on every run', () => {
    const { api, deps, canvas, calls, attach } = makeHarness()
    attach()
    api.run()
    const previous = api.grid.value
    deps.W.value = 3
    deps.H.value = 2
    deps.init.value = 'custom'
    deps.seedInputValue.value = '101'
    vi.mocked(deps.currentLocalRule).mockReturnValue(elementaryRule(204))
    calls.length = 0
    api.run()
    expect(api.grid.value).not.toBe(previous)
    expect(cells(api.grid.value)).toEqual([[1, 0, 1], [1, 0, 1]])
    expect(canvas.width).toBe(3 * CA_PIXEL_SIZE)
    expect(canvas.height).toBe(2 * CA_PIXEL_SIZE)
    expect(calls[0].rect).toEqual([0, 0, canvas.width, canvas.height])
    expect(calls).toHaveLength(5)
  })

  it.each(['local', 'totalistic'] as const)('ignores the energy flag in %s mode', (mode) => {
    const { api, attach } = makeHarness({ mode: ref<RuleMode>(mode), energyEnabled: ref(true) })
    attach()
    api.run()
    expect(api.grid.value).toHaveLength(3)
    expect(api.energyGrid.value).toEqual([])
  })

  it('stores aligned states and energy, then clears energy on a normal rerun', () => {
    const { api, deps, attach } = makeHarness({ mode: ref('descendants'), energyEnabled: ref(true) })
    attach()
    api.run()
    expect(cells(api.grid.value)).toEqual([
      [0, 0, 1, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1],
    ])
    expect(cells(api.energyGrid.value)).toEqual([
      [0, 0, 8, 0, 0], [0, 0, 0, 8, 0], [0, 0, 0, 0, 8],
    ])
    deps.energyEnabled.value = false
    api.run()
    expect(api.energyGrid.value).toEqual([])
  })

  it('with zero initial energy paints only the background', () => {
    const { api, calls, attach } = makeHarness({
      mode: ref('descendants'), energyEnabled: ref(true), initialEnergy: ref(0),
    })
    attach()
    api.run()
    expect(calls).toHaveLength(1)
    expect(cells(api.energyGrid.value)).toEqual(Array.from({ length: 3 }, () => [0, 0, 0, 0, 0]))
    expect(Array.from(api.grid.value[1])).toEqual([0, 0, 0, 0, 0])
  })

  it.each([[0, 0], [0, 3], [5, 0], [1, 1], [1, 3], [5000, 1]])('handles width %i and height %i', (width, height) => {
    const { api, canvas, calls, attach } = makeHarness({ W: ref(width), H: ref(height) })
    attach()
    api.run()
    expect(canvas.width).toBe(width * CA_PIXEL_SIZE)
    expect(canvas.height).toBe(height * CA_PIXEL_SIZE)
    expect(api.grid.value).toHaveLength(height)
    api.grid.value.forEach((row) => expect(row).toHaveLength(width))
    expect(calls[0].rect).toEqual([0, 0, canvas.width, canvas.height])
    if (width === 0 || height === 0) expect(calls).toHaveLength(1)
    if (width === 1 && height === 3) expect(cells(api.grid.value)).toEqual([[1], [0], [0]])
  })
})

describe('useCaCanvasRender: extra rows input', () => {
  it.each([
    ['', 50], ['abc', 50], ['NaN', 50], ['Infinity', 50],
    ['0', 1], ['-8', 1], ['1', 1], ['5000', 5000], ['5001', 5000],
    [' 12 ', 12], ['3.9', 3],
  ])('handles input %j as %i without rendering', (raw, expected) => {
    const { api, deps, calls } = makeHarness()
    api.onExtraRowsInput(inputEvent(raw))
    expect(api.extraRows.value).toBe(expected)
    expect(deps.H.value).toBe(3)
    expect(deps.activeConfig).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })
})

describe('useCaCanvasRender: continueSimulation', () => {
  it('falls back to a full run when no diagram exists', () => {
    const { api, deps, canvas, attach } = makeHarness()
    attach()
    api.continueSimulation()
    expect(api.grid.value).toHaveLength(3)
    expect(deps.H.value).toBe(3)
    expect(canvas.height).toBe(3 * CA_PIXEL_SIZE)
  })

  it.each(['local', 'totalistic', 'descendants'] as const)('continues %s like an uninterrupted run and repaints all rows', (mode) => {
    const short = makeHarness({ mode: ref<RuleMode>(mode) })
    const full = makeHarness({ mode: ref<RuleMode>(mode), H: ref(5) })
    short.attach()
    full.attach()
    short.api.run()
    full.api.run()
    const previous = short.api.grid.value
    // Continuation must use the last rendered row and its actual height.
    short.deps.H.value = 100
    short.deps.init.value = 'custom'
    short.deps.seedInputValue.value = '11111'
    short.api.onExtraRowsInput(inputEvent('2'))
    short.calls.length = 0
    short.api.continueSimulation()
    expect(short.deps.H.value).toBe(5)
    expect(short.canvas.height).toBe(5 * CA_PIXEL_SIZE)
    expect(short.api.grid.value).toEqual(full.api.grid.value)
    previous.forEach((row, i) => expect(short.api.grid.value[i]).toBe(row))
    expect(short.calls).toEqual(full.calls)
    expect(short.api.energyGrid.value).toEqual([])
  })

  it('uses current rule, stochastic table and noise when adding new rows', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { api, deps, attach } = makeHarness()
    attach()
    api.run()
    vi.mocked(deps.currentLocalRule).mockReturnValue(elementaryRule(0))
    vi.mocked(deps.currentStochastic).mockReturnValue(new Map(Array.from({ length: 8 }, (_, i) => [i, '1'])))
    api.extraRows.value = 1
    api.continueSimulation()
    expect(Array.from(api.grid.value[3])).toEqual([1, 1, 1, 1, 1])
    deps.noise.value = 100
    api.continueSimulation()
    expect(Array.from(api.grid.value[4])).toEqual([0, 0, 0, 0, 0])
  })

  it('continues energy from the last row, preserving old rows and repainting', () => {
    const short = makeHarness({ mode: ref('descendants'), energyEnabled: ref(true) })
    const full = makeHarness({ mode: ref('descendants'), energyEnabled: ref(true), H: ref(5) })
    short.attach()
    full.attach()
    short.api.run()
    full.api.run()
    const states = short.api.grid.value
    const energy = short.api.energyGrid.value
    short.deps.initialEnergy.value = 99
    short.api.extraRows.value = 2
    short.calls.length = 0
    short.api.continueSimulation()
    expect(short.api.grid.value).toEqual(full.api.grid.value)
    expect(short.api.energyGrid.value).toEqual(full.api.energyGrid.value)
    states.forEach((row, i) => expect(short.api.grid.value[i]).toBe(row))
    energy.forEach((row, i) => expect(short.api.energyGrid.value[i]).toBe(row))
    expect(short.deps.H.value).toBe(5)
    expect(short.canvas.height).toBe(5 * CA_PIXEL_SIZE)
    expect(short.calls).toEqual(full.calls)
  })

  it('uses ordinary continuation when energy is enabled without an energy history', () => {
    const { api, deps, attach } = makeHarness({ mode: ref('descendants') })
    attach()
    api.run()
    deps.energyEnabled.value = true
    api.extraRows.value = 1
    api.continueSimulation()
    expect(cells(api.grid.value).at(-1)).toEqual([1, 0, 0, 0, 0])
    expect(api.energyGrid.value).toEqual([])
    expect(deps.H.value).toBe(4)
  })

  it.each([[-10, 1], [6000, 5000]])('clamps directly assigned extraRows %i to %i', (value, added) => {
    const { api, deps, canvas, attach } = makeHarness({ W: ref(1), H: ref(1) })
    attach()
    api.run()
    api.extraRows.value = value
    api.continueSimulation()
    expect(api.grid.value).toHaveLength(1 + added)
    expect(deps.H.value).toBe(1 + added)
    expect(canvas.height).toBe((1 + added) * CA_PIXEL_SIZE)
  })

  it('retains multi-row history when continuing a depth-2 rule', () => {
    const rule = Array.from({ length: 64 }, (_, i) => String(((i >> 4) ^ (i >> 1)) & 1)).join('')
    const { api, attach } = makeHarness({ depth: ref(2), currentLocalRule: () => rule })
    attach()
    api.run()
    expect(cells(api.grid.value)).toEqual([
      [0, 0, 1, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 0, 0],
    ])
    api.extraRows.value = 2
    api.continueSimulation()
    expect(cells(api.grid.value).slice(3)).toEqual([[0, 0, 1, 0, 0], [0, 0, 1, 0, 0]])
  })

  // Баг: useCaCanvasRender.ts:257 — обычное продолжение не очищает energyGrid.
  // Вход: descendants, W=5, H=3, энергия=8; затем выключить энергию и добавить 1 строку.
  // Ожидание: energyGrid=[]; факт: остаются 3 старые строки при 4 строках grid.
  it.skip('clears stale energy when continuing after disabling energy mode', () => {
    const { api, deps, attach } = makeHarness({ mode: ref('descendants'), energyEnabled: ref(true) })
    attach()
    api.run()
    deps.energyEnabled.value = false
    api.extraRows.value = 1
    api.continueSimulation()
    expect(api.grid.value).toHaveLength(4)
    expect(api.energyGrid.value).toEqual([])
  })

  // Баг: useCaCanvasRender.ts:254 передаёт только видимые строки;
  // caRender.ts:305 подставляет нули вместо утраченной случайной предыстории.
  // Вход: W=5, H=1, depth=2, random=0.9, правило XOR центров двух строк, +1 строка.
  // Ожидание: новая строка [0,0,0,0,0], как при H=2; факт: [1,1,1,1,1].
  it.skip('preserves random prehistory when the initial height is smaller than depth', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9)
    const rule = Array.from({ length: 64 }, (_, i) => String(((i >> 4) ^ (i >> 1)) & 1)).join('')
    const short = makeHarness({ H: ref(1), depth: ref(2), init: ref('random'), currentLocalRule: () => rule })
    const full = makeHarness({ H: ref(2), depth: ref(2), init: ref('random'), currentLocalRule: () => rule })
    short.attach()
    full.attach()
    short.api.run()
    full.api.run()
    short.api.extraRows.value = 1
    short.api.continueSimulation()
    expect(cells(full.api.grid.value)).toEqual([[1, 1, 1, 1, 1], [0, 0, 0, 0, 0]])
    expect(short.api.grid.value).toEqual(full.api.grid.value)
  })
})

describe('useCaCanvasRender: getRenderContext', () => {
  it.each(['local', 'totalistic', 'descendants'] as const)('exports %s settings without drawing', (mode) => {
    const stochastic: StochasticTable = new Map([[0, '01']])
    const { api, deps, calls } = makeHarness({
      mode: ref<RuleMode>(mode), noise: ref(25), collisionMode: ref('fixed'),
      currentCollisionFixed: () => 1, currentStochastic: () => stochastic,
    })
    const context = api.getRenderContext()
    expect(context).toMatchObject({
      config: deps.activeConfig(), mode, noiseP: 0.25, collisionMode: 'fixed', collisionFixed: 1,
      sums: mode === 'totalistic' ? [0, 1, 1, 0] : null,
      explicitRule: mode === 'local' ? elementaryRule(90) : '',
      emission: mode === 'descendants' ? [0, 0, 1] : null,
      stochastic: mode === 'local' ? stochastic : null,
      ruleLabel: 'test-rule',
    })
    expect(Array.from(context.makeInitialRow(7))).toEqual([0, 0, 0, 1, 0, 0, 0])
    expect(context.makePriorRows?.(7)).toEqual([])
    expect(api.grid.value).toEqual([])
    expect(deps.W.value).toBe(5)
    expect(calls).toEqual([])
  })

  it('uses state count, neighborhood, depth and an explicit totalistic table', () => {
    const rule = '1' + '0'.repeat(56)
    const { api } = makeHarness({
      mode: ref('totalistic'), depth: ref(8), activeConfig: () => getConfig(2, 7, 8),
      currentTotalisticRule: () => rule,
    })
    const context = api.getRenderContext()
    expect(context.sums).toEqual([1, ...Array<number>(56).fill(0)])
    expect(context.config).toMatchObject({ states: 2, neighborhood: 7, depth: 8 })
  })

  it('builds a centered custom seed for the requested export width', () => {
    const { api } = makeHarness({ stateCount: ref(3), init: ref('custom'), seedInputValue: ref('212') })
    const context = api.getRenderContext()
    expect(Array.from(context.makeInitialRow(7))).toEqual([0, 0, 2, 1, 2, 0, 0])
    expect(Array.from(context.makeInitialRow(2))).toEqual([2, 1])
    expect(context.makeInitialRow(0)).toHaveLength(0)
  })

  it.each(['single', 'custom'] as const)('builds independent empty prehistory rows for %s init', (init) => {
    const { api } = makeHarness({ depth: ref(3), init: ref<InitMode>(init) })
    const prior = api.getRenderContext().makePriorRows!(4)
    expect(cells(prior)).toEqual([[0, 0, 0, 0], [0, 0, 0, 0]])
    prior[0][0] = 1
    expect(prior[1][0]).toBe(0)
  })

  it('builds random initial and prior rows in the selected state range', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.8)
    const { api } = makeHarness({ stateCount: ref(3), depth: ref(3), init: ref('random') })
    const context = api.getRenderContext()
    expect(Array.from(context.makeInitialRow(3))).toEqual([2, 2, 2])
    expect(cells(context.makePriorRows!(2))).toEqual([[2, 2], [2, 2]])
  })
})
