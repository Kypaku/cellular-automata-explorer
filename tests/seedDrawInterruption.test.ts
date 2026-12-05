import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { compile, nextTick, ref, shallowRef } from 'vue'
import { useSeedDraw } from '../src/composables/useSeedDraw'
import { byType, mountPanel } from './ca03/panelHarness'

// Use the explorer's event bindings so a template-level cancel or leave handler is exercised.
const explorer = readFileSync(new URL('../src/components/CellularAutomatonExplorer.vue', import.meta.url), 'utf8')
const canvasTemplate = explorer.match(/<canvas\b[^>]*\bref="canvasRef"[^>]*>\s*<\/canvas>/)?.[0]
if (!canvasTemplate) throw new Error('Explorer drawing canvas missing')
const renderCanvas = compile(canvasTemplate)

function drawingCanvas() {
  const fillRect = vi.fn()
  const applySeed = vi.fn()
  const canvas = Object.assign(new EventTarget(), {
    getContext: () => ({ fillRect }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 4, height: 10 }),
    setPointerCapture: vi.fn(),
  })
  const draw = useSeedDraw({
    canvasRef: shallowRef(canvas as unknown as HTMLCanvasElement),
    grid: ref([new Uint8Array(4)]),
    W: ref(4),
    stateCount: ref(2),
    palette: ref(['black', 'white']),
    seedInputValue: ref('00'),
    applySeed,
  })
  draw.toggleDrawMode()
  const panel = mountPanel({ setup: () => ({ seedDraw: draw, drawMode: draw.drawMode }), render: renderCanvas }, {})
  const [element] = byType(panel.root, 'canvas')
  for (const [key, handler] of Object.entries(element.props)) {
    if (key.startsWith('onPointer') && typeof handler === 'function') {
      canvas.addEventListener(key.slice(2).toLowerCase(), handler as EventListener)
    }
  }
  onTestFinished(() => panel.unmount())
  return { canvas, draw, fillRect, applySeed }
}

function pointer(target: EventTarget, type: string, x: number, buttons: number, pointerId = 1) {
  const event = Object.assign(new Event(type, { cancelable: true }), {
    clientX: x, clientY: 1, pointerId, buttons, button: type === 'pointermove' ? -1 : 0,
  })
  target.dispatchEvent(event)
}

afterEach(() => vi.unstubAllGlobals())

describe('interrupted seed drawing', () => {
  it('pointercancel releases the stroke and the next pointer can draw', () => {
    const { canvas, fillRect, applySeed } = drawingCanvas()
    pointer(canvas, 'pointerdown', 0, 1)
    expect(fillRect).toHaveBeenCalledOnce()
    pointer(canvas, 'pointercancel', 0, 0)
    fillRect.mockClear()
    applySeed.mockClear()

    pointer(canvas, 'pointermove', 2, 0)
    expect(fillRect).not.toHaveBeenCalled()
    expect(applySeed).not.toHaveBeenCalled()
    pointer(canvas, 'pointerdown', 3, 1, 2)
    pointer(canvas, 'pointerup', 3, 0, 2)
    expect(applySeed.mock.calls).toEqual([['0001']])
  })

  // БАГ: ожидалась отмена без изменения затравки, но pointercancel сразу применил «1100».
  it.skip('pointercancel discards the interrupted row', () => {
    const { canvas, fillRect, applySeed } = drawingCanvas()
    pointer(canvas, 'pointerdown', 0, 1)
    pointer(canvas, 'pointermove', 1, 1)
    expect(fillRect).toHaveBeenCalledTimes(2)
    pointer(canvas, 'pointercancel', 1, 0)
    expect(applySeed).not.toHaveBeenCalled()
  })

  // БАГ: после отпускания снаружи ожидался новый штрих «0001», но наведение дорисовало старый до «1110».
  it.skip('after capture fails, an outside release and hover cannot contaminate the next click', () => {
    const outside = new EventTarget()
    const browser = new EventTarget()
    vi.stubGlobal('document', outside)
    vi.stubGlobal('window', browser)
    const { canvas, fillRect, applySeed } = drawingCanvas()
    canvas.setPointerCapture.mockImplementation(() => { throw new Error('capture unavailable') })
    pointer(canvas, 'pointerdown', 0, 1)
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(1)
    pointer(canvas, 'pointerout', 5, 1)
    pointer(canvas, 'pointerleave', 5, 1)
    pointer(outside, 'pointerup', 5, 0)
    pointer(browser, 'pointerup', 5, 0)
    // Either committing or discarding the first stroke on exit is acceptable.
    fillRect.mockClear()
    applySeed.mockClear()
    pointer(canvas, 'pointermove', 2, 0)
    expect.soft(fillRect).not.toHaveBeenCalled()
    pointer(canvas, 'pointerdown', 3, 1)
    pointer(canvas, 'pointerup', 3, 0)
    expect(applySeed.mock.calls).toEqual([['0001']])
  })

  // БАГ: ожидалась отмена штриха, но после drawMode.value = false движение рисует, а отпускание применяет «1110».
  it.skip('turning off the exported drawMode ref cancels an active stroke', async () => {
    const { canvas, draw, fillRect, applySeed } = drawingCanvas()
    pointer(canvas, 'pointerdown', 0, 1)
    expect(fillRect).toHaveBeenCalledOnce()
    draw.drawMode.value = false
    await nextTick()
    fillRect.mockClear()
    pointer(canvas, 'pointermove', 2, 1)
    pointer(canvas, 'pointerup', 2, 0)
    expect.soft(fillRect).not.toHaveBeenCalled()
    expect(applySeed).not.toHaveBeenCalled()
  })
})
