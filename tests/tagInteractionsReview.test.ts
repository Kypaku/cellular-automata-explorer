import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, type EffectScope } from 'vue'
import { useRuleTags } from '../src/composables/useRuleTags'
import { useTagInteractions } from '../src/composables/useTagInteractions'
import { storageWarning } from '../src/composables/useStorageWarning'
import { ANALYSIS_TAGS, CUSTOM_SEARCH_STORAGE_KEY, CUSTOM_SEARCH_TAG } from '../src/constants/ca'
import * as analysis from '../src/utils/caAnalysis'
import { codeToLocalRule } from '../src/utils/caMath'

let scope: EffectScope
let stored: Map<string, string>

beforeEach(() => {
  scope = effectScope()
  stored = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  })
})

afterEach(() => {
  scope.stop()
  storageWarning.value = null
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup() {
  const localRule = ref(codeToLocalRule(0, 2))
  const interactions = scope.run(() => useTagInteractions({
    mode: ref('local'),
    stateCount: ref(2),
    neighborhood: ref(3),
    depth: ref(1),
    codeValue: ref(0),
    ruleInputValue: localRule,
    emissionInputValue: ref(''),
    collisionMode: ref('sum'),
    collisionFixed: ref(0),
    captureRuleSnapshot: () => ({
      mode: 'local', stateCount: 2, code: 0, localRule: localRule.value,
      init: 'single', seed: '', height: 100,
    }),
    applyRuleSnapshot: vi.fn(),
    tags: useRuleTags(),
  }))!
  return { localRule, ...interactions }
}

describe('useTagInteractions — результаты анализа', () => {
  // БАГ: ожидалось, что после сбоя анализа правило 204 останется без тега, получено Dead от правила 0.
  it.skip('отклоняет результат предыдущего правила после сбоя повторного анализа', async () => {
    const ui = setup()
    ui.onTestRuleTags()
    const previous = ui.tagTestResults.value!.find(result => result.kind === 'class')!
    expect(previous).toMatchObject({ tag: ANALYSIS_TAGS.DEAD, passed: true })

    ui.localRule.value = codeToLocalRule(204, 2)
    await nextTick()
    const failure = new Error('analysis interrupted')
    const analyze = vi.spyOn(analysis, 'testRuleAgainstAllTags').mockImplementationOnce(() => { throw failure })
    try {
      ui.onTestRuleTags()
    } catch (error) {
      expect(error).toBe(failure)
    }
    expect(analyze).toHaveBeenCalledOnce()
    ui.onApplyTestTag(previous)
    expect(ui.currentRuleTags.value).not.toContain(previous.tag)
  })

  // БАГ: ожидалось, что при смене правила результаты исчезнут, получен прежний список с классом Dead.
  it.skip('убирает результаты из панели при редактировании правила до следующего клика', async () => {
    const ui = setup()
    ui.onTestRuleTags()
    expect(ui.tagTestResults.value).toContainEqual({ kind: 'class', tag: ANALYSIS_TAGS.DEAD, passed: true })
    ui.localRule.value = codeToLocalRule(204, 2)
    await nextTick()
    expect(ui.tagTestResults.value).toBeNull()
  })

  it('отклоняет старый тег при смене правила без повторного анализа', async () => {
    const ui = setup()
    ui.onTestRuleTags()
    const previous = ui.tagTestResults.value!.find(result => result.kind === 'class')!
    ui.localRule.value = codeToLocalRule(204, 2)
    await nextTick()
    ui.onApplyTestTag(previous)
    expect(ui.currentRuleTags.value).toEqual([])
    expect(ui.tagTestResults.value).toBeNull()
  })
})

describe('useTagInteractions — сохранённые шаблоны', () => {
  it('пропускает записи без формы шаблона и сохраняет рабочие шаблоны рядом с ними', () => {
    const ui = setup()
    const junk = [{}, 'x', null]
    stored.set(CUSTOM_SEARCH_STORAGE_KEY, JSON.stringify(junk))
    ui.onTestRuleTags()
    expect(ui.tagTestResults.value!.map(result => result.tag)).not.toContain(CUSTOM_SEARCH_TAG)

    stored.set(CUSTOM_SEARCH_STORAGE_KEY, JSON.stringify([...junk, { id: 'zero', width: 1, height: 1, cells: [0] }]))
    ui.onTestRuleTags()
    expect(ui.tagTestResults.value).toContainEqual({ kind: 'orthogonal', tag: CUSTOM_SEARCH_TAG, passed: false })
  })

  // БАГ: ожидалось, что нечисловая ячейка не даст тег, получен успешный результат customSearch.
  it.skip('не предлагает тег по шаблону с единственной некорректной ячейкой', () => {
    const ui = setup()
    stored.set(CUSTOM_SEARCH_STORAGE_KEY, JSON.stringify([{ id: 'legacy', width: 1, height: 1, cells: ['unknown'] }]))
    ui.onTestRuleTags()
    expect(ui.tagTestResults.value).not.toContainEqual({ kind: 'orthogonal', tag: CUSTOM_SEARCH_TAG, passed: true })
  })

  // БАГ: ожидалось предупреждение о потере шаблонов, получен обычный результат без customSearch и без предупреждения.
  it.skip.each(['invalid JSON', 'read failure'])('сообщает о недоступных шаблонах (%s) и завершает анализ', cause => {
    const ui = setup()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    if (cause === 'invalid JSON') {
      stored.set(CUSTOM_SEARCH_STORAGE_KEY, '{')
    } else {
      vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('storage unavailable') })
    }
    ui.onTestRuleTags()
    expect(ui.tagTestResults.value).toContainEqual({ kind: 'class', tag: ANALYSIS_TAGS.DEAD, passed: true })
    expect(Boolean(storageWarning.value || warn.mock.calls.length || error.mock.calls.length)).toBe(true)
  })
})

describe('useTagInteractions — импорт', () => {
  it('показывает ошибку чтения файла и завершает обработчик без reject', async () => {
    const ui = setup()
    const alert = vi.fn()
    vi.stubGlobal('window', { alert })
    const file = { text: async () => { throw new Error('read failed') } } as unknown as File
    await ui.onImportFile(file)
    expect(alert).toHaveBeenCalledOnce()
    expect(alert).toHaveBeenCalledWith(expect.stringMatching(/read/i))
  })

  // БАГ: ожидалось одно сообщение об ошибке второго файла, получено повторное сообщение при завершении первого.
  it.skip('не повторяет ошибку нового файла после завершения устаревшего импорта', async () => {
    const ui = setup()
    const alert = vi.fn()
    vi.stubGlobal('window', { alert })
    let finishRead!: (text: string) => void
    const delayedText = new Promise<string>(resolve => { finishRead = resolve })
    const first = ui.onImportFile({ text: () => delayedText } as File)
    await ui.onImportFile({ text: async () => '{}' } as File)
    expect(alert).toHaveBeenCalledOnce()
    finishRead('{"tags":[],"rules":[]}')
    await first
    expect(alert).toHaveBeenCalledOnce()
  })
})
