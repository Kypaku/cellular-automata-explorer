import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import ts from 'typescript'
import * as constants from '../src/constants/ca'
import * as math from '../src/utils/caMath'
import * as targetTag from '../src/utils/targetTag'
import * as customSearch from '../src/utils/analysis/customSearch'
import * as storageWarning from '../src/composables/useStorageWarning'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { useRuleTags } from '../src/composables/useRuleTags'
import { loadJSON, saveJSON, RULES_STORAGE_KEY, TAGS_STORAGE_KEY } from '../src/composables/useRuleTags.helpers'
import { buildRuleJson, parseRuleJson, parseRuleJsonPatch, RULE_JSON_MAX_ENTRIES } from '../src/utils/caRuleJson'
import { encodeShareLink, parseShareLink, SHARE_LINK_LIMITS } from '../src/utils/caShareLink'
import type { ShareLinkState } from '../src/utils/caShareLink'
import type { CustomPattern, RuleSnapshot } from '../src/types/ca'

// No Math.random: a failure reports the seed, iteration and complete input.
const SEEDS = [0xc021, 0x20261104, 0x5eed]
const CASES = 120
function generator(seed: number) {
  let word = seed >>> 0
  const next = () => {
    word ^= word << 13
    word ^= word >>> 17
    word ^= word << 5
    return word >>> 0
  }
  const int = (min: number, max: number) => min + next() % (max - min + 1)
  const pick = <T,>(values: readonly T[]): T => values[int(0, values.length - 1)]
  const digits = (states: number, length: number) =>
    Array.from({ length }, () => int(0, states - 1).toString(36)).join('')
  return { int, pick, digits }
}
type Random = ReturnType<typeof generator>
const diagnostic = (seed: number, index: number, input: unknown) =>
  `seed=0x${seed.toString(16)}, case=${index}, input=${JSON.stringify(input)}`

function baseState(patch: Partial<ShareLinkState> = {}): ShareLinkState {
  return {
    stateCount: 2, mode: 'totalistic', neighborhood: 3, depth: 1, code: 0,
    totalisticRule: '', localRule: '', stochastic: null, emissionRule: '',
    collisionMode: 'sum', collisionFixed: 1, energy: null,
    init: 'single', seed: '', width: 11, height: 40, noise: 0, ...patch,
  }
}

function randomState(rng: Random): ShareLinkState {
  const state = baseState({
    stateCount: rng.int(2, math.MAX_STATE_COUNT),
    mode: rng.pick(['totalistic', 'local', 'descendants'] as const),
    neighborhood: rng.pick([3, 5, 7]), depth: rng.int(1, math.MAX_DEPTH),
    init: rng.pick(['single', 'random', 'custom'] as const),
    width: rng.int(11, 5000), noise: rng.pick([0, 1, 0.001, Number.MIN_VALUE, rng.int(0, 1000000) / 1000000]),
  })
  state.height = rng.int(40, Math.min(5000, Math.floor(SHARE_LINK_LIMITS.maxCells / state.width)))
  if (state.init === 'custom') state.seed = rng.digits(state.stateCount, rng.int(0, Math.min(state.width, 64)))
  const config = math.getConfig(state.stateCount, state.neighborhood, state.depth)
  if (state.mode === 'totalistic') {
    const table = rng.digits(state.stateCount, config.totalisticDigits)
    // Independent base-N accumulation, rather than encode/decode as the oracle.
    if (math.totalisticCodeExceedsSafeInteger(state.stateCount, state.neighborhood, state.depth)) {
      state.totalisticRule = table
    } else {
      state.code = [...table].reverse().reduce((value, digit) => value * state.stateCount + parseInt(digit, 36), 0)
    }
  } else if (state.mode === 'local') {
    const prefix = rng.digits(state.stateCount, Math.min(64, config.localDigits))
    // Large tables have implicit zero tails; the URL intentionally omits those.
    state.localRule = math.canMaterializeLocal(config)
      ? prefix.padEnd(config.localDigits, '0') : prefix.replace(/0+$/, '') || '0'
    if (rng.int(0, 1)) {
      const index = rng.int(0, state.localRule.length - 1)
      const first = state.localRule[index]
      state.stochastic = { [index]: first + ((parseInt(first, 36) + 1) % state.stateCount).toString(36) }
    }
  } else {
    // These controls are not used or transported in descendants mode.
    state.neighborhood = 3
    state.depth = 1
    state.emissionRule = rng.digits(state.stateCount, 3 * (state.stateCount - 1))
    state.collisionMode = rng.pick(['sum', 'random', 'fixed'] as const)
    if (state.collisionMode === 'fixed') state.collisionFixed = rng.int(0, state.stateCount - 1)
    state.energy = rng.pick([null, 1, SHARE_LINK_LIMITS.maxInitialEnergy, rng.int(1, 1000000)])
  }
  return state
}

let stored: Map<string, string>
const scopes: ReturnType<typeof vue.effectScope>[] = []
function scoped<T>(factory: () => T): T {
  const scope = vue.effectScope()
  scopes.push(scope)
  return scope.run(factory)!
}
beforeEach(() => {
  stored = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, String(value)) },
    removeItem: (key: string) => { stored.delete(key) },
    clear: () => stored.clear(),
  })
  storageWarning.storageWarning.value = null
})
afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  storageWarning.storageWarning.value = null
})

// Execute the real SFC setup without a browser/test-utils dependency. Vue's
// compiler exposes script bindings; only unused child UI components are stubs.
// Persistence, normalization, imports and watchers are production code.
interface PatternPanel {
  patterns: CustomPattern[]
  savePatternsToFile: () => void
  onFileChosen: (event: Event) => Promise<void>
  loadError: { value: string }
}
function compilePatternPanel(): () => PatternPanel {
  const filename = 'CustomSearchPanel.vue'
  const source = readFileSync(new URL('../src/components/ca/CustomSearchPanel.vue', import.meta.url), 'utf8')
  const { descriptor } = parse(source, { filename })
  const script = compileScript(descriptor, { id: 'cx021', inlineTemplate: false })
  const compiled = ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const modules: Record<string, unknown> = {
    vue, '../../constants/ca': constants, '../../utils/caMath': math,
    '../../utils/targetTag': targetTag, '../../composables/useStorageWarning': storageWarning,
    '../../utils/analysis/customSearch': customSearch,
  }
  const exported: { default?: { setup: (props: unknown, context: unknown) => PatternPanel } } = {}
  new Function('require', 'exports', compiled.outputText)((name: string) => {
    if (name in modules) return modules[name]
    if (name.endsWith('.vue')) return { default: {} }
    throw new Error(`Unexpected SFC import: ${name}`)
  }, exported)
  return () => exported.default!.setup({
    stateCount: 36, mode: 'local', tags: [], tagCounts: {}, rules: [],
    codeMax: 255, running: false, done: 0, total: 0, progress: 0, currentCode: 0, found: 0,
  }, { expose: () => {}, emit: () => {} })
}
const createPatternPanel = compilePatternPanel()

function downloadCapture() {
  const blobs: Blob[] = []
  vi.stubGlobal('window', { prompt: () => 'cx021' })
  vi.stubGlobal('document', { createElement: () => ({ href: '', download: '', click: () => {} }) })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => { blobs.push(blob as Blob); return 'blob:cx021' })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  return blobs
}
const fileWithText = (text: string) => ({ text: async () => text }) as File

describe('cx021: seeded share-link round trips', () => {
  it.each(SEEDS)('preserves 120 canonical states and applies parsed links (seed %i)', seed => {
    const rng = generator(seed)
    const ca = useCellularAutomaton()
    for (let i = 0; i < CASES; i++) {
      const state = randomState(rng)
      const hash = encodeShareLink(state)
      const message = diagnostic(seed, i, state)
      const parsed = parseShareLink(i % 2 ? '#' + hash : hash)
      expect(parsed, message).toEqual({ kind: 'ok', state })
      if (parsed.kind !== 'ok') throw new Error(message)
      expect(encodeShareLink(parsed.state), message).toBe(hash)
      ca.applyShareState(parsed.state)
      expect(ca.shareState.value, message).toEqual(state)
    }
  })

  it('covers numeric extrema, zero/max rules, empty custom seed and the 2M-cell boundary', () => {
    const states: ShareLinkState[] = []
    for (const stateCount of [2, math.MAX_STATE_COUNT]) {
      for (const neighborhood of [3, 7]) {
        for (const depth of [1, math.MAX_DEPTH]) {
          const config = math.getConfig(stateCount, neighborhood, depth)
          for (const digit of ['0', (stateCount - 1).toString(36)]) {
            const totalisticRule = digit.repeat(config.totalisticDigits)
            const huge = math.totalisticCodeExceedsSafeInteger(stateCount, neighborhood, depth)
            states.push(baseState({ stateCount, neighborhood, depth, totalisticRule: huge ? totalisticRule : '',
              code: huge ? 0 : digit === '0' ? 0 : config.totalisticMax, init: 'custom' }))
          }
        }
      }
    }
    for (const [width, height] of [[11, 40], [5000, 40], [11, 5000], [400, 5000], [5000, 400]]) {
      states.push(baseState({ width, height, init: 'custom', seed: '1'.repeat(width), noise: 1 }))
    }
    for (const state of states) expect(parseShareLink(encodeShareLink(state)), JSON.stringify(state)).toEqual({ kind: 'ok', state })
    expect(parseShareLink(encodeShareLink(baseState({ width: 5000, height: 401 }))).kind).toBe('invalid')
  })

  it('preserves short huge local rules semantically when zero tails are omitted', () => {
    for (const localRule of ['', '0', '000', '10', '1000']) {
      const input = baseState({ mode: 'local', stateCount: 36, neighborhood: 7, depth: 8, localRule })
      const parsed = parseShareLink(encodeShareLink(input))
      expect(parsed.kind).toBe('ok')
      if (parsed.kind === 'ok') expect(parsed.state.localRule.padEnd(4, '0')).toBe(localRule.padEnd(4, '0'))
    }
  })

  it('round-trips all 256 elementary rules and safe ternary code extrema', () => {
    for (const stateCount of [2, 3]) {
      const count = stateCount ** 3
      const codes = stateCount === 2 ? Array.from({ length: 256 }, (_, i) => i) : [0, 1, 3 ** 27 - 2, 3 ** 27 - 1]
      for (const code of codes) {
        let remaining = BigInt(code)
        let localRule = ''
        for (let i = 0; i < count; i++) {
          localRule += String(remaining % BigInt(stateCount))
          remaining /= BigInt(stateCount)
        }
        const input = baseState({ stateCount, mode: 'local', localRule })
        expect(parseShareLink(encodeShareLink(input)), `states=${stateCount}, code=${code}`).toEqual({ kind: 'ok', state: input })
      }
    }
  })

  it('cx021 (fixed): valid JSON {"000":[0,0,1]} -> share link -> invalid: "st" longer than 2 digits (caShareLink.ts:293)', () => {
    const json = parseRuleJson('{"000":[0,0,1]}', 2)
    expect(json.error).toBeNull()
    const state = baseState({ mode: 'local', localRule: json.rule!, stochastic: json.options })
    expect(parseShareLink(encodeShareLink(state))).toEqual({ kind: 'ok', state })
  })
})

describe('cx021: seeded local-rule JSON round trips', () => {
  it.each(SEEDS)('preserves 120 nonempty rules and stochastic options (seed %i)', seed => {
    const rng = generator(seed)
    const shapes = [[2, 3, 1], [3, 3, 1], [4, 3, 1], [11, 3, 1], [36, 3, 1], [2, 5, 2], [2, 3, 3], [2, 7, 2]]
    for (let i = 0; i < CASES; i++) {
      const [states, neighborhood, depth] = rng.pick(shapes)
      const count = states ** (neighborhood * depth)
      // Exclude the zero-only rule here: its minimal reproducer is below.
      const rule = ('1' + rng.digits(states, Math.min(count - 1, 63))).padEnd(count, '0')
      const index = rng.int(0, count - 1)
      const options: Record<string, string> = i % 2 ? { [index]: rule[index] + ((parseInt(rule[index], 36) + 1) % states).toString(36) } : {}
      const message = diagnostic(seed, i, { states, neighborhood, depth, rule, options })
      const built = buildRuleJson(rule, states, neighborhood, depth, options)
      expect(built.supported, message).toBe(true)
      expect(built.truncated, message).toBe(false)
      const parsed = parseRuleJson(built.text, states, neighborhood, depth)
      expect(parsed.error, message).toBeNull()
      expect(parsed.rule, message).toBe(rule)
      expect(parsed.options, message).toEqual(options)
      expect(buildRuleJson(parsed.rule!, states, neighborhood, depth, parsed.options).text, message).toBe(built.text)
      const patch = parseRuleJsonPatch(built.text, states, neighborhood, depth)
      expect(patch.error, message).toBeNull()
      for (const [key, value] of Object.entries(patch.assignments!)) {
        expect(value, message).toBe(options[key] ?? rule[Number(key)])
      }
    }
  })

  it('round-trips exactly at the export limit and reports intentional truncation/unsupported tables', () => {
    const rule = '1'.repeat(RULE_JSON_MAX_ENTRIES)
    const exact = buildRuleJson(rule, 2, 5, 2)
    expect(exact.truncated).toBe(false)
    expect(parseRuleJson(exact.text, 2, 5, 2).rule).toBe(rule)
    const larger = '1'.repeat(2048)
    expect(buildRuleJson(larger, 2, 3, 4)).toMatchObject({ supported: true, truncated: true, total: 2048 })
    const full = buildRuleJson(larger, 2, 3, 4, null, Infinity)
    expect(full.truncated).toBe(false)
    expect(parseRuleJson(full.text, 2, 3, 4).rule).toBe(larger.padEnd(4096, '0'))
    expect(buildRuleJson('', 36, 7, 8)).toEqual({ text: '', total: 0, truncated: false, supported: false })
    expect(parseRuleJson('{}', 36, 7, 8).rule).toBeNull()
    expect(parseRuleJson('', 2).error).toBeTypeOf('string')
  })

  it.each(SEEDS)('preserves 120 expanded wildcard rules and weighted choices (seed %i)', seed => {
    const rng = generator(seed)
    for (let i = 0; i < CASES; i++) {
      const states = rng.int(2, 5)
      const depth = rng.int(1, 2)
      const key = Array.from({ length: depth }, () => '#' + rng.digits(states, 2)).join('/')
      const choices = rng.digits(states, rng.int(2, states + 3))
      const text = `{"${key}":[${choices.split('').join(',')}]}`
      const message = diagnostic(seed, i, { states, depth, text })
      const first = parseRuleJson(text, states, 3, depth)
      expect(first.error, message).toBeNull()
      const built = buildRuleJson(first.rule!, states, 3, depth, first.options, Infinity)
      const second = parseRuleJson(built.text, states, 3, depth)
      expect(second.error, message).toBeNull()
      expect(second.rule, message).toBe(first.rule)
      expect(second.options, message).toEqual(first.options)
    }
  })

  it('cx021 (fixed): zero local rule "00000000" -> {\n\n} -> error "No patterns found" instead of the same rule (caRuleJson.ts:371)', () => {
    const built = buildRuleJson('00000000', 2)
    expect(built).toMatchObject({ supported: true, truncated: false, total: 0 })
    expect(parseRuleJson(built.text, 2)).toMatchObject({ rule: '00000000', options: {}, error: null })
  })
})

describe('cx021: localStorage, library JSON and snapshot round trips', () => {
  it.each(SEEDS)('persists 120 snapshots/tags, reloads and exports/imports the library (seed %i)', async seed => {
    const rng = generator(seed)
    const library = scoped(useRuleTags)
    const ca = useCellularAutomaton()
    const snapshots: RuleSnapshot[] = []
    const unicodeTags = ['тег', '日本語', '🧬', 'e\u0301', 'é', 'a&b=#%+', '__proto__', 'constructor', 'a\nб', '\u0000']
    for (let i = 0; i < CASES; i++) {
      const state = randomState(rng)
      ca.applyShareState(state)
      const snapshot = ca.captureRuleSnapshot()
      const tag = `${rng.pick(unicodeTags)}-${i}`
      library.applyOrthogonalTag(tag, true, math.partsFromSnapshot(snapshot), snapshot)
      snapshots.push(snapshot)
    }
    library.addTag('')
    expect(library.tags).not.toContain('')
    await vue.nextTick()
    const expected = JSON.parse(JSON.stringify(library.rules))
    expect(loadJSON(RULES_STORAGE_KEY, []), `seed=${seed}`).toEqual(expected)
    const reloaded = scoped(useRuleTags)
    expect(reloaded.rules, `seed=${seed}`).toEqual(expected)
    expect(reloaded.tags).toEqual(library.tags)
    const blobs = downloadCapture()
    library.exportToFile()
    expect(blobs).toHaveLength(1)
    expect(await reloaded.importFromFile(fileWithText(await blobs[0].text()))).toBe(true)
    expect(reloaded.rules).toEqual(expected)
    expect(reloaded.tags).toEqual(library.tags)

    for (let i = 0; i < snapshots.length; i++) {
      const snapshot = JSON.parse(JSON.stringify(snapshots[i])) as RuleSnapshot
      const target = useCellularAutomaton()
      // applyRuleSnapshot explicitly restores rule fields only. Check that
      // contract independently of the lossless storage of the whole snapshot.
      const view = target.shareState.value
      target.applyRuleSnapshot(snapshot)
      const after = target.captureRuleSnapshot()
      expect(math.partsFromSnapshot(after), diagnostic(seed, i, snapshot)).toEqual(math.partsFromSnapshot(snapshot))
      expect(after.stochastic, diagnostic(seed, i, snapshot)).toEqual(snapshot.stochastic)
      expect(target.shareState.value).toMatchObject({ init: view.init, seed: view.seed,
        width: view.width, height: view.height, noise: view.noise })
    }
  })

  it('keeps empty arrays and empty snapshot strings through storage', async () => {
    saveJSON(TAGS_STORAGE_KEY, [])
    saveJSON(RULES_STORAGE_KEY, [])
    expect(scoped(useRuleTags).rules).toEqual([])
    const library = scoped(useRuleTags)
    const snapshot: RuleSnapshot = { stateCount: 2, mode: 'local', code: 0, localRule: '', init: 'custom', seed: '', height: 40, width: 11 }
    library.applyOrthogonalTag('🧬', true, snapshot, snapshot)
    await vue.nextTick()
    expect(scoped(useRuleTags).rules[0].snapshot).toEqual(snapshot)
  })
})

describe('cx021: custom search pattern storage and JSON round trips', () => {
  it.each(SEEDS)('preserves 120 patterns including wildcards/variables (seed %i)', async seed => {
    const rng = generator(seed)
    const panel = scoped(createPatternPanel)
    const patterns: CustomPattern[] = []
    for (let i = 0; i < CASES; i++) {
      const width = i === 0 ? 1 : i === 1 ? 96 : rng.int(1, 12)
      const height = i === 0 ? 1 : i === 1 ? 96 : rng.int(1, 12)
      const varCount = rng.int(0, constants.CUSTOM_VAR_MAX)
      patterns.push({ id: i === 0 ? '' : `шаблон🧬-${seed}-${i}`, width, height, varCount,
        cells: Array.from({ length: width * height }, () => rng.int(-1 - varCount, 35)) })
    }
    panel.patterns.push(...patterns)
    await vue.nextTick()
    expect(JSON.parse(stored.get(constants.CUSTOM_SEARCH_STORAGE_KEY)!)).toEqual(patterns)
    expect(scoped(createPatternPanel).patterns, `seed=${seed}`).toEqual(patterns)
    const blobs = downloadCapture()
    panel.savePatternsToFile()
    expect(blobs).toHaveLength(1)
    const receiver = scoped(createPatternPanel)
    receiver.patterns.splice(0)
    const input = { files: [fileWithText(await blobs[0].text())], value: 'file.json' }
    await receiver.onFileChosen({ target: input } as unknown as Event)
    expect(input.value).toBe('')
    expect(receiver.patterns, `seed=${seed}`).toEqual(patterns)
    await vue.nextTick()
    expect(scoped(createPatternPanel).patterns).toEqual(patterns)
  })
})

describe('cx021: malformed inputs never escape as exceptions', () => {
  it.each(SEEDS)('handles 120 random malformed strings in every parser/loader (seed %i)', async seed => {
    const rng = generator(seed)
    const alphabet = ['%', '&', '=', '#', '"', "'", '{', '}', '[', ']', '/', '\\', '\n', '\u0000', 'я', '🧬', '0', 'a']
    for (let i = 0; i < CASES; i++) {
      const raw = Array.from({ length: rng.int(0, 80) }, () => rng.pick(alphabet)).join('')
      const message = diagnostic(seed, i, raw)
      expect(() => parseShareLink(raw), message).not.toThrow()
      expect(() => parseShareLink('v=1&s=2&m=local&rule=' + raw), message).not.toThrow()
      expect(() => parseRuleJson(raw, 2), message).not.toThrow()
      expect(() => parseRuleJsonPatch(raw, 2), message).not.toThrow()
      for (const key of [TAGS_STORAGE_KEY, RULES_STORAGE_KEY, constants.CUSTOM_SEARCH_STORAGE_KEY]) stored.set(key, raw)
      expect(() => scoped(useRuleTags), message).not.toThrow()
      expect(() => scoped(createPatternPanel), message).not.toThrow()
      const library = scoped(useRuleTags)
      await expect(library.importFromFile(fileWithText(raw)), message).resolves.toBeTypeOf('boolean')
      const panel = scoped(createPatternPanel)
      await expect(panel.onFileChosen({ target: { files: [fileWithText(raw)], value: '' } } as unknown as Event), message).resolves.toBeUndefined()
    }
  })

  // Found in the browser: a foreign file wiped the drawn templates, a broken one was ignored in silence.
  it.each([
    ['{"hello":"world"}', 'does not hold a template set'], ['{"tags":[],"rules":[]}', 'does not hold a template set'],
    ['[1,2,3]', 'does not hold a template set'], ['null', 'does not hold a template set'],
    ['{"patterns":[]}', 'does not hold a template set'], ['[]', 'does not hold a template set'],
    ['{"patterns":[{"width":"x"}]}', 'does not hold a template set'],
    ['{"patterns":[', 'not valid JSON'], ['', 'not valid JSON'],
  ])('load set refuses %j and keeps the templates', async (raw, message) => {
    const panel = scoped(createPatternPanel)
    const drawn: CustomPattern = { id: 'mine', width: 1, height: 1, varCount: 0, cells: [1] }
    panel.patterns.splice(0, panel.patterns.length, drawn)
    await panel.onFileChosen({ target: { files: [fileWithText(raw)], value: 'x.json' } } as unknown as Event)
    expect(panel.loadError.value).toContain(message)
    expect(panel.patterns).toEqual([drawn])

    const good = JSON.stringify({ patterns: [{ id: 'new', width: 1, height: 1, varCount: 0, cells: [0] }] })
    await panel.onFileChosen({ target: { files: [fileWithText(good)], value: 'y.json' } } as unknown as Event)
    expect(panel.loadError.value).toBe('')
    expect(panel.patterns.map((p) => p.id)).toEqual(['new'])
  })

  it.each(['', 'null', '{}', '[]', '42', '"🧬"', '{broken', '[null,{},0,"x"]'])('handles structured/empty storage %j', raw => {
    for (const key of [TAGS_STORAGE_KEY, RULES_STORAGE_KEY, constants.CUSTOM_SEARCH_STORAGE_KEY]) stored.set(key, raw)
    expect(() => scoped(useRuleTags)).not.toThrow()
    expect(() => scoped(createPatternPanel)).not.toThrow()
  })

  it.each(['s=1', 's=37', 'n=4', 'd=0', 'd=9', 'w=10', 'w=5001', 'h=39', 'h=5001', 'noise=NaN', 'noise=Infinity', 'noise=-1', 'noise=1.01', 'r=1e999', 'r=%', 'r=-1'])('rejects invalid link parameter %s', parameter => {
    expect(parseShareLink('v=1&s=2&m=totalistic&r=0&' + parameter).kind).toBe('invalid')
  })
})
