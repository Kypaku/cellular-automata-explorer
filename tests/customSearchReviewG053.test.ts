import { describe, expect, it, vi } from 'vitest'
import type { CustomPattern, RuleParts } from '../src/types/ca'
import { detectCustomSearch } from '../src/utils/analysis/customSearch'
import { codeToLocalRule } from '../src/utils/caMath'

// Правило 204 сохраняет начальную строку 00100 во всех пяти поколениях.
const identity: RuleParts = { stateCount: 2, mode: 'local', code: 0, localRule: codeToLocalRule(204, 2) }
const pair = { id: 'pair', width: 2, height: 2, cells: [0, 1, 0, 1] }
const absent = { id: 'absent', width: 2, height: 1, cells: [1, 1] }

function search(...negativePatterns: CustomPattern[]) {
  return detectCustomSearch(identity, { width: 5, height: 5, init: 'single', negativePatterns })
}

describe('detectCustomSearch — проверка g053', () => {
  it('находит квадрат 01/01 в (1, 0), даже если перед ним стоит отсутствующая пара 11', () => {
    expect(search(absent, pair)).toEqual({ passes: false, matchedIndex: 1, matchedX: 1, matchedY: 0 })
  })

  // БАГ: ожидалось, что без пригодных шаблонов passes будет false, получено true.
  it.skip.each([
    { name: 'null из JSON', cells: JSON.parse('[0,null]') as number[] },
    { name: 'NaN', cells: [0, NaN] },
    { name: 'дробное значение', cells: [0, -1.5] },
    { name: 'пропущенная клетка', cells: [0].concat(new Array<number>(1)) },
  ])('1. игнорирует непригодный шаблон ($name)', ({ cells }) => {
    expect(search({ id: 'invalid', width: 2, height: 1, cells })).toEqual({
      passes: false, matchedIndex: -1, matchedX: -1, matchedY: -1,
    })
  })

  // БАГ: ожидался индекс 1 для pair, получен 0, указывающий на отброшенный too-wide.
  it.skip('2. возвращает индекс, по которому в исходном списке можно найти совпавший шаблон', () => {
    const tooWide = { id: 'too-wide', width: 6, height: 1, cells: Array(6).fill(0) }
    const patterns = [tooWide, pair]
    const result = search(...patterns)
    expect(patterns[result.matchedIndex]).toBe(pair)
  })

  // БАГ: ожидался пропуск правила, получено совпадение пустого рисунка в (0, 0).
  it.skip('3. пустой рисунок рядом с отсутствующей парой 11 позволяет правилу пройти', () => {
    const blank = { id: 'blank', width: 2, height: 1, cells: [-1, -1] }
    expect(search(blank, absent)).toEqual({ passes: true, matchedIndex: -1, matchedX: -1, matchedY: -1 })
  })

  // БАГ: ожидался одинаковый запрос для одного рисунка, получено 8 элементов буфера вместо 1.
  it.skip('4. номер переменной за пределами рисунка не увеличивает запрос памяти', () => {
    let largest = 0
    const observer = new Proxy(Int32Array, {
      construct(target, args) {
        if (typeof args[0] === 'number') largest = Math.max(largest, args[0])
        return Reflect.construct(target, args)
      },
    })
    // Оба рисунка имеют размер 1×1 и содержат 0. Только в хвосте x1 заменена на x8.
    vi.stubGlobal('Int32Array', observer)
    try {
      const first = { id: 'tail', width: 1, height: 1, cells: [0, -2] }
      const result = search(first)
      const baseline = largest
      largest = 0
      expect(search({ ...first, cells: [0, -9] })).toEqual(result)
      expect(largest).toBeLessThanOrEqual(baseline)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  // БАГ: ожидалось passes: false при отбрасывании или округлении размеров вниз, получено true.
  it.skip.each([
    { width: 2.5, height: 2, cells: [0, 1, 0, 1, 0] },
    { width: 2, height: 1.5, cells: [0, 1, 0] },
  ])('5. шаблон $width × $height не даёт ложного пропуска правила', (dimensions) => {
    // При округлении вниз 01/01 и 01 найдутся. При отбрасывании искать нечего.
    // В обоих случаях правило не должно получить тег.
    expect(search({ id: 'fractional', ...dimensions }).passes).toBe(false)
  })
})
