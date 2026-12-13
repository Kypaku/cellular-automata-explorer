import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useAnalysisRunners, type AnalysisRunnersDeps } from '../src/composables/useAnalysisRunners'
import { useRuleFieldsAnalysis } from '../src/composables/useRuleFieldsAnalysis'
import * as caAnalysis from '../src/utils/caAnalysis'
import {
  AGENT_EVOLUTION_TAG, AGENT_TAG, AGENT_TREE_TAG, ALL_STATES_TAG, CHAOS_TAG,
  CHAOS2_TAG, CUSTOM_SEARCH_TAG, FIELDS_TAG, GLIDERS_TAG, LARGE_STRUCTURES_TAG, LINES_TAG,
} from '../src/constants/ca'
import type { CollisionMode, RuleMode, RuleParts, RuleSnapshot, TaggedRule } from '../src/types/ca'

const snapshot = (overrides: Partial<RuleSnapshot> = {}): RuleSnapshot => ({
  stateCount: 2, mode: 'local', code: 0, localRule: '01101001',
  neighborhood: 3, depth: 1, init: 'single', seed: '', height: 24, ...overrides,
})
const parts: RuleParts = {
  stateCount: 2, mode: 'local', code: 0, localRule: '01101001', neighborhood: 3, depth: 1,
}
const saved = (name: string, tags: string[], rule = snapshot()): TaggedRule => ({
  id: name, name, tags, snapshot: rule, signature: null, createdAt: 1,
})
type RunnerName = 'analysis' | 'fields' | 'gliders' | 'customSearch' | 'lines' | 'chaos'
  | 'chaos2' | 'allStates' | 'agent' | 'agentEvolution' | 'agentTree' | 'sub'
const stubRunner = <K extends RunnerName>() => ({ start: vi.fn<AnalysisRunnersDeps[K]['start']>(), running: ref(false) })

function makeHarness() {
  const deps = {
    stateCount: ref(2), mode: ref<RuleMode>('local'), neighborhood: ref(3), depth: ref(1),
    collisionMode: ref<CollisionMode>('sum'), collisionFixed: ref(0),
    captureRuleSnapshot: vi.fn(() => snapshot()), applyRuleSnapshot: vi.fn<(s: RuleSnapshot) => void>(),
    tags: {
      rules: [] as TaggedRule[],
      applyAnalysisTag: vi.fn<AnalysisRunnersDeps['tags']['applyAnalysisTag']>(),
      applyOrthogonalTag: vi.fn<AnalysisRunnersDeps['tags']['applyOrthogonalTag']>(),
      clearTag: vi.fn<AnalysisRunnersDeps['tags']['clearTag']>(),
    },
    analysis: stubRunner<'analysis'>(), fields: stubRunner<'fields'>(),
    gliders: stubRunner<'gliders'>(), customSearch: stubRunner<'customSearch'>(),
    lines: stubRunner<'lines'>(), chaos: stubRunner<'chaos'>(), chaos2: stubRunner<'chaos2'>(),
    allStates: stubRunner<'allStates'>(), agent: stubRunner<'agent'>(), sub: stubRunner<'sub'>(),
    agentEvolution: { ...stubRunner<'agentEvolution'>(), rows: [] as { parts: RuleParts; snapshot: RuleSnapshot }[] },
    agentTree: {
      ...stubRunner<'agentTree'>(), rows: [] as { parts: RuleParts; snapshot: RuleSnapshot }[],
      buildLogText: vi.fn(() => 'step\trule\n1\t110\n'),
    },
  }
  // Only the consumed dependency surface is needed: no workers, storage or canvas.
  return { deps, api: useAnalysisRunners(deps as unknown as AnalysisRunnersDeps) }
}

const context = {
  stateCount: 2, mode: 'local', neighborhood: 3, depth: 1, collisionMode: 'sum', collisionFixed: 0,
}
const base = {
  from: 7, to: 31, width: 33, height: 47, init: 'random' as const,
  sourceMode: 'range' as const, sampleCount: 13,
}
const options = {
  keep: 3, chunkPercent: 27, tolerance: 0.12, height: 19, init: 'single' as const,
  minWidth: 8, maxWidth: 64, step: 4, usePatterns: true, patternSize: 2,
}
const negativePatterns = [{ id: 'exclude', width: 2, height: 1, cells: [-1, 1] }]
const payload = {
  ...base, tags: ['selected'], targetTag: '  result  ',
  chaosFlux: 0.23, sparseFill: 0.14, windowFraction: 0.61, starts: 7,
  blockWidth: 4, blockHeight: 5, minPercent: 73,
  maxPeriods: 17, minShift: 2, minMatches: 3, backgroundMin: 81,
  spaceshipRepeats: 4, spaceshipGap: 6, spaceshipStep: 7, spaceshipDetections: 8,
  condition: 'bidirectional' as const, negativePatterns,
  cutTop: 22, minBlock: 2, maxBlock: 9, blockStep: 3, lineCount: 4,
  ignoreBackground: true, maxPeriod: 12, maxDrift: 6,
  blockSize: 5, maxDominant: 0.71, maxUnique: 0.82, ignoreStatic: false,
  bottomPercent: 37, memorySize: 5, sequenceLength: 6, health: 23,
  stagnantRepeats: 11, collectDetails: true, options,
}

const cases = [
  { name: 'fields', run: 'onRunFieldsAnalysis', undo: 'onUndoFieldsFound', clear: 'onClearFieldsTag', found: 'fieldsFoundRules', tag: FIELDS_TAG,
    extra: { blockWidth: 4, blockHeight: 5, minPercent: 73 } },
  { name: 'gliders', run: 'onRunGlidersAnalysis', undo: 'onUndoGlidersFound', clear: 'onClearGlidersTag', found: 'glidersFoundRules', tag: GLIDERS_TAG,
    extra: { blockWidth: 4, blockHeight: 5, maxPeriods: 17, minShift: 2, minMatches: 3, backgroundMin: 81,
      spaceshipRepeats: 4, spaceshipGap: 6, spaceshipStep: 7, spaceshipDetections: 8, condition: 'bidirectional' } },
  { name: 'customSearch', run: 'onRunCustomSearch', undo: 'onUndoCustomSearchFound', clear: 'onClearCustomSearchTag', found: 'customSearchFoundRules', tag: CUSTOM_SEARCH_TAG,
    extra: { negativePatterns } },
  { name: 'lines', run: 'onRunLinesAnalysis', undo: 'onUndoLinesFound', clear: 'onClearLinesTag', found: 'linesFoundRules', tag: LINES_TAG,
    extra: { cutTop: 22, minBlock: 2, maxBlock: 9, blockStep: 3, lineCount: 4, ignoreBackground: true, maxPeriod: 12, maxDrift: 6 } },
  { name: 'chaos', run: 'onRunChaosAnalysis', undo: 'onUndoChaosFound', clear: 'onClearChaosTag', found: 'chaosFoundRules', tag: CHAOS_TAG,
    extra: { cutTop: 22, blockSize: 5, maxDominant: 0.71 } },
  { name: 'chaos2', run: 'onRunChaos2Analysis', undo: 'onUndoChaos2Found', clear: 'onClearChaos2Tag', found: 'chaos2FoundRules', tag: CHAOS2_TAG,
    extra: { cutTop: 22, blockSize: 5, maxUnique: 0.82, ignoreStatic: false } },
  { name: 'allStates', run: 'onRunAllStatesAnalysis', undo: 'onUndoAllStatesFound', clear: 'onClearAllStatesTag', found: 'allStatesFoundRules', tag: ALL_STATES_TAG,
    extra: { bottomPercent: 37 } },
  { name: 'agent', run: 'onRunAgentAnalysis', undo: 'onUndoAgentFound', clear: 'onClearAgentTag', found: 'agentFoundRules', tag: AGENT_TAG,
    extra: { memorySize: 5, sequenceLength: 6, health: 23, stagnantRepeats: 11, collectDetails: true } },
  { name: 'sub', run: 'onRunSubAnalysis', undo: 'onUndoSubFound', clear: 'onClearSubTag', found: 'subFoundRules', tag: LARGE_STRUCTURES_TAG,
    extra: { options } },
] as const

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useAnalysisRunners: class analysis and saved rule sources', () => {
  it.each(['range', 'random', 'tags'] as const)('routes %s with all classifier parameters and the original callback', (sourceMode) => {
    const { api, deps } = makeHarness()
    const rule = saved('chosen', ['selected'])
    deps.tags.rules.push(rule)
    api.onRunAnalysis({ ...payload, sourceMode })
    expect(deps.analysis.start).toHaveBeenCalledExactlyOnceWith({
      ...context, ...base, sourceMode, chaosFlux: 0.23, sparseFill: 0.14, windowFraction: 0.61, starts: 7,
      rules: sourceMode === 'tags' ? [{ parts, snapshot: rule.snapshot, name: 'chosen' }] : undefined,
      apply: deps.tags.applyAnalysisTag,
    })
    const apply = deps.analysis.start.mock.calls[0][0].apply
    apply('chaos', parts, rule.snapshot)
    expect(deps.tags.applyAnalysisTag).toHaveBeenCalledExactlyOnceWith('chaos', parts, rule.snapshot)
    for (const entry of cases) expect(deps[entry.name].start).not.toHaveBeenCalled()
    expect(deps.agentEvolution.start).not.toHaveBeenCalled()
    expect(deps.agentTree.start).not.toHaveBeenCalled()
  })

  it('selects a union once per saved rule, in library order, using each snapshot configuration', () => {
    const { api, deps } = makeHarness()
    const local = saved('local', ['A', 'B'])
    const total = saved('total', ['B'], snapshot({ mode: 'totalistic', stateCount: 3, code: 42, localRule: '', neighborhood: 5, depth: 2, totalisticRule: '012' }))
    const descendants = saved('children', ['A'], snapshot({ mode: 'descendants', emissionRule: '101', collisionMode: 'fixed', collisionFixed: 1 }))
    deps.tags.rules.push(local, saved('other', ['a']), total, saved('untagged', []), descendants,
      saved('legacy', null as unknown as string[]), saved('malformed', 'A' as unknown as string[]))
    api.onRunAnalysis({ ...payload, sourceMode: 'tags', tags: ['B', 'A', 'A', 'missing'] })
    const rules = deps.analysis.start.mock.calls[0][0].rules!
    expect(rules).toEqual([
      { name: 'local', snapshot: local.snapshot, parts },
      { name: 'total', snapshot: total.snapshot, parts: { stateCount: 3, mode: 'totalistic', code: 42, localRule: '', neighborhood: 5, depth: 2, totalisticRule: '012' } },
      { name: 'children', snapshot: descendants.snapshot, parts: { stateCount: 2, mode: 'descendants', code: 0, localRule: '', emissionRule: '101', collisionMode: 'fixed', collisionFixed: 1 } },
    ])
    expect(rules[0].snapshot).toBe(local.snapshot)
    expect(local.tags).toEqual(['A', 'B'])
  })

  it.each([{ tags: [] }, { tags: ['missing'] }, { tags: [' SELECTED '] }])('passes an empty list for unmatched tags $tags', ({ tags }) => {
    const { api, deps } = makeHarness()
    deps.tags.rules.push(saved('chosen', ['selected']))
    api.onRunAnalysis({ ...payload, sourceMode: 'tags', tags })
    expect(deps.analysis.start.mock.calls[0][0].rules).toEqual([])
  })

  it('resolves the current saved library again on a subsequent run', () => {
    const { api, deps } = makeHarness()
    api.onRunAnalysis({ ...payload, sourceMode: 'tags' })
    const rule = saved('added', ['selected'])
    deps.tags.rules.push(rule)
    api.onRunAnalysis({ ...payload, sourceMode: 'tags' })
    expect(deps.analysis.start.mock.calls[0][0].rules).toEqual([])
    expect(deps.analysis.start.mock.calls[1][0].rules).toEqual([{ parts, snapshot: rule.snapshot, name: 'added' }])
  })

  it('passes boundary values to the analyzer for validation and reads current refs on every run', () => {
    const { api, deps } = makeHarness()
    api.onRunAnalysis(payload)
    deps.stateCount.value = 3
    deps.mode.value = 'descendants'
    deps.neighborhood.value = 5
    deps.depth.value = 2
    deps.collisionMode.value = 'fixed'
    deps.collisionFixed.value = 2
    api.onRunAnalysis({ ...payload, from: 9, to: -1, width: 0, height: 0, sampleCount: 0 })
    expect(deps.analysis.start.mock.calls[1][0]).toMatchObject({
      stateCount: 3, mode: 'descendants', neighborhood: 5, depth: 2, collisionMode: 'fixed', collisionFixed: 2,
      from: 9, to: -1, width: 0, height: 0, sampleCount: 0,
    })
  })
})

describe.each(cases)('useAnalysisRunners: $name', (entry) => {
  it.each(['range', 'random', 'tags'] as const)('dispatches %s to only the selected runner with all its options', (sourceMode) => {
    const { api, deps } = makeHarness()
    const rule = saved('chosen', ['selected'])
    deps.tags.rules.push(rule)
    api[entry.run]({ ...payload, sourceMode })
    const { width: _width, ...subBase } = base
    expect(deps[entry.name].start).toHaveBeenCalledExactlyOnceWith({
      ...context, ...(entry.name === 'sub' ? subBase : base), ...entry.extra, sourceMode,
      rules: sourceMode === 'tags' ? [{ parts, snapshot: rule.snapshot, name: 'chosen' }] : undefined,
      apply: expect.any(Function),
    })
    for (const other of cases) {
      if (other !== entry) expect(deps[other.name].start).not.toHaveBeenCalled()
    }
    expect(deps.analysis.start).not.toHaveBeenCalled()
    expect(deps.agentEvolution.start).not.toHaveBeenCalled()
    expect(deps.agentTree.start).not.toHaveBeenCalled()
    const apply = deps[entry.name].start.mock.calls[0][0].apply
    apply(true, parts, rule.snapshot)
    expect(deps.tags.applyOrthogonalTag).toHaveBeenCalledExactlyOnceWith('result', true, parts, rule.snapshot)
  })

  it('starts empty, collects only positive results and undoes them once with the original tag', () => {
    const { api, deps } = makeHarness()
    const first = snapshot()
    const second = snapshot({ localRule: '00000000' })
    const secondParts = { ...parts, localRule: second.localRule }
    const foundRef = api[entry.found]
    expect(foundRef.value).toEqual([])
    api[entry.undo]()
    expect(deps.tags.applyOrthogonalTag).not.toHaveBeenCalled()
    api[entry.run](payload)
    const apply = deps[entry.name].start.mock.calls[0][0].apply
    apply(true, parts, first)
    apply(false, secondParts, second)
    apply(true, secondParts, second)
    expect(foundRef.value).toEqual([
      { parts, snapshot: first, tag: 'result' }, { parts: secondParts, snapshot: second, tag: 'result' },
    ])
    expect(deps.tags.applyOrthogonalTag).toHaveBeenNthCalledWith(2, 'result', false, secondParts, second)
    deps.tags.applyOrthogonalTag.mockClear()
    api[entry.undo]()
    api[entry.undo]()
    expect(api[entry.found]).toBe(foundRef)
    expect(foundRef.value).toEqual([])
    expect(deps.tags.applyOrthogonalTag.mock.calls).toEqual([
      ['result', false, parts, first], ['result', false, secondParts, second],
    ])
  })

  it('resets undo history on a new run and uses freshly changed configuration', () => {
    const { api, deps } = makeHarness()
    api[entry.run](payload)
    deps[entry.name].start.mock.calls[0][0].apply(true, parts, snapshot())
    deps.tags.applyOrthogonalTag.mockClear()
    deps.stateCount.value = 3
    deps.mode.value = 'totalistic'
    deps.neighborhood.value = 5
    deps.depth.value = 2
    deps.collisionMode.value = 'fixed'
    deps.collisionFixed.value = 2
    api[entry.run]({ ...payload, targetTag: 'next', sourceMode: 'tags', tags: [] })
    expect(api[entry.found].value).toEqual([])
    expect(deps.tags.applyOrthogonalTag).not.toHaveBeenCalled()
    const params = deps[entry.name].start.mock.calls[1][0]
    expect(params).toMatchObject({ stateCount: 3, mode: 'totalistic', neighborhood: 5, depth: 2, collisionMode: 'fixed', collisionFixed: 2, rules: [] })
    params.apply(true, parts, snapshot())
    deps.tags.applyOrthogonalTag.mockClear()
    api[entry.undo]()
    expect(deps.tags.applyOrthogonalTag).toHaveBeenCalledExactlyOnceWith('next', false, parts, snapshot())
  })

  it.each(['', ' \t '])('uses the default tag for blank input %j', (targetTag) => {
    const { api, deps } = makeHarness()
    api[entry.run]({ ...payload, targetTag })
    deps[entry.name].start.mock.calls[0][0].apply(true, parts, snapshot())
    expect(api[entry.found].value[0].tag).toBe(entry.tag)
    expect(deps.tags.applyOrthogonalTag).toHaveBeenCalledExactlyOnceWith(entry.tag, true, parts, snapshot())
  })

  it.each(['  custom clear  ', '', ' \t '])('clears normalized tag %j and forgets undo history', (tag) => {
    const { api, deps } = makeHarness()
    api[entry.run](payload)
    deps[entry.name].start.mock.calls[0][0].apply(true, parts, snapshot())
    deps.tags.applyOrthogonalTag.mockClear()
    api[entry.clear](tag)
    api[entry.undo]()
    expect(deps.tags.clearTag).toHaveBeenCalledExactlyOnceWith(tag.trim() || entry.tag)
    expect(api[entry.found].value).toEqual([])
    expect(deps.tags.applyOrthogonalTag).not.toHaveBeenCalled()
  })
})

const searchBase = {
  width: 34, height: 48, maxHeight: 240, heightGrowth: 1.5, survivorPercent: 25,
  init: 'single' as const, memorySize: 7, sequenceLength: 8, health: 29, stagnantRepeats: 9,
  mutationRate: 0.17, frozenPenalty: 0.31,
}
const evolutionOptions = { populationSize: 17, generations: 12, eliteCount: 3, crossoverRate: 0.41, tournamentSize: 4 }
const treeOptions = { branching: 6, maxDepth: 15, maxRules: 123, restart: true, maxRoots: 8 }
const searchPayload = { ...searchBase, ...evolutionOptions, ...treeOptions, seedCurrent: false }
const searches = [
  { name: 'agentEvolution', run: 'onRunAgentEvolution', tagBest: 'onTagEvolutionBest', undo: 'onUndoEvolutionFound', clear: 'onClearEvolutionTag', found: 'evolutionFoundRules', tag: AGENT_EVOLUTION_TAG, extra: evolutionOptions },
  { name: 'agentTree', run: 'onRunAgentTree', tagBest: 'onTagTreeBest', undo: 'onUndoTreeFound', clear: 'onClearTreeTag', found: 'treeFoundRules', tag: AGENT_TREE_TAG, extra: treeOptions },
] as const

describe.each(searches)('useAnalysisRunners: $name', (entry) => {
  it('forwards all search options without capturing or tagging when seeding is disabled', () => {
    const { api, deps } = makeHarness()
    api[entry.run](searchPayload)
    expect(deps[entry.name].start).toHaveBeenCalledExactlyOnceWith({ ...context, ...searchBase, ...entry.extra, seedGenome: undefined })
    expect(deps.captureRuleSnapshot).not.toHaveBeenCalled()
    expect(deps.tags.applyOrthogonalTag).not.toHaveBeenCalled()
    expect(api[entry.found].value).toEqual([])
    for (const other of searches) if (other !== entry) expect(deps[other.name].start).not.toHaveBeenCalled()
    for (const other of cases) expect(deps[other.name].start).not.toHaveBeenCalled()
    expect(deps.analysis.start).not.toHaveBeenCalled()
  })

  it.each([
    ['local', snapshot(), '01101001'],
    ['totalistic', snapshot({ mode: 'totalistic', code: 6 }), '0110'],
    ['descendants', snapshot({ mode: 'descendants', emissionRule: '101' }), '101'],
  ] as const)('converts the current %s snapshot to the seed genome', (mode, current, genome) => {
    const { api, deps } = makeHarness()
    deps.mode.value = mode
    deps.captureRuleSnapshot.mockReturnValue(current)
    api[entry.run]({ ...searchPayload, seedCurrent: true })
    expect(deps.captureRuleSnapshot).toHaveBeenCalledTimes(1)
    expect(deps[entry.name].start.mock.calls[0][0]).toEqual({ ...context, mode, ...searchBase, ...entry.extra, seedGenome: genome })
  })

  it('recaptures the snapshot and derives the seed from updated state count, depth and neighborhood', () => {
    const { api, deps } = makeHarness()
    api[entry.run]({ ...searchPayload, seedCurrent: true })
    deps.mode.value = 'totalistic'
    deps.stateCount.value = 3
    deps.neighborhood.value = 5
    deps.depth.value = 2
    deps.collisionMode.value = 'fixed'
    deps.collisionFixed.value = 2
    deps.captureRuleSnapshot.mockReturnValue(snapshot({ mode: 'totalistic', stateCount: 3, code: 5 }))
    api[entry.run]({ ...searchPayload, seedCurrent: true })
    expect(deps.captureRuleSnapshot).toHaveBeenCalledTimes(2)
    expect(deps[entry.name].start.mock.calls[1][0]).toMatchObject({
      stateCount: 3, mode: 'totalistic', neighborhood: 5, depth: 2, collisionMode: 'fixed', collisionFixed: 2,
      seedGenome: '21' + '0'.repeat(19),
    })
  })

  it.each([[1, 1], [2.9, 2], [0, 1], [-4, 1], [100, 3], [Infinity, 3]])('tags the first %s ranked results (effective count %i) and undoes exactly them', (count, expected) => {
    const { api, deps } = makeHarness()
    const rows = [1, 2, 3].map((code) => ({ parts: { ...parts, code }, snapshot: snapshot({ code }) }))
    deps[entry.name].rows.push(...rows)
    api[entry.tagBest]({ targetTag: '  best  ', count })
    expect(deps.tags.applyOrthogonalTag.mock.calls).toEqual(rows.slice(0, expected).map((row) => ['best', true, row.parts, row.snapshot]))
    expect(api[entry.found].value).toEqual(rows.slice(0, expected).map((row) => ({ ...row, tag: 'best' })))
    expect(deps[entry.name].rows).toEqual(rows)
    deps.tags.applyOrthogonalTag.mockClear()
    api[entry.undo]()
    api[entry.undo]()
    expect(deps.tags.applyOrthogonalTag.mock.calls).toEqual(rows.slice(0, expected).map((row) => ['best', false, row.parts, row.snapshot]))
    expect(api[entry.found].value).toEqual([])
  })

  it('keeps manual tagging history across starts and replaces it on the next tag-best action', () => {
    const { api, deps } = makeHarness()
    const row = { parts, snapshot: snapshot() }
    deps[entry.name].rows.push(row)
    api[entry.tagBest]({ targetTag: 'old', count: 1 })
    api[entry.run](searchPayload)
    expect(api[entry.found].value).toEqual([{ ...row, tag: 'old' }])
    api[entry.tagBest]({ targetTag: 'new', count: 1 })
    deps.tags.applyOrthogonalTag.mockClear()
    api[entry.undo]()
    expect(deps.tags.applyOrthogonalTag).toHaveBeenCalledExactlyOnceWith('new', false, row.parts, row.snapshot)
    api[entry.tagBest]({ targetTag: 'again', count: 1 })
    deps[entry.name].rows.length = 0
    deps.tags.applyOrthogonalTag.mockClear()
    api[entry.tagBest]({ targetTag: 'empty', count: 5 })
    api[entry.undo]()
    expect(api[entry.found].value).toEqual([])
    expect(deps.tags.applyOrthogonalTag).not.toHaveBeenCalled()
  })

  it.each(['', ' \t '])('uses fallback tag %j for both tag-best and clear', (targetTag) => {
    const { api, deps } = makeHarness()
    deps[entry.name].rows.push({ parts, snapshot: snapshot() })
    api[entry.tagBest]({ targetTag, count: 1 })
    expect(deps.tags.applyOrthogonalTag).toHaveBeenCalledExactlyOnceWith(entry.tag, true, parts, snapshot())
    api[entry.clear](targetTag)
    expect(deps.tags.clearTag).toHaveBeenCalledExactlyOnceWith(entry.tag)
    deps.tags.applyOrthogonalTag.mockClear()
    api[entry.undo]()
    expect(api[entry.found].value).toEqual([])
    expect(deps.tags.applyOrthogonalTag).not.toHaveBeenCalled()
  })

  it('clears a trimmed custom tag even with an empty result list', () => {
    const { api, deps } = makeHarness()
    api[entry.tagBest]({ targetTag: 'best', count: 10 })
    expect(deps.tags.applyOrthogonalTag).not.toHaveBeenCalled()
    api[entry.clear]('  custom  ')
    expect(deps.tags.clearTag).toHaveBeenCalledExactlyOnceWith('custom')
  })
})

describe('useAnalysisRunners: independent tracking and UI actions', () => {
  it('keeps every tracker and composable instance independent', () => {
    const { api, deps } = makeHarness()
    const other = makeHarness()
    for (const entry of cases) {
      api[entry.run]({ ...payload, targetTag: entry.name })
      deps[entry.name].start.mock.calls[0][0].apply(true, parts, snapshot())
    }
    for (const entry of searches) {
      deps[entry.name].rows.push({ parts, snapshot: snapshot() })
      api[entry.tagBest]({ targetTag: entry.name, count: 1 })
    }
    api.onUndoFieldsFound()
    api.onClearTreeTag('tree')
    for (const entry of [...cases, ...searches]) {
      expect(api[entry.found].value).toHaveLength(entry.name === 'fields' || entry.name === 'agentTree' ? 0 : 1)
      expect(other.api[entry.found].value).toEqual([])
    }
    expect(other.deps.tags.applyOrthogonalTag).not.toHaveBeenCalled()
    expect(other.deps.tags.clearTag).not.toHaveBeenCalled()
  })

  it('forwards the exact selected sub-analysis snapshot to the editor', () => {
    const { api, deps } = makeHarness()
    const chosen = snapshot({ init: 'custom', seed: '101', width: 45, noise: 13 })
    api.onSelectSubRule(chosen)
    expect(deps.applyRuleSnapshot).toHaveBeenCalledExactlyOnceWith(chosen)
    expect(deps.applyRuleSnapshot.mock.calls[0][0]).toBe(chosen)
    expect(deps.captureRuleSnapshot).not.toHaveBeenCalled()
    expect(deps.sub.start).not.toHaveBeenCalled()
  })

  it.each(['step\trule\n1\t110\n', ''])('downloads the complete log %j and revokes its object URL after clicking', async (log) => {
    const { api, deps } = makeHarness()
    deps.agentTree.buildLogText.mockReturnValue(log)
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-02T03:04:05.006Z'))
    const link = { href: '', download: '', click: vi.fn() }
    const createElement = vi.fn(() => link)
    vi.stubGlobal('document', { createElement })
    const createURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:tree-log')
    const revokeURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    api.onDownloadTreeLog()
    expect(deps.agentTree.buildLogText).toHaveBeenCalledTimes(1)
    expect(createElement).toHaveBeenCalledExactlyOnceWith('a')
    expect(createURL).toHaveBeenCalledTimes(1)
    const blob = createURL.mock.calls[0][0] as Blob
    expect(blob.type).toBe('text/plain;charset=utf-8')
    expect(await blob.text()).toBe(log)
    expect(link.href).toBe('blob:tree-log')
    expect(link.download).toBe('ca-tree-search-log-2026-01-02T03-04-05-006Z.txt')
    expect(link.click).toHaveBeenCalledTimes(1)
    expect(revokeURL).toHaveBeenCalledExactlyOnceWith('blob:tree-log')
    expect(link.click.mock.invocationCallOrder[0]).toBeLessThan(revokeURL.mock.invocationCallOrder[0])
  })

  it('retains partial findings after stopping the actual fields runner and can restart and undo', () => {
    vi.spyOn(caAnalysis, 'detectFields').mockReturnValue({ hasFields: true, dominantCount: 2, dominantFraction: 1, distinctBlocks: 1, totalBlocks: 2 })
    const { deps } = makeHarness()
    const fields = useRuleFieldsAnalysis()
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => frames.push(callback)))
    const cancel = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const api = useAnalysisRunners({ ...deps, fields } as unknown as AnalysisRunnersDeps)
    const small = { ...payload, from: 0, to: 30, width: 4, height: 4, blockWidth: 1, blockHeight: 1, minPercent: 0 }
    api.onRunFieldsAnalysis(small)
    frames.shift()!(0)
    expect(fields.running.value).toBe(true)
    expect(fields.done.value).toBe(25)
    const found = api.fieldsFoundRules.value.slice()
    expect(found.length).toBeGreaterThan(0)
    fields.stop()
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(api.fieldsFoundRules.value).toEqual(found)
    deps.tags.applyOrthogonalTag.mockClear()
    api.onUndoFieldsFound()
    expect(deps.tags.applyOrthogonalTag.mock.calls).toEqual(found.map((row) => [row.tag, false, row.parts, row.snapshot]))
    api.onRunFieldsAnalysis({ ...small, to: 0, targetTag: 'restarted' })
    frames.pop()!(0)
    expect(fields.running.value).toBe(false)
    expect(fields.done.value).toBe(1)
    expect(api.fieldsFoundRules.value).toHaveLength(1)
    expect(api.fieldsFoundRules.value[0].tag).toBe('restarted')
  })

  // Баг cx009: useAnalysisRunners.ts:379 сбрасывает историю до fields.start().
  // Вход: диапазон 0..30, после первого кадра найдено 25 правил; повторный запуск.
  // Ожидание: занятый раннер отклоняет запуск, 25 находок остаются доступны для undo.
  // Факт: useRuleFieldsAnalysis.ts:69 отклоняет запуск, но foundRules уже пуст.
  it('preserves already found rules when the actual runner rejects a start while busy', () => {
    vi.spyOn(caAnalysis, 'detectFields').mockReturnValue({ hasFields: true, dominantCount: 2, dominantFraction: 1, distinctBlocks: 1, totalBlocks: 2 })
    const { deps } = makeHarness()
    const fields = useRuleFieldsAnalysis()
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => frames.push(callback)))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const api = useAnalysisRunners({ ...deps, fields } as unknown as AnalysisRunnersDeps)
    const small = { ...payload, from: 0, to: 30, width: 4, height: 4, blockWidth: 1, blockHeight: 1, minPercent: 0 }
    api.onRunFieldsAnalysis(small)
    frames.shift()!(0)
    const found = api.fieldsFoundRules.value.slice()
    expect(found.length).toBeGreaterThan(0)
    api.onRunFieldsAnalysis({ ...small, targetTag: 'second' })
    expect(fields.done.value).toBe(25)
    fields.stop()
    expect(api.fieldsFoundRules.value).toEqual(found)
    deps.tags.applyOrthogonalTag.mockClear()
    api.onUndoFieldsFound()
    expect(deps.tags.applyOrthogonalTag.mock.calls).toEqual(found.map((row) => [row.tag, false, row.parts, row.snapshot]))
  })
})
