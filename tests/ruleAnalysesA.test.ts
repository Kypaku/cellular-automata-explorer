import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, isReactive, isRef } from 'vue'
import { useRuleAgentAnalysis, type AgentAnalysisStartParams } from '../src/composables/useRuleAgentAnalysis'
import { useRuleLinesAnalysis, type LinesAnalysisStartParams } from '../src/composables/useRuleLinesAnalysis'
import { useRuleGlidersAnalysis, type GlidersAnalysisStartParams } from '../src/composables/useRuleGlidersAnalysis'
import * as analysis from '../src/utils/caAnalysis'
import * as math from '../src/utils/caMath'
import type { AgentSurvivalResult, AnalysisRuleInput, RuleParts, RuleSnapshot } from '../src/types/ca'

type Params = AgentAnalysisStartParams & LinesAnalysisStartParams & GlidersAnalysisStartParams
const params = (overrides: Partial<Params> = {}): Params => ({
  stateCount: 2, mode: 'totalistic', from: 0, to: 2, width: 9, height: 12, init: 'single',
  memorySize: 5, sequenceLength: 3, health: 7, stagnantRepeats: 2,
  cutTop: 10, minBlock: 1, maxBlock: 3, blockStep: 2, lineCount: 2,
  ignoreBackground: true, maxPeriod: 4, maxDrift: 2,
  blockWidth: 3, blockHeight: 4, maxPeriods: 5, minShift: 1, minMatches: 2,
  backgroundMin: 70, spaceshipRepeats: 3, spaceshipGap: 2, spaceshipStep: 4,
  spaceshipDetections: 2, condition: 'moving', apply: vi.fn(), ...overrides,
})

const survival = (survived: boolean): AgentSurvivalResult => ({
  survived, stopReason: survived ? 'survived' : 'died', generations: 8,
  healthLeft: survived ? 3 : 0, unknownHits: 4, learned: 2,
})

const tagged = (name?: string): AnalysisRuleInput => {
  const parts: RuleParts = { stateCount: 2, mode: 'local', code: 0, localRule: '00110011' }
  return { name, parts, snapshot: { ...parts, init: 'custom', seed: '101', height: 33, width: 17 } }
}

// A frame runs only when explicitly requested; no real browser or timers are needed.
let frames: Map<number, FrameRequestCallback>
let nextFrame: number
function tick() {
  const entry = frames.entries().next().value
  if (!entry) throw new Error('No animation frame scheduled')
  const [id, callback] = entry
  frames.delete(id)
  callback(0)
}

beforeEach(() => {
  frames = new Map()
  nextFrame = 0
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback)
    return nextFrame
  }))
  vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => { frames.delete(id) }))
  vi.spyOn(analysis, 'detectAgentSurvival').mockReturnValue(survival(true))
  vi.spyOn(analysis, 'detectLines').mockReturnValue({
    hasLines: false, direction: null, lineCount: 0, blockSize: 1, period: 1,
  })
  vi.spyOn(analysis, 'detectGliders').mockReturnValue({
    hasGliders: true, matches: 3, bestShift: 1, bestDy: 2, bestX0: 0,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const cases = [
  { name: 'agent', create: useRuleAgentAnalysis, detector: 'detectAgentSurvival' },
  { name: 'lines', create: useRuleLinesAnalysis, detector: 'detectLines' },
  { name: 'gliders', create: useRuleGlidersAnalysis, detector: 'detectGliders' },
] as const

describe.each(cases)('$name analysis', ({ name, create, detector }) => {
  it('exports reactive idle state and stop is harmless before start', () => {
    const api = create()
    for (const value of [api.running, api.done, api.total, api.found, api.currentCode, api.currentName, api.progress]) {
      expect(isRef(value)).toBe(true)
    }
    expect([api.done.value, api.total.value, api.found.value, api.currentCode.value, api.progress.value]).toEqual([0, 0, 0, 0, 0])
    expect(api.currentName.value).toBe('')
    expect(api.running.value).toBe(false)
    api.stop()
    api.stop()
    expect(cancelAnimationFrame).not.toHaveBeenCalled()
  })

  it('defers work, scans inclusive bounds in batches and updates computed progress', () => {
    const api = create()
    const p = params({ to: 50 })
    const status = computed(() => `${api.done.value}/${api.total.value}: ${api.progress.value}%`)
    api.start(p)
    expect(api.running.value).toBe(true)
    expect(status.value).toBe('0/51: 0%')
    expect(analysis[detector]).not.toHaveBeenCalled()
    tick()
    expect(p.apply).toHaveBeenCalledTimes(25)
    expect(api.currentCode.value).toBe(24)
    expect(status.value).toBe('25/51: 49%')
    expect(api.running.value).toBe(true)
    tick()
    expect(status.value).toBe('50/51: 98%')
    tick()
    expect(status.value).toBe('51/51: 100%')
    expect(api.found.value).toBe(51)
    expect(api.currentCode.value).toBe(50)
    expect(api.running.value).toBe(false)
    expect(frames.size).toBe(0)
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[1].code)).toEqual(Array.from({ length: 51 }, (_, i) => i))
    api.stop()
    expect(cancelAnimationFrame).not.toHaveBeenCalled()
  })

  it('ignores a second start while running', () => {
    const api = create()
    const first = params({ to: 25 })
    const second = params({ from: 9, to: 9, sourceMode: 'random' })
    const random = vi.spyOn(math, 'pickRandomCodes')
    api.start(first)
    tick()
    api.start(second)
    expect(api.done.value).toBe(25)
    expect(api.total.value).toBe(26)
    expect(frames.size).toBe(1)
    tick()
    expect(first.apply).toHaveBeenCalledTimes(26)
    expect(second.apply).not.toHaveBeenCalled()
    expect(random).not.toHaveBeenCalled()
  })

  it.each([false, true])('cancels pending work (after first batch: %s), preserves counts and restarts', (afterBatch) => {
    const api = create()
    const first = params({ to: 30 })
    api.start(first)
    if (afterBatch) tick()
    const pending = frames.entries().next().value!
    api.stop()
    expect(cancelAnimationFrame).toHaveBeenCalledWith(pending[0])
    expect(api.running.value).toBe(false)
    expect(api.done.value).toBe(afterBatch ? 25 : 0)
    expect(api.total.value).toBe(31)
    expect(frames.size).toBe(0)
    pending[1](0) // Even an already-delivered callback must respect stop().
    expect(first.apply).toHaveBeenCalledTimes(afterBatch ? 25 : 0)
    api.stop()
    expect(cancelAnimationFrame).toHaveBeenCalledTimes(1)
    const second = params({ from: 7, to: 7 })
    api.start(second)
    expect([api.done.value, api.found.value, api.progress.value]).toEqual([0, 0, 0])
    expect(api.total.value).toBe(1)
    tick()
    expect(second.apply).toHaveBeenCalledTimes(1)
    expect(api.currentCode.value).toBe(7)
    expect(api.progress.value).toBe(100)
  })

  it.each([
    [-4.2, 2.9, [0, 1, 2]], [3.9, 1.2, [3]], [2.9, 4.9, [2, 3, 4]], [0, 0, [0]],
  ])('normalizes bounds %s..%s', (from, to, codes) => {
    const api = create()
    const p = params({ from, to })
    api.start(p)
    expect(api.total.value).toBe(codes.length)
    tick()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[1].code)).toEqual(codes)
    expect(api.running.value).toBe(false)
  })

  it.each([undefined, []])('completes an empty tag source (%j) without scanning the numeric range', (rules) => {
    const api = create()
    api.start(params({ sourceMode: 'tags', rules }))
    expect(api.total.value).toBe(0)
    tick()
    expect(api.running.value).toBe(false)
    expect([api.done.value, api.found.value, api.progress.value]).toEqual([0, 0, 0])
    expect(analysis[detector]).not.toHaveBeenCalled()
    expect(frames.size).toBe(0)
  })

  it('passes tagged rules and snapshots by identity, exposes names and clears the active name on completion', () => {
    const api = create()
    const rules = [tagged('saved'), tagged()]
    const names: string[] = []
    const apply = vi.fn((_verdict: boolean, _parts: RuleParts, _snapshot: RuleSnapshot) => { names.push(api.currentName.value) })
    api.start(params({ sourceMode: 'tags', rules, apply, collectDetails: true }))
    tick()
    rules.forEach((item, index) => {
      expect(vi.mocked(analysis[detector]).mock.calls[index][0]).toBe(item.parts)
      expect(apply.mock.calls[index][1]).toBe(item.parts)
      expect(apply.mock.calls[index][2]).toBe(item.snapshot)
    })
    expect(names).toEqual(['saved', name === 'agent' ? 'rule 2' : ''])
    expect(api.currentName.value).toBe('')
    expect(api.total.value).toBe(2)
    if ('results' in api) {
      expect(api.results.map(({ id, name }) => ({ id, name }))).toEqual([
        { id: 'agent-tag-0', name: 'saved' }, { id: 'agent-tag-1', name: 'rule 2' },
      ])
    }
  })

  it('counts both verdicts and forwards all detector-specific options', () => {
    vi.mocked(analysis.detectAgentSurvival).mockReturnValueOnce(survival(false))
    vi.mocked(analysis.detectLines).mockReturnValueOnce({ hasLines: true, direction: 'vertical', lineCount: 2, blockSize: 1, period: 1 })
    vi.mocked(analysis.detectGliders).mockReturnValueOnce({ hasGliders: false, matches: 0, bestShift: 0, bestDy: 0, bestX0: 0 })
    const api = create()
    const p = params({ to: 1 })
    api.start(p)
    tick()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[0])).toEqual([false, true])
    expect([api.done.value, api.found.value]).toEqual([2, 1])
    const common = { width: 9, height: 12, init: 'single' }
    const options = name === 'agent'
      ? { ...common, memorySize: 5, sequenceLength: 3, health: 7, stagnantRepeats: 2 }
      : name === 'lines'
        ? { ...common, cutTop: 10, minBlock: 1, maxBlock: 3, blockStep: 2, lineCount: 2, ignoreBackground: true, maxPeriod: 4, maxDrift: 2 }
        : { ...common, blockWidth: 3, blockHeight: 4, maxPeriods: 5, minShift: 1, minMatches: 2, backgroundMin: 70, spaceshipRepeats: 3, spaceshipGap: 2, spaceshipStep: 4, spaceshipDetections: 2, condition: 'moving' }
    expect(analysis[detector]).toHaveBeenNthCalledWith(1, expect.any(Object), options)
  })

  it.each(['local', 'totalistic', 'descendants'] as const)('builds %s rules and reproducible snapshots with the selected settings', (mode) => {
    const api = create()
    const p = params({ mode, from: 1, to: 1, neighborhood: 5, depth: 2, collisionMode: 'fixed', collisionFixed: 1, init: 'random' })
    api.start(p)
    tick()
    const [, parts, snapshot] = vi.mocked(p.apply).mock.calls[0]
    const expected = mode === 'descendants'
      ? { mode, stateCount: 2, code: 0, localRule: '', emissionRule: '100', collisionMode: 'fixed', collisionFixed: 1 }
      : { mode, stateCount: 2, code: mode === 'totalistic' ? 1 : 0, localRule: mode === 'local' ? '1' + '0'.repeat(1023) : '', neighborhood: 5, depth: 2 }
    expect(parts).toEqual(expected)
    expect(snapshot).toMatchObject({ ...expected, localRule: mode === 'totalistic' ? '1' + '0'.repeat(1023) : expected.localRule, init: 'random', seed: '', height: 12 })
  })

  it.each([undefined, 0, 4])('uses numeric random samples in their returned order (sampleCount=%s)', (sampleCount) => {
    const random = vi.spyOn(math, 'pickRandomCodes').mockReturnValue([7, 3])
    const strings = vi.spyOn(math, 'pickRandomRuleStrings')
    const api = create()
    const p = params({ sourceMode: 'random', from: 2.8, to: 9.9, sampleCount })
    api.start(p)
    expect(random).toHaveBeenCalledWith(2, 9, sampleCount || 1)
    expect(strings).not.toHaveBeenCalled()
    expect(api.total.value).toBe(2)
    tick()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[1].code)).toEqual([7, 3])
    expect(api.currentCode.value).toBe(3)
  })

  it.each(['local', 'totalistic', 'descendants'] as const)('uses random digit strings when the %s code space exceeds safe integers', (mode) => {
    const large = vi.spyOn(math, 'ruleCodeExceedsSafeInteger').mockReturnValue(true)
    const digits = mode === 'local' ? '10000000' : mode === 'totalistic' ? '1000' : '100'
    const strings = vi.spyOn(math, 'pickRandomRuleStrings').mockReturnValue([digits])
    const numeric = vi.spyOn(math, 'pickRandomCodes')
    const api = create()
    const p = params({ sourceMode: 'random', sampleCount: 2, mode, neighborhood: 3, depth: 1, collectDetails: true })
    api.start(p)
    expect(large).toHaveBeenCalledWith(mode, 2, 3, 1)
    expect(strings).toHaveBeenCalledWith(mode, 2, 2, 3, 1)
    expect(numeric).not.toHaveBeenCalled()
    expect(api.total.value).toBe(1)
    tick()
    const field = mode === 'local' ? 'localRule' : mode === 'totalistic' ? 'totalisticRule' : 'emissionRule'
    expect(vi.mocked(p.apply).mock.calls[0][1]).toMatchObject({ mode, [field]: digits })
    expect(vi.mocked(p.apply).mock.calls[0][2]).toMatchObject({ mode, [field]: digits })
    if ('results' in api) {
      expect(api.results[0]).toMatchObject({ id: 'agent-rand-0', name: `${mode === 'local' ? 'loc.' : mode === 'totalistic' ? 'tot.' : 'desc.'} rand 1` })
    }
  })

  it('handles an empty random sample without falling back to the range', () => {
    vi.spyOn(math, 'pickRandomCodes').mockReturnValue([])
    const api = create()
    api.start(params({ sourceMode: 'random' }))
    tick()
    expect(api.total.value).toBe(0)
    expect(api.progress.value).toBe(0)
    expect(api.running.value).toBe(false)
    expect(analysis[detector]).not.toHaveBeenCalled()
  })

  it('keeps separate composable instances independent', () => {
    const first = create()
    const second = create()
    first.start(params({ to: 25 }))
    second.start(params({ to: 0 }))
    first.stop()
    tick()
    expect(first.done.value).toBe(0)
    expect(second.done.value).toBe(1)
    expect(second.progress.value).toBe(100)
    expect(frames.size).toBe(0)
  })

  // Bug cx010: useRuleAgentAnalysis.ts:85-86,174; useRuleLinesAnalysis.ts:93-94,171;
  // useRuleGlidersAnalysis.ts:83-84,163. Bounds (NaN,0), (0,NaN), (0,Infinity)
  // produce total=NaN/Infinity. Expected: terminate invalid input with no pending frame.
  // Actual: running stays true and another frame is queued indefinitely; NaN processes
  // no rules, Infinity keeps scanning. Reproduced for all three composables.
  it.each([[NaN, 0], [0, NaN], [0, Infinity]])('does not keep scheduling forever for non-finite bounds %s..%s', (from, to) => {
    const api = create()
    api.start(params({ from, to }))
    tick()
    if (frames.size) tick()
    expect(api.running.value).toBe(false)
    expect(frames.size).toBe(0)
  })
})

describe('agent detailed report', () => {
  it.each(['local', 'totalistic', 'descendants'] as const)('stores full positive and negative results with %s labels', (mode) => {
    vi.mocked(analysis.detectAgentSurvival).mockReturnValueOnce(survival(false))
    const api = useRuleAgentAnalysis()
    const p = params({ mode, from: 1, to: 2, collectDetails: true })
    const results = api.results
    expect(isReactive(results)).toBe(true)
    api.start(p)
    tick()
    const prefix = mode === 'local' ? 'loc.' : mode === 'totalistic' ? 'tot.' : 'desc.'
    expect(results).toEqual([false, true].map((verdict, i) => ({
      id: `agent-code-${i + 1}`, name: `${prefix} ${i + 1}`,
      snapshot: vi.mocked(p.apply).mock.calls[i][2], ...survival(verdict),
    })))
    api.start(params({ to: 0 }))
    expect(api.results).toBe(results)
    expect(results).toEqual([])
    expect([api.done.value, api.found.value, api.progress.value]).toEqual([0, 0, 0])
    tick()
    expect(results).toEqual([])
    expect(api.found.value).toBe(1)
  })

  it('preserves partial details when stopped and clears them on restart', () => {
    const api = useRuleAgentAnalysis()
    api.start(params({ sourceMode: 'tags', rules: Array.from({ length: 26 }, () => tagged('saved')), collectDetails: true }))
    tick()
    api.stop()
    expect(api.results).toHaveLength(25)
    api.start(params({ to: 0, collectDetails: true }))
    expect(api.results).toEqual([])
    expect(api.currentName.value).toBe('')
    tick()
    expect(api.results).toHaveLength(1)
    expect(api.results[0].id).toBe('agent-code-0')
  })
})

describe('integration with real analysis functions', () => {
  it('reports a dying rule and a surviving identity rule with actual agent statistics', () => {
    vi.mocked(analysis.detectAgentSurvival).mockRestore()
    const api = useRuleAgentAnalysis()
    const identity = tagged('identity')
    const empty = tagged('empty')
    empty.parts.localRule = '00000000'
    empty.snapshot.localRule = '00000000'
    const p = params({ sourceMode: 'tags', rules: [empty, identity], height: 4, sequenceLength: 1, stagnantRepeats: 0, collectDetails: true })
    api.start(p)
    tick()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[0])).toEqual([false, true])
    expect(api.results.map(({ survived, stopReason, generations, healthLeft }) => ({ survived, stopReason, generations, healthLeft }))).toEqual([
      { survived: false, stopReason: 'dead', generations: 1, healthLeft: 6 },
      { survived: true, stopReason: 'survived', generations: 4, healthLeft: 6 },
    ])
  })

  it.each(cases)('handles minimum dimensions through the real $name detector', ({ name, create }) => {
    vi.restoreAllMocks()
    const api = create()
    const p = params({ from: 0, to: 0, width: 0, height: 0 })
    api.start(p)
    tick()
    expect(p.apply).toHaveBeenCalledWith(name !== 'gliders', expect.any(Object), expect.objectContaining({ height: 0 }))
    expect(api.done.value).toBe(1)
    expect(api.running.value).toBe(false)
  })
})
