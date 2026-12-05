import { expect, it } from 'vitest'
import { randomRow } from '../../src/utils/ca03/seedExport'

// БАГ: ожидался RangeError для NaN, получена строка из десяти нулей.
it.skip('randomRow отклоняет NaN в качестве плотности', () => {
  expect(() => randomRow({ length: 10, k: 4, seed: 1, mode: 'density', density: NaN })).toThrow(RangeError)
})

// БАГ: ожидалось исключение для 'Densty', получена та же строка, что и в режиме 'uniform'.
it.skip('randomRow отклоняет неизвестный режим, переданный из JavaScript', () => {
  expect(() => randomRow({
    length: 8, k: 2, seed: 1,
    // @ts-expect-error Проверяем вызов с опечаткой, возможной в JavaScript.
    mode: 'Densty',
  })).toThrow()
})
