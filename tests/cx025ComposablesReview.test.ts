import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inflateSync } from 'node:zlib'
import { createRenderer, effectScope, nextTick, ref, type EffectScope } from 'vue'
import { useRuleTags } from '../src/composables/useRuleTags'
import { RULES_STORAGE_KEY, TAGS_STORAGE_KEY } from '../src/composables/useRuleTags.helpers'
import { useTagInteractions } from '../src/composables/useTagInteractions'
import { useComplexConditions } from '../src/composables/useComplexConditions'
import { useRuleConservation } from '../src/composables/useRuleConservation'
import { useAgentTreeSearch, type AgentTreeStartParams } from '../src/composables/useAgentTreeSearch'
import { useAgentEvolution, type AgentEvolutionStartParams } from '../src/composables/useAgentEvolution'
import { useCaCanvasRender } from '../src/composables/useCaCanvasRender'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { useCaShareLink } from '../src/composables/useCaShareLink'
import { storageWarning, trySetItem } from '../src/composables/useStorageWarning'
import { ANALYSIS_TAGS, COMPLEX_CONDITIONS_STORAGE_KEY, statePalette } from '../src/constants/ca'
import { renderDiagramToPngBlob } from '../src/utils/caLargeRender'
import { testRuleAgainstAllTags } from '../src/utils/caAnalysis'
import { codeToLocalRule, getConfig, partsFromSnapshot } from '../src/utils/caMath'
import type { RuleMode, RuleSnapshot } from '../src/types/ca'
import type { ShareLinkState } from '../src/utils/caShareLink'

// cx031: регрессии по воспроизведениям cx025; подтверждённые дефекты включены.
const scopes: EffectScope[] = []
const unmounts: Array<() => void> = []
let values: Map<string, string>
let storage: { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn> }

function scoped<T>(factory: () => T): T {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(factory)!
}

// Настоящий Vue lifecycle, без DOM-пакетов и подмены onBeforeUnmount.
function mounted<T>(factory: () => T): { api: T; unmount: () => void } {
  const renderer = createRenderer<object, object>({
    patchProp() {}, insert() {}, remove() {}, setText() {}, setElementText() {},
    createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
    parentNode: () => null, nextSibling: () => null,
  })
  let api!: T
  const app = renderer.createApp({ setup() { api = factory(); return () => null } })
  app.mount({})
  let active = true
  const unmount = () => { if (active) { active = false; app.unmount() } }
  unmounts.push(unmount)
  return { api, unmount }
}

beforeEach(() => {
  values = new Map()
  storage = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
  }
  vi.stubGlobal('localStorage', storage)
  storageWarning.value = null
})

afterEach(async () => {
  await nextTick()
  unmounts.splice(0).forEach((unmount) => unmount())
  scopes.splice(0).forEach((scope) => scope.stop())
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  storageWarning.value = null
})

const snapshot = (code = 0): RuleSnapshot => ({
  stateCount: 2, mode: 'totalistic', code, localRule: '',
  neighborhood: 3, depth: 1, init: 'single', seed: '', height: 40, width: 31,
})
const jsonFile = (data: unknown): File => ({ text: async () => JSON.stringify(data) }) as File
const saveRule = (lib: ReturnType<typeof useRuleTags>, tag: string, code: number) =>
  lib.applyOrthogonalTag(tag, true, partsFromSnapshot(snapshot(code)), snapshot(code))

function conditionsHarness() {
  const rule = ref('00000000')
  const api = scoped(() => useComplexConditions({
    stateCount: () => 2, neighborhood: () => 3, depth: () => 1,
    localRule: () => rule.value, stochasticOptions: () => null,
    apply: (payload) => { rule.value = payload.rule },
  }))
  function add(output: number) {
    api.jsonInput.value = JSON.stringify({ '001': output })
    api.mirrorInput.value = false
    api.submit()
    return api.conditions.value[api.conditions.value.length - 1]
  }
  return { api, rule, add }
}

function captureDownload() {
  const blobs: Blob[] = []
  vi.stubGlobal('document', { createElement: () => ({ click() {}, href: '', download: '' }) })
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob)
    return 'blob:cx025'
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  return blobs
}

describe('cx025: теги, хранилище и импорт', () => {
  it('сохраняет переименование и снимок после nextTick и повторного открытия', async () => {
    const lib = scoped(useRuleTags)
    saveRule(lib, 'first', 6)
    lib.renameTag('first', 'second')
    await nextTick()
    const restored = scoped(useRuleTags)
    expect(restored.tags).toEqual(['second'])
    expect(restored.rules[0]).toMatchObject({ tags: ['second'], snapshot: snapshot(6) })
  })

  it('два быстрых toggle не оставляют правило в памяти или localStorage', async () => {
    const lib = scoped(useRuleTags)
    lib.addTag('test')
    for (let i = 0; i < 2; i++) lib.toggleTagOnRule('test', partsFromSnapshot(snapshot()), snapshot())
    await nextTick()
    expect(lib.rules).toEqual([])
    expect(JSON.parse(values.get(RULES_STORAGE_KEY)!)).toEqual([])
  })

  // useRuleTags.ts:339-355: чужой валидный JSON принимается как пустая библиотека.
  it('BUG: импорт постороннего JSON должен сохранять существующую библиотеку', async () => {
    const lib = scoped(useRuleTags)
    saveRule(lib, 'favorite', 6)
    const accepted = await lib.importFromFile(jsonFile({ rule: '01000000' }))
    await nextTick()
    expect.soft(accepted).toBe(false)
    expect.soft(lib.importError.value).not.toBe('')
    expect.soft(JSON.parse(values.get(RULES_STORAGE_KEY)!)).toHaveLength(1)
    expect.soft(lib.rules).toHaveLength(1)
    expect.soft(JSON.parse(values.get(TAGS_STORAGE_KEY)!)).toEqual(['favorite'])
  })

  // useRuleTags.ts:335,347: старое медленное чтение заменяет уже импортированный новый файл.
  it('BUG: последний выбранный файл должен побеждать при обратном порядке завершения чтения', async () => {
    const lib = scoped(useRuleTags)
    let finishOld!: (text: string) => void
    const old = lib.importFromFile({ text: () => new Promise<string>((resolve) => { finishOld = resolve }) } as File)
    await lib.importFromFile(jsonFile({ tags: ['new'], rules: [] }))
    finishOld(JSON.stringify({ tags: ['old'], rules: [] }))
    await old
    await nextTick()
    expect(lib.tags).toEqual(['new'])
  })

  it('a rejected latest import also invalidates the earlier pending read', async () => {
    const lib = scoped(useRuleTags)
    saveRule(lib, 'favorite', 6)
    let finish!: (text: string) => void
    const old = lib.importFromFile({ text: () => new Promise<string>((resolve) => { finish = resolve }) } as File)
    expect(await lib.importFromFile(jsonFile({ unrelated: true }))).toBe(false)
    const error = lib.importError.value
    finish(JSON.stringify({ tags: ['old'], rules: [] }))
    expect(await old).toBe(false)
    expect(lib.importError.value).toBe(error)
    expect(lib.tags).toEqual(['favorite'])
    expect(lib.rules).toHaveLength(1)
  })

  it('migrates stored random signatures and keeps option key order irrelevant', async () => {
    const random: RuleSnapshot = { ...snapshot(), mode: 'local', localRule: '00000000',
      stochastic: { rule: '00000000', options: { 7: '10', 0: '01' } } }
    values.set(TAGS_STORAGE_KEY, JSON.stringify(['favorite']))
    values.set(RULES_STORAGE_KEY, JSON.stringify([{
      snapshot: random, signature: '2|local|00000000', tags: ['favorite'],
    }]))
    const lib = scoped(useRuleTags)
    const reordered = { ...random, stochastic: { rule: random.localRule, options: { 0: '01', 7: '10' } } }
    expect(lib.tagsForRule(partsFromSnapshot(reordered))).toEqual(['favorite'])
    expect(lib.tagsForRule(partsFromSnapshot({ ...random, stochastic: undefined }))).toEqual([])
    lib.toggleTagOnRule('favorite', partsFromSnapshot(reordered), reordered)
    await nextTick()
    expect(JSON.parse(values.get(RULES_STORAGE_KEY)!)).toEqual([])
  })

  it('the tag UI follows random options and reports rejected imports', async () => {
    const ca = scoped(useCellularAutomaton)
    const lib = scoped(useRuleTags)
    lib.addTag('favorite')
    const api = scoped(() => useTagInteractions({ ...ca, tags: lib }))
    ca.applyRuleJson('00000000', { 0: '01' })
    api.onToggleTag('favorite')
    expect(lib.rules[0].snapshot.stochastic?.options).toEqual({ 0: '01' })
    expect(api.currentRuleTags.value).toEqual(['favorite'])
    ca.applyRuleJson('00000000')
    expect(api.currentRuleTags.value).toEqual([])
    api.onToggleTag('favorite')
    expect(lib.rules).toHaveLength(2)
    ca.applyRuleJson('00000000', { 0: '01' })
    expect(api.currentRuleTags.value).toEqual(['favorite'])
    const alert = vi.fn()
    vi.stubGlobal('window', { alert })
    await api.onImportFile(jsonFile({ unrelated: true }))
    expect(alert).toHaveBeenCalledWith(lib.importError.value)
    expect(lib.rules).toHaveLength(2)
  })

  // useRuleTags.ts:222-224,256-261: в отличие от toggleTagOnRule/deleteRule индекс не ограничивается.
  it.each(['orthogonal', 'class'] as const)('BUG: удаление %s-тега у последнего правила оставляет индекс за границей', (kind) => {
    const lib = scoped(useRuleTags)
    const tag = kind === 'class' ? ANALYSIS_TAGS.DEAD : 'test'
    for (const code of [0, 1]) {
      if (kind === 'class') lib.applyAnalysisTag(tag, partsFromSnapshot(snapshot(code)), snapshot(code))
      else saveRule(lib, tag, code)
    }
    lib.selectTag(tag)
    lib.jumpTo(1)
    if (kind === 'class') lib.applyAnalysisTag(ANALYSIS_TAGS.PERIODIC, partsFromSnapshot(snapshot(1)), snapshot(1))
    else lib.applyOrthogonalTag(tag, false, partsFromSnapshot(snapshot(1)), snapshot(1))
    expect.soft(lib.navStatusText.value).toBe('1/1') // факт: 2/1
    expect.soft(lib.activeRule.value).not.toBeNull()
  })

  // useRuleTags.helpers.ts:67 + useTagInteractions.ts:48-62: identity не включает stochastic.
  it('BUG: детерминированное и случайное правила с одинаковой первой цифрой не должны уничтожать теги друг друга', () => {
    const lib = scoped(useRuleTags)
    lib.addTag('favorite')
    const deterministic: RuleSnapshot = { ...snapshot(), mode: 'local', localRule: '00000000' }
    const random: RuleSnapshot = { ...deterministic, stochastic: { rule: deterministic.localRule, options: { '0': '01' } } }
    lib.toggleTagOnRule('favorite', partsFromSnapshot(deterministic), deterministic)
    lib.toggleTagOnRule('favorite', partsFromSnapshot(random), random)
    expect(lib.rules).toHaveLength(2) // факт: 0, второй toggle удаляет первый снимок
  })

  // useStorageWarning.ts:22: успех другого ключа скрывает ошибку несохранённой библиотеки.
  it('BUG: успешная запись другого ключа не должна скрывать несохранённые правила', () => {
    storage.setItem.mockImplementation((key: string, value: string) => {
      if (key === RULES_STORAGE_KEY) throw new Error('QuotaExceededError')
      values.set(key, value)
    })
    expect(trySetItem(RULES_STORAGE_KEY, '[{}]')).toBe(false)
    expect(trySetItem(TAGS_STORAGE_KEY, '[]')).toBe(true)
    expect(storageWarning.value).not.toBeNull()
    storage.setItem.mockImplementation((key: string, value: string) => { values.set(key, value) })
    expect(trySetItem(RULES_STORAGE_KEY, '[{}]')).toBe(true)
    expect(storageWarning.value).toBeNull()
  })

  // useTheme.ts:9,23: исключение getItem прерывает импорт App.vue до mount.
  it('BUG: заблокированный localStorage не должен ломать загрузку модуля темы', async () => {
    vi.stubGlobal('window', { localStorage: { getItem() { throw new Error('SecurityError') } } })
    await expect(import('../src/composables/useTheme')).resolves.toHaveProperty('useTheme')
  })
})

describe('cx025: complex conditions', () => {
  // useComplexConditions.ts:72-82,191-194: смена правила той же формы не сбрасывает previous.
  it('BUG: выключение группы после загрузки другого правила не должно записывать в него старые значения', async () => {
    const { api, rule, add } = conditionsHarness()
    const group = add(1)
    api.toggleCondition(group)
    rule.value = '11111111' // загрузка нового правила той же формы
    await nextTick()
    if (group.enabled) api.toggleCondition(group)
    expect(rule.value).toBe('11111111') // факт: 10111111
  })

  it('одна группа включается и выключается без потери исходного правила', () => {
    const { api, rule, add } = conditionsHarness()
    const group = add(1)
    api.toggleCondition(group)
    expect(rule.value).toBe('01000000')
    api.toggleCondition(group)
    expect(rule.value).toBe('00000000')
  })

  // useComplexConditions.ts:191-194: снимки previous не пересчитываются для оставшихся групп.
  it('BUG: выключение перекрывающихся групп в порядке включения должно восстанавливать базу', () => {
    const { api, rule, add } = conditionsHarness()
    const a = add(1)
    const b = add(0)
    api.toggleCondition(a)
    api.toggleCondition(b)
    api.toggleCondition(a)
    api.toggleCondition(b)
    expect(rule.value).toBe('00000000') // факт: 01000000, обе галочки сняты
  })

  // useComplexConditions.ts:336-341,396-409: экспорт не сохраняет enabledOrder.
  it('BUG: export/import должен сохранять результат включения B затем A', async () => {
    const blobs = captureDownload()
    const { api, rule, add } = conditionsHarness()
    const a = add(0)
    const b = add(1)
    api.toggleCondition(b)
    api.toggleCondition(a)
    const before = rule.value
    api.exportToFile()
    await api.importFromFile({ text: () => blobs[0].text() } as File)
    expect(rule.value).toBe(before) // факт: 01000000 вместо 00000000
  })

  // useComplexConditions.ts:117-119 обходит общий trySetItem и проглатывает ошибку.
  it('BUG: потеря новой группы при quota error должна показывать предупреждение', async () => {
    storage.setItem.mockImplementation(() => { throw new Error('QuotaExceededError') })
    const { add } = conditionsHarness()
    add(1)
    await nextTick()
    expect(values.has(COMPLEX_CONDITIONS_STORAGE_KEY)).toBe(false)
    expect(conditionsHarness().api.conditions.value).toHaveLength(0)
    expect(storageWarning.value).not.toBeNull()
  })
})

describe('cx025: применение результата и undo', () => {
  // useTagInteractions.ts:78-95: результат не привязан к правилу и не сбрасывается при его смене.
  it('BUG: старый результат test tags нельзя применять к следующему правилу', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.4)
    const lib = scoped(useRuleTags)
    const code = ref(0)
    const api = useTagInteractions({
      mode: ref('totalistic'), stateCount: ref(2), neighborhood: ref(3), depth: ref(1),
      codeValue: code, ruleInputValue: ref(''), emissionInputValue: ref('101'),
      collisionMode: ref('sum'), collisionFixed: ref(0),
      captureRuleSnapshot: () => snapshot(code.value), applyRuleSnapshot() {}, tags: lib,
    })
    api.onTestRuleTags()
    const old = api.tagTestResults.value!.find((result) => result.kind === 'class')!
    code.value = 6
    await nextTick()
    // У нового правила действительно другой класс: это не просто устаревшая подпись.
    const actual = testRuleAgainstAllTags(partsFromSnapshot(snapshot(6))).find((result) => result.kind === 'class')!
    expect(actual.tag).not.toBe(old.tag)
    api.onApplyTestTag(old)
    expect(lib.tagsForRule(partsFromSnapshot(snapshot(6)))).not.toContain(old.tag)
  })

  // useRuleConservation.ts:184-187: повторное действие без изменений затирает undo.
  it('BUG: два makeConserving подряд и undo должны вернуть правило до изменения', () => {
    const rule = ref(codeToLocalRule(110, 2))
    const original = rule.value
    const api = useRuleConservation({
      mode: ref<RuleMode>('local'), stateCount: ref(2), neighborhood: ref(3), depth: ref(1),
      codeValue: ref(0), ruleInputValue: rule,
      captureRuleSnapshot: () => ({ ...snapshot(), mode: 'local', localRule: rule.value }),
      applyRule: (next) => { rule.value = next },
      applyRuleSnapshot: (next) => { rule.value = next.localRule }, random: () => 0.5,
    })
    api.makeConserving()
    expect(rule.value).not.toBe(original)
    api.makeConserving()
    expect(api.lastChange.value).toContain('nothing changed')
    api.undo()
    expect(rule.value).toBe(original)
  })
})

const treeParams: AgentTreeStartParams = {
  stateCount: 2, mode: 'local', neighborhood: 3, depth: 1, width: 31, init: 'single',
  height: 1, maxHeight: 8, heightGrowth: 2, survivorPercent: 0,
  memorySize: 4, sequenceLength: 3, health: 3, stagnantRepeats: 3,
  branching: 1, mutationRate: 0.2, frozenPenalty: 0.5,
  maxDepth: 4, maxRules: 2, restart: false, maxRoots: 1, seedGenome: '00000000',
}
const evolutionParams: AgentEvolutionStartParams = {
  ...treeParams, populationSize: 4, generations: 10, eliteCount: 1,
  crossoverRate: 0.5, tournamentSize: 2,
}

function frames() {
  const pending = new Map<number, FrameRequestCallback>()
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => pending.delete(frame))
  return pending
}

describe('cx025: фоновые поиски', () => {
  // useAgentTreeSearch.ts:531-547: calibrate игнорирует бюджет, хотя evaluations включает remeasure.
  it('BUG: калибровка не должна превышать общий бюджет оценок дерева', () => {
    const pending = frames()
    vi.spyOn(Math, 'random').mockReturnValue(0.4)
    const api = useAgentTreeSearch()
    api.start(treeParams)
    for (let guard = 0; pending.size && guard < 20; guard++) {
      const [id, callback] = pending.entries().next().value!
      pending.delete(id)
      callback(0)
    }
    expect(api.running.value).toBe(false)
    expect(api.evaluations.value).toBeLessThanOrEqual(api.ruleBudget.value) // факт: 5 > 2
  })

  // useAgentEvolution.ts:356 / useAgentTreeSearch.ts:697; Explorer тоже не вызывает stop при unmount.
  it.each(['tree', 'evolution'] as const)('BUG: %s должен отменять RAF при unmount владельца', (kind) => {
    const pending = frames()
    const owner = mounted(() => {
      if (kind === 'tree') {
        const api = useAgentTreeSearch()
        api.start(treeParams)
        return api
      }
      const api = useAgentEvolution()
      api.start(evolutionParams)
      return api
    })
    owner.unmount()
    expect.soft(pending.size).toBe(0)
    expect.soft(owner.api.running.value).toBe(false)
    owner.api.stop()
  })
})

describe('cx025: контроль рендера и очистки URL-sync', () => {
  // useCaCanvasRender.ts:273-293 -> RenderPanel.vue:87 -> caLargeRender.ts:216:
  // режим энергии теряется; PNG рождает 3 потомка, хотя энергии хватает лишь на одного.
  it('BUG: PNG-экспорт descendants должен сохранять эволюцию с включённой энергией', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.4)
    const api = useCaCanvasRender({
      W: ref(5), H: ref(2), mode: ref('descendants'), stateCount: ref(2), noise: ref(0),
      init: ref('single'), seedInputValue: ref(''), depth: ref(1), totalisticCodes: { 2: 0 },
      collisionMode: ref('sum'), energyEnabled: ref(true), initialEnergy: ref(1),
      activeConfig: () => getConfig(2, 3, 1), currentLocalRule: () => '',
      currentStochastic: () => null, currentEmissionTable: () => [1, 1, 1],
      currentCollisionFixed: () => 0, currentRuleLabel: () => 'energy',
    })
    api.canvasRef.value = { getContext: () => ({ fillRect() {}, fillStyle: '' }) } as unknown as HTMLCanvasElement
    api.run()
    const liveOnCanvas = [...api.grid.value[1]].filter(Boolean).length
    expect(liveOnCanvas).toBe(1)
    const context = api.getRenderContext()
    // Match RenderPanel's explicit forwarding, including the render config.
    const blob = await renderDiagramToPngBlob({
      config: context.config, mode: context.mode, sums: context.sums,
      explicitRule: context.explicitRule, emission: context.emission,
      collisionMode: context.collisionMode, collisionFixed: context.collisionFixed,
      noiseP: context.noiseP, stochastic: context.stochastic,
      width: 5, height: 2, cellSize: 1, downscale: false,
      initialRow: context.makeInitialRow(5), priorRows: context.makePriorRows?.(5),
    })
    const bytes = Buffer.from(await blob.arrayBuffer())
    const chunks: Buffer[] = []
    for (let offset = 8; offset < bytes.length;) {
      const length = bytes.readUInt32BE(offset)
      if (bytes.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
        chunks.push(bytes.subarray(offset + 8, offset + 8 + length))
      }
      offset += 12 + length
    }
    const scanlines = inflateSync(Buffer.concat(chunks))
    const background = Buffer.from(statePalette(2)[0].slice(1), 'hex')
    let liveInPng = 0
    for (let x = 0; x < 5; x++) {
      const offset = 16 + 1 + x * 3 // вторая строка RGB, filter=0
      if (!scanlines.subarray(offset, offset + 3).equals(background)) liveInPng++
    }
    expect(liveInPng).toBe(liveOnCanvas) // факт: 3 вместо 1
  })

  it('continue сохраняет строки и совпадает с полным детерминированным рендером', () => {
    const height = ref(4)
    const api = useCaCanvasRender({
      W: ref(11), H: height, mode: ref('local'), stateCount: ref(2), noise: ref(0),
      init: ref('single'), seedInputValue: ref(''), depth: ref(2), totalisticCodes: { 2: 0 },
      collisionMode: ref('sum'), energyEnabled: ref(false), initialEnergy: ref(10),
      activeConfig: () => getConfig(2, 3, 2), currentLocalRule: () => '01'.repeat(32),
      currentStochastic: () => null, currentEmissionTable: () => [1, 0, 1],
      currentCollisionFixed: () => 0, currentRuleLabel: () => 'test',
    })
    api.canvasRef.value = { getContext: () => ({ fillRect() {}, fillStyle: '' }) } as unknown as HTMLCanvasElement
    api.run()
    const before = api.grid.value.map((row) => [...row])
    api.extraRows.value = 3
    api.continueSimulation()
    const continued = api.grid.value.map((row) => [...row])
    expect(continued.slice(0, 4)).toEqual(before)
    expect(height.value).toBe(7)
    api.run()
    expect(api.grid.value.map((row) => [...row])).toEqual(continued)
  })

  it('URL-sync отменяет debounce и снимает hashchange при unmount', async () => {
    vi.useFakeTimers()
    const listeners = new Set<() => void>()
    vi.stubGlobal('window', {
      location: { hash: '', origin: 'https://example.test', pathname: '/', search: '' },
      history: { state: null, replaceState: vi.fn() },
      addEventListener: (_event: string, callback: () => void) => listeners.add(callback),
      removeEventListener: (_event: string, callback: () => void) => listeners.delete(callback),
    })
    const state = ref<ShareLinkState>({
      ...snapshot(), neighborhood: 3, depth: 1, totalisticRule: '', stochastic: null,
      emissionRule: '', collisionMode: 'sum', collisionFixed: 0, energy: null,
      width: 31, height: 40, noise: 0,
    })
    const owner = mounted(() => useCaShareLink({ shareState: state, applyShareState() {} }))
    owner.api.start()
    state.value.code = 6
    await nextTick()
    expect(vi.getTimerCount()).toBe(1)
    owner.unmount()
    expect(vi.getTimerCount()).toBe(0)
    expect(listeners.size).toBe(0)
  })
})
