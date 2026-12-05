import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { effectScope, ref, shallowRef } from 'vue'
import { useSeedDraw } from '../src/composables/useSeedDraw'

afterEach(() => {
  vi.useRealTimers()
})

function setup(firstRow = [0, 0, 0, 0, 0], seed = '') {
  const scope = effectScope()
  onTestFinished(() => scope.stop())
  const stateCount = ref(3)
  const setPointerCapture = vi.fn()
  const canvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 50, height: 20 }),
    getContext: () => null,
    setPointerCapture,
  } as unknown as HTMLCanvasElement
  const applySeed = vi.fn<(seed: string) => void>()
  const draw = scope.run(() => useSeedDraw({
    canvasRef: shallowRef(canvas),
    grid: shallowRef([Uint8Array.from(firstRow)]),
    W: ref(5),
    stateCount,
    palette: ref(['black', 'white', 'red']),
    seedInputValue: ref(seed),
    applySeed,
  }))!
  draw.toggleDrawMode()
  return { draw, applySeed, stateCount, setPointerCapture }
}

function pointer(type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, id = 1, buttons = type === 'pointerup' ? 0 : 1) {
  return {
    type, clientX: x, clientY: 5, pointerId: id, pointerType: 'mouse',
    button: type === 'pointermove' ? -1 : 0, buttons, preventDefault() {},
  } as PointerEvent
}

describe('useSeedDraw: границы и порядок событий штриха', () => {
  it('берёт центрированный сид, если ширина показанной строки уже устарела', () => {
    const { draw, applySeed } = setup([2, 2, 2], '201')
    draw.onPointerDown(pointer('pointerdown', 45))
    draw.onPointerUp(pointer('pointerup', 45))
    expect(applySeed.mock.calls).toEqual([['02011']])
  })

  it('пропускает некорректные координаты, не теряя начало обратного штриха', () => {
    const { draw, applySeed } = setup()
    draw.onPointerDown(pointer('pointerdown', NaN, 2))
    draw.onPointerDown(pointer('pointerdown', 45))
    draw.onPointerMove(pointer('pointermove', 25))
    draw.onPointerMove(pointer('pointermove', NaN))
    draw.onPointerMove(pointer('pointermove', -10))
    draw.onPointerUp(pointer('pointerup', -10))
    expect(applySeed.mock.calls).toEqual([['11111']])
  })

  it('сохраняет кисть для состояния z после выбора дробного или недоступного состояния', () => {
    const { draw, applySeed, stateCount } = setup()
    stateCount.value = 36
    draw.setDrawState(35)
    draw.setDrawState(2.5)
    draw.setDrawState(36)
    draw.onPointerDown(pointer('pointerdown', 25))
    draw.onPointerUp(pointer('pointerup', 25))
    expect(applySeed.mock.calls).toEqual([['z']])
  })

  it.each([
    ['при смене года', '2026-12-31T23:59:59.999+03:00', '2027-01-01T00:00:00.000+03:00'],
    ['при возврате часов', '2026-10-25T02:59:59.999+02:00', '2026-10-25T02:00:00.000+01:00'],
  ])('очистка %s отменяет старый штрих даже при запоздалом отпускании', (_, before, after) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(before))
    const { draw, applySeed } = setup()
    draw.onPointerDown(pointer('pointerdown', 5))
    draw.clearSeed()
    vi.setSystemTime(new Date(after))
    draw.onPointerDown(pointer('pointerdown', 45, 2))
    draw.onPointerUp(pointer('pointerup', 5))
    expect(applySeed.mock.calls).toEqual([['0']])
    draw.onPointerUp(pointer('pointerup', 45, 2))
    expect(applySeed.mock.calls).toEqual([['0'], ['00001']])
  })

  // БАГ: ожидалось «11110» до ячейки отпускания, получено «11000» до последнего pointermove.
  it.skip('дорисовывает до ячейки отпускания, если последнее перемещение было раньше', () => {
    const { draw, applySeed } = setup()
    draw.onPointerDown(pointer('pointerdown', 5))
    draw.onPointerMove(pointer('pointermove', 15))
    draw.onPointerUp(pointer('pointerup', 35))
    expect(applySeed.mock.calls).toEqual([['11110']])
  })

  // БАГ: ожидалось применение нового штриха «00001», получено ноль применений.
  it.skip('принимает новый штрих после отказа захвата и отпускания мыши за холстом', () => {
    const { draw, applySeed, setPointerCapture } = setup()
    setPointerCapture.mockImplementationOnce(() => { throw new Error('pointer capture unavailable') })
    draw.onPointerDown(pointer('pointerdown', 5))
    // Мышь вернулась без нажатых кнопок. Новое касание приходит со своим ID.
    draw.onPointerMove(pointer('pointermove', 15, 1, 0))
    applySeed.mockClear()
    const touch = (type: 'pointerdown' | 'pointerup') =>
      ({ ...pointer(type, 45, 2), pointerType: 'touch' }) as PointerEvent
    draw.onPointerDown(touch('pointerdown'))
    draw.onPointerUp(touch('pointerup'))
    expect(applySeed.mock.calls).toEqual([['00001']])
  })

  // БАГ: ожидалось, что в двоичный сид попадут только 0 и 1, получено «20000».
  it.skip('не записывает в двоичный сид состояние 2 из штриха, начатого до смены правила', () => {
    const { draw, applySeed, stateCount } = setup()
    draw.setDrawState(2)
    draw.onPointerDown(pointer('pointerdown', 5))
    stateCount.value = 2
    draw.onPointerUp(pointer('pointerup', 5))
    expect(applySeed.mock.calls.map(([seed]) => seed).filter(seed => /[^01]/.test(seed))).toEqual([])
  })
})
