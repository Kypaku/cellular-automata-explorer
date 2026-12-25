import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { useRuleTags } from '../src/composables/useRuleTags'
import { RULES_STORAGE_KEY, TAGS_STORAGE_KEY } from '../src/composables/useRuleTags.helpers'
import { storageWarning } from '../src/composables/useStorageWarning'
import { ANALYSIS_TAGS } from '../src/constants/ca'
import type { RuleParts, RuleSnapshot } from '../src/types/ca'

const parts = (overrides: Partial<RuleParts> = {}): RuleParts => ({
  stateCount: 2, mode: 'local', code: 0, localRule: '01111000', ...overrides,
})
const snapshot = (overrides: Partial<RuleSnapshot> = {}): RuleSnapshot => ({
  ...parts(), init: 'single', seed: '', height: 100, ...overrides,
})
const fileWith = (data: unknown): File => ({ text: async () => JSON.stringify(data) }) as File
const record = (overrides: Record<string, unknown> = {}) => ({
  id: 'saved', name: 'Saved rule', signature: '2|local|01111000',
  tags: ['first'], snapshot: snapshot(), createdAt: 123, ...overrides,
})

let stored: Map<string, string>
let storage: { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn> }
const scopes: ReturnType<typeof effectScope>[] = []
function createLibrary() {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(useRuleTags)!
}
function seedStorage(tags: unknown, rules: unknown) {
  stored.set(TAGS_STORAGE_KEY, JSON.stringify(tags))
  stored.set(RULES_STORAGE_KEY, JSON.stringify(rules))
}
function populate() {
  const library = createLibrary()
  library.addTag('first')
  library.addTag('second')
  for (const localRule of ['00000000', '01111000', '11111111']) {
    library.toggleTagOnRule('first', parts({ localRule }), snapshot({ localRule }))
  }
  library.selectTag('first')
  return library
}

beforeEach(() => {
  stored = new Map()
  storage = {
    getItem: vi.fn((key: string) => stored.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { stored.set(key, value) }),
  }
  vi.stubGlobal('localStorage', storage)
  storageWarning.value = null
})
afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  storageWarning.value = null
})

describe('useRuleTags: tags and rule records', () => {
  it('starts empty and safely ignores navigation and deletion on an empty library', () => {
    const lib = createLibrary()
    lib.next()
    lib.prev()
    lib.jumpTo(0)
    lib.deleteRule('missing')
    lib.deleteTag('missing')
    lib.clearTag('missing')
    expect(lib.tags).toEqual([])
    expect(lib.rules).toEqual([])
    expect(lib.tagsForRule(parts())).toEqual([])
    expect(lib.activeRule.value).toBeNull()
    expect(lib.activeTag.value).toBeNull()
    expect(lib.activeIndex.value).toBe(0)
    expect(lib.rulesForActiveTag.value).toEqual([])
    expect(lib.tagCounts.value).toEqual({})
    expect(lib.navStatusText.value).toBe('')
  })

  it('trims names, ignores blanks/duplicates and preserves insertion order and case', () => {
    const lib = createLibrary()
    for (const tag of ['', '  ', ' second ', 'first', 'second', 'First']) lib.addTag(tag)
    expect(lib.tags).toEqual(['second', 'first', 'First'])
    expect(lib.tagCounts.value).toEqual({ second: 0, first: 0, First: 0 })
  })

  it('renames a tag in place in every rule and the active selection', () => {
    const lib = populate()
    lib.toggleTagOnRule('second', parts(), snapshot())
    lib.jumpTo(1)
    lib.renameTag('first', ' renamed ')
    expect(lib.tags).toEqual(['renamed', 'second'])
    expect(lib.rules.map(rule => rule.tags)).toEqual([['renamed'], ['renamed', 'second'], ['renamed']])
    expect(lib.activeTag.value).toBe('renamed')
    expect(lib.activeIndex.value).toBe(1)
    expect(lib.tagCounts.value).toEqual({ renamed: 3, second: 1 })
  })

  it.each(['', '  ', 'first', 'second'])('ignores invalid or conflicting rename to %j', name => {
    const lib = populate()
    const before = JSON.stringify(lib.rules)
    lib.renameTag('first', name)
    lib.renameTag('missing', 'new')
    expect(lib.tags).toEqual(['first', 'second'])
    expect(JSON.stringify(lib.rules)).toBe(before)
    expect(lib.activeTag.value).toBe('first')
  })

  it('deletes a tag from all records, keeps untagged records and resets its selection', () => {
    const lib = populate()
    lib.toggleTagOnRule('second', parts(), snapshot())
    lib.jumpTo(2)
    lib.deleteTag('first')
    expect(lib.tags).toEqual(['second'])
    expect(lib.rules.map(rule => rule.tags)).toEqual([[], ['second'], []])
    expect(lib.activeTag.value).toBeNull()
    expect(lib.activeIndex.value).toBe(0)
    expect(lib.tagCounts.value).toEqual({ second: 1 })
  })

  it('preserves the active selection when deleting an unrelated tag', () => {
    const lib = populate()
    lib.jumpTo(1)
    lib.deleteTag('second')
    expect(lib.activeTag.value).toBe('first')
    expect(lib.navStatusText.value).toBe('2/3')
  })

  it('reuses the saved record after its only tag was deleted and the library reloaded', async () => {
    const lib = createLibrary()
    lib.addTag('X')
    lib.toggleTagOnRule('X', parts(), snapshot())
    const id = lib.rules[0].id
    lib.deleteTag('X')
    await nextTick()

    const restored = createLibrary()
    expect(restored.tags).toEqual([])
    expect(restored.rules).toHaveLength(1)
    expect(restored.rules[0]).toMatchObject({ id, tags: [], snapshot: snapshot() })
    restored.addTag('Y')
    restored.toggleTagOnRule('Y', parts(), snapshot())
    restored.selectTag('Y')
    expect(restored.rules).toHaveLength(1)
    expect(restored.activeRule.value?.id).toBe(id)
  })

  it('ignores unknown tags when toggling a rule', () => {
    const lib = createLibrary()
    lib.toggleTagOnRule('missing', parts(), snapshot())
    expect(lib.rules).toEqual([])
    expect(lib.tags).toEqual([])
  })

  it('creates metadata, appends tags, refreshes snapshots and removes the last-tag record', () => {
    vi.spyOn(Date, 'now').mockReturnValue(123456)
    const lib = createLibrary()
    lib.addTag('first')
    lib.addTag('second')
    lib.toggleTagOnRule('first', parts(), snapshot())
    expect(lib.rules[0]).toEqual({
      id: expect.any(String), name: '2 states, local 01111000', signature: '2|local|01111000',
      tags: ['first'], snapshot: snapshot(), createdAt: 123456,
    })
    const id = lib.rules[0].id
    const changed = snapshot({ init: 'custom', seed: '101', height: 200 })
    lib.toggleTagOnRule('second', parts(), changed)
    expect(lib.rules).toHaveLength(1)
    expect(lib.rules[0].id).toBe(id)
    expect(lib.tagsForRule(parts())).toEqual(['first', 'second'])
    expect(lib.rules[0].snapshot).toEqual(changed)
    lib.toggleTagOnRule('first', parts(), snapshot())
    expect(lib.rules[0].tags).toEqual(['second'])
    expect(lib.rules[0].snapshot).toEqual(changed)
    lib.toggleTagOnRule('second', parts(), snapshot())
    expect(lib.rules).toEqual([])
    expect(lib.tags).toEqual(['first', 'second'])
    expect(lib.tagCounts.value).toEqual({ first: 0, second: 0 })
  })

  it.each([
    { input: parts({ mode: 'totalistic', code: 6 }), signature: '2|totalistic|6', name: '2 states, totalistic 6' },
    { input: parts({ mode: 'totalistic', totalisticRule: '1'.repeat(54) }), signature: '2|totalistic|18014398509481983', name: '2 states, totalistic 18014398509481983' },
    { input: parts({ neighborhood: 5, depth: 2 }), signature: '2|local|01111000|5|2', name: '2 states, local 01111000, 5 cells x 2 rows' },
    { input: parts({ mode: 'descendants' }), signature: '2|descendants||sum|0', name: '2 states, descendants  (sum)' },
    { input: parts({ mode: 'descendants', emissionRule: '101', collisionMode: 'fixed', collisionFixed: 1 }), signature: '2|descendants|101|fixed|1', name: '2 states, descendants 101 (fixed 1)' },
  ])('derives identity and default name for $signature', ({ input, signature, name }) => {
    const lib = createLibrary()
    lib.applyOrthogonalTag('test', true, input, snapshot(input))
    expect(lib.rules[0]).toMatchObject({ signature, name, snapshot: snapshot(input) })
    expect(lib.tagsForRule(input)).toEqual(['test'])
  })

  it('uses classic default shape for identity and distinguishes different rule shapes/states', () => {
    const lib = createLibrary()
    lib.applyOrthogonalTag('test', true, parts(), snapshot())
    expect(lib.tagsForRule(parts({ neighborhood: 3, depth: 1, code: 99 }))).toEqual(['test'])
    for (const input of [parts({ stateCount: 3 }), parts({ depth: 2 }), parts({ neighborhood: 5 }), parts({ localRule: '' })]) {
      expect(lib.tagsForRule(input)).toEqual([])
      lib.applyOrthogonalTag('test', true, input, snapshot(input))
    }
    expect(lib.rules).toHaveLength(5)
    expect(new Set(lib.rules.map(rule => rule.id)).size).toBe(5)
  })
})

describe('useRuleTags: automatic and orthogonal tags', () => {
  it('keeps a single analysis class when a registered class is toggled manually', () => {
    const lib = createLibrary()
    const { FIXED, CHAOTIC } = ANALYSIS_TAGS
    lib.applyAnalysisTag(CHAOTIC, parts(), snapshot())
    lib.applyAnalysisTag(FIXED, parts(), snapshot())
    expect(lib.tagsForRule(parts())).toEqual([FIXED])

    lib.toggleTagOnRule(CHAOTIC, parts(), snapshot())
    expect([[FIXED], [CHAOTIC]]).toContainEqual(lib.tagsForRule(parts()))
  })

  it.each(Object.values(ANALYSIS_TAGS))('registers analysis class %s and does not duplicate it', tag => {
    const lib = createLibrary()
    lib.applyAnalysisTag(tag, parts(), snapshot())
    lib.applyAnalysisTag(tag, parts(), snapshot({ height: 200 }))
    expect(lib.tags).toEqual([tag])
    expect(lib.rules).toHaveLength(1)
    expect(lib.rules[0].tags).toEqual([tag])
    expect(lib.rules[0].snapshot.height).toBe(200)
    expect(lib.tagCounts.value).toEqual({ [tag]: 1 })
  })

  it('replaces all previous classes, keeps other tag order and appends the new class', () => {
    seedStorage(['first', 'Dead', 'Fields', 'Fixed', 'second'], [record({ tags: ['first', 'Dead', 'Fields', 'Fixed', 'second'] })])
    const lib = createLibrary()
    lib.applyAnalysisTag('Complex', parts(), snapshot({ height: 300 }))
    expect(lib.tags).toEqual(['first', 'Dead', 'Fields', 'Fixed', 'second', 'Complex'])
    expect(lib.rules[0]).toMatchObject({ id: 'saved', createdAt: 123, name: 'Saved rule', tags: ['first', 'Fields', 'second', 'Complex'] })
    expect(lib.rules[0].snapshot.height).toBe(300)
    expect(lib.tagCounts.value).toEqual({ first: 1, Dead: 0, Fields: 1, Fixed: 0, second: 1, Complex: 1 })
  })

  it.each(['', ' Dead ', 'dead', 'Fields', 'custom'])('rejects non-class analysis tag %j', tag => {
    const lib = createLibrary()
    lib.applyAnalysisTag(tag, parts(), snapshot())
    expect(lib.tags).toEqual([])
    expect(lib.rules).toEqual([])
  })

  it('replaces the class Stable of libraries saved by older versions', () => {
    const lib = createLibrary()
    lib.applyOrthogonalTag('Stable', true, parts(), snapshot())
    lib.applyAnalysisTag('Periodic', parts(), snapshot())
    expect(lib.tagsForRule(parts())).toEqual(['Periodic'])
  })

  it('allows orthogonal tags to coexist, trims custom names and removes only the requested tag', () => {
    const lib = createLibrary()
    lib.applyAnalysisTag('Periodic', parts(), snapshot())
    for (const tag of ['Fields', 'Gliders', 'customSearch', 'NoLines', 'NoChaos', ' custom ']) {
      lib.applyOrthogonalTag(tag, true, parts(), snapshot())
    }
    const expected = ['Periodic', 'Fields', 'Gliders', 'customSearch', 'NoLines', 'NoChaos', 'custom']
    expect(lib.tags).toEqual(expected)
    expect(lib.tagsForRule(parts())).toEqual(expected)
    lib.applyOrthogonalTag(' Fields ', true, parts(), snapshot({ height: 200 }))
    expect(lib.tagsForRule(parts())).toEqual(expected)
    expect(lib.rules[0].snapshot.height).toBe(200)
    lib.applyOrthogonalTag('Gliders', false, parts(), snapshot({ height: 300 }))
    expect(lib.tagsForRule(parts())).toEqual(expected.filter(tag => tag !== 'Gliders'))
    expect(lib.rules[0].snapshot.height).toBe(300)
    expect(lib.tagCounts.value.Gliders).toBe(0)
  })

  it('ignores empty orthogonal names and inactive absent rules; drops the last-tag record', () => {
    const lib = createLibrary()
    for (const tag of ['', '  ']) lib.applyOrthogonalTag(tag, true, parts(), snapshot())
    lib.applyOrthogonalTag('absent', false, parts(), snapshot())
    expect(lib.tags).toEqual([])
    expect(lib.rules).toEqual([])
    lib.applyOrthogonalTag('custom', true, parts(), snapshot())
    lib.applyOrthogonalTag('absent', false, parts(), snapshot({ height: 250 }))
    expect(lib.tags).toEqual(['custom'])
    expect(lib.rules[0].tags).toEqual(['custom'])
    expect(lib.rules[0].snapshot.height).toBe(250)
    lib.applyOrthogonalTag('custom', false, parts(), snapshot())
    expect(lib.rules).toEqual([])
    expect(lib.tags).toEqual(['custom'])
  })

  it('clearTag removes matching assignments and empty records, preserving registration and other tags', () => {
    const lib = populate()
    lib.applyOrthogonalTag('second', true, parts(), snapshot())
    lib.applyOrthogonalTag('second', true, parts({ localRule: '10000000' }), snapshot())
    lib.jumpTo(2)
    lib.clearTag('first')
    expect(lib.tags).toEqual(['first', 'second'])
    expect(lib.rules.map(rule => rule.tags)).toEqual([['second'], ['second']])
    expect(lib.tagCounts.value).toEqual({ first: 0, second: 2 })
    expect(lib.activeTag.value).toBe('first')
    expect(lib.activeIndex.value).toBe(0)
    expect(lib.navStatusText.value).toBe('no rules with this tag')
    lib.clearTag('missing')
    expect(lib.rules).toHaveLength(2)
  })
})

describe('useRuleTags: navigation', () => {
  it('filters in rule order, wraps both ways and rejects out-of-range jumps', () => {
    const lib = populate()
    lib.applyOrthogonalTag('second', true, parts({ localRule: '10000000' }), snapshot())
    expect(lib.rulesForActiveTag.value.map(rule => rule.snapshot.localRule)).toEqual(['00000000', '01111000', '11111111'])
    expect(lib.activeRule.value).toEqual(lib.rules[0])
    lib.prev()
    expect(lib.navStatusText.value).toBe('3/3')
    lib.next()
    expect(lib.navStatusText.value).toBe('1/3')
    lib.jumpTo(1)
    for (const index of [-1, 3, Infinity, NaN]) lib.jumpTo(index)
    expect(lib.activeRule.value).toEqual(lib.rules[1])
    expect(lib.navStatusText.value).toBe('2/3')
  })

  it('toggles selection, resets on switching/closing and handles an empty tag', () => {
    const lib = populate()
    lib.jumpTo(2)
    lib.selectTag('second')
    lib.next()
    lib.prev()
    expect(lib.activeIndex.value).toBe(0)
    expect(lib.activeRule.value).toBeNull()
    expect(lib.navStatusText.value).toBe('no rules with this tag')
    lib.selectTag('second')
    expect(lib.activeTag.value).toBeNull()
    expect(lib.navStatusText.value).toBe('')
    lib.selectTag('first')
    lib.jumpTo(2)
    lib.closeBrowse()
    expect(lib.activeTag.value).toBeNull()
    expect(lib.activeIndex.value).toBe(0)
    expect(lib.rulesForActiveTag.value).toEqual([])
  })

  it('clamps the active index when deleting the last selected rule and eventually empties the list', () => {
    const lib = populate()
    lib.jumpTo(2)
    lib.deleteRule(lib.rules[2].id)
    expect(lib.activeIndex.value).toBe(1)
    expect(lib.navStatusText.value).toBe('2/2')
    lib.deleteRule('missing')
    expect(lib.rules).toHaveLength(2)
    lib.deleteRule(lib.rules[1].id)
    lib.deleteRule(lib.rules[0].id)
    expect(lib.activeIndex.value).toBe(0)
    expect(lib.activeRule.value).toBeNull()
    expect(lib.navStatusText.value).toBe('no rules with this tag')
  })

  it('keeps a valid index when deleting a later rule', () => {
    const lib = populate()
    lib.deleteRule(lib.rules[2].id)
    expect(lib.activeIndex.value).toBe(0)
    expect(lib.activeRule.value).toEqual(lib.rules[0])
  })

  // Was a bug (found by Codex, cx003): removing rule 3/3 left index 2,
  // activeRule null and status 3/2; expected index 1, the second rule and 2/2.
  it('clamps navigation after toggling off the last selected rule tag', () => {
    const lib = populate()
    lib.jumpTo(2)
    lib.toggleTagOnRule('first', parts({ localRule: '11111111' }), snapshot())
    expect(lib.activeIndex.value).toBe(1)
    expect(lib.activeRule.value).toEqual(lib.rules[1])
    expect(lib.navStatusText.value).toBe('2/2')
  })
})

describe('useRuleTags: storage and import', () => {
  it.each(['{broken', 'null', '{}', '42', '"text"'])('falls back to empty arrays for stored %s', raw => {
    stored.set(TAGS_STORAGE_KEY, raw)
    stored.set(RULES_STORAGE_KEY, raw)
    const lib = createLibrary()
    expect(lib.tags).toEqual([])
    expect(lib.rules).toEqual([])
  })

  it('survives unavailable storage', () => {
    storage.getItem.mockImplementation(() => { throw new Error('blocked') })
    const lib = createLibrary()
    expect(lib.tags).toEqual([])
    expect(lib.rules).toEqual([])
  })

  it('normalizes stored entries, filters nonstrings and preserves valid metadata/order', () => {
    vi.spyOn(Date, 'now').mockReturnValue(456)
    seedStorage(['second', 1, null, 'first'], [null, 5, {}, record(), record({ id: 1, name: ' ', signature: 2, tags: ['second', 3], createdAt: 'bad' }), record({ tags: null })])
    const lib = createLibrary()
    expect(lib.tags).toEqual(['second', 'first'])
    expect(lib.rules).toHaveLength(3)
    expect(lib.rules[0]).toEqual(record())
    expect(lib.rules[1]).toEqual({ id: expect.any(String), name: 'rule', signature: null, tags: ['second'], snapshot: snapshot(), createdAt: 456 })
    expect(lib.rules[2].tags).toEqual([])
    expect(lib.tagCounts.value).toEqual({ second: 1, first: 1 })
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('persists deep mutations after Vue flush and reloads the same library', async () => {
    const lib = populate()
    lib.renameTag('first', 'renamed')
    lib.rules[0].name = 'Edited'
    lib.rules[0].snapshot.height = 777
    await nextTick()
    expect(JSON.parse(stored.get(TAGS_STORAGE_KEY)!)).toEqual(['renamed', 'second'])
    expect(JSON.parse(stored.get(RULES_STORAGE_KEY)!)).toEqual(lib.rules)
    const restored = createLibrary()
    expect(restored.tags).toEqual(lib.tags)
    expect(restored.rules).toEqual(lib.rules)
    expect(restored.activeTag.value).toBeNull()
    lib.clearTag('renamed')
    await nextTick()
    expect(JSON.parse(stored.get(RULES_STORAGE_KEY)!)).toEqual([])
  })

  it('keeps in-memory changes on storage failure and saves after recovery', async () => {
    const lib = createLibrary()
    storage.setItem.mockImplementation(() => { throw new DOMException('quota', 'QuotaExceededError') })
    lib.applyOrthogonalTag('first', true, parts(), snapshot())
    await nextTick()
    expect(lib.rules).toHaveLength(1)
    expect(storageWarning.value).toContain('storage is full')
    expect(stored.size).toBe(0)
    storage.setItem.mockImplementation((key: string, value: string) => { stored.set(key, value) })
    lib.renameTag('first', 'recovered')
    await nextTick()
    expect(storageWarning.value).toBeNull()
    expect(JSON.parse(stored.get(RULES_STORAGE_KEY)!)[0].tags).toEqual(['recovered'])
  })

  it.each([null, undefined])('ignores missing import file %s', async file => {
    const lib = populate()
    expect(await lib.importFromFile(file)).toBe(false)
    expect(lib.rules).toHaveLength(3)
    expect(lib.activeTag.value).toBe('first')
  })

  it.each(['{broken', 'null', 'false', '42', '"text"', '{}', '{"tags":null,"rules":"wrong"}'])('rejects invalid imported data %s without changing state', async raw => {
    const lib = populate()
    lib.jumpTo(2)
    const before = JSON.stringify(lib.rules)
    expect(await lib.importFromFile({ text: async () => raw } as File)).toBe(false)
    expect(JSON.stringify(lib.rules)).toBe(before)
    expect(lib.tags).toEqual(['first', 'second'])
    expect(lib.activeIndex.value).toBe(2)
    expect(lib.activeTag.value).toBe('first')
  })

  it('handles file read failure without changing the library', async () => {
    const lib = populate()
    expect(await lib.importFromFile({ text: async (): Promise<string> => { throw new Error('read failed') } } as File)).toBe(false)
    expect(lib.rules).toHaveLength(3)
  })

  it('replaces imported state, deduplicates registered tags and filters dangling rule tags', async () => {
    const lib = populate()
    lib.jumpTo(2)
    expect(await lib.importFromFile(fileWith({
      tags: ['second', 7, 'first', 'second'],
      rules: [null, {}, record({ tags: ['first', 'missing', 'second', 8] }), record({ id: 'untagged', tags: ['missing'] })],
    }))).toBe(true)
    expect(lib.tags).toEqual(['second', 'first'])
    expect(lib.rules.map(rule => rule.tags)).toEqual([['first', 'second'], []])
    expect(lib.activeTag.value).toBeNull()
    expect(lib.activeIndex.value).toBe(0)
    await nextTick()
    expect(JSON.parse(stored.get(RULES_STORAGE_KEY)!)).toEqual(lib.rules)
  })

  it('normalizes imported tag names in the registry and on the saved rule', async () => {
    const lib = createLibrary()
    const file = fileWith({
      tags: ['', '  ', 'a', 'a '],
      rules: [record({ tags: ['', '  ', 'a '] })],
    })
    expect(await lib.importFromFile(file)).toBe(true)
    expect.soft(lib.tags).toEqual(['a'])
    expect(lib.tagsForRule(parts())).toEqual(['a'])
  })

  it.each([{ tags: [], rules: [] }])('accepts an explicitly empty library in import %j', async payload => {
    const lib = populate()
    expect(await lib.importFromFile(fileWith(payload))).toBe(true)
    expect(lib.tags).toEqual([])
    expect(lib.rules).toEqual([])
  })

  // Was a bug (found by Codex, cx003): with one __proto__-tagged rule the count was
  // Object.prototype instead of 1, because counts is a plain object.
  it('counts a tag named __proto__ as an ordinary user tag', () => {
    const lib = createLibrary()
    lib.applyOrthogonalTag('__proto__', true, parts(), snapshot())
    expect(lib.tagCounts.value['__proto__']).toBe(1)
  })
})

describe('useRuleTags: export', () => {
  function browser(promptResult: string | null) {
    const prompt = vi.fn(() => promptResult)
    const link = { href: '', download: '', click: vi.fn() }
    const createElement = vi.fn(() => link)
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:test')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('window', { prompt })
    vi.stubGlobal('document', { createElement })
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    return { prompt, link, createElement, createObjectURL, revokeObjectURL }
  }

  it.each([
    [' My rules / 2026 ', 'My-rules-2026.json'],
    ['rules.JSON', 'rules.JSON'],
    [' --- ', 'ca-rule-tags.json'],
    ['', 'ca-rule-tags.json'],
  ])('sanitizes export name %j to %s and downloads the complete JSON payload', async (entered, expected) => {
    const lib = populate()
    const api = browser(entered)
    lib.exportToFile()
    expect(api.prompt).toHaveBeenCalledWith('File name for the exported tags/rules:', 'ca-rule-tags')
    expect(api.createElement).toHaveBeenCalledWith('a')
    expect(api.link.download).toBe(expected)
    expect(api.link.href).toBe('blob:test')
    expect(api.link.click).toHaveBeenCalledOnce()
    expect(api.revokeObjectURL).toHaveBeenCalledWith('blob:test')
    const blob = api.createObjectURL.mock.calls[0][0] as unknown as Blob
    expect(blob.type).toBe('application/json')
    const data = JSON.parse(await blob.text())
    expect(data).toEqual({ tags: [...lib.tags], rules: JSON.parse(JSON.stringify(lib.rules)) })
    const restored = createLibrary()
    expect(await restored.importFromFile(fileWith(data))).toBe(true)
    expect(restored.rules).toEqual(lib.rules)
  })

  it('does nothing when the export prompt is cancelled', () => {
    const lib = createLibrary()
    const api = browser(null)
    lib.exportToFile()
    expect(api.createObjectURL).not.toHaveBeenCalled()
    expect(api.createElement).not.toHaveBeenCalled()
    expect(api.revokeObjectURL).not.toHaveBeenCalled()
  })

  it('uses the default export name without window', () => {
    const lib = createLibrary()
    const api = browser('ignored')
    vi.stubGlobal('window', undefined)
    lib.exportToFile()
    expect(api.prompt).not.toHaveBeenCalled()
    expect(api.link.download).toBe('ca-rule-tags.json')
  })
})
