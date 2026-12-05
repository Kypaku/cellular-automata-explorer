import { expect, it } from 'vitest'
import { randomRow } from '../../src/utils/ca03/seedExport'

// Был баг: NaN проходил проверку плотности.
it('randomRow отклоняет NaN в качестве плотности', () => {
  expect(() => randomRow({ length: 10, k: 4, seed: 1, mode: 'density', density: NaN })).toThrow(RangeError)
})

// Был баг: неизвестный режим тихо становился uniform.
it('randomRow отклоняет неизвестный режим, переданный из JavaScript', () => {
  expect(() => randomRow({
    length: 8, k: 2, seed: 1,
    // @ts-expect-error Проверяем вызов с опечаткой, возможной в JavaScript.
    mode: 'Densty',
  })).toThrow()
})
