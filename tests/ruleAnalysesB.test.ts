import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, isReactive, isRef, toRaw } from 'vue'
import { useRuleSubAnalysis, type SubAnalysisStartParams } from '../src/composables/useRuleSubAnalysis'
import { useRuleChaosAnalysis, type ChaosAnalysisStartParams } from '../src/composables/useRuleChaosAnalysis'
import { useRuleChaos2Analysis, type Chaos2AnalysisStartParams } from '../src/composables/useRuleChaos2Analysis'
import { useRuleFieldsAnalysis, type FieldsAnalysisStartParams } from '../src/composables/useRuleFieldsAnalysis'
import { useRuleCustomSearchAnalysis, type CustomSearchStartParams } from '../src/composables/useRuleCustomSearchAnalysis'
import { useRuleAllStatesAnalysis, type AllStatesAnalysisStartParams } from '../src/composables/useRuleAllStatesAnalysis'
import { useRuleAnalysis, type AnalysisStartParams } from '../src/composables/useRuleAnalysis'
import * as analysis from '../src/utils/caAnalysis'
import * as math from '../src/utils/caMath'
import { ANALYSIS_TAGS } from '../src/constants/ca'
import type { AnalysisRuleInput, RuleParts, RuleSnapshot, SubAnalyzeResult } from '../src/types/ca'

type Params = Omit<SubAnalysisStartParams & ChaosAnalysisStartParams & Chaos2AnalysisStartParams
  & FieldsAnalysisStartParams & CustomSearchStartParams & AllStatesAnalysisStartParams & AnalysisStartParams, 'apply'>
  & { apply: (verdict: boolean | string, parts: RuleParts, snapshot: RuleSnapshot) => void }
const params = (overrides: Partial<Params> = {}): Params => ({
  stateCount: 2, mode: 'totalistic', from: 0, to: 2, width: 9, height: 12, init: 'single',
  cutTop: 20, blockSize: 2, maxDominant: 70, maxUnique: 60, ignoreStatic: false,
  blockWidth: 3, blockHeight: 4, minPercent: 75, bottomPercent: 30,
  negativePatterns: [{ id: 'exclude', width: 2, height: 1, cells: [-1, 1] }],
  chaosFlux: 0.23, sparseFill: 0.14, windowFraction: 4,
  options: { keep: 3, chunkPercent: 25, tolerance: 5, height: 10, init: 'random',
    minWidth: 4, maxWidth: 8, step: 2, usePatterns: true, patternSize: 2 },
  apply: vi.fn(), ...overrides,
})
const tagged = (name?: string): AnalysisRuleInput => {
  const parts: RuleParts = { stateCount: 2, mode: 'local', code: 0, localRule: '00110011' }
  return { name, parts, snapshot: { ...parts, init: 'custom', seed: '101', width: 17, height: 33 } }
}
const subResult = (foundWidth: number | null): SubAnalyzeResult => ({
  foundWidth, foundDev: foundWidth === null ? null : 0, bestWidth: 4, bestDev: 0.2, tested: 3,
})
const classResult = (tag: string) => ({ tag, stats: { reason: 'cycle', generation: 3, period: 1, density: 2, flux: 0 } })

// Like ruleAnalysesA: frames run only on demand; no timers or browser required.
let frames: Map<number, FrameRequestCallback>
let nextFrame: number
function tick() {
  const entry = frames.entries().next().value
  if (!entry) throw new Error('No animation frame scheduled')
  const [id, callback] = entry
  frames.delete(id)
  callback(0)
}
function finish() {
  for (let i = 0; frames.size && i < 100; i++) tick()
  expect(frames.size).toBe(0) // Bound the drain so a scheduler regression cannot hang Vitest.
}

beforeEach(() => {
  frames = new Map()
  nextFrame = 0
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback)
    return nextFrame
  }))
  vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => { frames.delete(id) }))
  vi.spyOn(analysis, 'subAnalyzeRule').mockReturnValue(subResult(null))
  vi.spyOn(analysis, 'detectChaos').mockReturnValue({
    isChaotic: false, dominantFraction: 1, dominantCount: 4, meanCount: 4, distinctPatterns: 1, totalBlocks: 4,
  })
  vi.spyOn(analysis, 'detectChaos2').mockReturnValue({
    isChaotic: false, uniqueFraction: 0.25, distinctPatterns: 1, singletonPatterns: 0, totalBlocks: 4,
  })
  vi.spyOn(analysis, 'detectFields').mockReturnValue({
    hasFields: true, dominantCount: 4, dominantFraction: 1, distinctBlocks: 1, totalBlocks: 4,
  })
  vi.spyOn(analysis, 'detectCustomSearch').mockReturnValue({ passes: true, matchedIndex: -1, matchedX: -1, matchedY: -1 })
  vi.spyOn(analysis, 'detectAllStates').mockReturnValue({ hasAllStates: true, presentStates: 2, missingStates: [], totalStates: 2 })
  vi.spyOn(analysis, 'classifyRule').mockReturnValue(classResult(ANALYSIS_TAGS.FIXED))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const cases = [
  { name: 'sub', create: useRuleSubAnalysis, detector: 'subAnalyzeRule', batch: 1 },
  { name: 'chaos', create: useRuleChaosAnalysis, detector: 'detectChaos', batch: 25 },
  { name: 'chaos2', create: useRuleChaos2Analysis, detector: 'detectChaos2', batch: 25 },
  { name: 'fields', create: useRuleFieldsAnalysis, detector: 'detectFields', batch: 25 },
  { name: 'customSearch', create: useRuleCustomSearchAnalysis, detector: 'detectCustomSearch', batch: 25 },
  { name: 'allStates', create: useRuleAllStatesAnalysis, detector: 'detectAllStates', batch: 25 },
  { name: 'classification', create: useRuleAnalysis, detector: 'classifyRule', batch: 25 },
] as const

// These exercise the composables themselves, not runner routing, tagging or undo.
describe.each(cases)('$name analysis', ({ name, create, detector, batch }) => {
  it('exports reactive idle state and permits repeated stop before start', () => {
    const api = create()
    for (const value of [api.running, api.done, api.total, api.currentName, api.progress]) expect(isRef(value)).toBe(true)
    expect([api.running.value, api.done.value, api.total.value, api.currentName.value, api.progress.value]).toEqual([false, 0, 0, '', 0])
    if ('found' in api) {
      expect(isRef(api.found)).toBe(true)
      expect(api.found.value).toBe(0)
    }
    if ('currentCode' in api) {
      expect(isRef(api.currentCode)).toBe(true)
      expect(api.currentCode.value).toBe(0)
    }
    if ('results' in api) {
      expect(isReactive(api.results)).toBe(true)
      expect(api.results).toEqual([])
    }
    if ('counts' in api) {
      expect(isReactive(api.counts)).toBe(true)
      expect(api.counts).toEqual({})
    }
    api.stop()
    api.stop()
    expect(cancelAnimationFrame).not.toHaveBeenCalled()
    expect(frames.size).toBe(0)
  })

  it('defers work, respects frame batches and updates rounded computed progress', () => {
    const api = create()
    const p = params({ sourceMode: 'range', to: batch * 2 })
    const status = computed(() => `${api.done.value}/${api.total.value}: ${api.progress.value}%`)
    api.start(p)
    expect(api.running.value).toBe(true)
    expect(status.value).toBe(`0/${batch * 2 + 1}: 0%`)
    expect(analysis[detector]).not.toHaveBeenCalled()
    tick()
    expect(p.apply).toHaveBeenCalledTimes(batch)
    expect(status.value).toBe(`${batch}/${batch * 2 + 1}: ${batch === 1 ? 33 : 49}%`)
    expect(api.running.value).toBe(true)
    expect(frames.size).toBe(1)
    tick()
    expect(api.progress.value).toBe(batch === 1 ? 67 : 98)
    tick()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[1].code)).toEqual(Array.from({ length: batch * 2 + 1 }, (_, i) => i))
    expect([api.running.value, api.progress.value, api.currentName.value]).toEqual([false, 100, ''])
    if ('found' in api) expect(api.found.value).toBe(batch * 2 + 1)
    if ('counts' in api) expect(api.counts).toEqual({ [ANALYSIS_TAGS.FIXED]: batch * 2 + 1 })
    if ('currentCode' in api) expect(api.currentCode.value).toBe(batch * 2)
    expect(frames.size).toBe(0)
    api.stop()
    expect(cancelAnimationFrame).not.toHaveBeenCalled()
  })

  it('ignores start while busy without resetting progress, findings or source', () => {
    const api = create()
    const first = params({ to: batch })
    const second = params({ sourceMode: 'random', from: 7, to: 7 })
    const random = vi.spyOn(math, 'pickRandomCodes')
    api.start(first)
    tick()
    api.start(second)
    expect(api.done.value).toBe(batch)
    expect(api.total.value).toBe(batch + 1)
    if ('found' in api) expect(api.found.value).toBe(batch)
    if ('results' in api) expect(api.results).toHaveLength(batch)
    if ('counts' in api) expect(api.counts).toEqual({ [ANALYSIS_TAGS.FIXED]: batch })
    expect(frames.size).toBe(1)
    finish()
    expect(first.apply).toHaveBeenCalledTimes(batch + 1)
    expect(second.apply).not.toHaveBeenCalled()
    expect(random).not.toHaveBeenCalled()
  })

  it.each([false, true])('cancels pending work and restarts (after batch: %s)', (afterBatch) => {
    const api = create()
    const first = params({ to: batch + 1 })
    api.start(first)
    if (afterBatch) tick()
    const pending = frames.entries().next().value!
    api.stop()
    api.stop()
    expect(cancelAnimationFrame).toHaveBeenCalledExactlyOnceWith(pending[0])
    expect([api.running.value, api.done.value, api.total.value]).toEqual([false, afterBatch ? batch : 0, batch + 2])
    expect(frames.size).toBe(0)
    pending[1](0)
    expect(first.apply).toHaveBeenCalledTimes(afterBatch ? batch : 0)
    if ('results' in api) expect(api.results).toHaveLength(afterBatch ? batch : 0)
    const second = params({ from: 7, to: 7 })
    api.start(second)
    expect([api.done.value, api.progress.value, api.total.value, api.currentName.value]).toEqual([0, 0, 1, ''])
    if ('found' in api) expect(api.found.value).toBe(0)
    if ('results' in api) expect(api.results).toEqual([])
    if ('counts' in api) expect(api.counts).toEqual({})
    finish()
    expect(second.apply).toHaveBeenCalledExactlyOnceWith(name === 'classification' ? ANALYSIS_TAGS.FIXED : true,
      expect.objectContaining({ code: 7 }), expect.objectContaining({ code: 7 }))
    expect(api.progress.value).toBe(100)
  })

  it('resets findings on restart after completion, preserving reactive container identity', () => {
    const api = create()
    const container = 'results' in api ? api.results : 'counts' in api ? api.counts : api.found
    api.start(params({ to: 0 }))
    finish()
    api.start(params({ sourceMode: 'tags', rules: [] }))
    finish()
    expect('results' in api ? api.results : 'counts' in api ? api.counts : api.found).toBe(container)
    expect([api.running.value, api.done.value, api.total.value, api.progress.value]).toEqual([false, 0, 0, 0])
    if ('results' in api) expect(api.results).toEqual([])
    if ('counts' in api) expect(api.counts).toEqual({})
    if ('found' in api) expect(api.found.value).toBe(0)
  })

  it.each([
    [-4.2, 2.9, [0, 1, 2]], [3.9, 1.2, [3]], [2.9, 4.9, [2, 3, 4]], [0, 0, [0]],
    [NaN, 0, [0]], [2, NaN, [2]], [0, Infinity, [0]], [-Infinity, 1, [0, 1]],
  ])('normalizes bounds %s..%s and terminates', (from, to, codes) => {
    const api = create()
    const p = params({ from, to })
    api.start(p)
    expect(api.total.value).toBe(codes.length)
    finish()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[1].code)).toEqual(codes)
    expect(api.running.value).toBe(false)
    expect(api.progress.value).toBe(100)
  })

  it.each([undefined, []])('finishes empty tags (%j) without processing the range', (rules) => {
    const api = create()
    api.start(params({ sourceMode: 'tags', rules }))
    expect(api.total.value).toBe(0)
    if (name === 'sub') expect(frames.size).toBe(0)
    finish()
    expect([api.running.value, api.done.value, api.progress.value]).toEqual([false, 0, 0])
    expect(analysis[detector]).not.toHaveBeenCalled()
  })

  it('uses tag objects by identity and exposes saved and fallback names during callbacks', () => {
    const api = create()
    const rules = [tagged('saved'), tagged()]
    const names: string[] = []
    const apply = vi.fn((_verdict: boolean | string, _parts: RuleParts, _snapshot: RuleSnapshot) => { names.push(api.currentName.value) })
    const numeric = vi.spyOn(math, 'pickRandomCodes')
    api.start(params({ sourceMode: 'tags', rules, apply }))
    finish()
    rules.forEach((item, i) => {
      expect(vi.mocked(analysis[detector]).mock.calls[i][0]).toBe(item.parts)
      expect(apply.mock.calls[i][1]).toBe(item.parts)
      expect(apply.mock.calls[i][2]).toBe(item.snapshot)
    })
    expect(names).toEqual(['saved', name === 'sub' ? 'rule 2' : ''])
    expect(api.currentName.value).toBe('')
    expect(api.done.value).toBe(2)
    expect(numeric).not.toHaveBeenCalled()
    if ('results' in api) {
      expect(api.results.map(({ id, name }) => ({ id, name }))).toEqual([
        { id: 'sub-tag-0', name: 'saved' }, { id: 'sub-tag-1', name: 'rule 2' },
      ])
      expect(toRaw(api.results[0].snapshot)).toBe(rules[0].snapshot)
    }
  })

  it.each([undefined, 0, 4])('uses numeric random samples in returned order (sampleCount=%s)', (sampleCount) => {
    const numeric = vi.spyOn(math, 'pickRandomCodes').mockReturnValue([7, 3])
    const strings = vi.spyOn(math, 'pickRandomRuleStrings')
    const api = create()
    const p = params({ sourceMode: 'random', from: 2.8, to: 9.9, sampleCount })
    api.start(p)
    expect(numeric).toHaveBeenCalledExactlyOnceWith(2, 9, sampleCount || 1)
    expect(strings).not.toHaveBeenCalled()
    expect(api.total.value).toBe(2)
    finish()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[1].code)).toEqual([7, 3])
    if ('results' in api) expect(api.results.map(({ id }) => id)).toEqual(['sub-code-7', 'sub-code-3'])
  })

  it.each(['local', 'totalistic', 'descendants'] as const)('samples %s digit strings beyond safe integer code space', (mode) => {
    const large = vi.spyOn(math, 'ruleCodeExceedsSafeInteger').mockReturnValue(true)
    const digits = mode === 'local' ? '10000000' : mode === 'totalistic' ? '1000' : '100'
    const strings = vi.spyOn(math, 'pickRandomRuleStrings').mockReturnValue([digits])
    const numeric = vi.spyOn(math, 'pickRandomCodes')
    const api = create()
    const p = params({ sourceMode: 'random', sampleCount: 2, mode, neighborhood: 3, depth: 1 })
    api.start(p)
    expect(large).toHaveBeenCalledExactlyOnceWith(mode, 2, 3, 1)
    expect(strings).toHaveBeenCalledExactlyOnceWith(mode, 2, 2, 3, 1)
    expect(numeric).not.toHaveBeenCalled()
    expect(api.total.value).toBe(1)
    finish()
    const field = mode === 'local' ? 'localRule' : mode === 'totalistic' ? 'totalisticRule' : 'emissionRule'
    expect(vi.mocked(p.apply).mock.calls[0][1]).toMatchObject({ mode, [field]: digits })
    expect(vi.mocked(p.apply).mock.calls[0][2]).toMatchObject({ mode, [field]: digits })
    if ('results' in api) expect(api.results[0]).toMatchObject({
      id: 'sub-rand-0', name: `${mode === 'local' ? 'loc.' : mode === 'totalistic' ? 'tot.' : 'desc.'} rand 1`,
    })
  })

  it.each([false, true])('handles empty random samples without range fallback (large space: %s)', (large) => {
    vi.spyOn(math, 'ruleCodeExceedsSafeInteger').mockReturnValue(large)
    const numeric = vi.spyOn(math, 'pickRandomCodes').mockReturnValue([])
    const strings = vi.spyOn(math, 'pickRandomRuleStrings').mockReturnValue([])
    const api = create()
    api.start(params({ sourceMode: 'random' }))
    finish()
    expect([api.running.value, api.total.value, api.done.value, api.progress.value]).toEqual([false, 0, 0, 0])
    expect(analysis[detector]).not.toHaveBeenCalled()
    expect(large ? strings : numeric).toHaveBeenCalledTimes(1)
    expect(large ? numeric : strings).not.toHaveBeenCalled()
  })

  it.each(['local', 'totalistic', 'descendants'] as const)('builds %s parts and snapshots from run settings', (mode) => {
    const api = create()
    const p = params({ mode, from: 1, to: 1, neighborhood: 5, depth: 2, collisionMode: 'fixed', collisionFixed: 1, init: 'random' })
    api.start(p)
    finish()
    const [, parts, snapshot] = vi.mocked(p.apply).mock.calls[0]
    const expected = mode === 'descendants'
      ? { mode, stateCount: 2, code: 0, localRule: '', emissionRule: '100', collisionMode: 'fixed', collisionFixed: 1 }
      : { mode, stateCount: 2, code: mode === 'totalistic' ? 1 : 0, localRule: mode === 'local' ? '1' + '0'.repeat(1023) : '', neighborhood: 5, depth: 2 }
    expect(parts).toEqual(expected)
    expect(snapshot).toEqual({ ...expected, localRule: mode === 'totalistic' ? '1' + '0'.repeat(1023) : expected.localRule, init: 'random', seed: '', height: 12 })
    expect(vi.mocked(analysis[detector]).mock.calls[0][0]).toBe(parts)
    if ('results' in api) expect(api.results[0]).toMatchObject({
      id: 'sub-code-1', name: `${mode === 'local' ? 'loc.' : mode === 'totalistic' ? 'tot.' : 'desc.'} 1`,
    })
  })

  it('forwards detector options, records mixed outcomes and applies the correct verdict polarity', () => {
    vi.mocked(analysis.subAnalyzeRule).mockReturnValueOnce(subResult(4))
    vi.mocked(analysis.detectChaos).mockReturnValueOnce({ isChaotic: true, dominantFraction: 0.25, dominantCount: 1, meanCount: 1, distinctPatterns: 4, totalBlocks: 4 })
    vi.mocked(analysis.detectChaos2).mockReturnValueOnce({ isChaotic: true, uniqueFraction: 1, distinctPatterns: 4, singletonPatterns: 4, totalBlocks: 4 })
    vi.mocked(analysis.detectFields).mockReturnValueOnce({ hasFields: false, dominantCount: 1, dominantFraction: 0.25, distinctBlocks: 4, totalBlocks: 4 })
    vi.mocked(analysis.detectCustomSearch).mockReturnValueOnce({ passes: false, matchedIndex: 0, matchedX: 2, matchedY: 3 })
    vi.mocked(analysis.detectAllStates).mockReturnValueOnce({ hasAllStates: false, presentStates: 1, missingStates: [1], totalStates: 2 })
    vi.mocked(analysis.classifyRule).mockReturnValueOnce(classResult(ANALYSIS_TAGS.DEAD))
    const api = create()
    const p = params()
    api.start(p)
    finish()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[0])).toEqual(
      name === 'classification' ? [ANALYSIS_TAGS.DEAD, ANALYSIS_TAGS.FIXED, ANALYSIS_TAGS.FIXED] : [false, true, true])
    expect(api.done.value).toBe(3)
    if ('found' in api) expect(api.found.value).toBe(2)
    if ('counts' in api) expect(api.counts).toEqual({ [ANALYSIS_TAGS.DEAD]: 1, [ANALYSIS_TAGS.FIXED]: 2 })
    const common = { width: 9, height: 12, init: 'single' }
    const options = {
      sub: p.options,
      chaos: { ...common, cutTop: 20, blockSize: 2, maxDominant: 70 },
      chaos2: { ...common, cutTop: 20, blockSize: 2, maxUnique: 60, ignoreStatic: false },
      fields: { ...common, blockWidth: 3, blockHeight: 4, minPercent: 75 },
      customSearch: { ...common, negativePatterns: p.negativePatterns },
      allStates: { ...common, bottomPercent: 30 },
      classification: { ...common, chaosFlux: 0.23, sparseFill: 0.14, windowFraction: 4, recheckWidth: 801, recheckHeight: 1600 },
    }[name]
    expect(analysis[detector]).toHaveBeenNthCalledWith(1, expect.any(Object), options)
    if (name === 'sub') expect(vi.mocked(analysis.subAnalyzeRule).mock.calls[0][1]).toBe(p.options)
    if (name === 'customSearch') expect(vi.mocked(analysis.detectCustomSearch).mock.calls[0][1].negativePatterns).toBe(p.negativePatterns)
    if ('results' in api) expect(api.results).toEqual([4, null, null].map((width, i) => ({
      id: `sub-code-${i}`, name: `tot. ${i}`, snapshot: vi.mocked(p.apply).mock.calls[i][2], ...subResult(width),
    })))
  })

  it('keeps separate instances independent', () => {
    const first = create()
    const second = create()
    first.start(params({ to: batch }))
    second.start(params({ to: 0 }))
    first.stop()
    finish()
    expect(first.done.value).toBe(0)
    expect(second.done.value).toBe(1)
    expect(second.progress.value).toBe(100)
  })

  // Bug cx013: useRuleSubAnalysis.ts:156,166; useRuleChaosAnalysis.ts:106,143,153;
  // useRuleChaos2Analysis.ts:107,145,155; useRuleFieldsAnalysis.ts:105,141,151;
  // useRuleCustomSearchAnalysis.ts:104,138,148; useRuleAllStatesAnalysis.ts:104,138,148;
  // useRuleAnalysis.ts:104,131,141. Input: range 0..30, apply calls stop().
  // Expected: exactly one result and no pending frame after the first tick.
  // Actual: sub queues one extra frame; the other six also process 25 rules
  // instead of one. running=false is not rechecked inside/after the batch.
  it('honors stop called by apply without processing more rules or queuing another frame', () => {
    const api = create()
    const apply = vi.fn(() => api.stop())
    api.start(params({ to: 30, apply }))
    tick()
    expect.soft(apply).toHaveBeenCalledTimes(1)
    expect.soft(api.done.value).toBe(1)
    expect.soft(api.running.value).toBe(false)
    expect.soft(frames.size).toBe(0)
  })
})

describe('real detector integration', () => {
  it.each(cases)('handles zero dimensions through the real $name detector', ({ name, create }) => {
    vi.restoreAllMocks()
    const api = create()
    const p = params({ to: 0, width: 0, height: 0, negativePatterns: [],
      options: { keep: 0, chunkPercent: 25, tolerance: 0, height: 0, init: 'single', minWidth: 0, maxWidth: 0, step: 0 } })
    api.start(p)
    finish()
    const verdict = name === 'classification' ? ANALYSIS_TAGS.DEAD : name !== 'fields' && name !== 'customSearch'
    expect(p.apply).toHaveBeenCalledExactlyOnceWith(verdict,
      expect.any(Object), expect.objectContaining({ height: 0 }))
    expect([api.running.value, api.done.value, api.progress.value]).toEqual([false, 1, 100])
  })

  it('classifies extinction and identity rules and aggregates repeated classes', () => {
    vi.mocked(analysis.classifyRule).mockRestore()
    const empty = tagged('empty')
    empty.parts.localRule = empty.snapshot.localRule = '00000000'
    const api = useRuleAnalysis()
    const p = params({ sourceMode: 'tags', rules: [empty, tagged('identity'), tagged('identity again')] })
    api.start(p)
    finish()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[0])).toEqual([ANALYSIS_TAGS.DEAD, ANALYSIS_TAGS.FIXED, ANALYSIS_TAGS.FIXED])
    expect(api.counts).toEqual({ [ANALYSIS_TAGS.DEAD]: 1, [ANALYSIS_TAGS.FIXED]: 2 })
  })

  it('sub-analysis stores both a fitting width and a non-uniform identity result', () => {
    vi.mocked(analysis.subAnalyzeRule).mockRestore()
    const empty = tagged('empty')
    empty.parts.localRule = empty.snapshot.localRule = '00000000'
    const api = useRuleSubAnalysis()
    const p = params({ sourceMode: 'tags', rules: [empty, tagged('identity')],
      options: { keep: 2, chunkPercent: 50, tolerance: 0, height: 4, init: 'single', minWidth: 4, maxWidth: 4, step: 1 } })
    api.start(p)
    finish()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[0])).toEqual([false, true])
    expect(api.results.map(({ foundWidth, foundDev, bestWidth, bestDev, tested }) => ({ foundWidth, foundDev, bestWidth, bestDev, tested }))).toEqual([
      { foundWidth: 4, foundDev: 0, bestWidth: 4, bestDev: 0, tested: 1 },
      { foundWidth: null, foundDev: null, bestWidth: 4, bestDev: 1, tested: 1 },
    ])
    expect(api.found.value).toBe(1)
  })

  it('custom search rejects empty exclusions, accepts an absent pattern and rejects a wildcard on restart', () => {
    vi.mocked(analysis.detectCustomSearch).mockRestore()
    const api = useRuleCustomSearchAnalysis()
    const p = params({ to: 0, negativePatterns: [] })
    api.start(p)
    finish()
    expect(vi.mocked(p.apply).mock.calls[0][0]).toBe(false)
    expect(api.found.value).toBe(0)
    const absent = params({ to: 0, negativePatterns: [{ id: 'pair', width: 2, height: 1, cells: [1, 1] }] })
    api.start(absent)
    finish()
    expect(vi.mocked(absent.apply).mock.calls[0][0]).toBe(true)
    expect(api.found.value).toBe(1)
    const next = params({ to: 0, negativePatterns: [{ id: 'any', width: 1, height: 1, cells: [-1] }] })
    api.start(next)
    finish()
    expect(vi.mocked(next.apply).mock.calls[0][0]).toBe(false)
    expect(api.found.value).toBe(0)
  })

  it('all-states checks the bottom of an extinct and an identity diagram', () => {
    vi.mocked(analysis.detectAllStates).mockRestore()
    const empty = tagged('empty')
    empty.parts.localRule = empty.snapshot.localRule = '00000000'
    const api = useRuleAllStatesAnalysis()
    const p = params({ sourceMode: 'tags', rules: [empty, tagged('identity')], bottomPercent: 25 })
    api.start(p)
    finish()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[0])).toEqual([false, true])
    expect(api.found.value).toBe(1)
  })

  it('fields counts recurring identity patches but rejects a disappearing seed', () => {
    vi.mocked(analysis.detectFields).mockRestore()
    const empty = tagged('empty')
    empty.parts.localRule = empty.snapshot.localRule = '00000000'
    const api = useRuleFieldsAnalysis()
    const p = params({ sourceMode: 'tags', rules: [empty, tagged('identity')] })
    api.start(p)
    finish()
    expect(vi.mocked(p.apply).mock.calls.map((call) => call[0])).toEqual([false, true])
    expect(api.found.value).toBe(1)
  })

  it('chaos inverts the real verdict when the dominant-share threshold changes', () => {
    vi.mocked(analysis.detectChaos).mockRestore()
    const api = useRuleChaosAnalysis()
    const first = params({ to: 0, maxDominant: 0 })
    api.start(first)
    finish()
    expect(vi.mocked(first.apply).mock.calls[0][0]).toBe(true)
    expect(api.found.value).toBe(1)
    const next = params({ to: 0, maxDominant: 100 })
    api.start(next)
    finish()
    expect(vi.mocked(next.apply).mock.calls[0][0]).toBe(false)
    expect(api.found.value).toBe(0)
  })

  it.each([undefined, true, false])('chaos2 forwards ignoreStatic=%s to the real detector', (ignoreStatic) => {
    vi.mocked(analysis.detectChaos2).mockRestore()
    const api = useRuleChaos2Analysis()
    const p = params({ to: 0, maxUnique: 0, ignoreStatic })
    api.start(p)
    finish()
    // After cutTop, rule zero has only static blocks. Counting those makes the
    // distinct share positive; excluding them leaves no chaotic patterns.
    expect(vi.mocked(p.apply).mock.calls[0][0]).toBe(ignoreStatic !== false)
    expect(api.found.value).toBe(ignoreStatic === false ? 0 : 1)
  })
})
