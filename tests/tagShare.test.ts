import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import { useTagInteractions, type TagInteractionsDeps } from '../src/composables/useTagInteractions'
import { useCaShareLink } from '../src/composables/useCaShareLink'
import { signatureOf } from '../src/composables/useRuleTags.helpers'
import { CUSTOM_SEARCH_STORAGE_KEY } from '../src/constants/ca'
import { testRuleAgainstAllTags, type TagTestResult } from '../src/utils/caAnalysis'
import { encodeShareLink, parseShareLink, type ShareLinkState } from '../src/utils/caShareLink'
import type { RuleMode, RuleSnapshot, TaggedRule } from '../src/types/ca'

// Keep real Vue reactivity; collect only the lifecycle hook without a DOM renderer.
const lifecycle = vi.hoisted(() => ({ unmount: [] as Array<() => void> }))
vi.mock('vue', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue')>(),
  onBeforeUnmount: (callback: () => void) => lifecycle.unmount.push(callback),
}))
vi.mock('../src/utils/caAnalysis', () => ({ testRuleAgainstAllTags: vi.fn() }))

const snapshot = (overrides: Partial<RuleSnapshot> = {}): RuleSnapshot => ({
  stateCount: 2, mode: 'totalistic', code: 6, localRule: '',
  init: 'single', seed: '', height: 220, ...overrides,
})

function tagHarness(overrides: Partial<TagInteractionsDeps> = {}) {
  const assigned = ref(['favorite'])
  const activeRule = ref<TaggedRule | null>(null)
  const tags = {
    activeRule,
    tagsForRule: vi.fn(() => assigned.value),
    toggleTagOnRule: vi.fn(), applyAnalysisTag: vi.fn(), applyOrthogonalTag: vi.fn(),
    selectTag: vi.fn(), next: vi.fn(), prev: vi.fn(), jumpTo: vi.fn(), importFromFile: vi.fn(),
  }
  const deps: TagInteractionsDeps = {
    mode: ref<RuleMode>('totalistic'), stateCount: ref(2), codeValue: ref(6),
    neighborhood: ref(3), depth: ref(1), emissionInputValue: ref('101'),
    collisionMode: ref('sum'), collisionFixed: ref(1),
    ruleInputValue: ref('01101001'), captureRuleSnapshot: vi.fn(() => snapshot()),
    applyRuleSnapshot: vi.fn(), tags: tags as unknown as TagInteractionsDeps['tags'], ...overrides,
  }
  return { api: useTagInteractions(deps), deps, tags, assigned }
}

const shareState = (overrides: Partial<ShareLinkState> = {}): ShareLinkState => ({
  stateCount: 2, mode: 'totalistic', neighborhood: 3, depth: 1, code: 6,
  totalisticRule: '', localRule: '', stochastic: null, emissionRule: '',
  collisionMode: 'sum', collisionFixed: 1, energy: null,
  init: 'single', seed: '', width: 401, height: 220, noise: 0, ...overrides,
})

function browser(hash = '') {
  const location = { origin: 'https://example.test', pathname: '/ca/', search: '?view=wide', hash }
  const listeners = new Set<() => void>()
  const history = {
    state: { preserved: true },
    replaceState: vi.fn((_state: unknown, _title: string, next: string) => { location.hash = next }),
  }
  const fakeWindow = {
    location, history,
    addEventListener: vi.fn((_event: string, callback: () => void) => listeners.add(callback)),
    removeEventListener: vi.fn((_event: string, callback: () => void) => listeners.delete(callback)),
  }
  vi.stubGlobal('window', fakeWindow)
  return {
    ...fakeWindow,
    navigate(next: string) { location.hash = next; listeners.forEach((callback) => callback()) },
  }
}

function shareHarness(initial = shareState()) {
  const state = ref(initial)
  const apply = vi.fn((incoming: ShareLinkState) => { state.value = incoming })
  const api = useCaShareLink({ shareState: computed(() => state.value), applyShareState: apply })
  return { api, state, apply }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(testRuleAgainstAllTags).mockReset().mockReturnValue([])
})
afterEach(() => {
  lifecycle.unmount.splice(0).forEach((callback) => callback())
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useTagInteractions', () => {
  it('derives reactive tags from numeric totalistic and local rules', () => {
    const { api, deps, tags, assigned } = tagHarness()
    expect(api.currentRuleTags.value).toEqual(['favorite'])
    expect(tags.tagsForRule).toHaveBeenLastCalledWith({ stateCount: 2, mode: 'totalistic', code: 6, localRule: '', neighborhood: 3, depth: 1 })
    deps.codeValue.value = 9
    expect(api.currentRuleTags.value).toEqual(['favorite'])
    expect(tags.tagsForRule).toHaveBeenLastCalledWith({ stateCount: 2, mode: 'totalistic', code: 9, localRule: '', neighborhood: 3, depth: 1 })
    deps.mode.value = 'local'
    deps.stateCount.value = 3
    deps.ruleInputValue.value = '012'
    assigned.value = ['new tag']
    expect(api.currentRuleTags.value).toEqual(['new tag'])
    expect(tags.tagsForRule).toHaveBeenLastCalledWith({ stateCount: 3, mode: 'local', code: 0, localRule: '012', neighborhood: 3, depth: 1 })
  })

  it('uses a reactive large totalistic table and falls back when it is empty', () => {
    const table = ref('1' + '0'.repeat(56))
    const provider = vi.fn(() => table.value)
    const { api, tags, deps } = tagHarness({ totalisticRule: provider })
    api.onToggleTag('large')
    expect(tags.toggleTagOnRule).toHaveBeenLastCalledWith('large', {
      stateCount: 2, mode: 'totalistic', code: 0, localRule: '', totalisticRule: table.value,
      neighborhood: 3, depth: 1,
    }, snapshot())
    table.value = ''
    api.onToggleTag('small')
    expect(tags.toggleTagOnRule).toHaveBeenLastCalledWith('small', {
      stateCount: 2, mode: 'totalistic', code: 6, localRule: '',
      neighborhood: 3, depth: 1,
    }, snapshot())
    deps.mode.value = 'local'
    provider.mockClear()
    api.onToggleTag('local')
    expect(provider).not.toHaveBeenCalled()
  })

  it('captures a fresh snapshot for every toggle', () => {
    const capture = vi.fn(() => snapshot({ init: 'custom', seed: '101', height: 400 }))
    const { api, tags } = tagHarness({ captureRuleSnapshot: capture })
    api.onToggleTag('favorite')
    capture.mockReturnValue(snapshot({ height: 500 }))
    api.onToggleTag('favorite')
    expect(capture).toHaveBeenCalledTimes(2)
    expect(tags.toggleTagOnRule).toHaveBeenNthCalledWith(1, 'favorite', expect.any(Object), snapshot({ init: 'custom', seed: '101', height: 400 }))
    expect(tags.toggleTagOnRule).toHaveBeenNthCalledWith(2, 'favorite', expect.any(Object), snapshot({ height: 500 }))
  })

  it.each(['class', 'orthogonal'] as const)('routes a passed %s result to its tag operation', (kind) => {
    const { api, tags } = tagHarness()
    const result: TagTestResult = { tag: 'result', passed: true, kind }
    vi.mocked(testRuleAgainstAllTags).mockReturnValue([result])
    api.onTestRuleTags()
    api.onApplyTestTag(api.tagTestResults.value![0])
    const parts = { stateCount: 2, mode: 'totalistic', code: 6, localRule: '', neighborhood: 3, depth: 1 }
    if (kind === 'class') {
      expect(tags.applyAnalysisTag).toHaveBeenCalledExactlyOnceWith('result', parts, snapshot())
      expect(tags.applyOrthogonalTag).not.toHaveBeenCalled()
    } else {
      expect(tags.applyOrthogonalTag).toHaveBeenCalledExactlyOnceWith('result', true, parts, snapshot())
      expect(tags.applyAnalysisTag).not.toHaveBeenCalled()
    }
  })

  it('selects a tag and forwards the imported file', () => {
    const { api, tags, deps } = tagHarness()
    const file = { name: 'tags.json', text: async () => '{}' } as File
    api.onBrowseTag('favorite')
    api.onImportFile(file)
    expect(tags.selectTag).toHaveBeenCalledExactlyOnceWith('favorite')
    expect(tags.importFromFile).toHaveBeenCalledExactlyOnceWith(file)
    expect(deps.applyRuleSnapshot).not.toHaveBeenCalled()
  })

  it.each([
    ['onNextTaggedRule', 'next'], ['onPrevTaggedRule', 'prev'], ['onJumpToTaggedRule', 'jumpTo'],
  ] as const)('%s loads the rule selected by navigation, or does nothing when absent', (action, method) => {
    const { api, tags, deps } = tagHarness()
    api[action](2)
    expect(deps.applyRuleSnapshot).not.toHaveBeenCalled()
    const saved = snapshot({ code: 12 })
    tags[method].mockImplementation(() => {
      tags.activeRule.value = { id: 'saved', name: 'Saved', signature: null, tags: [], snapshot: saved, createdAt: 0 }
    })
    api[action](2)
    expect(tags[method]).toHaveBeenCalledTimes(2)
    if (method === 'jumpTo') expect(tags.jumpTo).toHaveBeenLastCalledWith(2)
    expect(deps.applyRuleSnapshot).toHaveBeenCalledExactlyOnceWith(saved)
  })

  it.each([null, '', '{broken', '{}', 'null', '42'])('analyzes with no custom patterns for stored %j', (raw) => {
    const getItem = vi.fn(() => raw)
    vi.stubGlobal('localStorage', { getItem })
    const { api } = tagHarness()
    expect(api.tagTestResults.value).toBeNull()
    api.onTestRuleTags()
    expect(getItem).toHaveBeenCalledWith(CUSTOM_SEARCH_STORAGE_KEY)
    expect(testRuleAgainstAllTags).toHaveBeenCalledExactlyOnceWith({
      stateCount: 2, mode: 'totalistic', code: 6, localRule: '', neighborhood: 3, depth: 1,
    }, [])
    expect(api.tagTestResults.value).toEqual([])
  })

  it('tolerates denied localStorage access', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied') } })
    const { api } = tagHarness()
    expect(() => api.onTestRuleTags()).not.toThrow()
    expect(testRuleAgainstAllTags).toHaveBeenCalledWith(expect.any(Object), [])
  })

  it('reloads custom patterns and replaces analysis results using the captured snapshot', () => {
    const patterns = [{ id: 'p', width: 1, height: 1, cells: [1] }]
    const getItem = vi.fn().mockReturnValueOnce(JSON.stringify(patterns)).mockReturnValueOnce('[]')
    vi.stubGlobal('localStorage', { getItem })
    const result: TagTestResult[] = [{ tag: 'class', passed: true, kind: 'class' }]
    vi.mocked(testRuleAgainstAllTags).mockReturnValueOnce(result).mockReturnValueOnce([])
    const { api } = tagHarness({ captureRuleSnapshot: () => snapshot({ mode: 'local', localRule: '101', neighborhood: 5, depth: 2 }) })
    api.onTestRuleTags()
    expect(testRuleAgainstAllTags).toHaveBeenLastCalledWith({
      stateCount: 2, mode: 'local', code: 0, localRule: '101', neighborhood: 5, depth: 2,
    }, patterns)
    expect(api.tagTestResults.value).toEqual(result)
    api.onTestRuleTags()
    expect(testRuleAgainstAllTags).toHaveBeenLastCalledWith(expect.any(Object), [])
    expect(api.tagTestResults.value).toEqual([])
  })

  it('preserves descendants identity when toggling its tag', () => {
    const saved = snapshot({ mode: 'descendants', code: 0, emissionRule: '101', collisionMode: 'fixed', collisionFixed: 1 })
    const { api, tags } = tagHarness({
      mode: ref('descendants'), emissionInputValue: ref('101'),
      collisionMode: ref('fixed'), collisionFixed: ref(1), captureRuleSnapshot: () => saved,
    })
    api.onToggleTag('descendants')
    expect(tags.toggleTagOnRule).toHaveBeenCalledWith('descendants', {
      stateCount: 2, mode: 'descendants', code: 0, localRule: '', emissionRule: '101', collisionMode: 'fixed', collisionFixed: 1,
    }, saved)
  })

  it.each([5, 7])('includes nondefault neighborhood and depth in tag identity (n=%i)', (neighborhood) => {
    const saved = snapshot({ neighborhood, depth: 2 })
    const { api, tags } = tagHarness({ neighborhood: ref(neighborhood), depth: ref(2), captureRuleSnapshot: () => saved })
    api.onToggleTag('deep')
    expect(tags.toggleTagOnRule).toHaveBeenCalledWith('deep', {
      stateCount: 2, mode: 'totalistic', code: 6, localRule: '', neighborhood, depth: 2,
    }, saved)
  })

  it.each([
    ['totalistic', '2|totalistic|6'],
    ['local', '2|local|01101001'],
  ] as const)('keeps the legacy 3/1 signature and finds existing %s tags', (mode, signature) => {
    const { api, deps, tags } = tagHarness({ mode: ref(mode) })
    vi.mocked(deps.tags.tagsForRule).mockImplementation((parts) => signatureOf(parts) === signature ? ['legacy'] : [])
    expect(api.currentRuleTags.value).toEqual(['legacy'])
    api.onToggleTag('legacy')
    expect(signatureOf(tags.toggleTagOnRule.mock.calls[0]![1])).toBe(signature)
  })

  it('reacts to all rule identity fields, reading random options only in local mode', () => {
    const { api, deps } = tagHarness()
    vi.mocked(deps.tags.tagsForRule).mockImplementation((parts) => [signatureOf(parts)])
    expect(api.currentRuleTags.value).toEqual(['2|totalistic|6'])
    deps.neighborhood.value = 5
    expect(api.currentRuleTags.value).toEqual(['2|totalistic|6|5|1'])
    deps.depth.value = 2
    expect(api.currentRuleTags.value).toEqual(['2|totalistic|6|5|2'])
    deps.mode.value = 'local'
    expect(api.currentRuleTags.value).toEqual(['2|local|01101001|5|2'])
    deps.neighborhood.value = 7
    expect(api.currentRuleTags.value).toEqual(['2|local|01101001|7|2'])
    deps.mode.value = 'descendants'
    expect(api.currentRuleTags.value).toEqual(['2|descendants|101|sum|1'])
    deps.emissionInputValue.value = '010'
    expect(api.currentRuleTags.value).toEqual(['2|descendants|010|sum|1'])
    deps.collisionMode.value = 'fixed'
    expect(api.currentRuleTags.value).toEqual(['2|descendants|010|fixed|1'])
    deps.collisionFixed.value = 0
    expect(api.currentRuleTags.value).toEqual(['2|descendants|010|fixed|0'])
    expect(deps.captureRuleSnapshot).toHaveBeenCalledTimes(2)
  })
})

describe('share link encoding and parsing', () => {
  it.each([
    shareState(),
    shareState({ mode: 'local', code: 0, localRule: '01110110', stochastic: { '7': '01', '2': '10' }, init: 'custom', seed: '101', noise: 0.125 }),
    shareState({ mode: 'descendants', code: 0, emissionRule: '101', collisionMode: 'fixed', collisionFixed: 0, energy: 17, init: 'random' }),
  ])('round-trips $mode with its mode-specific settings', (input) => {
    const encoded = encodeShareLink(input)
    expect(encoded.startsWith('#')).toBe(false)
    expect(parseShareLink(encoded)).toEqual({ kind: 'ok', state: input })
    expect(parseShareLink(`#${encoded}`)).toEqual({ kind: 'ok', state: input })
  })

  it.each(['', '#', '#  ', '#section', '#other=value'])('ignores empty or unrelated hash %j', (hash) => {
    expect(parseShareLink(hash)).toEqual({ kind: 'none' })
  })

  it.each([
    'v=2&s=2&m=local&r=0', 's=2&m=local&r=0', 'v=1&s=1&m=local&r=0',
    'v=1&s=2&m=unknown&r=0', 'v=1&s=2&m=local', 'v=1&s=2&m=local&r=256',
    'v=1&s=2&m=local&rule=2', 'v=1&s=2&m=local&r=%ZZ',
    'v=1&s=2&m=local&r=0&n=4', 'v=1&s=2&m=local&r=0&d=0',
    'v=1&s=2&m=local&r=0&w=5000&h=5000', 'v=1&s=2&m=local&r=0&noise=1.1',
    'v=1&s=2&m=local&r=0&st=8:01', 'v=1&s=2&m=descendants&e=101&c=fixed&f=2',
  ])('rejects malformed link %s without throwing', (hash) => {
    expect(parseShareLink(hash)).toEqual({ kind: 'invalid', error: expect.any(String) })
  })

  it.each([
    shareState({ mode: 'local', code: 0, neighborhood: 7, depth: 2, localRule: '1011'.repeat(4095) + '1000' }),
    shareState({ code: 0, neighborhood: 7, depth: 8, totalisticRule: '1'.repeat(54) + '000' }),
  ])('preserves long $mode rules exactly while trimming trailing zeros in the URL', (input) => {
    const encoded = encodeShareLink(input)
    const table = input.mode === 'local' ? input.localRule : input.totalisticRule
    expect(new URLSearchParams(encoded).get('rule')).toBe(table.replace(/0+$/, ''))
    expect(new URLSearchParams(encoded).has('r')).toBe(false)
    expect(parseShareLink(encoded)).toEqual({ kind: 'ok', state: input })
  })

  it('rejects a local digit table longer than the selected rule space', () => {
    expect(parseShareLink(`v=1&s=2&m=local&n=7&d=2&rule=${'1'.repeat(16385)}`)).toEqual({
      kind: 'invalid', error: expect.stringContaining('longer than 16384'),
    })
  })

  // Bug: caShareLink.ts:180. init=custom/seed='' must retain the empty seed,
  // but encoding substitutes '0'. Rendering changes from one live cell to none.
  it('preserves the empty custom seed during a round trip', () => {
    const input = shareState({ init: 'custom', seed: '' })
    expect(parseShareLink(encodeShareLink(input))).toEqual({ kind: 'ok', state: input })
  })
})

describe('useCaShareLink', () => {
  it('provides a reactive full URL without starting synchronization', async () => {
    const env = browser()
    const { api, state, apply } = shareHarness()
    expect(api.shareUrl.value).toBe(`https://example.test/ca/?view=wide#${encodeShareLink(state.value)}`)
    state.value.code = 9
    await nextTick()
    expect(api.hashBody.value).toContain('&r=9&')
    expect(api.shareUrl.value).toContain('&r=9&')
    vi.advanceTimersByTime(1000)
    expect(env.history.replaceState).not.toHaveBeenCalled()
    expect(apply).not.toHaveBeenCalled()
  })

  it('works without window and can start after a browser becomes available', () => {
    vi.stubGlobal('window', undefined)
    const { api } = shareHarness()
    expect(api.shareUrl.value).toBe(`#${api.hashBody.value}`)
    expect(() => api.start()).not.toThrow()
    const env = browser()
    api.start()
    expect(env.addEventListener).toHaveBeenCalledOnce()
  })

  it.each(['', '#section'])('leaves a clean or unrelated startup address %j alone', async (hash) => {
    const env = browser(hash)
    const { api, apply } = shareHarness()
    api.start()
    api.start()
    await nextTick()
    vi.advanceTimersByTime(1000)
    expect(env.addEventListener).toHaveBeenCalledExactlyOnceWith('hashchange', expect.any(Function))
    expect(env.history.replaceState).not.toHaveBeenCalled()
    expect(apply).not.toHaveBeenCalled()
    expect(api.linkWarning.value).toBe('')
  })

  it('applies startup and hashchange links without a redundant history write', async () => {
    const incoming = shareState({ code: 12 })
    const env = browser(`#${encodeShareLink(incoming)}`)
    const { api, state, apply } = shareHarness()
    api.start()
    expect(apply).toHaveBeenCalledExactlyOnceWith(incoming)
    expect(state.value).toEqual(incoming)
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(env.history.replaceState).not.toHaveBeenCalled()
    env.navigate(`#${encodeShareLink(shareState({ code: 3 }))}`)
    expect(state.value.code).toBe(3)
    env.navigate('')
    expect(apply).toHaveBeenCalledTimes(2)
  })

  it('does not reapply an equivalent link with different parameter order or omitted defaults', () => {
    browser('#m=totalistic&r=6&s=2&v=1')
    const { api, apply } = shareHarness()
    api.start()
    expect(apply).not.toHaveBeenCalled()
  })

  it('debounces edits for 300 ms, keeps the latest state and preserves history state', async () => {
    const env = browser()
    const { api, state } = shareHarness()
    api.start()
    state.value.code = 7
    await nextTick()
    vi.advanceTimersByTime(299)
    expect(env.history.replaceState).not.toHaveBeenCalled()
    state.value.code = 8
    await nextTick()
    vi.advanceTimersByTime(299)
    expect(env.history.replaceState).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(env.history.replaceState).toHaveBeenCalledExactlyOnceWith(env.history.state, '', `#${encodeShareLink(state.value)}`)
  })

  it('warns on malformed links, preserves them, and clears the warning for a valid link', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = browser('#v=99&s=2&m=local&r=0')
    const { api, apply } = shareHarness()
    api.start()
    expect(api.linkWarning.value).toContain('unsupported link version')
    expect(warn).toHaveBeenCalledOnce()
    expect(apply).not.toHaveBeenCalled()
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(env.history.replaceState).not.toHaveBeenCalled()
    env.navigate(`#${api.hashBody.value}`)
    expect(api.linkWarning.value).toBe('')
    expect(apply).not.toHaveBeenCalled()
  })

  it('clears an invalid-link warning when an edit writes a new link', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = browser('#v=99')
    const { api, state } = shareHarness()
    api.start()
    state.value.code = 10
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(api.linkWarning.value).toBe('')
    expect(env.location.hash).toBe(`#${api.hashBody.value}`)
  })

  it('reports apply failures and recovers on the next valid navigation', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = browser(`#${encodeShareLink(shareState({ code: 10 }))}`)
    const { api, apply, state } = shareHarness()
    const error = new Error('cannot apply')
    apply.mockImplementationOnce(() => { throw error })
    expect(() => api.start()).not.toThrow()
    expect(api.linkWarning.value).toBe('The rule link in the address could not be applied.')
    expect(warn).toHaveBeenCalledWith('[ca2026] could not apply rule link', error)
    env.navigate(`#${encodeShareLink(shareState({ code: 11 }))}`)
    expect(state.value.code).toBe(11)
    expect(api.linkWarning.value).toBe('')
  })

  it('catches history errors and permits a later write', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = browser()
    const error = new Error('history unavailable')
    env.history.replaceState.mockImplementationOnce(() => { throw error })
    const { api, state } = shareHarness()
    api.start()
    state.value.code = 7
    await nextTick()
    expect(() => vi.advanceTimersByTime(300)).not.toThrow()
    expect(warn).toHaveBeenCalledWith('[ca2026] could not update the address bar', error)
    state.value.code = 8
    await nextTick()
    vi.advanceTimersByTime(300)
    expect(env.location.hash).toBe(`#${api.hashBody.value}`)
  })

  it('unmount cancels pending writes, stops watching, and removes the exact listener', async () => {
    const env = browser()
    const { api, state, apply } = shareHarness()
    api.start()
    state.value.code = 9
    await nextTick()
    lifecycle.unmount.splice(0).forEach((callback) => callback())
    expect(env.removeEventListener).toHaveBeenCalledExactlyOnceWith('hashchange', env.addEventListener.mock.calls[0][1])
    vi.advanceTimersByTime(300)
    state.value.code = 10
    await nextTick()
    vi.advanceTimersByTime(300)
    env.navigate(`#${encodeShareLink(shareState({ code: 11 }))}`)
    expect(env.history.replaceState).not.toHaveBeenCalled()
    expect(apply).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
