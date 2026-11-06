import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { EffectScope } from 'vue'
import { useComplexConditions } from '../src/composables/useComplexConditions'
import type { ComplexConditionsApi } from '../src/composables/useComplexConditions'
import { COMPLEX_CONDITIONS_STORAGE_KEY } from '../src/constants/ca'

const scopes: EffectScope[] = []
let storage: { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn> }

beforeEach(() => {
  const values = new Map<string, string>()
  storage = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
  }
  vi.stubGlobal('localStorage', storage)
})

afterEach(async () => {
  await nextTick()
  scopes.splice(0).forEach((scope) => scope.stop())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup(initial: {
  states?: number; neighborhood?: number; depth?: number
  rule?: string; options?: Record<string, string> | null; deferred?: boolean
} = {}) {
  const states = ref(initial.states ?? 2)
  const neighborhood = ref(initial.neighborhood ?? 3)
  const depth = ref(initial.depth ?? 1)
  const rule = ref(initial.rule ?? '00000000')
  const options = ref<Record<string, string> | null>(initial.options ?? null)
  const apply = vi.fn((payload: { rule: string; options: Record<string, string> }) => {
    if (!initial.deferred) {
      rule.value = payload.rule
      options.value = payload.options
    }
  })
  const scope = effectScope()
  scopes.push(scope)
  const api = scope.run(() => useComplexConditions({
    stateCount: () => states.value,
    neighborhood: () => neighborhood.value,
    depth: () => depth.value,
    localRule: () => rule.value,
    stochasticOptions: () => options.value,
    apply,
  }))!
  return { api, states, neighborhood, depth, rule, options, apply }
}

function add(api: ComplexConditionsApi, json = '{ "001": 1 }', mirror = false, name = '') {
  api.nameInput.value = name
  api.jsonInput.value = json
  api.mirrorInput.value = mirror
  api.submit()
  expect(api.error.value).toBe('')
  return api.conditions.value[api.conditions.value.length - 1]
}

// Только File.text() нужен композаблу; DOM и дополнительные пакеты не требуются.
const fileText = (text: string): File => ({ text: async () => text }) as File
const savedFile = (overrides: Record<string, unknown> = {}): File => fileText(JSON.stringify({
  type: 'ca-rule-with-conditions', states: 2, neighborhood: 3, depth: 1,
  rule: '00000000', ...overrides,
}))

function download() {
  const link = { href: '', download: '', click: vi.fn() }
  const createElement = vi.fn(() => link)
  const createObjectURL = vi.fn((_blob: Blob) => 'blob:condition-test')
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('document', { createElement })
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
  return {
    link, createElement, createObjectURL, revokeObjectURL,
    payload: async () => JSON.parse(await createObjectURL.mock.calls[0][0].text()) as {
      rule: string; options: Record<string, string>
      conditions: { name: string; json: string; mirror: boolean; enabled: boolean }[]
    },
  }
}

describe('useComplexConditions: форма и разбор шаблонов', () => {
  it('начинает с пустого списка и реактивных значений по умолчанию', () => {
    const { api, apply } = setup()
    expect(api.conditions.value).toEqual([])
    expect(api.activeCount.value).toBe(0)
    expect(api.supported.value).toBe(true)
    expect(api.config.value).toMatchObject({ states: 2, neighborhood: 3, depth: 1, localDigits: 8 })
    expect(api.editingId.value).toBeNull()
    expect(api.nameInput.value).toBe('')
    expect(api.jsonInput.value).toBe('')
    expect(api.mirrorInput.value).toBe(true)
    expect(apply).not.toHaveBeenCalled()
  })

  it('обрезает пробелы, добавляет выключенную группу и сбрасывает форму', () => {
    const { api, apply } = setup()
    const condition = add(api, '  { "1#1": 1 }  ', false, '  края  ')
    expect(condition).toMatchObject({ name: 'края', json: '{ "1#1": 1 }', mirror: false,
      enabled: false, previous: null, covered: 2 })
    expect(condition.id).toEqual(expect.any(String))
    expect(api.jsonInput.value).toBe('')
    expect(api.nameInput.value).toBe('')
    expect(api.mirrorInput.value).toBe(true)
    expect(apply).not.toHaveBeenCalled()
  })

  it('назначает имена по умолчанию и разные id последовательным группам', () => {
    const { api } = setup()
    const first = add(api)
    const second = add(api)
    expect([first.name, second.name]).toEqual(['condition 1', 'condition 2'])
    expect(first.id).not.toBe(second.id)
  })

  it.each([
    ['', 'Enter the templates'], [' \n ', 'Enter the templates'],
    ['{}', 'No patterns found'], ['not JSON', 'No patterns found'],
    ['{"01": 1}', 'expected 3'], ['{"0000": 1}', 'expected 3'],
    ['{"002": 1}', 'contains "2"'], ['{"0!1": 1}', 'contains "!"'],
    ['{"001": 2}', 'not a state'], ['{"001": -1}', 'not a state'],
    ['{"001": 0.5}', 'not a state'], ['{"001": []}', 'lists no states'],
  ])('отклоняет неверное условие %j без изменения правила', (json, message) => {
    const { api, apply } = setup()
    api.jsonInput.value = json
    api.submit()
    expect(api.error.value).toContain(message)
    expect(api.conditions.value).toEqual([])
    expect(api.jsonInput.value).toBe(json)
    expect(apply).not.toHaveBeenCalled()
  })

  it('принимает комментарии, одинарные кавычки и пропущенные запятые', () => {
    const { api, rule } = setup()
    api.error.value = 'old error'
    const condition = add(api, "{ /* comment */ '000': 1\n // comment\n '111': 1 }")
    api.toggleCondition(condition)
    expect(rule.value).toBe('10000001')
    expect(condition.covered).toBe(2)
  })

  it('совмещает ограничения ячеек и объединяет шаблоны с маской #', () => {
    const { api, rule } = setup()
    const condition = add(api, '{ "1#1": 1, "010": 1 }')
    api.toggleCondition(condition)
    expect(rule.value).toBe('00100101') // 010, 101, 111
    expect(condition.covered).toBe(3)
  })

  it('поздний шаблон перекрывает маску, covered при включении считает уникальные индексы', () => {
    const { api, rule } = setup()
    const condition = add(api, '{ "###": 1, "111": 0 }')
    api.toggleCondition(condition)
    expect(rule.value).toBe('11111110')
    expect(condition.covered).toBe(8)
  })

  it('поддерживает предельное состояние z и крайние индексы таблицы', () => {
    const { api, rule } = setup({ states: 36, rule: '' })
    const condition = add(api, '{ "000": Z, "ZZZ": z }')
    api.toggleCondition(condition)
    expect(rule.value).toHaveLength(46656)
    expect(rule.value[0]).toBe('z')
    expect(rule.value[46655]).toBe('z')
    expect(rule.value.slice(1, -1)).toBe('0'.repeat(46654))
  })

  it('сообщает о слишком большой таблице без применения правила', () => {
    const { api, apply } = setup({ states: 36, depth: 2 })
    expect(api.supported.value).toBe(false)
    api.jsonInput.value = '{ "######": 1 }'
    api.submit()
    expect(api.error.value).toContain('too large')
    expect(apply).not.toHaveBeenCalled()
  })
})

describe('useComplexConditions: переключение, отражение и редактирование', () => {
  it('восстанавливает исходные значения, сохраняя посторонние изменения', () => {
    const { api, rule, apply } = setup({ rule: '10000000' })
    const condition = add(api)
    api.toggleCondition(condition)
    expect(rule.value).toBe('11000000')
    expect(condition.previous).toEqual({ 1: '0' })
    expect(api.activeCount.value).toBe(1)
    rule.value = '11000001'
    api.toggleCondition(condition)
    expect(rule.value).toBe('10000001')
    expect(condition.previous).toBeNull()
    expect(api.activeCount.value).toBe(0)
    expect(apply).toHaveBeenCalledTimes(2)
  })

  it('независимо включает и выключает непересекающиеся группы', () => {
    const { api, rule } = setup()
    const first = add(api)
    const second = add(api, '{ "111": 1 }')
    api.toggleCondition(first)
    api.toggleCondition(second)
    expect(api.activeCount.value).toBe(2)
    expect(rule.value).toBe('01000001')
    api.toggleCondition(first)
    expect(rule.value).toBe('00000001')
    api.toggleCondition(second)
    expect(rule.value).toBe('00000000')
  })

  it('восстанавливает пересекающиеся группы при выключении в обратном порядке', () => {
    const { api, rule } = setup()
    const first = add(api)
    const second = add(api, '{ "001": 0 }')
    api.toggleCondition(first)
    api.toggleCondition(second)
    expect(rule.value).toBe('00000000')
    api.toggleCondition(second)
    expect(rule.value).toBe('01000000')
    api.toggleCondition(first)
    expect(rule.value).toBe('00000000')
  })

  it('rebuilds overlapping random groups after editing and removing the earlier group', async () => {
    const { api, rule, options } = setup({ options: { 1: '01' } })
    const first = add(api, '{"001":1}')
    const second = add(api, '{"001":[0,1,1]}')
    api.toggleCondition(first)
    api.toggleCondition(second)
    await nextTick()
    expect(api.activeCount.value).toBe(2)
    api.beginEdit(first)
    api.jsonInput.value = '{"001":1,"111":1}'
    api.submit()
    expect(rule.value).toBe('00000001')
    expect(options.value).toEqual({ 1: '011' })
    api.removeCondition(first)
    expect(rule.value).toBe('00000000')
    expect(options.value).toEqual({ 1: '011' })
    api.toggleCondition(second)
    expect(rule.value).toBe('00000000')
    expect(options.value).toEqual({ 1: '01' })
  })

  it('recognizes its deferred prop update and discards snapshots after external option changes', async () => {
    const { api, rule, options, apply } = setup({ deferred: true })
    const group = add(api, '{"001":[1,0]}')
    api.toggleCondition(group)
    const written = apply.mock.calls[0][0]
    rule.value = written.rule
    options.value = written.options
    await nextTick()
    expect(group.enabled).toBe(true)
    options.value = { 1: '101' }
    await nextTick()
    expect(group.enabled).toBe(false)
    expect(group.previous).toBeNull()
    expect(rule.value).toBe(written.rule)
    expect(options.value).toEqual({ 1: '101' })
  })

  it('отражает шаблон и не дублирует симметричный шаблон', () => {
    const { api, rule } = setup()
    const condition = add(api, '{ "001": 1, "101": 1 }', true)
    api.toggleCondition(condition)
    expect(rule.value).toBe('01001100')
    expect(condition.covered).toBe(3)
    expect(condition.previous).toEqual({ 1: '0', 4: '0', 5: '0' })
  })

  it('явные значения имеют приоритет над сгенерированными отражениями', () => {
    const { api, rule } = setup()
    const condition = add(api, '{ "001": 1, "100": 0 }', true)
    api.toggleCondition(condition)
    expect(rule.value).toBe('01000000')
    expect(condition.covered).toBe(2)
  })

  it('отражает каждую строку отдельно, сохраняя порядок строк при depth=2', () => {
    const { api, rule } = setup({ depth: 2, rule: '' })
    const condition = add(api, '{ "001/110": 1 }', true)
    api.toggleCondition(condition)
    expect(rule.value).toHaveLength(64)
    expect([...rule.value].flatMap((value, i) => value === '1' ? [i] : [])).toEqual([14, 35])
    expect(condition.covered).toBe(2)
  })

  it('применяет и восстанавливает стохастические варианты без изменения посторонних', () => {
    const original = { 1: '01', 7: '10' }
    const { api, rule, options } = setup({ rule: '00000001', options: original })
    const condition = add(api, '{ "001": [1, 0, 1] }', true)
    api.toggleCondition(condition)
    expect(rule.value).toBe('01001001')
    expect(options.value).toEqual({ 1: '101', 4: '101', 7: '10' })
    expect(condition.previous).toEqual({ 1: '01', 4: '0' })
    api.toggleCondition(condition)
    expect(rule.value).toBe('00000001')
    expect(options.value).toEqual(original)
    expect(original).toEqual({ 1: '01', 7: '10' })
  })

  it('детерминированное значение удаляет прежние случайные варианты и возвращает их', () => {
    const { api, options } = setup({ options: { 1: '01' } })
    const condition = add(api)
    api.toggleCondition(condition)
    expect(options.value).toEqual({})
    api.toggleCondition(condition)
    expect(options.value).toEqual({ 1: '01' })
  })

  it.each([['1?0', '11000000'], ['11111111111', '11111111']])(
    'очищает, дополняет или обрезает исходное правило %j', (initial, expected) => {
      const { api, rule } = setup({ rule: initial })
      api.toggleCondition(add(api))
      expect(rule.value).toBe(expected)
    })

  it('заполняет форму редактирования, отмена не меняет условие', () => {
    const { api, apply } = setup()
    const condition = add(api, '{ "001": 1 }', false, 'original')
    api.error.value = 'old'
    api.beginEdit(condition)
    expect(api.editingId.value).toBe(condition.id)
    expect(api.nameInput.value).toBe('original')
    expect(api.jsonInput.value).toBe(condition.json)
    expect(api.mirrorInput.value).toBe(false)
    expect(api.error.value).toBe('')
    api.nameInput.value = 'changed'
    api.cancelEdit()
    expect(condition.name).toBe('original')
    expect(api.editingId.value).toBeNull()
    expect(api.jsonInput.value).toBe('')
    expect(api.mirrorInput.value).toBe(true)
    expect(apply).not.toHaveBeenCalled()
  })

  it('редактирует выключенную группу, сохраняя id и прежнее имя при пустом вводе', () => {
    const { api, apply } = setup()
    const condition = add(api, '{ "001": 1 }', false, 'original')
    const id = condition.id
    api.beginEdit(condition)
    api.nameInput.value = ' '
    api.jsonInput.value = '{ "111": 0 }'
    api.mirrorInput.value = true
    api.submit()
    expect(api.conditions.value).toHaveLength(1)
    expect(condition).toMatchObject({ id, name: 'original', json: '{ "111": 0 }', mirror: true })
    expect(apply).not.toHaveBeenCalled()
    api.setMirror(condition, false)
    expect(condition.mirror).toBe(false)
  })

  it('не сохраняет неверное редактирование и оставляет форму открытой', () => {
    const { api, rule, apply } = setup()
    const condition = add(api)
    api.toggleCondition(condition)
    api.beginEdit(condition)
    api.jsonInput.value = '{}'
    api.submit()
    expect(api.error.value).toContain('No patterns')
    expect(api.editingId.value).toBe(condition.id)
    expect(condition.json).toBe('{ "001": 1 }')
    expect(rule.value).toBe('01000000')
    expect(apply).toHaveBeenCalledTimes(1)
  })

  it('редактирует активную группу одним применением, сохраняя исходные значения пересечений', () => {
    const { api, rule, apply } = setup()
    const condition = add(api, '{ "001": 1, "010": 1 }')
    api.toggleCondition(condition)
    api.beginEdit(condition)
    api.nameInput.value = 'new name'
    api.jsonInput.value = '{ "001": 1, "111": 1 }'
    api.submit()
    expect(apply).toHaveBeenCalledTimes(2)
    expect(rule.value).toBe('01000001')
    expect(condition).toMatchObject({ name: 'new name', previous: { 1: '0', 7: '0' }, covered: 2 })
    api.toggleCondition(condition)
    expect(rule.value).toBe('00000000')
  })

  it('смена отражения активной группы возвращает удалённые шаблоны', () => {
    const { api, rule } = setup()
    const condition = add(api)
    api.toggleCondition(condition)
    api.setMirror(condition, true)
    expect(rule.value).toBe('01001000')
    expect(condition.previous).toEqual({ 1: '0', 4: '0' })
    api.setMirror(condition, false)
    expect(rule.value).toBe('01000000')
    expect(condition.covered).toBe(1)
    api.toggleCondition(condition)
    expect(rule.value).toBe('00000000')
  })

  it('ошибка разбора при включении содержит имя группы и не меняет состояние', () => {
    storage.getItem.mockReturnValue(JSON.stringify([{ name: 'broken', json: '{}' }]))
    const { api, apply } = setup()
    const condition = api.conditions.value[0]
    api.toggleCondition(condition)
    expect(api.error.value).toContain('broken: No patterns')
    expect(condition.enabled).toBe(false)
    expect(condition.previous).toBeNull()
    expect(apply).not.toHaveBeenCalled()
  })

  it('не меняет отражение активной группы при ошибке разбора', () => {
    const { api, rule, apply } = setup()
    const condition = add(api)
    api.toggleCondition(condition)
    condition.json = '{}'
    api.setMirror(condition, true)
    expect(condition.mirror).toBe(false)
    expect(condition.previous).toEqual({ 1: '0' })
    expect(api.error.value).toContain('No patterns')
    expect(rule.value).toBe('01000000')
    expect(apply).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('удаляет редактируемую группу (enabled=%s) и сбрасывает форму', (enabled) => {
    const { api, rule, apply } = setup()
    const condition = add(api)
    if (enabled) api.toggleCondition(condition)
    api.beginEdit(condition)
    api.removeEditing()
    expect(api.conditions.value).toEqual([])
    expect(rule.value).toBe('00000000')
    expect(api.activeCount.value).toBe(0)
    expect(api.editingId.value).toBeNull()
    expect(api.nameInput.value).toBe('')
    expect(apply).toHaveBeenCalledTimes(enabled ? 2 : 0)
  })

  it('removeCondition удаляет только указанную группу, removeEditing без выбора безопасен', () => {
    const { api, apply } = setup()
    const first = add(api)
    const second = add(api)
    api.removeCondition(first)
    api.removeEditing()
    expect(api.conditions.value).toEqual([second])
    expect(apply).not.toHaveBeenCalled()
  })

  it.each(['states', 'neighborhood', 'depth'] as const)(
    'изменение %s сбрасывает активность и снимки без записи старого правила', async (field) => {
      const harness = setup()
      const { api, apply } = harness
      const condition = add(api)
      api.toggleCondition(condition)
      api.error.value = 'old'
      harness[field].value = field === 'neighborhood' ? 5 : 3
      await nextTick()
      expect(condition.enabled).toBe(false)
      expect(condition.previous).toBeNull()
      expect(api.activeCount.value).toBe(0)
      expect(api.error.value).toBe('')
      expect(api.config.value[field]).toBe(harness[field].value)
      expect(apply).toHaveBeenCalledTimes(1)
    })
})

describe('useComplexConditions: localStorage', () => {
  it.each([null, 'broken JSON', '{}', 'null', '42'])(
    'безопасно загружает пустое или повреждённое хранилище %j', (raw) => {
      storage.getItem.mockReturnValue(raw)
      expect(setup().api.conditions.value).toEqual([])
      expect(storage.getItem).toHaveBeenCalledWith(COMPLEX_CONDITIONS_STORAGE_KEY)
    })

  it('фильтрует неверные записи и не восстанавливает активные снимки из хранилища', () => {
    storage.getItem.mockReturnValue(JSON.stringify([
      null, {}, { json: 3 },
      { json: '{"001":1}', name: 'saved', mirror: false, enabled: true, previous: { 1: '1' }, covered: 99 },
      { json: '{"111":0}' },
    ]))
    const { api } = setup()
    expect(api.conditions.value).toHaveLength(2)
    expect(api.conditions.value[0]).toMatchObject({ name: 'saved', mirror: false, enabled: false, previous: null, covered: 0 })
    expect(api.conditions.value[1]).toMatchObject({ name: 'condition 2', mirror: true })
  })

  it('сохраняет только описание группы и реагирует на глубокие изменения и удаление', async () => {
    const { api } = setup()
    const condition = add(api)
    api.toggleCondition(condition)
    await nextTick()
    expect(storage.setItem).toHaveBeenLastCalledWith(COMPLEX_CONDITIONS_STORAGE_KEY,
      JSON.stringify([{ name: 'condition 1', json: '{ "001": 1 }', mirror: false }]))
    api.setMirror(condition, true)
    await nextTick()
    expect(JSON.parse(storage.setItem.mock.calls.at(-1)![1])[0].mirror).toBe(true)
    api.removeCondition(condition)
    await nextTick()
    expect(storage.setItem).toHaveBeenLastCalledWith(COMPLEX_CONDITIONS_STORAGE_KEY, '[]')
  })

  it('ошибки чтения и записи хранилища не мешают работе в текущей сессии', async () => {
    storage.getItem.mockImplementation(() => { throw new Error('blocked') })
    storage.setItem.mockImplementation(() => { throw new Error('full') })
    const { api, rule } = setup()
    const condition = add(api)
    api.toggleCondition(condition)
    await nextTick()
    expect(storage.setItem).toHaveBeenCalled()
    expect(rule.value).toBe('01000000')
    expect(api.error.value).toBe('')
  })
})

describe('useComplexConditions: импорт и экспорт', () => {
  it.each([null, undefined])('отмена выбора файла (%s) не меняет состояние', async (file) => {
    const { api, apply } = setup()
    api.error.value = 'old'
    await api.importFromFile(file)
    expect(api.error.value).toBe('old')
    expect(apply).not.toHaveBeenCalled()
  })

  it.each(['{', 'null', '[]', '{}', '{"rule":42}'])(
    'отклоняет неверный файл %j без удаления существующих групп', async (text) => {
      const { api, apply } = setup()
      const existing = add(api)
      await api.importFromFile(fileText(text))
      expect(api.error.value).toContain(text === '{' ? 'not valid JSON' : 'does not hold a saved rule')
      expect(api.conditions.value).toEqual([existing])
      expect(apply).not.toHaveBeenCalled()
    })

  // Найдено в браузере: посторонний JSON с полем rule подменял правило и стирал группы.
  it.each([
    { rule: '01101110' },
    { type: 'something-else', states: 2, neighborhood: 3, depth: 1, rule: '11111111' },
    { states: 2, neighborhood: 3, depth: 1, rule: 'hello world' },
  ])('отклоняет чужой JSON с полем rule (%j), не трогая правило и группы', async (foreign) => {
    const { api, rule, apply } = setup({ rule: '01101110' })
    const existing = add(api)
    await api.importFromFile(fileText(JSON.stringify(foreign)))
    expect(api.error.value).toBe('This file does not hold a saved rule.')
    expect(api.conditions.value).toEqual([existing])
    expect(rule.value).toBe('01101110')
    expect(apply).not.toHaveBeenCalled()
  })

  // Найдено в браузере: значение-число валило легенду (picks.split is not a function), строка разворачивалась по буквам.
  it.each([
    ['строка', 'abc'],
    ['массив', ['01']],
    ['не строка и чужие ключи', { 1: 5, 99: '01', x: null, '1e0': '01', '-1': '01' }],
    ['одна цифра и чужие состояния', { 1: '0', 2: '09', 3: 'zz' }],
  ])('выбрасывает негодные случайные варианты из файла: %s', async (_name, fileOptions) => {
    const { api, options } = setup()
    await api.importFromFile(savedFile({ options: fileOptions }))
    expect(api.error.value).toBe('')
    expect(options.value).toEqual({})
  })

  it('оставляет годные случайные варианты рядом с негодными', async () => {
    const { api, options } = setup()
    await api.importFromFile(savedFile({ options: { 1: '01', 3: 5, 7: '10' } }))
    expect(options.value).toEqual({ 1: '01', 7: '10' })
  })

  it('обрабатывает ошибку чтения файла', async () => {
    const { api, apply } = setup()
    await api.importFromFile({ text: async () => { throw new Error('read failed') } } as unknown as File)
    expect(api.error.value).toContain('not valid JSON')
    expect(apply).not.toHaveBeenCalled()
  })

  it.each([{ states: 3 }, { neighborhood: 5 }, { depth: 2 }, { states: undefined }])(
    'отклоняет несовпадение формы %j', async (shape) => {
      const { api, apply } = setup()
      await api.importFromFile(savedFile(shape))
      expect(api.error.value).toContain('Switch the explorer to that shape first')
      expect(apply).not.toHaveBeenCalled()
    })

  it.each([
    { conditions: undefined }, { conditions: {} }, { conditions: [] },
  ])('импортирует правило без списка групп (%j)', async ({ conditions }) => {
    const { api, rule, options, apply } = setup()
    add(api)
    api.error.value = 'old'
    api.nameInput.value = 'draft'
    await api.importFromFile(savedFile({ rule: '1?0', conditions }))
    expect(rule.value).toBe('10000000')
    expect(options.value).toEqual({})
    expect(api.conditions.value).toEqual([])
    expect(api.error.value).toBe('')
    expect(api.nameInput.value).toBe('')
    expect(apply).toHaveBeenCalledTimes(1)
  })

  it('накладывает активные группы одним вызовом apply даже при отложенном обновлении контекста', async () => {
    const { api, apply } = setup({ deferred: true })
    await api.importFromFile(savedFile({ options: { 1: '01' }, conditions: [
      { name: 'first', json: '{"001":[1,0]}', mirror: false, enabled: true },
      { json: '{"001":0,"111":1}', mirror: false, enabled: true },
      { name: 'off', json: '{"000":1}', enabled: false },
    ] }))
    expect(apply).toHaveBeenCalledExactlyOnceWith({ rule: '00000001', options: {} })
    expect(api.activeCount.value).toBe(2)
    expect(api.conditions.value[0].previous).toEqual({ 1: '01' })
    expect(api.conditions.value[1]).toMatchObject({ name: 'condition 2', previous: { 1: '10', 7: '0' } })
    expect(api.conditions.value[2]).toMatchObject({ mirror: true, enabled: false, previous: null })
  })

  it('оставляет неразбираемую активную группу выключенной и сообщает её имя', async () => {
    const { api, rule, apply } = setup()
    await api.importFromFile(savedFile({ conditions: [
      { json: '{"001":1}', enabled: true, mirror: false },
      { name: 'broken', json: '{}', enabled: true },
    ] }))
    expect(rule.value).toBe('01000000')
    expect(api.error.value).toContain('broken: No patterns')
    expect(api.conditions.value[1].enabled).toBe(false)
    expect(api.activeCount.value).toBe(1)
    expect(apply).toHaveBeenCalledTimes(1)
  })

  it('экспортирует базовое правило, варианты и группы; импорт воспроизводит состояние', async () => {
    const out = download()
    const { api, rule, options, apply } = setup({ options: { 1: '01' } })
    const first = add(api, '{"001":1}', false, 'first')
    const second = add(api, '{"001":0,"111":[1,0]}', false, 'second')
    add(api, '{"000":1}', true, 'off')
    api.toggleCondition(first)
    api.toggleCondition(second)
    api.exportToFile()
    const payload = await out.payload()
    expect(payload).toEqual({
      type: 'ca-rule-with-conditions', states: 2, neighborhood: 3, depth: 1,
      rule: '00000000', options: { 1: '01' }, conditions: [
        { name: 'first', json: '{"001":1}', mirror: false, enabled: true, order: 1 },
        { name: 'second', json: '{"001":0,"111":[1,0]}', mirror: false, enabled: true, order: 2 },
        { name: 'off', json: '{"000":1}', mirror: true, enabled: false },
      ],
    })
    expect(out.createObjectURL.mock.calls[0][0].type).toBe('application/json')
    expect(out.createElement).toHaveBeenCalledWith('a')
    expect(out.link.download).toBe('ca-rule-2s-3n-1d.json')
    expect(out.link.href).toBe('blob:condition-test')
    expect(out.link.click).toHaveBeenCalledTimes(1)
    expect(out.revokeObjectURL).toHaveBeenCalledWith('blob:condition-test')
    expect(apply).toHaveBeenCalledTimes(2)
    const restored = setup()
    await restored.api.importFromFile(fileText(JSON.stringify(payload)))
    expect(restored.rule.value).toBe(rule.value)
    expect(restored.options.value).toEqual(options.value)
    expect(restored.api.activeCount.value).toBe(2)
  })

  it('экспортирует текущее правило при отсутствии активных условий', async () => {
    const out = download()
    const { api } = setup({ rule: '10101010' })
    api.exportToFile()
    expect(await out.payload()).toMatchObject({ rule: '10101010', options: {}, conditions: [] })
  })

  // Был баг: stored[index] брался из нефильтрованного списка (найден Codex, cx002).
  // Вход: неверная выключенная запись, затем валидная включённая группа 001 -> 1.
  // Ожидание: enabled=true, правило 01000000; факт: enabled=false, правило 00000000.
  it('после фильтрации неверной записи импорт сохраняет enabled следующей группы', async () => {
    const { api, rule } = setup()
    await api.importFromFile(savedFile({ conditions: [
      { json: 123, enabled: false },
      { json: '{"001":1}', mirror: false, enabled: true },
    ] }))
    expect(api.conditions.value).toHaveLength(1)
    expect(api.conditions.value[0].enabled).toBe(true)
    expect(rule.value).toBe('01000000')
  })

  // Был баг: baseState брал порядок создания вместо порядка включения (найден Codex, cx002).
  // Вход: база 00000000, группы A:001->0, B:001->1, включение B затем A.
  // Ожидание: экспорт базы 00000000; факт: 01000000.
  it('экспорт восстанавливает базу при порядке включения, обратном порядку создания', async () => {
    const out = download()
    const { api } = setup()
    const first = add(api, '{"001":0}')
    const second = add(api, '{"001":1}')
    api.toggleCondition(second)
    api.toggleCondition(first)
    api.exportToFile()
    expect((await out.payload()).rule).toBe('00000000')
  })
})
