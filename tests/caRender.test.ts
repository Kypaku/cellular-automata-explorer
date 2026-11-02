// tests/caRender.test.ts — vitest-тесты для src/utils/caRender.ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildInitialRow, evolveStep, extendDiagram, renderDiagram, resolveCollision } from '../src/utils/caRender'
import type { CaConfig, CollisionMode } from '../src/types/ca'
import type { StochasticTable } from '../src/utils/caRuleJson'

// ---------- helpers ----------

const cfg = (overrides: Partial<CaConfig> = {}): CaConfig => ({
  states: 2,
  maxDigit: 1,
  totalisticDigits: 4,
  totalisticMax: 3,
  localDigits: 8,
  neighborhood: 3,
  radius: 1,
  depth: 1,
  taps: 3,
  ...overrides,
})

const cfgDepth2 = (): CaConfig => cfg({ depth: 2, taps: 6, localDigits: 64 })

/** Wolfram number → 8-char string indexed by 4*left + 2*center + right. */
const elementaryRule = (rule: number): string =>
  Array.from({ length: 8 }, (_, i) => String((rule >> i) & 1)).join('')

/** 64-char depth-2 rule: next = older-row center XOR current-row center. */
const depth2XorRule = (): string =>
  Array.from({ length: 64 }, (_, i) => String(((i >> 4) ^ (i >> 1)) & 1)).join('')

const row = (...cells: number[]): Uint8Array => Uint8Array.from(cells)
const zeros = (width: number): Uint8Array => new Uint8Array(width)

const expectRow = (actual: Uint8Array, ...cells: number[]): void => {
  expect(Array.from(actual)).toEqual(cells)
}

/** Fake 2D context: no canvas needed, fillRect calls are recorded. */
const makeCtx = () => {
  const fillRect = vi.fn()
  const ctx = { fillStyle: '', fillRect } as unknown as CanvasRenderingContext2D
  return { ctx, fillRect }
}

const stepLocal = (
  history: Uint8Array[],
  explicitRule: string,
  config: CaConfig = cfg(),
  extra: { noiseP?: number; stochastic?: StochasticTable | null } = {}
): Uint8Array => {
  const width = history[history.length - 1].length
  return evolveStep(
    history,
    width,
    config,
    'local',
    null,
    explicitRule,
    extra.noiseP ?? 0,
    undefined,
    undefined,
    undefined,
    extra.stochastic ?? null
  )
}

const stepDescendants = (
  cur: Uint8Array,
  emission: number[],
  config: CaConfig,
  collisionMode: CollisionMode,
  collisionFixed = 0
): Uint8Array =>
  evolveStep([cur], cur.length, config, 'descendants', null, '', 0, emission, collisionMode, collisionFixed)

const renderRule = (
  ctx: CanvasRenderingContext2D,
  initialRow: Uint8Array,
  height: number,
  opts: { config?: CaConfig; explicitRule?: string; priorRows?: Uint8Array[] } = {}
): Uint8Array[] =>
  renderDiagram({
    ctx,
    width: initialRow.length,
    height,
    config: opts.config ?? cfg(),
    mode: 'local',
    sums: null,
    explicitRule: opts.explicitRule ?? elementaryRule(90),
    noiseP: 0,
    initialRow,
    priorRows: opts.priorRows,
  })

const extendRule = (
  ctx: CanvasRenderingContext2D,
  previousRows: Uint8Array[],
  extraRows: number,
  explicitRule: string = elementaryRule(90),
  config: CaConfig = cfg()
): Uint8Array[] =>
  extendDiagram({
    ctx,
    width: previousRows[0].length,
    config,
    mode: 'local',
    sums: null,
    explicitRule,
    noiseP: 0,
    previousRows,
    extraRows,
  })

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------- buildInitialRow ----------

describe('buildInitialRow', () => {
  it('places a single live cell at floor(width / 2)', () => {
    const odd = buildInitialRow(9, cfg(), 2, 'single', '')
    expectRow(odd, 0, 0, 0, 0, 1, 0, 0, 0, 0)
    const even = buildInitialRow(8, cfg(), 2, 'single', '')
    expectRow(even, 0, 0, 0, 0, 1, 0, 0, 0)
    expect(Array.from(odd).reduce((s, v) => s + v, 0)).toBe(1)
  })

  it('centers custom seed digits on the row', () => {
    const full = buildInitialRow(5, cfg(), 2, 'custom', '10101')
    expectRow(full, 1, 0, 1, 0, 1)
    const centered = buildInitialRow(7, cfg(), 2, 'custom', '101')
    expectRow(centered, 0, 0, 1, 0, 1, 0, 0)
  })

  it('falls back to the single-cell init when the custom seed is empty', () => {
    const fallback = buildInitialRow(7, cfg(), 2, 'custom', '')
    expectRow(fallback, 0, 0, 0, 1, 0, 0, 0)
  })

  it('random init stays inside [0, config.states) and is all-zero for 1 state', () => {
    for (let trial = 0; trial < 20; trial++) {
      const r = buildInitialRow(16, cfg({ states: 4 }), 4, 'random', '')
      expect(r).toHaveLength(16)
      expect(Array.from(r).every((v) => v >= 0 && v < 4)).toBe(true)
      expect(Array.from(r).some((v) => v > 0)).toBe(true)
    }
    expectRow(buildInitialRow(6, cfg({ states: 1 }), 1, 'random', ''), 0, 0, 0, 0, 0, 0)
  })

  it('random init maps Math.random() onto states (deterministic under a spy)', () => {
    const rand = vi
      .spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.5)
      .mockReturnValueOnce(0.999)
    const r = buildInitialRow(3, cfg({ states: 3 }), 3, 'random', '')
    expectRow(r, 0, 1, 2)
    expect(rand).toHaveBeenCalledTimes(3)
  })
})

// ---------- evolveStep: local rules ----------

describe('evolveStep — local elementary rules', () => {
  it('rule 0 kills every cell and rule 204 is the identity', () => {
    const cur = row(0, 1, 0, 1, 1)
    expectRow(stepLocal([cur], elementaryRule(0)), 0, 0, 0, 0, 0)
    expectRow(stepLocal([cur], elementaryRule(204)), 0, 1, 0, 1, 1)
  })

  it('rule 90 XORs the outer neighbors (one and two steps)', () => {
    const r0 = row(0, 0, 1, 0, 0)
    const r1 = stepLocal([r0], elementaryRule(90))
    expectRow(r1, 0, 1, 0, 1, 0)
    expectRow(stepLocal([r1], elementaryRule(90)), 1, 0, 0, 0, 1)
  })

  it('rule 30 from a single cell', () => {
    expectRow(stepLocal([row(0, 0, 1, 0, 0)], elementaryRule(30)), 0, 1, 1, 1, 0)
  })

  it('uses cyclic boundary conditions', () => {
    // Non-cyclic edges would give [0,1,0]; the wrap makes cell 2 see cell 0.
    expectRow(stepLocal([row(1, 0, 0)], elementaryRule(90)), 0, 1, 1)
  })

  it('neighborhoods missing from the rule string become state 0', () => {
    expectRow(stepLocal([row(0, 0, 0)], '1'), 1, 1, 1) // index 0 is defined
    expectRow(stepLocal([row(1, 1, 1)], '1'), 0, 0, 0) // index 7 is not
  })

  it('depth 2: the older row occupies the most significant digits of the index', () => {
    // Only index 16 = 0b010000 (old = 0,1,0 / cur = 0,0,0 at k = 0) is live.
    const rule = Array.from({ length: 64 }, (_, i) => (i === 16 ? '1' : '0')).join('')
    const next = stepLocal([row(1, 0, 0), row(0, 0, 0)], rule, cfgDepth2())
    expectRow(next, 1, 0, 0)
  })

  it('a stochastic table overrides the deterministic rule', () => {
    const stochastic: StochasticTable = new Map([
      [0, '1'],
      [7, '1'],
    ])
    expectRow(stepLocal([row(0, 0, 0)], elementaryRule(0), cfg(), { stochastic }), 1, 1, 1)
    expectRow(stepLocal([row(1, 1, 1)], elementaryRule(0), cfg(), { stochastic }), 1, 1, 1)
  })
})

// ---------- evolveStep: totalistic ----------

describe('evolveStep — totalistic rules', () => {
  it('looks up the next state by neighborhood sum', () => {
    const sums = [0, 0, 0, 1] // alive only when all three neighbours are alive
    expectRow(evolveStep([row(1, 1, 1)], 3, cfg(), 'totalistic', sums, '', 0), 1, 1, 1)
    expectRow(evolveStep([row(0, 1, 1)], 3, cfg(), 'totalistic', sums, '', 0), 0, 0, 0)
  })

  it('depth 2: the sum spans both rows', () => {
    const sums = [1, 0, 0, 0, 0, 0, 0] // alive only when all 6 tapped cells are dead
    const empty = zeros(3)
    expectRow(evolveStep([empty, empty], 3, cfgDepth2(), 'totalistic', sums, '', 0), 1, 1, 1)
    // Every 3-cell window covers the live cell in the older row.
    expectRow(evolveStep([row(1, 0, 0), empty], 3, cfgDepth2(), 'totalistic', sums, '', 0), 0, 0, 0)
  })
})

// ---------- evolveStep: noise ----------

describe('evolveStep — noise', () => {
  it('noiseP = 1 forces every cell away from the rule-mandated value', () => {
    // Rule 0 says 0 everywhere, so a guaranteed deviation is 1 for 2 states.
    expectRow(stepLocal([zeros(5)], elementaryRule(0), cfg(), { noiseP: 1 }), 1, 1, 1, 1, 1)
    const ternary = stepLocal([zeros(5)], elementaryRule(0), cfg({ states: 3 }), { noiseP: 1 })
    expect(Array.from(ternary).every((v) => v > 0 && v < 3)).toBe(true)
  })
})

// ---------- resolveCollision ----------

describe('resolveCollision', () => {
  it('no live signal dies out and a lone signal passes through unchanged', () => {
    expect(resolveCollision(0, 0, 0, 5, 'sum', 9)).toBe(0)
    expect(resolveCollision(2, 0, 0, 5, 'sum', 9)).toBe(2)
    expect(resolveCollision(0, 3, 0, 5, 'fixed', 9)).toBe(3)
    expect(resolveCollision(0, 0, 4, 5, 'random', 9)).toBe(4)
  })

  it('sum mode folds the contributions modulo states', () => {
    expect(resolveCollision(1, 1, 0, 2, 'sum', 0)).toBe(0)
    expect(resolveCollision(1, 1, 1, 2, 'sum', 0)).toBe(1)
    expect(resolveCollision(1, 2, 0, 3, 'sum', 0)).toBe(0)
    expect(resolveCollision(2, 3, 0, 4, 'sum', 0)).toBe(1)
  })

  it('fixed mode applies only to real collisions, never to a lone signal', () => {
    expect(resolveCollision(1, 1, 0, 3, 'fixed', 2)).toBe(2)
    expect(resolveCollision(1, 0, 1, 3, 'fixed', 2)).toBe(2)
    expect(resolveCollision(5, 0, 0, 6, 'fixed', 2)).toBe(5)
  })

  it('random mode emits an in-range state and explores the whole range', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 200; i++) {
      const v = resolveCollision(1, 1, 0, 2, 'random', 0)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(2)
      seen.add(v)
    }
    expect(seen.has(0)).toBe(true)
    expect(seen.has(1)).toBe(true)
  })
})

// ---------- evolveStep: descendants ----------

describe('evolveStep — descendants rules', () => {
  it('a live parent spreads to all three child positions (any parent state)', () => {
    expectRow(stepDescendants(row(0, 1, 0), [1, 1, 1], cfg(), 'sum'), 1, 1, 1)
    // State 2 reads its triple from em[3..5] ((state - 1) * 3 offset).
    expectRow(stepDescendants(row(0, 2, 0), [1, 1, 1, 2, 2, 2], cfg({ states: 3 }), 'sum'), 2, 2, 2)
  })

  it('emission triples are directional', () => {
    const rightOnly = [0, 0, 1] // state 1 emits only its right child
    expectRow(stepDescendants(row(0, 0, 1, 0, 0), rightOnly, cfg(), 'sum'), 0, 0, 0, 1, 0)
  })

  it('forwards the collision mode (sum vs fixed) for triple collisions', () => {
    const cur = row(1, 1) // width 2: every child collects from all three parents
    expectRow(stepDescendants(cur, [1, 1, 1], cfg(), 'sum'), 1, 1) // (1+1+1) mod 2
    expectRow(stepDescendants(cur, [1, 1, 1], cfg(), 'fixed', 0), 0, 0)
  })
})

// ---------- renderDiagram ----------

describe('renderDiagram', () => {
  it('returns every rendered row, starting from a copy of the initial row', () => {
    const { ctx } = makeCtx()
    const initialRow = row(0, 0, 1, 0, 0)
    const rows = renderRule(ctx, initialRow, 4, { explicitRule: elementaryRule(90) })
    expect(rows).toHaveLength(4)
    expect(rows[0]).not.toBe(initialRow)
    expectRow(rows[0], 0, 0, 1, 0, 0)
    expectRow(rows[1], 0, 1, 0, 1, 0)
    expectRow(rows[2], 1, 0, 0, 0, 1)
    expectRow(rows[3], 1, 1, 0, 1, 1)
  })

  it('paints the background once and exactly one rect per live cell', () => {
    const { ctx, fillRect } = makeCtx()
    renderRule(ctx, row(0, 0, 1, 0, 0), 4, { explicitRule: elementaryRule(90) })
    const calls = fillRect.mock.calls as number[][]
    // Live cells per row: 1, 2, 2, 4 — plus the single background rect.
    expect(calls).toHaveLength(1 + 1 + 2 + 2 + 4)
    const [bx, by, bw, bh] = calls[0]
    const px = bw / 5 // CA_PIXEL_SIZE derived from the background call
    expect(bx).toBe(0)
    expect(by).toBe(0)
    expect(bh).toBeCloseTo(4 * px, 10)
    const expected: number[][] = [[0, 0, 5 * px, 4 * px]]
    const live = [[2], [1, 3], [0, 4], [0, 1, 3, 4]]
    live.forEach((xs, y) => xs.forEach((x) => expected.push([x * px, y * px, px, px])))
    expect(calls).toEqual(expected)
  })

  it('a dead diagram paints nothing but the background', () => {
    const { ctx, fillRect } = makeCtx()
    const rows = renderRule(ctx, zeros(5), 3, { explicitRule: elementaryRule(90) })
    expect(rows).toHaveLength(3)
    rows.forEach((r) => expectRow(r, 0, 0, 0, 0, 0))
    expect(fillRect).toHaveBeenCalledTimes(1)
  })

  it('priorRows feed the prehistory when depth > 1', () => {
    const initialRow = row(0, 0, 1, 0, 0)
    const { ctx: ctxA } = makeCtx()
    const emptyPast = renderRule(ctxA, initialRow, 3, {
      config: cfgDepth2(),
      explicitRule: depth2XorRule(),
      priorRows: [zeros(5)],
    })
    const { ctx: ctxB } = makeCtx()
    const livePast = renderRule(ctxB, initialRow, 3, {
      config: cfgDepth2(),
      explicitRule: depth2XorRule(),
      priorRows: [row(0, 0, 1, 0, 0)],
    })
    expectRow(emptyPast[1], 0, 0, 1, 0, 0) // 0 XOR initial
    expectRow(livePast[1], 0, 0, 0, 0, 0) // initial XOR initial
    expectRow(emptyPast[2], 0, 0, 0, 0, 0)
    expectRow(livePast[2], 0, 0, 1, 0, 0)
  })
})

// ---------- extendDiagram ----------

describe('extendDiagram', () => {
  it('continues the evolution exactly like one uninterrupted run', () => {
    const initialRow = row(0, 0, 1, 0, 0)
    const { ctx: ctx1 } = makeCtx()
    const short = renderRule(ctx1, initialRow, 4, { explicitRule: elementaryRule(90) })
    const { ctx: ctx2 } = makeCtx()
    const extended = extendRule(ctx2, short, 3)
    const { ctx: ctx3 } = makeCtx()
    const full = renderRule(ctx3, initialRow, 7, { explicitRule: elementaryRule(90) })
    expect(extended).toHaveLength(7)
    short.forEach((r, i) => expect(extended[i]).toBe(r)) // previous rows reused by reference
    full.forEach((r, i) => expect(Array.from(extended[i])).toEqual(Array.from(r)))
  })

  it('repaints old and new rows alike', () => {
    const { ctx: ctx1 } = makeCtx()
    const short = renderRule(ctx1, row(0, 0, 1, 0, 0), 4, { explicitRule: elementaryRule(90) })
    const { ctx: ctx2, fillRect } = makeCtx()
    extendRule(ctx2, short, 3)
    // Live cells per row: 1,2,2,4 (old) + 2,2,4 (new), plus the background.
    expect(fillRect).toHaveBeenCalledTimes(18)
  })

  it('seeds the rolling window with the last `depth` rows', () => {
    const initialRow = row(0, 0, 1, 0, 0)
    const { ctx: ctx1 } = makeCtx()
    const short = renderRule(ctx1, initialRow, 3, {
      config: cfgDepth2(),
      explicitRule: depth2XorRule(),
      priorRows: [zeros(5)],
    })
    const { ctx: ctx2 } = makeCtx()
    const extended = extendRule(ctx2, short, 2, depth2XorRule(), cfgDepth2())
    const { ctx: ctx3 } = makeCtx()
    const full = renderRule(ctx3, initialRow, 5, {
      config: cfgDepth2(),
      explicitRule: depth2XorRule(),
      priorRows: [zeros(5)],
    })
    full.forEach((r, i) => expect(Array.from(extended[i])).toEqual(Array.from(r)))
  })
})
